import React, { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { pickTheirHue } from '@/design/colors';
import { space } from '@/design/layout';
import { STAGE_LABEL } from '@/domain/stage';
import { resolveStamp } from '@/domain/stamps';
import type { MemoryCategory } from '@/domain/types';
import { EmptyState, ErrorState } from '@/fil/States';
import { FilThinking, PHRASES } from '@/fil/FilThinking';
import { AnalysisResult } from '@/features/import/AnalysisResult';
import { initialPaste, PastePanel, pastedMessages, usePasteParse, type PasteState } from '@/features/import/PastePanel';
import { MAX_SCREENSHOTS, ScreenshotPicker } from '@/features/import/ScreenshotPicker';
import { platformToSource, saveImport, type SaveTarget } from '@/features/import/saveImport';
import { TargetPicker, type TargetChoice } from '@/features/import/TargetPicker';
import { CATEGORY_META } from '@/features/person/MemoryEditor';
import { useAITask } from '@/hooks/useAITask';
import { useConfirmDiscard } from '@/hooks/useConfirmDiscard';
import { useReading } from '@/hooks/useReadings';
import { haptics } from '@/services/haptics';
import type { PickedImage } from '@/services/images';
import { useScreenshotPick } from '@/features/import/useScreenshotPick';
import { personContext, styleContext, transcriptOf } from '@/state/actions';
import { usePerson } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';
import { useShareStore } from '@/state/shareStore';
import { toast } from '@/state/toastStore';
import { Button } from '@/ui/Button';
import { Chip, ChipRow } from '@/ui/Chip';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Segmented } from '@/ui/Segmented';
import { Text } from '@/ui/Text';
import { t, tn } from '@/i18n';

type Mode = 'screenshot' | 'paste';

export default function ImportScreen(): React.ReactElement {
  const params = useLocalSearchParams<{ personId?: string; mode?: string }>();
  const fixedPerson = usePerson(params.personId);
  const profile = useProfileStore((s) => s.profile);
  const [mode, setMode] = useState<Mode>(params.mode === 'paste' ? 'paste' : 'screenshot');
  // Anything shared from another app arrives already loaded.
  const [shared] = useState(() => useShareStore.getState().take());
  const [images, setImages] = useState<PickedImage[]>(shared.images);
  const [paste, setPaste] = useState<PasteState>(() => initialPaste(shared.text));
  const parsed = usePasteParse(paste);
  const [choice, setChoice] = useState<TargetChoice>(fixedPerson ? { kind: 'existing', personId: fixedPerson.id } : { kind: 'new' });
  const [newName, setNewName] = useState('');
  // Someone new already has their color while the conversation is typed, and keeps it once saved.
  const [newHue] = useState(pickTheirHue);
  const [flips, setFlips] = useState<Record<number, boolean>>({});
  const [keepMemories, setKeepMemories] = useState<Record<number, boolean>>({});
  const task = useAITask('analyze');
  const result = task.data;

  const targetReading = useReading(choice.kind === 'existing' ? choice.personId : undefined);
  const targetPerson = targetReading?.person;
  const displayName = targetPerson?.name ?? (newName.trim() || result?.detectedName || t('common.them'));

  // The chosen person was deleted meanwhile: the conversation goes to someone new
  // (the name field shows up) instead of being saved into nobody and lost.
  useEffect(() => {
    if (choice.kind === 'existing' && !targetReading) setChoice({ kind: 'new' });
  }, [choice, targetReading]);

  const resultSpeakers = useMemo(
    () => (result ? result.messages.map((m, i) => (flips[i] === undefined ? m.from : flips[i] ? 'me' : 'them')) : []),
    [result, flips],
  );

  const { add: addImages, addVideo, preparing, dragging } = useScreenshotPick(MAX_SCREENSHOTS, images.length, setImages, () => setMode('screenshot'));
  // Computer: a file dragged over the page shows the screenshots side, where it can be dropped.
  useEffect(() => {
    if (dragging) setMode('screenshot');
  }, [dragging]);

  const analyze = async () => {
    haptics.press();
    setFlips({});
    const transcript =
      mode === 'paste'
        ? pastedMessages(parsed, paste).map((m) => ({ from: m.from, text: m.text.slice(0, 4000) })).slice(-80)
        : targetPerson
          ? transcriptOf(targetPerson, 20)
          : [];
    const out = await task.run({
      task: 'analyze',
      images: mode === 'screenshot' ? images.map((i) => i.input) : [],
      ...(mode === 'screenshot' && images.some((i) => i.fromVideo) ? { video: true } : {}),
      transcript,
      person: targetReading ? personContext(targetReading.person, targetReading.stage) : null,
      style: styleContext(profile),
    });
    if (out) {
      setKeepMemories(Object.fromEntries(out.memories.map((_, i) => [i, true])));
      if (!targetPerson && out.detectedName && !newName) setNewName(out.detectedName);
    }
  };

  const resolveTarget = (): SaveTarget | null => {
    if (choice.kind === 'existing') return { kind: 'existing', personId: choice.personId };
    const name = newName.trim() || result?.detectedName?.trim() || '';
    if (!name) {
      toast.error(t('import.needName'));
      return null;
    }
    return { kind: 'new', name, source: platformToSource(result?.platform ?? null), hue: newHue };
  };

  // Typed messages, picked screenshots or an unsaved reading: closing asks first.
  const dirty = images.length > 0 || pastedMessages(parsed, paste).length > 0 || task.status === 'success';
  const allowLeave = useConfirmDiscard(dirty);

  /** Opened from this person's page: go back to it rather than stacking a second copy. */
  const showPerson = (personId: string) => {
    allowLeave();
    if (fixedPerson?.id === personId && router.canGoBack()) router.back();
    else router.replace({ pathname: '/person/[id]', params: { id: personId } });
  };

  const saveLocal = () => {
    const target = resolveTarget();
    if (!target) return;
    const { personId, added } = saveImport({ target, source: 'paste', lines: pastedMessages(parsed, paste) });
    haptics.success();
    toast.success(added ? tn('import.saved_one', 'import.saved_other', added) : t('import.nothingNew'));
    showPerson(personId);
  };

  const saveAnalysis = () => {
    if (!result) return;
    const target = resolveTarget();
    if (!target) return;
    const lines =
      mode === 'paste'
        ? pastedMessages(parsed, paste)
        : result.messages.map((m, i) => ({ from: resultSpeakers[i] ?? m.from, text: m.text, at: resolveStamp(m.day, m.time, new Date()) }));
    const memories: { text: string; category: MemoryCategory }[] = result.memories.filter((_, i) => keepMemories[i]);
    const { personId, added, remembered } = saveImport({ target, lines, source: mode === 'paste' ? 'paste' : 'screenshot', memories, analysis: result });
    haptics.success();
    toast.success(remembered ? t('import.savedWithMemories', { count: added, memories: remembered }) : t('import.savedMessages', { count: added }));
    showPerson(personId);
  };

  // ---------------------------------------------------------------- views

  if (task.status === 'loading') {
    return (
      <Screen close onBack={task.cancel} navTitle={t('import.reading')} testID="screen-import-loading">
        <FilThinking phrases={PHRASES.analyze} onCancel={task.cancel} />
      </Screen>
    );
  }

  if (result && task.status === 'success') {
    if (!result.readable) {
      return (
        <Screen close testID="screen-import-unreadable">
          <EmptyState
            mood="worried"
            title={t('import.unreadable.title')}
            body={result.issue || t('import.unreadable.body')}
            action={{ label: t('import.otherScreens'), icon: 'image', onPress: () => { task.reset(); setImages([]); setMode('screenshot'); } }}
            secondary={{ label: t('import.pasteInstead'), onPress: () => { task.reset(); setMode('paste'); } }}
          />
        </Screen>
      );
    }
    return (
      <Screen
        close
        title={t('import.resultTitle')}
        navTitle={t('import.resultNav')}
        testID="screen-import-result"
        footer={<Button testID="import-save" label={targetPerson ? t('import.saveTo', { name: targetPerson.name }) : t('import.saveConversation')} icon="check" onPress={saveAnalysis} size="lg" full />}
      >
        <AnalysisResult
          result={result}
          speakers={resultSpeakers}
          onFlip={(i) => setFlips((f) => ({ ...f, [i]: resultSpeakers[i] !== 'me' }))}
          name={displayName}
          personId={targetPerson?.id}
          hue={targetPerson?.hue ?? newHue}
        />
        {result.memories.length > 0 ? (
          <Section title={t('import.worthRemembering')}>
            <View style={styles.bleed}>
              <ChipRow scroll={false} style={styles.pad}>
                {result.memories.map((m, i) => (
                  <Chip key={`${i}-${m.text}`} label={m.text} icon={CATEGORY_META[m.category].icon} selected={!!keepMemories[i]} onPress={() => setKeepMemories((k) => ({ ...k, [i]: !k[i] }))} />
                ))}
              </ChipRow>
            </View>
          </Section>
        ) : null}
        {!fixedPerson ? (
          <Section title={t('import.saveToSection')}>
            <TargetPicker choice={choice} onChoice={setChoice} newName={newName} onNewName={setNewName} />
          </Section>
        ) : null}
        <Button label={t('import.analyzeElse')} variant="ghost" onPress={() => { task.reset(); setImages([]); }} />
      </Screen>
    );
  }

  // One message is enough: "what she just sent me" is the most common paste.
  const canAnalyze = mode === 'screenshot' ? images.length > 0 && preparing === 0 : pastedMessages(parsed, paste).length >= 1;

  return (
    <Screen
      close
      keyboard
      footerOnKeyboard="hide"
      title={fixedPerson ? t('import.addTo', { name: fixedPerson.name }) : t('import.whatsGoingOn')}
      subtitle={mode === 'screenshot' ? t('import.subtitleScreens') : t('import.subtitlePaste')}
      testID="screen-import"
      footer={
        <View style={styles.footer}>
          {task.status === 'error' && task.error ? <ErrorState error={task.error} onRetry={task.retry} onDismiss={task.reset} /> : null}
          <Button testID="import-analyze" label={t('import.analyze')} icon="zap" onPress={analyze} disabled={!canAnalyze} size="lg" full />
          {mode === 'paste' ? <Button testID="import-save-local" label={t('import.justSave')} variant="ghost" onPress={saveLocal} disabled={!canAnalyze} full /> : null}
        </View>
      }
    >
      <Segmented
        accessibilityLabel={t('import.method')}
        value={mode}
        onChange={setMode}
        options={[
          { value: 'screenshot', label: t('import.screenshots') },
          { value: 'paste', label: t('import.pasteText') },
        ]}
      />
      {mode === 'screenshot' ? <ScreenshotPicker images={images} onAdd={addImages} preparing={preparing} dragging={dragging} onRemove={(i) => setImages((prev) => prev.filter((_, idx) => idx !== i))} /> : <PastePanel state={paste} onChange={setPaste} name={targetPerson?.name ?? (newName.trim() || undefined)} person={targetPerson ?? { hue: newHue }} />}
      {/* A screen recording: the fastest way in for a long chat, from any app. Phones only (the web can't read a video). */}
      {mode === 'screenshot' && Platform.OS !== 'web' && images.length === 0 && preparing === 0 ? (
        <View style={styles.video}>
          <Button testID="pick-video" label={t('video.pick')} icon="video" variant="secondary" full onPress={() => void addVideo()} accessibilityHint={t('video.a11yHint')} />
          <Text variant="small" color="textSecondary" align="center">
            {t('video.hint')}
          </Text>
        </View>
      ) : null}
      {mode === 'screenshot' && images.some((i) => i.fromVideo) ? (
        <Text variant="small" color="textSecondary" testID="import-video-frames">
          {t('video.frames')}
        </Text>
      ) : null}
      {!fixedPerson && mode === 'paste' ? <TargetPicker choice={choice} onChoice={setChoice} newName={newName} onNewName={setNewName} /> : null}
      {fixedPerson ? (
        <Section title={t('import.context')}>
          <View style={styles.bleed}>
            <ChipRow scroll={false} style={styles.pad}>
              <Chip label={t('import.contextStage', { stage: targetReading ? STAGE_LABEL[targetReading.stage] : STAGE_LABEL.talking, name: fixedPerson.name })} icon="user" selected />
              <Chip label={t('import.memoriesUsed', { count: fixedPerson.memories.length })} icon="bookmark" selected={fixedPerson.memories.length > 0} />
            </ChipRow>
          </View>
        </Section>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.sm },
  video: { gap: space.sm },
  bleed: { marginHorizontal: -space.xl },
  pad: { paddingHorizontal: space.xl },
});
