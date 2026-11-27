import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { wordCount } from '@/domain/text';
import { ErrorState } from '@/fil/States';
import { FilThinking, PHRASES } from '@/fil/FilThinking';
import { useAITask } from '@/hooks/useAITask';
import { useReadings } from '@/hooks/useReadings';
import { copyText } from '@/services/clipboard';
import { TRANSFORMS, type TransformId } from '@/services/ai/schemas';
import { personContext, styleContext, transcriptOf } from '@/state/actions';
import { useHistoryStore } from '@/state/historyStore';
import { useProfileStore } from '@/state/profileStore';
import { Button } from '@/ui/Button';
import { Chip, ChipRow } from '@/ui/Chip';
import { Pressable } from '@/ui/Pressable';
import { Section } from '@/ui/Section';
import { Segmented } from '@/ui/Segmented';
import { RevealOnShow } from '@/ui/RevealOnShow';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { t } from '@/i18n';

/**
 * "Improve my message": the user's own draft, rewritten a few ways. Lives as
 * the second mode of the Write screen. With `fixedPersonId`, the person is
 * set by the screen and the picker is hidden.
 */
export function DraftImprover({ fixedPersonId }: { fixedPersonId?: string }): React.ReactElement {
  const { readings } = useReadings();
  const profile = useProfileStore((s) => s.profile);
  const recordTransform = useProfileStore((s) => s.recordTransform);
  const log = useHistoryStore((s) => s.log);
  const [draft, setDraft] = useState('');
  const [original, setOriginal] = useState('');
  const [picked, setPicked] = useState<TransformId[]>(['confident', 'playful', 'shorter']);
  const [personId, setPersonId] = useState<string | null>(fixedPersonId ?? null);
  const [view, setView] = useState<'versions' | 'compare'>('versions');
  const task = useAITask('transform');
  const reading = readings.find((r) => r.person.id === personId) ?? null;
  const active = readings.filter((r) => !r.person.archived);

  const toggle = (id: TransformId) => setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id].slice(-4)));

  const run = async () => {
    const text = draft.trim();
    if (!text || picked.length === 0) return;
    setOriginal(text);
    picked.forEach(recordTransform);
    const out = await task.run({
      task: 'transform',
      text,
      transforms: picked,
      transcript: reading ? transcriptOf(reading.person, 20) : [],
      person: reading ? personContext(reading.person, reading.stage) : null,
      style: styleContext(profile),
    });
    if (out) log({ kind: 'lab', title: t('lab.logTitle', { transforms: picked.map((p) => t(`transform.${p}`)).join(', ') }), personId: personId ?? undefined, texts: out.versions.map((v) => v.text) });
  };

  const origWords = wordCount(original);

  return (
    <View style={styles.root} testID="screen-lab">
      <TextField
        testID="lab-input"
        label={t('lab.draft')}
        placeholder={t('lab.draftPlaceholder')}
        value={draft}
        onChangeText={setDraft}
        multiline
        minHeight={110}
        maxLength={2000}
      />
      {active.length && !fixedPersonId ? (
        <View style={styles.group}>
          <Text variant="label" color="textSecondary">
            {t('lab.writingTo')}
          </Text>
          <View style={styles.bleed}>
            <ChipRow style={styles.pad}>
              <Chip label={t('lab.anyone')} selected={personId === null} onPress={() => setPersonId(null)} />
              {active.map((r) => (
                <Chip key={r.person.id} label={r.person.name} selected={personId === r.person.id} onPress={() => setPersonId(r.person.id)} />
              ))}
            </ChipRow>
          </View>
        </View>
      ) : null}
      <View style={styles.group}>
        <Text variant="label" color="textSecondary">
          {t('lab.makeIt')}
        </Text>
        <ChipRow scroll={false}>
          {TRANSFORMS.map((id) => (
            <Chip key={id} label={t(`transform.${id}`)} selected={picked.includes(id)} onPress={() => toggle(id)} />
          ))}
        </ChipRow>
      </View>
      <Button testID="lab-run" label={t('lab.transform')} icon="zap" size="lg" full onPress={run} disabled={!draft.trim() || picked.length === 0} loading={task.status === 'loading'} />

      {task.status === 'loading' ? <FilThinking phrases={PHRASES.transform} compact /> : null}
      {task.status === 'error' && task.error ? <ErrorState error={task.error} onRetry={task.retry} /> : null}
      {task.data && task.status === 'success' ? (
        <RevealOnShow key={task.data.versions[0]?.text ?? 'versions'}>
        <Section title={t('lab.versions')}>
          <Segmented
            accessibilityLabel={t('lab.display')}
            value={view}
            onChange={setView}
            options={[
              { value: 'versions', label: t('lab.versions') },
              { value: 'compare', label: t('lab.compare') },
            ]}
          />
          {task.data.versions.map((v, i) => {
            const delta = wordCount(v.text) - origWords;
            return (
              <Animated.View key={`${v.transform}-${i}`} entering={FadeInDown.delay(i * 60)}>
                <View style={styles.version} testID={`lab-version-${i}`}>
                  <View style={styles.versionHead}>
                    <Text variant="metadata" color="primary">
                      {t(`transform.${v.transform}`)}
                    </Text>
                    <Text variant="caption" color="textTertiary">
                      {delta === 0 ? t('lab.sameLength') : t('lab.words', { sign: delta > 0 ? '+' : '−', count: Math.abs(delta) })}
                    </Text>
                  </View>
                  {view === 'compare' ? (
                    <Text variant="small" color="textTertiary" style={styles.original}>
                      {original}
                    </Text>
                  ) : null}
                  <Pressable depth="subtle" onPress={() => void copyText(v.text)} accessibilityLabel={`${t(`transform.${v.transform}`)}: ${v.text}`} accessibilityHint={t('lab.copyHint')}>
                    <Text variant="body">{v.text}</Text>
                  </Pressable>
                  <Text variant="caption" color="textSecondary">
                    {v.note}
                  </Text>
                  <View style={styles.versionActions}>
                    <Button label={t('lab.useDraft')} variant="ghost" size="sm" onPress={() => setDraft(v.text)} />
                    <Button label={t('common.copy')} icon="copy" size="sm" onPress={() => void copyText(v.text)} />
                  </View>
                </View>
              </Animated.View>
            );
          })}
        </Section>
        </RevealOnShow>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.xxl },
  group: { gap: space.sm },
  bleed: { marginHorizontal: -space.xl },
  pad: { paddingHorizontal: space.xl },
  version: { padding: space.lg, gap: space.sm, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  versionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  original: { textDecorationLine: 'line-through', paddingBottom: space.xs },
  versionActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm, marginTop: space.xs },
});
