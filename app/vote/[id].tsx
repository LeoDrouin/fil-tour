import React, { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { Fil } from '@/fil/Fil';
import { t, type Key } from '@/i18n';
import { haptics } from '@/services/haptics';
import { keyFromLink, readPoll, vote, type PollRead, type PollState } from '@/services/polls';
import { kv } from '@/state/kv';
import { Button } from '@/ui/Button';
import { Loading } from '@/ui/Loading';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { goBack } from '@/utils/nav';
import { PollBars } from '@/features/polls/PollBars';

const MY_VOTES = 'fil.votes';

async function myVote(id: string): Promise<number | null> {
  try {
    const all = JSON.parse((await kv.getItem(MY_VOTES)) ?? '{}') as Record<string, number>;
    return typeof all[id] === 'number' ? all[id] : null;
  } catch {
    return null;
  }
}

async function rememberVote(id: string, choice: number): Promise<void> {
  try {
    const all = JSON.parse((await kv.getItem(MY_VOTES)) ?? '{}') as Record<string, number>;
    all[id] = choice;
    // The newest 50 are enough: polls only last two days.
    const kept = Object.fromEntries(Object.entries(all).slice(-50));
    await kv.setItem(MY_VOTES, JSON.stringify(kept));
  } catch {
    // Not remembered: the vote still counts on the server.
  }
}

/**
 * A friend's poll, opened from their link: pick the reply they should send, then
 * see what the others picked. No account needed; one vote per phone (it can be changed).
 */
export default function Vote(): React.ReactElement {
  const params = useLocalSearchParams<{ id: string; k?: string }>();
  const id = params.id;
  // The key is after the # on the web (never sent to a server), in ?k= in the app's link.
  const key = keyFromLink(params.k) ?? (Platform.OS === 'web' && typeof window !== 'undefined' ? keyFromLink(window.location.hash) : null);
  const [poll, setPoll] = useState<PollRead | 'loading'>('loading');
  const [mine, setMine] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!id || !key) return setPoll('bad_key');
    setPoll('loading');
    const [res, already] = await Promise.all([readPoll(id, key).catch(() => 'network' as const), myVote(id)]);
    setPoll(res);
    setMine(already);
  }, [id, key]);

  useEffect(() => {
    void load();
  }, [load]);

  const pick = async (choice: number) => {
    if (!id || !key || busy !== null) return;
    setBusy(choice);
    const res = await vote(id, key, choice).catch(() => 'network' as const);
    setBusy(null);
    if (typeof res === 'object') {
      haptics.success();
      setPoll(res);
      setMine(choice);
      void rememberVote(id, choice);
    } else if (res === 'closed') {
      if (typeof poll === 'object') setPoll({ ...poll, open: false });
    } else setPoll(res);
  };

  const state = typeof poll === 'object' ? (poll as PollState) : null;
  const showResults = !!state && (mine !== null || !state.open);

  return (
    <Screen back onBack={() => goBack('/')} title={t('vote.title')} subtitle={t('vote.subtitle')} testID="screen-vote">
      {poll === 'loading' ? (
        <Loading />
      ) : !state ? (
        <View style={styles.problem} testID={`vote-${poll}`}>
          <Fil mood="worried" size={90} />
          <Text variant="heading" align="center">
            {t(`vote.problem.${poll}` as Key)}
          </Text>
          {poll === 'network' ? <Button testID="vote-retry" label={t('common.tryAgain')} icon="refresh-cw" onPress={() => void load()} /> : null}
        </View>
      ) : (
        <Animated.View entering={FadeIn} style={styles.gap}>
          {state.content.context ? (
            <View style={styles.context}>
              <Text variant="caption" color="textSecondary">
                {t('vote.received')}
              </Text>
              <Text variant="quote" testID="vote-context">
                {state.content.context}
              </Text>
            </View>
          ) : null}
          {!state.open ? (
            <Text variant="smallStrong" color="warning" testID="vote-closed">
              {t('vote.closed')}
            </Text>
          ) : null}
          {showResults ? (
            <>
              <PollBars options={state.content.options} counts={state.counts} mine={mine} />
              {state.open ? (
                <Button testID="vote-change" label={t('vote.change')} icon="edit-2" variant="ghost" size="sm" onPress={() => setMine(null)} />
              ) : null}
              <Text variant="small" color="textSecondary" align="center" testID="vote-thanks">
                {t('vote.thanks')}
              </Text>
            </>
          ) : (
            <View style={styles.gap}>
              <Text variant="bodyStrong">{t('vote.question')}</Text>
              {state.content.options.map((o, i) => (
                <Pressable key={`${i}-${o.slice(0, 8)}`} testID={`vote-option-${i}`} onPress={() => void pick(i)} accessibilityRole="button" accessibilityLabel={o} style={[styles.option, busy === i && styles.optionBusy]}>
                  <Text variant="body" style={styles.flex}>
                    {o}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
          <View style={styles.brand}>
            <Fil mood="happy" size={48} pose="peek" aura={false} particles={false} />
            <Text variant="caption" color="textTertiary" style={styles.flex}>
              {t('vote.about')}
            </Text>
          </View>
        </Animated.View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: space.lg },
  problem: { alignItems: 'center', gap: space.md, paddingVertical: space.xl },
  context: { gap: space.xs, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  option: { padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong },
  optionBusy: { borderColor: colors.primary, opacity: 0.7 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.lg },
});
