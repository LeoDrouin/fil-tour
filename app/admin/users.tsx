import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { USER_FILTERS, USER_SORTS, type AdminUserList, type AdminUserRow, type UserFilter, type UserSort } from '@/domain/admin';
import { AdminError, AdminSkeleton, UserListItem } from '@/features/admin/AdminParts';
import { fmtNum } from '@/features/admin/format';
import { useAdminLoad } from '@/features/admin/useAdminLoad';
import { t, tn, type Key } from '@/i18n';
import { fetchUsers } from '@/services/admin';
import { useAccountStore } from '@/state/accountStore';
import { toast } from '@/state/toastStore';
import { Button } from '@/ui/Button';
import { Chip, ChipRow } from '@/ui/Chip';
import { Screen } from '@/ui/Screen';
import { Divider } from '@/ui/Section';
import { Segmented } from '@/ui/Segmented';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';

/** Typing settles for this long before the list is searched. */
const SEARCH_DELAY_MS = 350;
const REFRESH_MS = 30_000;

function filterLabel(f: UserFilter): string {
  return f === 'free' || f === 'plus' || f === 'gold' || f === 'vip' ? t(`plan.${f}`) : t(`admin.filter.${f}` as Key);
}

export default function AdminUsers(): React.ReactElement {
  const selfId = useAccountStore((s) => s.userId);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<UserFilter>('all');
  const [sort, setSort] = useState<UserSort>('recent');
  const [extra, setExtra] = useState<AdminUserRow[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const load = useCallback(() => fetchUsers({ search, filter, sort }), [search, filter, sort]);
  const { data, error, loading, refreshing, reload } = useAdminLoad<AdminUserList>(load, REFRESH_MS);

  // Another search, filter or sort starts the list over; a refresh keeps the pages loaded.
  useEffect(() => setExtra([]), [search, filter, sort]);
  useEffect(() => setNow(Date.now()), [data]);

  const users = data ? [...data.users, ...extra.filter((u) => !data.users.some((v) => v.id === u.id))] : [];
  const total = data?.total ?? 0;

  const more = async () => {
    setLoadingMore(true);
    const res = await fetchUsers({ search, filter, sort, offset: users.length });
    setLoadingMore(false);
    if (res.ok) setExtra((cur) => [...cur, ...res.data.users]);
    else toast.error(t(`admin.error.${res.reason}`));
  };

  return (
    <Screen wide
      back
      keyboard
      title={t('admin.users.title')}
      testID="screen-admin-users"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void reload({ pull: true })} tintColor={colors.primary} />}
    >
      <TextField
        value={query}
        onChangeText={setQuery}
        placeholder={t('admin.users.search')}
        accessibilityLabel={t('admin.users.searchLabel')}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        returnKeyType="search"
        onSubmitEditing={() => setSearch(query.trim())}
        testID="admin-search"
      />
      {/* On two lines: every filter in view, nothing hidden off the edge. */}
      <ChipRow scroll={false}>
        {USER_FILTERS.map((f) => (
          <Chip key={f} label={filterLabel(f)} selected={filter === f} onPress={() => setFilter(f)} testID={`admin-filter-${f}`} />
        ))}
      </ChipRow>
      <View style={styles.sortRow}>
        <Text variant="smallStrong" color="textSecondary">
          {t('admin.sort.label')}
        </Text>
        <View style={styles.flex}>
          <Segmented testID="admin-sort" accessibilityLabel={t('admin.sort.label')} value={sort} onChange={setSort} options={USER_SORTS.map((s) => ({ value: s, label: t(`admin.sort.${s}` as Key) }))} />
        </View>
      </View>
      <View style={styles.countRow}>
        <Text variant="caption" color="textTertiary" testID="admin-users-count">
          {data ? tn('admin.users.countOne', 'admin.users.count', total, { count: fmtNum(total) }) : ' '}
        </Text>
        {loading && data ? <ActivityIndicator size="small" color={colors.textTertiary} /> : null}
      </View>

      {!data ? (
        error ? (
          <AdminError reason={error} onRetry={() => void reload()} />
        ) : (
          <AdminSkeleton />
        )
      ) : users.length === 0 ? (
        <Text variant="body" color="textSecondary" align="center" style={styles.empty}>
          {t('admin.users.empty')}
        </Text>
      ) : (
        <View style={styles.list}>
          {users.map((u, i) => (
            <React.Fragment key={u.id}>
              {i > 0 ? <Divider inset={54} /> : null}
              <UserListItem user={u} now={now} selfId={selfId} onPress={() => router.push({ pathname: '/admin/user/[id]', params: { id: u.id } })} />
            </React.Fragment>
          ))}
        </View>
      )}
      {data && users.length < total ? (
        <Button label={t('admin.users.more')} icon="chevron-down" variant="secondary" loading={loadingMore} onPress={() => void more()} testID="admin-more" />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sortRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 20 },
  empty: { paddingVertical: space.x3 },
  list: { backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: space.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
});
