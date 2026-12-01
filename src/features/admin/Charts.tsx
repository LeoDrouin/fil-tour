/**
 * The admin space's charts, drawn with react-native-svg: thin columns with
 * rounded tops on one baseline, a split bar for shares, horizontal bars for
 * rankings, and figure tiles. Text always uses text colors; the color is on
 * the marks. Every chart can show its figures as a list.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type ViewStyle } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import type { Trend } from '@/domain/admin';
import { t } from '@/i18n';
import { Card } from '@/ui/Card';
import { Icon } from '@/ui/Icon';
import { Pressable } from '@/ui/Pressable';
import { Text } from '@/ui/Text';
import { dayLabel, fmtNum, fmtPct, fmtShare } from './format';

const CHART_H = 112;
const MAX_BAR = 24;
const GAP = 2;

/** A column with a 4 px rounded top, square on the baseline. */
function columnPath(x: number, w: number, base: number, h: number): string {
  const r = Math.min(4, w / 2, h);
  const top = base - h;
  return `M${x},${base} L${x},${top + r} Q${x},${top} ${x + r},${top} L${x + w - r},${top} Q${x + w},${top} ${x + w},${top + r} L${x + w},${base} Z`;
}

export interface DayValue {
  day: string;
  value: number;
}

/** Index of the slot under x, for `count` equal slots across `width`. */
export function slotAt(x: number, width: number, count: number): number {
  if (count <= 0 || width <= 0) return -1;
  return Math.min(count - 1, Math.max(0, Math.floor((x / width) * count)));
}

/**
 * One value per day as columns. Tap a day to read it; "Show the figures"
 * lists every day (newest first) for exact values and screen readers.
 */
export function DailyColumns({
  title,
  data,
  format = (n) => fmtNum(n),
  color = colors.primary,
  testID,
}: {
  title: string;
  data: readonly DayValue[];
  format?: (n: number) => string;
  color?: string;
  testID?: string;
}): React.ReactElement {
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const total = data.reduce((s, d) => s + d.value, 0);
  const peakIndex = data.reduce((best, d, i) => (d.value > (data[best]?.value ?? -1) ? i : best), 0);
  const peak = data[peakIndex]?.value ?? 0;
  const max = Math.max(1, peak);
  const slot = data.length ? width / data.length : 0;
  const barW = Math.max(1, Math.min(MAX_BAR, slot - GAP));
  const base = CHART_H;
  const pick = data[selected ?? -1];

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const summary = t('admin.chart.a11y', { title, total: format(total), days: data.length, peak: format(peak), day: data[peakIndex] ? dayLabel(data[peakIndex].day) : '—' });

  return (
    <Card testID={testID}>
      <View style={styles.chartHead}>
        <Text variant="subheading" style={styles.flex}>
          {title}
        </Text>
        <Text variant="caption" color="textSecondary">
          {t('admin.chart.total', { value: format(total) })}
        </Text>
      </View>
      <Text variant="caption" color="textTertiary" numberOfLines={1}>
        {pick ? t('admin.chart.dayA11y', { day: dayLabel(pick.day), value: format(pick.value) }) : total > 0 ? t('admin.chart.peak', { value: format(peak) }) + ' · ' + t('admin.chart.tap') : t('admin.chart.empty')}
      </Text>
      <Pressable
        depth="none"
        onPress={(e) => {
          // Browsers give the click's position as offsetX (react-native-web has no locationX for a click).
          const native = e.nativeEvent as typeof e.nativeEvent & { offsetX?: number };
          const i = slotAt(native.locationX ?? native.offsetX ?? -1, width, data.length);
          setSelected((cur) => (i < 0 || cur === i ? null : i));
        }}
        accessibilityRole="image"
        accessibilityLabel={summary}
        testID={testID ? `${testID}-plot` : undefined}
        style={styles.plot}
      >
        <View onLayout={onLayout} style={styles.svgBox} pointerEvents="none">
          {width > 0 ? (
            <Svg width={width} height={CHART_H + 1}>
              <Line x1={0} x2={width} y1={0.5} y2={0.5} stroke={colors.border} strokeWidth={1} />
              <Line x1={0} x2={width} y1={base + 0.5} y2={base + 0.5} stroke={colors.borderStrong} strokeWidth={1} />
              {data.map((d, i) => {
                if (d.value <= 0) return null;
                const h = Math.max(2, (d.value / max) * (CHART_H - 6));
                const x = i * slot + (slot - barW) / 2;
                const dim = selected !== null && selected !== i;
                return <Path key={d.day} d={columnPath(x, barW, base, h)} fill={color} opacity={dim ? 0.35 : 1} />;
              })}
            </Svg>
          ) : null}
        </View>
      </Pressable>
      <View style={styles.axis}>
        <Text variant="caption" color="textTertiary">
          {data[0] ? dayLabel(data[0].day) : ''}
        </Text>
        <Text variant="caption" color="textTertiary">
          {data.length ? dayLabel(data[data.length - 1]!.day) : ''}
        </Text>
      </View>
      <Pressable
        depth="none"
        onPress={() => setTable((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={table ? t('admin.chart.hideTable') : t('admin.chart.showTable')}
        accessibilityState={{ expanded: table }}
        style={styles.tableToggle} hitSlop={8} testID={testID ? `${testID}-table` : undefined}>
        <Icon name={table ? 'chevron-up' : 'list'} size={14} color="textSecondary" />
        <Text variant="label" color="textSecondary">
          {table ? t('admin.chart.hideTable') : t('admin.chart.showTable')}
        </Text>
      </Pressable>
      {table ? (
        <View style={styles.table}>
          {[...data].reverse().map((d) => (
            <View key={d.day} style={styles.tableRow}>
              <Text variant="small" color="textSecondary">
                {dayLabel(d.day)}
              </Text>
              <Text variant="smallStrong" style={styles.num}>
                {format(d.value)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

function segStyle(part: { value: number; color: string }): ViewStyle {
  const { value: size, color } = part;
  return { flex: size, backgroundColor: color };
}

function fillStyle(row: { value: number }, max: number, color: string): ViewStyle {
  const { value: size } = row;
  return { width: `${Math.max(size > 0 ? 2 : 0, (size / max) * 100)}%`, backgroundColor: color };
}

export interface SharePart {
  key: string;
  label: string;
  value: number;
  color: string;
  /** Shown at the end of the legend row (e.g. revenue). */
  extra?: string;
}

/** One whole split into parts: a thin bar with 2 px gaps, and a legend with counts and shares. */
export function ShareBar({ parts, testID }: { parts: readonly SharePart[]; testID?: string }): React.ReactElement {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const shown = parts.filter((p) => p.value > 0);
  return (
    <View style={styles.share} testID={testID}>
      <View style={styles.shareBar}>
        {total === 0 ? <View style={[styles.shareSeg, styles.shareEmpty]} /> : null}
        {shown.map((p, i) => (
          <View
            key={p.key}
            style={[
              styles.shareSeg,
              // A size computed here, not read in the style: Reanimated's Babel plugin takes `x.value` in a style for a shared value.
              segStyle(p),
              i === 0 && styles.segFirst,
              i === shown.length - 1 && styles.segLast,
              i > 0 && { marginLeft: GAP },
            ]}
          />
        ))}
      </View>
      <View style={styles.legend}>
        {parts.map((p) => {
          const pct = total ? Math.round((p.value / total) * 100) : 0;
          return (
            <View key={p.key} style={styles.legendRow} accessible accessibilityLabel={`${p.label}: ${fmtNum(p.value)}, ${fmtShare(pct)}${p.extra ? `, ${p.extra}` : ''}`}>
              <View style={[styles.dot, { backgroundColor: p.color }]} />
              <Text variant="small" style={styles.flex} numberOfLines={1}>
                {p.label}
              </Text>
              <Text variant="smallStrong" style={styles.num}>
                {fmtNum(p.value)}
              </Text>
              <Text variant="caption" color="textTertiary" style={styles.pct}>
                {fmtShare(pct)}
              </Text>
              {p.extra !== undefined ? (
                <Text variant="caption" color="textSecondary" style={styles.extra} numberOfLines={1}>
                  {p.extra}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

export interface BarRow {
  key: string;
  label: string;
  value: number;
  /** The value as shown at the end of the row. */
  valueText: string;
  sub?: string;
  onPress?: () => void;
}

/** A ranking: one thin bar per row, the value at the end, an optional detail line under. */
export function BarList({ rows, color = colors.primary, testID }: { rows: readonly BarRow[]; color?: string; testID?: string }): React.ReactElement {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <View style={styles.bars} testID={testID}>
      {rows.map((r) => {
        const body = (
          <>
            <View style={styles.barHead}>
              <Text variant="smallStrong" style={styles.flex} numberOfLines={1}>
                {r.label}
              </Text>
              <Text variant="smallStrong" style={styles.num}>
                {r.valueText}
              </Text>
            </View>
            <View style={styles.barTrack}>
              <View style={[styles.barFill, fillStyle(r, max, color)]} />
            </View>
            {r.sub ? (
              <Text variant="caption" color="textTertiary" numberOfLines={2}>
                {r.sub}
              </Text>
            ) : null}
          </>
        );
        return r.onPress ? (
          <Pressable key={r.key} depth="subtle" onPress={r.onPress} accessibilityRole="button" accessibilityLabel={`${r.label}, ${r.valueText}${r.sub ? `, ${r.sub}` : ''}`} style={styles.barRow}>
            {body}
          </Pressable>
        ) : (
          <View key={r.key} style={styles.barRow} accessible accessibilityLabel={`${r.label}, ${r.valueText}${r.sub ? `, ${r.sub}` : ''}`}>
            {body}
          </View>
        );
      })}
    </View>
  );
}

/** A headline figure: label, value, and how it moved against the period before. */
export function StatTile({
  label,
  value,
  hint,
  change,
  goodWhenUp = true,
  live = false,
  testID,
}: {
  label: string;
  value: string;
  hint?: string;
  change?: { pct: number | null; trend: Trend } | null;
  goodWhenUp?: boolean;
  live?: boolean;
  testID?: string;
}): React.ReactElement {
  const good = change ? (change.trend === 'flat' ? null : (change.trend === 'up') === goodWhenUp) : null;
  const tint = good === null ? colors.textSecondary : good ? colors.positive : colors.negative;
  const changeText = change ? (change.pct === null ? (change.trend === 'up' ? t('admin.new') : t('admin.noCompare')) : fmtPct(change.pct)) : null;
  return (
    <View style={styles.tile} testID={testID} accessible accessibilityLabel={[label, value, changeText, hint].filter(Boolean).join(', ')}>
      <View style={styles.tileHead}>
        {live ? <View style={styles.liveDot} /> : null}
        <Text variant="caption" color="textSecondary" numberOfLines={2} style={styles.flex}>
          {label}
        </Text>
      </View>
      <Text variant="number" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
        {value}
      </Text>
      {changeText ? (
        <View style={styles.change}>
          {change && change.trend !== 'flat' ? <Icon name={change.trend === 'up' ? 'arrow-up-right' : 'arrow-down-right'} size={13} tint={tint} /> : null}
          <Text variant="caption" tint={tint} numberOfLines={1}>
            {changeText}
          </Text>
        </View>
      ) : null}
      {hint ? (
        <Text variant="caption" color="textTertiary" numberOfLines={2}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

/** Two tiles per row, whatever their number. */
export function TileGrid({ children }: { children: React.ReactNode }): React.ReactElement {
  const items = useMemo(() => React.Children.toArray(children), [children]);
  const rows: React.ReactNode[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return (
    <View style={styles.grid}>
      {rows.map((row, i) => (
        <View key={i} style={styles.gridRow}>
          {row.map((item, j) => (
            <View key={j} style={styles.flex}>
              {item}
            </View>
          ))}
          {row.length === 1 ? <View style={styles.flex} /> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  num: { fontVariant: ['tabular-nums'] },
  chartHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  plot: { marginTop: space.md },
  svgBox: { height: CHART_H + 1, width: '100%' },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.xs },
  tableToggle: { flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start', marginTop: space.md, minHeight: 32 },
  table: { marginTop: space.xs, gap: 2 },
  tableRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  share: { gap: space.md },
  shareBar: { flexDirection: 'row', height: 12 },
  shareSeg: { height: 12, borderRadius: 2 },
  shareEmpty: { flex: 1, backgroundColor: colors.surfaceHigh, borderRadius: 4 },
  segFirst: { borderTopLeftRadius: 4, borderBottomLeftRadius: 4 },
  segLast: { borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  legend: { gap: space.sm },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 24 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  pct: { minWidth: 36, textAlign: 'right', fontVariant: ['tabular-nums'] },
  extra: { minWidth: 64, textAlign: 'right' },
  bars: { gap: space.md },
  barRow: { gap: 6, borderRadius: radius.sm },
  barHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  barTrack: { height: 8, borderRadius: 4, backgroundColor: colors.surfaceHigh, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  grid: { gap: space.sm },
  gridRow: { flexDirection: 'row', gap: space.sm },
  tile: { flex: 1, gap: 4, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, minHeight: 112 },
  tileHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.positive },
  change: { flexDirection: 'row', alignItems: 'center', gap: 3 },
});
