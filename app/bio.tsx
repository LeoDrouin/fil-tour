import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { APP_LABEL, DATING_APPS, type AppSource } from '@/domain/types';
import { ErrorState } from '@/fil/States';
import { FilBubble } from '@/fil/FilBubble';
import { FilThinking, PHRASES } from '@/fil/FilThinking';
import { PlanGate, useFeatureAllowed } from '@/features/plans/PlanGate';
import { useAITask } from '@/hooks/useAITask';
import { t, type Key } from '@/i18n';
import { BIO_MAX_PROMPTS } from '@/services/ai/schemas';
import { copyText } from '@/services/clipboard';
import { haptics } from '@/services/haptics';
import { styleContext } from '@/state/actions';
import { useHistoryStore } from '@/state/historyStore';
import { useProfileStore } from '@/state/profileStore';
import { toast } from '@/state/toastStore';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Chip, ChipRow } from '@/ui/Chip';
import { IconButton } from '@/ui/IconButton';
import { RevealOnShow } from '@/ui/RevealOnShow';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { goBack } from '@/utils/nav';

/** Profile prompts offered (the kind Hinge and Bumble ask), in the app's language. */
export const BIO_PROMPTS = ['truths', 'pleasures', 'lookingFor', 'goal', 'winMe', 'sunday', 'geekOut', 'convinced', 'getAlong', 'greenFlags', 'skill', 'firstDate'] as const;

function CopyLine({ text, testID }: { text: string; testID?: string }): React.ReactElement {
  return (
    <View style={styles.line} testID={testID}>
      <Text variant="small" style={styles.flex} selectable>
        {text}
      </Text>
      <IconButton icon="copy" label={t('common.copy')} onPress={() => void copyText(text)} />
    </View>
  );
}

/**
 * Bio writer: bios from three angles and answers to the profile prompts picked,
 * written from what the user says about themselves (never invented).
 */
export default function Bio(): React.ReactElement {
  const profile = useProfileStore((s) => s.profile);
  const update = useProfileStore((s) => s.update);
  const log = useHistoryStore((s) => s.log);
  const mine = DATING_APPS.filter((a) => profile.apps.includes(a));
  const apps = mine.length ? mine : (['hinge', 'tinder', 'bumble'] as AppSource[]);
  const [app, setApp] = useState<AppSource | null>(mine.length === 1 ? mine[0]! : null);
  const [aboutMe, setAboutMe] = useState(profile.aboutMe ?? '');
  const [currentBio, setCurrentBio] = useState('');
  const [prompts, setPrompts] = useState<string[]>([]);
  const task = useAITask('bio');
  const allowed = useFeatureAllowed('bio');
  const header = { back: true, onBack: () => goBack('/(tabs)/fil'), keyboard: true, title: t('bio.title'), subtitle: t('bio.subtitle'), testID: 'screen-bio' } as const;

  if (!allowed) {
    return (
      <Screen {...header}>
        <PlanGate task="bio">{null}</PlanGate>
      </Screen>
    );
  }

  const togglePrompt = (p: string) => {
    setPrompts((cur) => {
      if (cur.includes(p)) return cur.filter((x) => x !== p);
      if (cur.length >= BIO_MAX_PROMPTS) {
        toast.info(t('bio.maxPrompts', { count: BIO_MAX_PROMPTS }));
        return cur;
      }
      haptics.selection();
      return [...cur, p];
    });
  };

  const run = async () => {
    // What the user says about themselves also serves the compatibility report: kept.
    if (aboutMe.trim() !== (profile.aboutMe ?? '').trim()) update({ aboutMe: aboutMe.trim().slice(0, 1000) });
    const out = await task.run({ task: 'bio', app: app ? APP_LABEL[app] : '', currentBio: currentBio.trim().slice(0, 2000), aboutMe: aboutMe.trim().slice(0, 1500), prompts, style: styleContext(profile) });
    if (out?.enough) log({ kind: 'bio', title: t('bio.history'), texts: [...out.bios.map((b) => b.text), ...out.prompts.flatMap((p) => p.answers.slice(0, 1))] });
  };

  const out = task.data;
  const canRun = !!(aboutMe.trim() || currentBio.trim());
  return (
    <Screen {...header}>
      <View style={styles.apps}>
        <Text variant="metadata" color="textTertiary">
          {t('photos.app')}
        </Text>
        <View style={styles.bleed}>
          <ChipRow style={styles.pad}>
            <Chip testID="bio-app-any" label={t('photos.anyApp')} selected={app === null} onPress={() => setApp(null)} />
            {apps.map((a) => (
              <Chip key={a} testID={`bio-app-${a}`} label={APP_LABEL[a]} selected={app === a} onPress={() => setApp(a)} />
            ))}
          </ChipRow>
        </View>
      </View>
      <TextField testID="bio-about" label={t('bio.about')} placeholder={t('bio.aboutPlaceholder')} hint={t('bio.aboutHint')} value={aboutMe} onChangeText={setAboutMe} multiline minHeight={100} maxLength={1500} />
      <TextField testID="bio-current" label={t('bio.current')} placeholder={t('bio.currentPlaceholder')} value={currentBio} onChangeText={setCurrentBio} multiline minHeight={70} maxLength={2000} />

      <Section title={t('bio.prompts', { count: prompts.length, max: BIO_MAX_PROMPTS })}>
        <View style={styles.prompts}>
          {BIO_PROMPTS.map((id) => {
            const label = t(`bio.p.${id}` as Key);
            return <Chip key={id} testID={`bio-prompt-${id}`} label={label} selected={prompts.includes(label)} onPress={() => togglePrompt(label)} />;
          })}
        </View>
      </Section>

      <Button testID="bio-run" label={out ? t('bio.again') : t('bio.run')} icon="feather" size="lg" full disabled={!canRun} loading={task.status === 'loading'} onPress={() => void run()} />
      {!canRun ? (
        <Text variant="caption" color="textTertiary">
          {t('bio.needSomething')}
        </Text>
      ) : null}

      {task.status === 'loading' ? <FilThinking phrases={PHRASES.profile} compact /> : null}
      {task.status === 'error' && task.error ? <ErrorState error={task.error} onRetry={task.retry} /> : null}
      {out && task.status === 'success' ? (
        <RevealOnShow key={`${out.missing}${out.bios[0]?.text ?? ''}`}>
          <Animated.View entering={FadeIn} style={styles.results} testID="bio-result">
            {!out.enough ? (
              <FilBubble text={out.missing} />
            ) : (
              <>
                <Section title={t('bio.bios')}>
                  <View style={styles.list}>
                    {out.bios.map((b, i) => (
                      <Card key={`${i}-${b.angle}`} testID={`bio-bio-${i}`}>
                        <View style={styles.cardBody}>
                          <Badge label={b.angle} tone="primary" dot={false} />
                          <Text variant="body" selectable>
                            {b.text}
                          </Text>
                          <Text variant="caption" color="textSecondary">
                            {b.why}
                          </Text>
                          <View style={styles.cardFoot}>
                            <Text variant="caption" color="textTertiary" style={styles.flex}>
                              {t('bio.chars', { count: b.text.length })}
                            </Text>
                            <Button label={t('common.copy')} icon="copy" size="sm" variant="secondary" onPress={() => void copyText(b.text)} />
                          </View>
                        </View>
                      </Card>
                    ))}
                  </View>
                </Section>
                {out.prompts.length ? (
                  <Section title={t('bio.answers')}>
                    <View style={styles.list}>
                      {out.prompts.map((p, i) => (
                        <View key={`${i}-${p.prompt}`} style={styles.prompt} testID={`bio-answers-${i}`}>
                          <Text variant="smallStrong">{p.prompt}</Text>
                          {p.answers.map((a, j) => (
                            <CopyLine key={`${j}-${a.slice(0, 10)}`} text={a} />
                          ))}
                        </View>
                      ))}
                    </View>
                  </Section>
                ) : null}
                {out.tips.length ? <FilBubble text={out.tips.join('\n')} /> : null}
              </>
            )}
          </Animated.View>
        </RevealOnShow>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  apps: { gap: space.sm },
  bleed: { marginHorizontal: -space.xl },
  pad: { paddingHorizontal: space.xl },
  prompts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  results: { gap: space.xl },
  list: { gap: space.md },
  cardBody: { gap: space.sm, alignItems: 'flex-start' },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: space.sm, alignSelf: 'stretch' },
  prompt: { gap: space.xs, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
