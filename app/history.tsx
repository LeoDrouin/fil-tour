import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { EmptyState } from '@/fil/States';
import { copyText } from '@/services/clipboard';
import { toast } from '@/state/toastStore';
import { useHistoryStore } from '@/state/historyStore';
import { relativeTime } from '@/utils/time';
import { confirm } from '@/ui/Confirm';
import { IconButton } from '@/ui/IconButton';
import { Pressable } from '@/ui/Pressable';
import { Screen } from '@/ui/Screen';
import { Segmented } from '@/ui/Segmented';
import { Text } from '@/ui/Text';
import { t } from '@/i18n';

export default function History(): React.ReactElement {
  const stored = useHistoryStore((s) => s.entries);
  // Entries saved empty by an older version (nothing was written) are left out.
  const entries = useMemo(() => stored.map((e) => ({ ...e, texts: e.texts.filter((x) => x.trim()) })).filter((e) => e.texts.length > 0), [stored]);
  const favorites = useHistoryStore((s) => s.favorites);
  const removeFavorite = useHistoryStore((s) => s.removeFavorite);
  const removeEntry = useHistoryStore((s) => s.removeEntry);
  const [tab, setTab] = useState<'favorites' | 'history'>(favorites.length ? 'favorites' : 'history');

  return (
    <Screen wide back title={t('history.title')} subtitle={t('history.subtitle')} testID="screen-history">
      <Segmented accessibilityLabel={t('history.show')} value={tab} onChange={setTab} options={[{ value: 'favorites', label: t('history.favorites', { count: favorites.length }) }, { value: 'history', label: t('history.all', { count: entries.length }) }]} />
      {tab === 'favorites' ? (
        favorites.length === 0 ? (
          <EmptyState compact title={t('history.noFav.title')} body={t('history.noFav.body')} mood="curious" />
        ) : (
          favorites.map((f) => (
            <View key={f.id} style={styles.item}>
              <Pressable depth="subtle" onPress={() => void copyText(f.text)} accessibilityLabel={t('history.tapCopy', { text: f.text })} style={styles.flex}>
                <Text variant="body">{f.text}</Text>
                <Text variant="caption" color="textTertiary">{relativeTime(f.createdAt)}</Text>
              </Pressable>
              <IconButton icon="x" label={t('history.removeFav')} color="textTertiary" onPress={() => {
                  removeFavorite(f.id);
                  toast.info(t('history.favRemoved'), { label: t('menu.undo'), onPress: () => useHistoryStore.getState().toggleFavorite(f.text, f.personId) });
                }} />
            </View>
          ))
        )
      ) : entries.length === 0 ? (
        <EmptyState compact title={t('history.none.title')} body={t('history.none.body')} mood="curious" />
      ) : (
        entries.map((e) => (
          <View key={e.id} style={styles.entry}>
            <View style={styles.entryHead}>
              <View style={styles.flex}>
                <Text variant="smallStrong">{e.title}</Text>
                <Text variant="caption" color="textTertiary">{relativeTime(e.createdAt)}</Text>
              </View>
              <IconButton
                icon="trash-2"
                label={t('history.deleteEntry')}
                color="textTertiary"
                onPress={async () => {
                  if (await confirm({ title: t('history.deleteTitle'), message: t('history.deleteMessage'), confirmLabel: t('common.delete'), destructive: true })) removeEntry(e.id);
                }}
              />
            </View>
            {e.texts.map((line, i) => (
              <Pressable key={`${e.id}-${i}`} depth="subtle" onPress={() => void copyText(line)} accessibilityLabel={t('history.tapCopy', { text: line })} style={styles.text}>
                <Text variant="small" color="textSecondary">{line}</Text>
              </Pressable>
            ))}
          </View>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface },
  entry: { gap: space.sm, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface },
  entryHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  text: { padding: space.md, borderRadius: radius.md, backgroundColor: colors.bgDeep },
});
