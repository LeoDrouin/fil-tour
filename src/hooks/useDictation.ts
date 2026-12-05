/**
 * Dictation: speak instead of typing. The phone's own speech recognition turns
 * the voice into text (Apple's or Google's, as for the keyboard's microphone);
 * Fil never records anything. Several fields can have a microphone: only the one
 * that started listening receives the words.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { getLanguage, t } from '@/i18n';
import { haptics } from '@/services/haptics';
import { toast } from '@/state/toastStore';

let owner = 0;
let nextId = 1;
/** Each field's way to show it stopped listening, when another field takes over. */
const setters = new Map<number, (on: boolean) => void>();
/**
 * A session just aborted ends a moment later: its "end" (and its "aborted"
 * error) belong to it, not to a field that started listening since. Waited for
 * a few seconds at most, so a lost event can't swallow the next session's end.
 */
const STALE_MS = 3000;
let staleUntil = 0;
const stale = () => Date.now() < staleUntil;
/** Set while every field hears an "end" that belongs to an aborted session. */
let endIsStale = false;
// Registered before any field's own listener, so it runs first for each event.
try {
  ExpoSpeechRecognitionModule.addListener?.('end', () => {
    if (!stale()) return;
    staleUntil = 0;
    endIsStale = true;
    queueMicrotask(() => {
      endIsStale = false;
    });
  });
} catch {
  // No speech recognition here: no field will listen either.
}

/** Stops the session in progress for good; its late events are then ignored. */
function abortCurrent(): void {
  if (!owner) return;
  setters.get(owner)?.(false);
  owner = 0;
  staleUntil = Date.now() + STALE_MS;
  try {
    ExpoSpeechRecognitionModule.abort();
  } catch {
    // Already stopped.
  }
}

/** "Hello" + "world" → "Hello world"; nothing doubled around the join. */
export function joinDictation(base: string, spoken: string): string {
  const said = spoken.trim();
  if (!said) return base;
  if (!base.trim()) return said;
  return `${base.replace(/\s+$/, '')} ${said}`;
}

/** What to tell the user for a recognition error; null when there's nothing to say (stopped on purpose). */
export function dictationErrorKey(code: string): 'dictation.denied' | 'dictation.nothing' | 'dictation.network' | 'dictation.unavailable' | null {
  switch (code) {
    case 'aborted':
      return null;
    case 'not-allowed':
      return 'dictation.denied';
    case 'no-speech':
    case 'speech-timeout':
      return 'dictation.nothing';
    case 'network':
      return 'dictation.network';
    default:
      return 'dictation.unavailable';
  }
}

export interface Dictation {
  listening: boolean;
  /** Starts listening, or stops when already listening. */
  toggle: () => void;
  stop: () => void;
}

/**
 * Listens, and writes what is said after the field's current text (live, as words
 * come). `text` is the field's value when listening starts; `onText` sets it.
 */
export function useDictation(text: string, onText: (value: string) => void): Dictation {
  const id = useRef(0);
  if (!id.current) id.current = nextId++;
  const base = useRef('');
  const textRef = useRef(text);
  textRef.current = text;
  const onTextRef = useRef(onText);
  onTextRef.current = onText;
  const [listening, setListening] = useState(false);
  const mine = () => owner === id.current;
  const heard = useRef(false);
  const stoppedByUser = useRef(false);

  useEffect(() => {
    const me = id.current;
    setters.set(me, setListening);
    return () => {
      setters.delete(me);
    };
  }, []);

  useSpeechRecognitionEvent('start', () => {
    if (mine()) setListening(true);
  });
  useSpeechRecognitionEvent('end', () => {
    if (endIsStale) return;
    if (!mine()) return;
    owner = 0;
    setListening(false);
    // Ended without a word or an error (some phones do): say so, unless the user stopped it.
    if (!heard.current && !stoppedByUser.current) toast.info(t('dictation.nothing'));
  });
  useSpeechRecognitionEvent('result', (event) => {
    if (!mine()) return;
    const said = event.results[0]?.transcript ?? '';
    if (said.trim()) heard.current = true;
    onTextRef.current(joinDictation(base.current, said));
  });
  useSpeechRecognitionEvent('error', (event) => {
    if (event.error === 'aborted' && stale()) return;
    if (!mine()) return;
    owner = 0;
    setListening(false);
    const key = dictationErrorKey(event.error);
    if (key) toast.error(t(key));
  });

  const stop = useCallback(() => {
    if (!mine()) return;
    stoppedByUser.current = true;
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch {
      // Already stopped.
    }
  }, []);

  // Leaving the screen stops listening (and nothing is written after).
  useEffect(
    () => () => {
      if (owner === id.current) abortCurrent();
    },
    [],
  );

  const toggle = useCallback(() => {
    if (mine()) return stop();
    void (async () => {
      try {
        if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) return toast.error(t('dictation.unavailable'));
        const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
        if (!perm.granted) return toast.error(t('dictation.denied'));
        // Another field was listening: it stops, this one takes over.
        abortCurrent();
        owner = id.current;
        base.current = textRef.current;
        heard.current = false;
        stoppedByUser.current = false;
        haptics.selection();
        ExpoSpeechRecognitionModule.start({ lang: getLanguage() === 'fr' ? 'fr-FR' : 'en-US', interimResults: true, continuous: false, addsPunctuation: true });
      } catch {
        owner = 0;
        setListening(false);
        toast.error(t('dictation.unavailable'));
      }
    })();
  }, [stop]);

  return { listening, toggle, stop };
}
