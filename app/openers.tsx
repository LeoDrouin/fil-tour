import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { space } from '@/design/layout';
import { EmptyState, ErrorState } from '@/fil/States';
import { FilHeadsUp } from '@/fil/FilHeadsUp';
import { FilThinking, PHRASES } from '@/fil/FilThinking';
import { ScreenshotPicker } from '@/features/import/ScreenshotPicker';
import { SuggestionDeck } from '@/features/replies/SuggestionDeck';
import { useAITask } from '@/hooks/useAITask';
import type { PickedImage } from '@/services/images';
import { useScreenshotPick } from '@/features/import/useScreenshotPick';
import { styleContext } from '@/state/actions';
import { useHistoryStore } from '@/state/historyStore';
import { useProfileStore } from '@/state/profileStore';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Screen } from '@/ui/Screen';
import { RevealOnShow } from '@/ui/RevealOnShow';
import { Section } from '@/ui/Section';
import { TextField } from '@/ui/TextField';
import { t } from '@/i18n';

const MAX = 4;

export default function Openers(): React.ReactElement {
  const profile = useProfileStore((s) => s.profile);
  const log = useHistoryStore((s) => s.log);
  const [images, setImages] = useState<PickedImage[]>([]);
  const [profileText, setProfileText] = useState('');
  const [context, setContext] = useState('');
  const [seen, setSeen] = useState<string[]>([]);
  const task = useAITask('openers');

  const { add, preparing, dragging } = useScreenshotPick(MAX, images.length, setImages);

  const run = async (again: boolean) => {
    const out = await task.run({
      task: 'openers',
      images: images.map((i) => i.input),
      profileText: profileText.trim(),
      context: context.trim(),
      style: styleContext(profile),
      avoid: again ? seen.slice(-12) : [],
    });
    if (out) {
      setSeen((s) => [...s, ...out.openers.map((o) => o.text)]);
      log({ kind: 'opener', title: t('openers.title'), texts: out.openers.map((o) => o.text) });
    }
  };

  const canRun = preparing === 0 && (images.length > 0 || profileText.trim().length > 10);
  const data = task.data;

  return (
    <Screen back keyboard title={t('openers.title')} subtitle={t('openers.subtitle')} testID="screen-openers">
      <ScreenshotPicker max={MAX} title={t('openers.theirProfile')} hint={t('openers.hint')} images={images} onAdd={add} preparing={preparing} dragging={dragging} onRemove={(i) => setImages((p) => p.filter((_, idx) => idx !== i))} />
      <TextField label={t('openers.paste')} placeholder={t('openers.pastePlaceholder')} value={profileText} onChangeText={setProfileText} multiline minHeight={90} maxLength={4000} />
      <TextField label={t('openers.context')} placeholder={t('openers.contextPlaceholder')} value={context} onChangeText={setContext} maxLength={500} />
      <Button testID="openers-run" label={data ? t('openers.new') : t('openers.find')} icon={data ? 'refresh-cw' : 'zap'} size="lg" full disabled={!canRun} loading={task.status === 'loading'} onPress={() => void run(!!data)} />

      {task.status === 'loading' ? <FilThinking phrases={PHRASES.openers} compact /> : null}
      {task.status === 'error' && task.error ? <ErrorState error={task.error} onRetry={task.retry} /> : null}
      {data && task.status === 'success' ? (
        data.readable ? (
          <RevealOnShow key={data.openers[0]?.text ?? 'openers'}>
          <Animated.View entering={FadeIn} style={styles.results}>
            <FilHeadsUp text={data.issue} />
            {data.hooks.length ? (
              <Section title={t('openers.hooks')}>
                <View style={styles.hooks}>
                  {data.hooks.map((h, i) => (
                    <Badge key={`${i}-${h}`} label={h} tone="accent" />
                  ))}
                </View>
              </Section>
            ) : null}
            <Section title={t('openers.openers')}>
              <SuggestionDeck suggestions={data.openers.map((o) => ({ style: o.style, text: o.text, why: t('openers.builtOn', { hook: o.hook }), label: o.hook }))} logToConversation={false} />
            </Section>
            <Button label={t('openers.addPeople')} variant="secondary" icon="user-plus" onPress={() => router.push('/person/new')} full />
          </Animated.View>
          </RevealOnShow>
        ) : (
          <RevealOnShow key="nothing">
            <EmptyState compact mood="worried" title={t('openers.nothing')} body={data.issue || t('openers.nothingBody')} />
          </RevealOnShow>
        )
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  results: { gap: space.xxl },
  hooks: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
