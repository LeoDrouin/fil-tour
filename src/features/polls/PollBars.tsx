import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors } from '@/design/colors';
import { space } from '@/design/layout';
import { t, tn } from '@/i18n';
import { Bar } from '@/ui/Meter';
import { Text } from '@/ui/Text';

/** Votes per option, as bars; the leader in color. */
export function PollBars({ options, counts, mine }: { options: string[]; counts: number[]; mine?: number | null }): React.ReactElement {
  const total = counts.reduce((a, b) => a + b, 0);
  const top = Math.max(0, ...counts);
  return (
    <View style={styles.bars}>
      {options.map((o, i) => {
        const n = counts[i] ?? 0;
        const lead = total > 0 && n === top;
        return (
          <View key={`${i}-${o.slice(0, 8)}`} style={styles.barRow} testID={`poll-result-${i}`}>
            <View style={styles.barHead}>
              <Text variant="small" style={styles.flex} numberOfLines={3}>
                {o}
              </Text>
              <Text variant="smallStrong" color={lead ? 'primary' : 'textSecondary'}>
                {total ? `${Math.round((n / total) * 100)}%` : '0%'}
              </Text>
            </View>
            <Bar value={total ? (n / total) * 100 : 0} color={lead ? colors.primary : colors.surfaceHigh} height={6} />
            {mine === i ? (
              <Text variant="caption" color="primary">
                {t('vote.yourVote')}
              </Text>
            ) : null}
          </View>
        );
      })}
      <Text variant="caption" color="textTertiary">
        {tn('poll.vote', 'poll.votes', total)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bars: { gap: space.md },
  barRow: { gap: 6 },
  barHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
});
