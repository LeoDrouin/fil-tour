import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { colors } from '@/design/colors';
import { space } from '@/design/layout';
import {
  ADMIN_PERIODS,
  change,
  monthlyRevenueEUR,
  paidCount,
  planCounts,
  planMonthlyEUR,
  share,
  sumTokens,
  tokenCostUSD,
  type AdminOverview,
  type AdminPeriod,
} from '@/domain/admin';
import { PLAN_INFO } from '@/domain/plans';
import { APP_LABEL, type AppSource } from '@/domain/types';
import { AdminError, AdminSkeleton, accountName } from '@/features/admin/AdminParts';
import { BarList, DailyColumns, ShareBar, StatTile, TileGrid, type SharePart } from '@/features/admin/Charts';
import { fmtCompact, fmtEUR, fmtMinutes, fmtNum, fmtShare, fmtUSD, taskName } from '@/features/admin/format';
import { useAdminLoad } from '@/features/admin/useAdminLoad';
import { PLAN_STYLE } from '@/features/plans/PlanBadge';
import { t, tn, type Key } from '@/i18n';
import { fetchOverview } from '@/services/admin';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { IconButton } from '@/ui/IconButton';
import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Segmented } from '@/ui/Segmented';
import { Text } from '@/ui/Text';
import { clock } from '@/utils/time';

/** Refreshed every 30 s while in view: "online now" must stay true. */
const REFRESH_MS = 30_000;

const PLATFORM_COLORS: Record<string, string> = { ios: colors.primary, android: colors.positive, web: colors.secondary, unknown: colors.muted };
const LANG_COLORS: Record<string, string> = { fr: colors.primary, en: colors.secondary, unknown: colors.muted };

function label(key: string, fallback: string): string {
  const v = t(key as Key) as string | undefined;
  return v || fallback;
}

/** A record of counts as share parts, biggest first, with "unknown" last. */
function partsOf(counts: Record<string, number>, name: (k: string) => string, color: (k: string, i: number) => string): SharePart[] {
  return Object.entries(counts)
    .sort(([a, x], [b, y]) => (a === 'unknown' ? 1 : b === 'unknown' ? -1 : y - x))
    .map(([k, v], i) => ({ key: k, label: name(k), value: v, color: color(k, i) }));
}

export default function AdminDashboard(): React.ReactElement {
  const [days, setDays] = useState<AdminPeriod>(30);
  const load = useCallback(() => fetchOverview(days), [days]);
  const { data, error, loading, refreshing, updatedAt, reload } = useAdminLoad<AdminOverview>(load, REFRESH_MS);

  return (
    <Screen wide
      back
      title={t('admin.title')}
      subtitle={t('admin.subtitle')}
      testID="screen-admin"
      actions={<IconButton icon="refresh-cw" label={t('admin.refresh')} onPress={() => void reload()} testID="admin-refresh" />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void reload({ pull: true })} tintColor={colors.primary} />}
    >
      <View style={styles.periodRow}>
        <View style={styles.flex}>
          <Segmented
            accessibilityLabel={t('admin.period')}
            testID="admin-period"
            value={String(days) as `${AdminPeriod}`}
            onChange={(v) => setDays(Number(v) as AdminPeriod)}
            options={ADMIN_PERIODS.map((d) => ({ value: String(d) as `${AdminPeriod}`, label: t(`admin.period.${d}` as Key) }))}
          />
        </View>
      </View>
      <View style={styles.updated}>
        {loading ? <ActivityIndicator size="small" color={colors.textTertiary} /> : null}
        <Text variant="caption" color="textTertiary">
          {updatedAt ? t('admin.updated', { time: clock(updatedAt.toISOString()) }) : ' '}
        </Text>
      </View>

      {data ? <Dashboard data={data} /> : error ? <AdminError reason={error} onRetry={() => void reload()} /> : <AdminSkeleton testID="admin-loading" />}
    </Screen>
  );
}

function Dashboard({ data }: { data: AdminOverview }): React.ReactElement {
  const d = data.days;
  const tot = data.totals;
  const plans = planCounts(data.plans);
  const revenue = monthlyRevenueEUR(data.plans);
  const paying = paidCount(data.plans);
  const tokens = sumTokens(data.tasks);
  const cost = tokenCostUSD(tokens);
  const costPrev = tokenCostUSD(data.tokensPrev);
  const series = data.series;
  const avgMinutes = tot.activePeriod > 0 ? tot.minutesPeriod / tot.activePeriod : 0;

  const planParts: SharePart[] = plans.map(({ plan, count }) => ({
    key: plan,
    label: t(`plan.${plan}`),
    value: count,
    color: PLAN_STYLE[plan].fg,
    extra: PLAN_INFO[plan].weeklyEUR ? t('admin.plans.perMonth', { amount: fmtEUR(count * planMonthlyEUR(plan)) }) : undefined,
  }));

  const taskRows = useMemo(
    () =>
      data.tasks.map((task) => {
        const c = tokenCostUSD(task);
        const failedPct = share(task.failures, task.calls);
        return {
          key: task.task,
          label: taskName(task.task),
          value: task.calls,
          valueText: fmtNum(task.calls),
          sub: [fmtUSD(c), t('admin.ai.perRequest', { cost: fmtUSD(task.calls ? c / task.calls : 0) }), failedPct ? t('admin.ai.failed', { pct: failedPct }) : null].filter(Boolean).join(' · '),
        };
      }),
    [data.tasks],
  );

  const appParts = partsOf(
    data.apps,
    (k) => (k in APP_LABEL ? APP_LABEL[k as AppSource] : k),
    () => colors.primary,
  );

  return (
    <View style={styles.body}>
      <TileGrid>
        <StatTile testID="kpi-users" label={t('admin.kpi.users')} value={fmtCompact(tot.users)} hint={t('admin.kpi.usersHint', { count: fmtNum(tot.newPeriod), days: d })} />
        <StatTile testID="kpi-online" live={tot.online > 0} label={t('admin.kpi.online')} value={fmtNum(tot.online)} hint={t('admin.kpi.onlineHint')} />
        <StatTile testID="kpi-active-today" label={t('admin.kpi.activeToday')} value={fmtNum(tot.activeToday)} hint={tot.users ? fmtShare(share(tot.activeToday, tot.users)) : undefined} />
        <StatTile testID="kpi-active" label={t('admin.kpi.active', { days: d })} value={fmtNum(tot.activePeriod)} change={change(tot.activePeriod, tot.activePrev)} hint={t('admin.vsPrev', { days: d })} />
        <StatTile testID="kpi-signups" label={t('admin.kpi.signups', { days: d })} value={fmtNum(tot.newPeriod)} change={change(tot.newPeriod, tot.newPrev)} hint={t('admin.vsPrev', { days: d })} />
        <StatTile testID="kpi-revenue" label={t('admin.kpi.revenue')} value={fmtEUR(revenue)} hint={tn('admin.kpi.payingOne', 'admin.kpi.paying', paying, { count: fmtNum(paying) })} />
        <StatTile
          testID="kpi-ai-cost"
          label={t('admin.kpi.aiCost', { days: d })}
          value={fmtUSD(cost)}
          change={change(cost, costPrev)}
          goodWhenUp={false}
          hint={t('admin.kpi.aiCostHint', { count: fmtNum(tot.aiPeriod) })}
        />
        <StatTile testID="kpi-time" label={t('admin.kpi.time', { days: d })} value={fmtMinutes(tot.minutesPeriod)} change={change(tot.minutesPeriod, tot.minutesPrev)} hint={t('admin.vsPrev', { days: d })} />
      </TileGrid>
      <Text variant="caption" color="textTertiary">
        {t('admin.estimate')}
      </Text>

      <Button label={t('admin.users.all', { count: fmtNum(tot.users) })} icon="users" iconRight="arrow-right" full onPress={() => router.push('/admin/users')} testID="admin-all-users" />

      <Section title={t('admin.plans.title')}>
        <Card>
          <ShareBar parts={planParts} testID="admin-plans" />
          {tot.banned > 0 ? (
            <Text variant="caption" color="textTertiary" style={styles.note}>
              {tn('admin.plans.bannedOne', 'admin.plans.banned', tot.banned, { count: fmtNum(tot.banned) })}
            </Text>
          ) : null}
        </Card>
      </Section>

      <DailyColumns testID="chart-active" title={t('admin.chart.active')} data={series.map((s) => ({ day: s.day, value: s.active }))} />
      <DailyColumns testID="chart-signups" title={t('admin.chart.signups')} data={series.map((s) => ({ day: s.day, value: s.signups }))} />
      <DailyColumns testID="chart-ai" title={t('admin.chart.ai')} data={series.map((s) => ({ day: s.day, value: s.ai }))} />
      <DailyColumns testID="chart-minutes" title={t('admin.chart.minutes')} data={series.map((s) => ({ day: s.day, value: s.minutes }))} format={fmtMinutes} />

      <Section title={t('admin.ai.title')}>
        <Card>
          {taskRows.length ? (
            <View style={styles.gap}>
              <BarList rows={taskRows} testID="admin-tasks" />
              <Text variant="caption" color="textSecondary">
                {t('admin.ai.total', { cost: fmtUSD(cost) })} · {t('admin.ai.prev', { cost: fmtUSD(costPrev), days: d })}
              </Text>
            </View>
          ) : (
            <Text variant="small" color="textSecondary">
              {t('admin.ai.empty')}
            </Text>
          )}
        </Card>
      </Section>

      <Section title={t('admin.top.title', { days: d })}>
        <Card>
          {data.top.length ? (
            <BarList
              testID="admin-top"
              rows={data.top.map((u) => ({
                key: u.id,
                label: accountName(u),
                value: u.calls,
                valueText: t(`plan.${u.plan}`),
                sub: t('admin.top.line', { calls: fmtNum(u.calls), minutes: fmtMinutes(u.minutes) }),
                onPress: () => router.push({ pathname: '/admin/user/[id]', params: { id: u.id } }),
              }))}
            />
          ) : (
            <Text variant="small" color="textSecondary">
              {t('admin.top.empty')}
            </Text>
          )}
        </Card>
      </Section>

      <Section title={t('admin.usage.title')}>
        <Card>
          {data.usage.reporting > 0 ? (
            <View style={styles.gap}>
              <View style={styles.usageGrid}>
                <Figure label={t('admin.stat.people')} value={fmtNum(data.usage.people, 1)} />
                <Figure label={t('admin.stat.messages')} value={fmtNum(data.usage.messages, 0)} />
                <Figure label={t('admin.stat.memories')} value={fmtNum(data.usage.memories, 1)} />
                <Figure label={t('admin.stat.dates')} value={fmtNum(data.usage.dates, 1)} />
                <Figure label={t('admin.stat.debriefs')} value={fmtNum(data.usage.debriefs, 1)} />
                <Figure label={t('admin.stat.badges')} value={fmtNum(data.usage.badges, 1)} />
                <Figure label={t('admin.usage.minutes')} value={fmtMinutes(avgMinutes)} />
                <Figure label={t('admin.usage.notifications')} value={fmtShare(share(data.usage.notifications, data.usage.reporting))} />
                <Figure label={t('admin.usage.backup')} value={fmtShare(share(data.usage.backup, data.usage.reporting))} />
              </View>
              <Text variant="caption" color="textTertiary">
                {t('admin.usage.basis', { count: fmtNum(data.usage.reporting) })}
              </Text>
            </View>
          ) : (
            <Text variant="small" color="textSecondary">
              {t('admin.usage.none')}
            </Text>
          )}
        </Card>
      </Section>

      <Section title={t('admin.devices.title')}>
        <Card>
          <ShareBar testID="admin-platforms" parts={partsOf(data.platforms, (k) => label(`admin.platform.${k}`, k), (k) => PLATFORM_COLORS[k] ?? colors.muted)} />
        </Card>
      </Section>

      <Section title={t('admin.languages.title')}>
        <Card>
          <ShareBar testID="admin-languages" parts={partsOf(data.languages, (k) => label(`admin.lang.${k}`, k === 'unknown' ? t('admin.platform.unknown') : k), (k) => LANG_COLORS[k] ?? colors.muted)} />
        </Card>
      </Section>

      {Object.keys(data.objectives).length ? (
        <Section title={t('admin.objectives.title')}>
          <Card>
            <BarList
              rows={partsOf(data.objectives, (k) => label(`you.objective.${k}`, k), () => colors.primary).map((p) => ({ key: p.key, label: p.label, value: p.value, valueText: fmtNum(p.value) }))}
            />
          </Card>
        </Section>
      ) : null}

      {appParts.length ? (
        <Section title={t('admin.apps.title')}>
          <Card>
            <BarList rows={appParts.map((p) => ({ key: p.key, label: p.label, value: p.value, valueText: fmtNum(p.value) }))} />
          </Card>
        </Section>
      ) : null}
    </View>
  );
}

function Figure({ label: name, value }: { label: string; value: string }): React.ReactElement {
  return (
    <View style={styles.figure} accessible accessibilityLabel={`${name}: ${value}`}>
      <Text variant="heading">{value}</Text>
      <Text variant="caption" color="textSecondary" numberOfLines={2}>
        {name}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  periodRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  updated: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 20 },
  body: { gap: space.lg },
  gap: { gap: space.md },
  note: { marginTop: space.md },
  usageGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md },
  figure: { width: '33.33%', gap: 2, paddingRight: space.sm },
});
