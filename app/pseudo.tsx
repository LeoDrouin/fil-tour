import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Fil } from '@/fil/Fil';
import { t } from '@/i18n';
import { haptics } from '@/services/haptics';
import { saveUsername } from '@/services/supabase';
import { useAccountStore } from '@/state/accountStore';
import { useProfileStore } from '@/state/profileStore';
import { toast } from '@/state/toastStore';
import { Button } from '@/ui/Button';
import { Screen } from '@/ui/Screen';
import { TextField } from '@/ui/TextField';
import { goBack } from '@/utils/nav';

/**
 * Asked once for accounts created without a username; also where the user
 * changes it later (from their profile or account), then with a way back.
 */
export default function Pseudo(): React.ReactElement {
  const userId = useAccountStore((s) => s.userId);
  // Already has one: this is an edit, opened from the profile or the account page.
  const [current] = useState(() => useAccountStore.getState().username);
  const editing = !!current;
  const [name, setName] = useState(current ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const save = async () => {
    const username = name.trim();
    if (username.length < 2 || username.length > 30) return setError(t('account.badUsername'));
    if (!userId) return;
    setBusy(true);
    const ok = await saveUsername(userId, username).catch(() => false);
    setBusy(false);
    if (!ok) return toast.error(t('pseudo.failed'));
    haptics.success();
    useAccountStore.getState().set({ username });
    useProfileStore.getState().update({ name: username });
    if (editing) {
      toast.success(t('pseudo.saved'));
      goBack('/(tabs)/you');
    } else router.replace('/');
  };

  return (
    <Screen back={editing} keyboard title={editing ? t('pseudo.editTitle') : t('pseudo.title')} subtitle={editing ? undefined : t('pseudo.subtitle')} testID="screen-pseudo">
      {/* Swiping back is off for the first-time question (it must be answered), on for an edit. */}
      <Stack.Screen options={{ gestureEnabled: editing }} />
      <View style={styles.fil}>
        <Fil mood="curious" size={110} />
      </View>
      <TextField
        testID="pseudo-input"
        label={t('account.username')}
        placeholder={t('account.usernamePlaceholder')}
        value={name}
        onChangeText={setName}
        autoCapitalize="none"
        maxLength={30}
        error={error}
        onSubmitEditing={() => void save()}
      />
      <Button testID="pseudo-save" label={editing ? t('common.save') : t('pseudo.save')} iconRight="arrow-right" size="lg" full loading={busy} disabled={!name.trim() || name.trim() === current} onPress={() => void save()} />
    </Screen>
  );
}

const styles = StyleSheet.create({ fil: { alignItems: 'center' } });
