import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { colors } from "@/design/colors";
import { radius, space } from "@/design/layout";
import {
  GRANT_DURATIONS,
  grantUntil,
  tokenCostUSD,
  sumTokens,
  type AdminChanges,
  type AdminUserDetail,
  type GrantDays,
} from "@/domain/admin";
import { dailyQuota, PLANS, type Plan } from "@/domain/plans";
import { APP_LABEL, type AppSource } from "@/domain/types";
import {
  AdminError,
  AdminSkeleton,
  Presence,
  accountName,
} from "@/features/admin/AdminParts";
import {
  BarList,
  DailyColumns,
  StatTile,
  TileGrid,
} from "@/features/admin/Charts";
import {
  fmtBytes,
  fmtMinutes,
  fmtNum,
  fmtUSD,
  logLine,
  taskName,
} from "@/features/admin/format";
import { useAdminLoad } from "@/features/admin/useAdminLoad";
import { PlanBadge } from "@/features/plans/PlanBadge";
import { useConfirmDiscard } from "@/hooks/useConfirmDiscard";
import { getLanguage, t, type Key } from "@/i18n";
import {
  deleteUserAsAdmin,
  fetchUser,
  updateUser,
  type AdminResult,
} from "@/services/admin";
import { copyText } from "@/services/clipboard";
import { toast } from "@/state/toastStore";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Chip, ChipRow } from "@/ui/Chip";
import { confirm } from "@/ui/Confirm";
import { IconButton } from "@/ui/IconButton";
import { Screen } from "@/ui/Screen";
import { Divider, Row, Section } from "@/ui/Section";
import { Segmented } from "@/ui/Segmented";
import { RevealOnShow } from "@/ui/RevealOnShow";
import { Text } from "@/ui/Text";
import { TextField } from "@/ui/TextField";
import { longDate, relativeTime, shortDate } from "@/utils/time";

const BONUS_STEP = 10;

/** "Mercredi 4 nov." inside a French sentence: "mercredi 4 nov.". English keeps its capital. */
function inSentence(date: string): string {
  return getLanguage() === "fr"
    ? date.charAt(0).toLowerCase() + date.slice(1)
    : date;
}
const BONUS_MAX = 10_000;

function label(key: string, fallback: string): string {
  const v = t(key as Key) as string | undefined;
  return v || fallback;
}

export default function AdminUser(): React.ReactElement {
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(() => fetchUser(String(id ?? "")), [id]);
  const {
    data: user,
    error,
    refreshing,
    reload,
    setData,
  } = useAdminLoad<AdminUserDetail>(load);
  const [busy, setBusy] = useState<string | null>(null);

  // Drafts: what the admin is typing or choosing, until saved.
  const [plan, setPlan] = useState<Plan>("free");
  const [duration, setDuration] = useState<GrantDays>(30);
  const [bonus, setBonus] = useState(0);
  const [username, setUsername] = useState("");
  const [note, setNote] = useState("");
  const [loadedId, setLoadedId] = useState<string | null>(null);

  // The drafts start from the account when it first arrives; a refresh never overwrites typing.
  useEffect(() => {
    if (!user || loadedId === user.id) return;
    setLoadedId(user.id);
    setPlan(user.isAdmin ? "vip" : user.plan);
    setBonus(user.aiBonus);
    setUsername(user.username ?? "");
    setNote(user.note ?? "");
  }, [user, loadedId]);

  const usernameDirty = !!user && username.trim() !== (user.username ?? "");
  const noteDirty = !!user && note.trim() !== (user.note ?? "");
  const bonusDirty = !!user && bonus !== user.aiBonus;
  const allowLeave = useConfirmDiscard(
    usernameDirty || noteDirty || bonusDirty,
  );

  /** Sends one change; the account comes back as saved and replaces what's shown. */
  const apply = async (
    key: string,
    changes: AdminChanges,
    done: string,
    after?: (u: AdminUserDetail) => void,
  ) => {
    if (!user || busy) return;
    setBusy(key);
    const res: AdminResult<AdminUserDetail> = await updateUser(
      user.id,
      changes,
    );
    setBusy(null);
    if (!res.ok) {
      toast.error(t(`admin.error.${res.reason}`));
      return;
    }
    setData(res.data);
    after?.(res.data);
    toast.success(done);
  };

  if (!user) {
    return (
      <Screen back title={t("admin.user.title")} testID="screen-admin-user">
        {error ? (
          <AdminError reason={error} onRetry={() => void reload()} />
        ) : (
          <AdminSkeleton testID="admin-user-loading" />
        )}
      </Screen>
    );
  }

  const name = accountName(user);
  const now = Date.now();
  const quota = dailyQuota(user.plan, user.aiBonus, user.isAdmin);
  const cost30 = tokenCostUSD(sumTokens(user.tasks));
  const s = user.stats;
  const ended =
    user.basePlan !== "free" && user.plan === "free" && user.planUntil;

  const givePlan = () =>
    void apply(
      "plan",
      { plan, planUntil: plan === "free" ? null : grantUntil(duration) },
      plan === "free"
        ? t("admin.user.freeDone")
        : t("admin.user.planDone", { plan: t(`plan.${plan}`) }),
    );

  const toggleBan = async () => {
    if (user.banned) {
      void apply("ban", { banned: false }, t("admin.user.unbanDone"));
      return;
    }
    const ok = await confirm({
      title: t("admin.user.banTitle", { name }),
      message: t("admin.user.banMessage"),
      confirmLabel: t("admin.user.banConfirm"),
      destructive: true,
    });
    if (ok) void apply("ban", { banned: true }, t("admin.user.banDone"));
  };

  const remove = async () => {
    const ok = await confirm({
      title: t("admin.user.deleteTitle", { name }),
      message: t("admin.user.deleteMessage"),
      confirmLabel: t("admin.user.deleteConfirm"),
      destructive: true,
    });
    if (!ok) return;
    setBusy("delete");
    const res = await deleteUserAsAdmin(user.id);
    setBusy(null);
    if (!res.ok) {
      toast.error(t(`admin.error.${res.reason}`));
      return;
    }
    toast.success(t("admin.user.deleteDone"));
    allowLeave();
    router.back();
  };

  const statRows: { key: string; label: string; value: string }[] = [];
  const addStat = (key: keyof typeof s, value: string | null | undefined) => {
    if (value !== null && value !== undefined)
      statRows.push({ key, label: t(`admin.stat.${key}` as Key), value });
  };
  const n = (v: number | null | undefined) =>
    typeof v === "number" ? fmtNum(v) : null;
  addStat("people", n(s.people));
  addStat("archived", n(s.archived));
  addStat("messages", n(s.messages));
  addStat("memories", n(s.memories));
  addStat("dates", n(s.dates));
  addStat("upcoming", n(s.upcoming));
  addStat("debriefs", n(s.debriefs));
  addStat("badges", n(s.badges));
  addStat("saved", n(s.saved));
  addStat("askTurns", n(s.askTurns));
  addStat(
    "objective",
    s.objective ? label(`you.objective.${s.objective}`, s.objective) : null,
  );
  addStat(
    "apps",
    s.apps?.length
      ? s.apps
          .map((a) => (a in APP_LABEL ? APP_LABEL[a as AppSource] : a))
          .join(", ")
      : null,
  );
  addStat(
    "notifications",
    typeof s.notifications === "boolean"
      ? s.notifications
        ? t("admin.stat.on")
        : t("admin.stat.off")
      : null,
  );

  return (
    <Screen
      back
      keyboard
      title={name}
      testID="screen-admin-user"
      actions={
        busy ? (
          <ActivityIndicator color={colors.textSecondary} />
        ) : (
          <IconButton
            icon="refresh-cw"
            label={t("admin.refresh")}
            onPress={() => void reload()}
          />
        )
      }
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void reload({ pull: true })}
          tintColor={colors.primary}
        />
      }
    >
      <Card>
        <View style={styles.head}>
          <Avatar name={name} size={56} hue={2} />
          <View style={styles.flex}>
            {user.username && user.email ? (
              <Text variant="small" color="textSecondary" numberOfLines={1}>
                {user.email}
              </Text>
            ) : null}
            <View style={styles.meta}>
              <PlanBadge plan={user.plan} admin={user.isAdmin} size="md" />
              {user.banned ? (
                <View style={styles.bad}>
                  <Text variant="caption" color="negative">
                    {t("admin.users.suspended")}
                  </Text>
                </View>
              ) : null}
            </View>
            <Presence lastSeenAt={user.lastSeenAt} now={now} />
            <Text variant="caption" color="textTertiary">
              {t("admin.user.joined", {
                date: inSentence(longDate(user.createdAt)),
              })}
            </Text>
          </View>
        </View>
      </Card>

      {user.isAdmin ? (
        <Text variant="small" color="textSecondary" testID="admin-self-note">
          {t("admin.user.adminSelf")}
        </Text>
      ) : null}

      <View style={styles.group}>
        <Row
          icon="log-in"
          label={t("admin.user.lastSignIn")}
          value={user.lastSignInAt ? relativeTime(user.lastSignInAt) : "—"}
        />
        <Divider inset={46} />
        <Row
          icon="activity"
          label={t("admin.user.lastSeen")}
          value={user.lastSeenAt ? relativeTime(user.lastSeenAt) : "—"}
        />
        <Divider inset={46} />
        <Row
          icon="smartphone"
          label={t("admin.user.device")}
          value={
            user.platform
              ? label(`admin.platform.${user.platform}`, user.platform)
              : "—"
          }
        />
        <Divider inset={46} />
        <Row
          icon="package"
          label={t("admin.user.version")}
          value={user.appVersion ?? "—"}
        />
        <Divider inset={46} />
        <Row
          icon="globe"
          label={t("admin.user.language")}
          value={
            user.language
              ? label(`admin.lang.${user.language}`, user.language)
              : "—"
          }
        />
        {user.email ? (
          <>
            <Divider inset={46} />
            <Row
              icon="mail"
              label={t("admin.user.email")}
              description={user.email}
              trailing={
                <IconButton
                  testID="admin-copy-email"
                  icon="copy"
                  label={t("admin.user.email")}
                  onPress={() =>
                    void copyText(user.email ?? "", t("admin.user.copied"))
                  }
                />
              }
            />
          </>
        ) : null}
        <Divider inset={46} />
        <Row
          icon="hash"
          label={t("admin.user.id")}
          description={user.id}
          trailing={
            <IconButton
              testID="admin-copy-id"
              icon="copy"
              label={t("admin.user.id")}
              onPress={() => void copyText(user.id, t("admin.user.copied"))}
            />
          }
        />
      </View>

      {!user.isAdmin ? (
        <Section title={t("admin.user.planTitle")}>
          <Card>
            <View style={styles.gap}>
              <View style={styles.planNow}>
                <Text
                  variant="smallStrong"
                  color="textSecondary"
                  style={styles.flex}
                >
                  {t("admin.user.planNow")}
                </Text>
                <PlanBadge plan={user.plan} />
              </View>
              <Text
                variant="caption"
                color="textTertiary"
                testID="admin-plan-until"
              >
                {ended
                  ? t("admin.user.planEnded", {
                      plan: t(`plan.${user.basePlan}`),
                      date: shortDate(user.planUntil!),
                    })
                  : user.plan === "free"
                    ? " "
                    : user.planUntil
                      ? t("admin.user.planEnds", {
                          date: inSentence(longDate(user.planUntil)),
                        })
                      : t("admin.user.planNoEnd")}
              </Text>
              <Divider />
              <Text variant="smallStrong">{t("admin.user.give")}</Text>
              <Segmented
                testID="admin-plan"
                accessibilityLabel={t("admin.user.give")}
                value={plan}
                onChange={setPlan}
                options={PLANS.map((p) => ({
                  value: p,
                  label: t(`plan.${p}`),
                }))}
              />
              {plan !== "free" ? (
                <>
                  <Text variant="caption" color="textSecondary">
                    {t("admin.user.duration")}
                  </Text>
                  <ChipRow scroll={false}>
                    {GRANT_DURATIONS.map((d) => (
                      <Chip
                        key={String(d)}
                        label={t(
                          `admin.duration.${d === null ? "none" : d}` as Key,
                        )}
                        selected={duration === d}
                        onPress={() => setDuration(d)}
                        testID={`admin-duration-${d ?? "none"}`}
                      />
                    ))}
                  </ChipRow>
                </>
              ) : null}
              <Button
                label={
                  plan === "free"
                    ? t("admin.user.applyFree")
                    : t("admin.user.apply", { plan: t(`plan.${plan}`) })
                }
                icon="gift"
                loading={busy === "plan"}
                disabled={
                  !!busy ||
                  (plan === "free" && user.plan === "free" && !user.planUntil)
                }
                onPress={givePlan}
                testID="admin-give-plan"
              />
            </View>
          </Card>
        </Section>
      ) : null}

      <Section title={t("admin.user.aiTitle")}>
        <TileGrid>
          <StatTile
            testID="admin-ai-today"
            label={t("admin.user.aiToday")}
            value={
              quota === null
                ? fmtNum(user.aiToday)
                : `${fmtNum(Math.min(user.aiToday, quota))} / ${fmtNum(quota)}`
            }
          />
          <StatTile
            label={t("admin.user.aiTotal")}
            value={fmtNum(user.aiTotal)}
          />
          <StatTile label={t("admin.user.cost30")} value={fmtUSD(cost30)} />
          {!user.isAdmin ? (
            <StatTile
              label={t("admin.user.aiBonus")}
              value={t("admin.user.bonusValue", {
                count: fmtNum(user.aiBonus),
              })}
            />
          ) : null}
        </TileGrid>
        {!user.isAdmin ? (
          <Card>
            <View style={styles.gap}>
              <Text variant="caption" color="textSecondary">
                {t("admin.user.aiBonusHint")}
              </Text>
              <View style={styles.stepper}>
                <IconButton
                  icon="minus"
                  variant="filled"
                  label={t("admin.user.bonusLess")}
                  disabled={bonus <= 0}
                  onPress={() => setBonus((b) => Math.max(0, b - BONUS_STEP))}
                  testID="admin-bonus-less"
                />
                <Text
                  variant="heading"
                  style={styles.stepValue}
                  testID="admin-bonus-value"
                >
                  {t("admin.user.bonusValue", { count: fmtNum(bonus) })}
                </Text>
                <IconButton
                  icon="plus"
                  variant="filled"
                  label={t("admin.user.bonusMore")}
                  disabled={bonus >= BONUS_MAX}
                  onPress={() =>
                    setBonus((b) => Math.min(BONUS_MAX, b + BONUS_STEP))
                  }
                  testID="admin-bonus-more"
                />
              </View>
              {bonusDirty ? (
                <RevealOnShow>
                  <Button
                    label={t("admin.user.bonusSave")}
                    icon="check"
                    loading={busy === "bonus"}
                    disabled={!!busy}
                    onPress={() =>
                      void apply(
                        "bonus",
                        { aiBonus: bonus },
                        t("admin.user.bonusDone"),
                      )
                    }
                    testID="admin-bonus-save"
                  />
                </RevealOnShow>
              ) : null}
              <Button
                label={t("admin.user.resetToday")}
                icon="rotate-ccw"
                variant="secondary"
                loading={busy === "reset"}
                disabled={!!busy || user.aiToday === 0}
                onPress={() =>
                  void apply(
                    "reset",
                    { resetToday: true },
                    t("admin.user.resetDone"),
                  )
                }
                testID="admin-reset-today"
              />
            </View>
          </Card>
        ) : null}
        <DailyColumns
          testID="admin-user-ai"
          title={t("admin.chart.ai")}
          data={user.series.map((d) => ({ day: d.day, value: d.ai }))}
        />
        {user.tasks.length ? (
          <Card>
            <BarList
              rows={user.tasks.map((task) => ({
                key: task.task,
                label: taskName(task.task),
                value: task.calls,
                valueText: fmtNum(task.calls),
                sub: [
                  fmtUSD(tokenCostUSD(task)),
                  task.failures
                    ? t("admin.ai.failed", {
                        pct: Math.round(
                          (task.failures / Math.max(1, task.calls)) * 100,
                        ),
                      })
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · "),
              }))}
            />
          </Card>
        ) : null}
      </Section>

      <Section title={t("admin.user.activityTitle")}>
        <TileGrid>
          <StatTile
            label={t("admin.user.activeDays")}
            value={fmtNum(user.activeDays)}
          />
          <StatTile
            label={t("admin.user.opens")}
            value={fmtNum(user.opensTotal)}
          />
          <StatTile
            label={t("admin.user.minutes")}
            value={fmtMinutes(user.minutesTotal)}
          />
        </TileGrid>
        <DailyColumns
          testID="admin-user-minutes"
          title={t("admin.chart.minutes")}
          data={user.series.map((d) => ({ day: d.day, value: d.minutes }))}
          format={fmtMinutes}
        />
        <DailyColumns
          testID="admin-user-opens"
          title={t("admin.chart.opens")}
          data={user.series.map((d) => ({ day: d.day, value: d.opens }))}
        />
      </Section>

      <Section title={t("admin.user.dataTitle")}>
        <View style={styles.group} testID="admin-user-stats">
          {statRows.length ? (
            statRows.map((r, i) => (
              <React.Fragment key={r.key}>
                {i > 0 ? <Divider /> : null}
                <Row label={r.label} value={r.value} />
              </React.Fragment>
            ))
          ) : (
            <Text variant="small" color="textSecondary" style={styles.pad}>
              {t("admin.user.noData")}
            </Text>
          )}
          <Divider />
          <Row
            label={t("admin.stat.backup")}
            value={
              user.backup
                ? t("admin.stat.backupValue", {
                    size: fmtBytes(user.backup.size),
                    when: relativeTime(user.backup.updatedAt),
                  })
                : t("admin.stat.off")
            }
          />
        </View>
        {user.statsAt ? (
          <Text variant="caption" color="textTertiary">
            {t("admin.user.dataHint", { when: relativeTime(user.statsAt) })}
          </Text>
        ) : null}
      </Section>

      <Section title={t("admin.user.usernameTitle")}>
        <TextField
          value={username}
          onChangeText={setUsername}
          maxLength={30}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t("admin.user.usernameTitle")}
          testID="admin-username"
        />
        {/* Appears with the first keystroke: brought above the keyboard, not left under it. */}
        {usernameDirty ? (
          <RevealOnShow>
            <Button
              label={t("admin.user.usernameSave")}
              icon="check"
              loading={busy === "username"}
              disabled={!!busy}
              onPress={() => {
                const v = username.trim();
                if (v && (v.length < 2 || v.length > 30)) {
                  toast.error(t("admin.user.usernameBad"));
                  return;
                }
                void apply(
                  "username",
                  { username: v || null },
                  t("admin.user.usernameDone"),
                  (u) => setUsername(u.username ?? ""),
                );
              }}
              testID="admin-username-save"
            />
          </RevealOnShow>
        ) : null}
      </Section>

      <Section title={t("admin.user.noteTitle")}>
        <TextField
          value={note}
          onChangeText={setNote}
          multiline
          minHeight={88}
          maxLength={2000}
          placeholder={t("admin.user.notePlaceholder")}
          hint={t("admin.user.noteHint")}
          accessibilityLabel={t("admin.user.noteTitle")}
          testID="admin-note"
        />
        {noteDirty ? (
          <RevealOnShow>
            <Button
              label={t("admin.user.noteSave")}
              icon="check"
              loading={busy === "note"}
              disabled={!!busy}
              onPress={() =>
                void apply(
                  "note",
                  { note: note.trim() },
                  t("admin.user.noteDone"),
                  (u) => setNote(u.note ?? ""),
                )
              }
              testID="admin-note-save"
            />
          </RevealOnShow>
        ) : null}
      </Section>

      {user.log.length ? (
        <Section title={t("admin.user.logTitle")}>
          <View style={styles.group} testID="admin-user-log">
            {user.log.map((entry, i) => (
              <React.Fragment key={`${entry.at}-${i}`}>
                {i > 0 ? <Divider /> : null}
                <Row label={logLine(entry)} value={relativeTime(entry.at)} />
              </React.Fragment>
            ))}
          </View>
        </Section>
      ) : null}

      {!user.isAdmin ? (
        <Section title={t("admin.user.dangerTitle")}>
          <View style={styles.group}>
            <Row
              icon={user.banned ? "unlock" : "slash"}
              label={user.banned ? t("admin.user.unban") : t("admin.user.ban")}
              description={
                user.banned
                  ? t("admin.user.unbanHint")
                  : t("admin.user.banHint")
              }
              destructive={!user.banned}
              onPress={busy ? undefined : () => void toggleBan()}
              testID="admin-ban"
            />
            <Divider inset={46} />
            <Row
              icon="trash-2"
              label={t("admin.user.delete")}
              description={t("admin.user.deleteHint")}
              destructive
              onPress={busy ? undefined : () => void remove()}
              testID="admin-delete"
            />
          </View>
        </Section>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: space.md },
  pad: { paddingVertical: space.md },
  head: { flexDirection: "row", alignItems: "center", gap: space.lg },
  meta: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    marginVertical: 4,
  },
  bad: {
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: radius.full,
    backgroundColor: colors.negativeSoft,
  },
  planNow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.md,
  },
  stepValue: { flex: 1, textAlign: "center", fontVariant: ["tabular-nums"] },
  group: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
});
