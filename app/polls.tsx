import React, { useCallback, useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { EmptyState } from '@/fil/States';
import { t } from '@/i18n';
import { copyText } from '@/services/clipboard';
import { deletePoll, pollLink, POLL_HOURS, readPoll } from '@/services/polls';
import { shareText } from '@/services/share';
import { usePollsStore, type MyPoll } from '@/state/pollsStore';
import { toast } from '@/state/toastStore';
import { PollBars } from '@/features/polls/PollBars';
import { Badge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { confirm } from '@/ui/Confirm';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { relativeTime } from '@/utils/time';
import { goBack } from '@/utils/nav';

const HOUR = 3600_000;

function PollCard({ poll }: { poll: MyPoll }): React.ReactElement {
  const counts = poll.counts ?? poll.options.map(() => 0);
  const total = counts.reduce((a, b) => a + b, 0);
  const open = Date.now() - Date.parse(poll.createdAt) < POLL_HOURS * HOUR;
  const leader = total ? counts.indexOf(Math.max(...counts)) : -1;

  const remove = async () => {
    const ok = await confirm({ title: t('poll.deleteTitle'), message: t('poll.deleteBody'), confirmLabel: t('common.delete'), destructive: true });
    if (!ok) return;
    await deletePoll(poll.id).catch(() => false);
    usePollsStore.getState().remove(poll.id);
  };

  return (
    <View style={styles.card} testID={`poll-${poll.id}`}>
      <View style={styles.cardHead}>
        <Text variant="caption" color="textTertiary" style={styles.flex}>
          {relativeTime(poll.createdAt)}
        </Text>
        <Badge label={open ? t('poll.open') : t('poll.closed')} tone={open ? 'positive' : 'muted'} dot={open} />
      </View>
      {poll.context ? (
        <Text variant="quote" style={styles.context} numberOfLines={3}>
          {poll.context}
        </Text>
      ) : null}
      <PollBars options={poll.options} counts={counts} />
      <View style={styles.actions}>
        {leader >= 0 ? <Button testID="poll-copy-winner" label={t('poll.copyWinner')} icon="copy" size="sm" onPress={() => void copyText(poll.options[leader] ?? '')} /> : null}
        {open ? <Button testID="poll-reshare" label={t('poll.reshare')} icon="share-2" size="sm" variant="secondary" onPress={() => void shareText(t('poll.shareMessage', { link: pollLink(poll.id, poll.key) }), { ask: false })} /> : null}
        <Button testID="poll-delete" label={t('common.delete')} icon="trash-2" size="sm" variant="ghost" onPress={() => void remove()} />
      </View>
    </View>
  );
}

/** The polls this phone sent, with the votes so far (read again on every visit). */
export default function Polls(): React.ReactElement {
  const polls = usePollsStore((s) => s.polls);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    const list = usePollsStore.getState().polls;
    let failed = false;
    await Promise.all(
      list.map(async (p) => {
        const res = await readPoll(p.id, p.key).catch(() => 'network' as const);
        if (typeof res === 'object') usePollsStore.getState().setCounts(p.id, res.counts);
        else if (res === 'not_found') usePollsStore.getState().remove(p.id);
        else failed = true;
      }),
    );
    if (failed) toast.error(t('poll.refreshFailed'));
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  return (
    <Screen
      back
      onBack={() => goBack('/(tabs)/fil')}
      title={t('poll.mine')}
      subtitle={t('poll.mineSubtitle')}
      testID="screen-polls"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.primary}
          onRefresh={() => {
            setRefreshing(true);
            void refresh().finally(() => setRefreshing(false));
          }}
        />
      }
    >
      {polls.length === 0 ? (
        <EmptyState compact mood="curious" title={t('poll.none')} body={t('poll.noneBody')} />
      ) : (
        polls.map((p) => <PollCard key={p.id} poll={p} />)
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  context: { fontSize: 18, lineHeight: 24 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
