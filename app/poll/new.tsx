import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { EmptyState } from '@/fil/States';
import { getLanguage, t } from '@/i18n';
import { haptics } from '@/services/haptics';
import { createPoll, hideName, pollLink, POLL_HOURS, POLL_MAX_OPTIONS, POLL_MIN_OPTIONS } from '@/services/polls';
import { shareText } from '@/services/share';
import { supabase, useSession } from '@/services/supabase';
import { usePeopleStore } from '@/state/peopleStore';
import { usePollsStore } from '@/state/pollsStore';
import { toast } from '@/state/toastStore';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { goBack } from '@/utils/nav';

/**
 * "Ask your friends": pick the replies to vote on, check what friends will see
 * (the person's name is swapped out), then share a link.
 */
export default function NewPoll(): React.ReactElement {
  const session = useSession();
  const [draft] = useState(() => usePollsStore.getState().draft);
  const person = usePeopleStore((s) => s.people.find((p) => p.id === draft?.personId));
  const stand = t('poll.them');
  const [context, setContext] = useState(() => hideName(draft?.context ?? '', person?.name, stand));
  const options = useMemo(() => (draft?.options ?? []).map((o) => hideName(o, person?.name, stand)), [draft, person, stand]);
  const [picked, setPicked] = useState<boolean[]>(() => options.map((_, i) => i < POLL_MAX_OPTIONS));
  const [busy, setBusy] = useState(false);
  const chosen = options.filter((_, i) => picked[i]);

  if (!draft || options.length < POLL_MIN_OPTIONS) {
    return (
      <Screen back onBack={() => goBack('/(tabs)/fil')} title={t('poll.title')} testID="screen-poll-new">
        <EmptyState mood="curious" title={t('poll.noDraft')} body={t('poll.noDraftBody')} action={{ label: t('poll.mine'), onPress: () => router.replace('/polls') }} />
      </Screen>
    );
  }

  const toggle = (i: number) => {
    const next = [...picked];
    next[i] = !next[i];
    if (next.filter(Boolean).length > POLL_MAX_OPTIONS) return toast.info(t('poll.max', { count: POLL_MAX_OPTIONS }));
    setPicked(next);
    haptics.selection();
  };

  const create = async () => {
    if (chosen.length < POLL_MIN_OPTIONS) return toast.error(t('poll.min', { count: POLL_MIN_OPTIONS }));
    setBusy(true);
    const res = await createPoll({ v: 1, context: context.trim().slice(0, 1000), options: chosen.map((o) => o.slice(0, 1000)), lang: getLanguage() });
    setBusy(false);
    if (!res.ok) {
      if (res.reason === 'signed_out') return toast.error(t('poll.signedOut'));
      return toast.error(t(res.reason === 'too_many' ? 'poll.tooMany' : 'poll.network'));
    }
    usePollsStore.getState().add({ id: res.id, key: res.key, createdAt: new Date().toISOString(), context: context.trim(), options: chosen, personId: draft.personId, counts: chosen.map(() => 0) });
    usePollsStore.getState().setDraft(null);
    haptics.success();
    await shareText(t('poll.shareMessage', { link: pollLink(res.id, res.key) }), { ask: false });
    router.replace('/polls');
  };

  return (
    <Screen back onBack={() => goBack('/(tabs)/fil')} keyboard title={t('poll.title')} subtitle={t('poll.subtitle', { hours: POLL_HOURS })} testID="screen-poll-new">
      {supabase && session === null ? (
        <View style={styles.notice}>
          <Icon name="user" size={16} color="warning" />
          <Text variant="small" style={styles.flex}>
            {t('poll.signedOut')}
          </Text>
          <Button label={t('account.signIn')} size="sm" onPress={() => router.push('/account')} />
        </View>
      ) : null}

      <TextField testID="poll-context" label={t('poll.context')} placeholder={t('poll.contextPlaceholder')} value={context} onChangeText={setContext} multiline minHeight={70} maxLength={1000} hint={t('poll.contextHint')} />

      <Section title={t('poll.options', { count: chosen.length })}>
        <View style={styles.gap}>
          {options.map((o, i) => (
            <Pressable key={`${i}-${o.slice(0, 10)}`} testID={`poll-option-${i}`} onPress={() => toggle(i)} accessibilityRole="checkbox" accessibilityState={{ checked: !!picked[i] }} accessibilityLabel={o} style={[styles.option, picked[i] && styles.optionOn]}>
              <Icon name={picked[i] ? 'check-square' : 'square'} size={18} tint={picked[i] ? colors.primary : colors.textTertiary} />
              <Text variant="small" style={styles.flex}>
                {o}
              </Text>
            </Pressable>
          ))}
        </View>
      </Section>

      <View style={styles.privacy}>
        <Icon name="lock" size={14} color="textTertiary" />
        <Text variant="caption" color="textTertiary" style={styles.flex}>
          {t('poll.privacy')}
        </Text>
      </View>
      <Button testID="poll-create" label={t('poll.create')} icon="share-2" size="lg" full loading={busy} disabled={chosen.length < POLL_MIN_OPTIONS || (!!supabase && !session)} onPress={() => void create()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: space.sm },
  option: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  optionOn: { borderColor: colors.primary },
  privacy: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: colors.warningSoft },
});
