import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors } from '@/design/colors';
import { radius, space } from '@/design/layout';
import { validPhone } from '@/domain/safety';
import { t } from '@/i18n';
import { haptics } from '@/services/haptics';
import { useProfileStore } from '@/state/profileStore';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';

/**
 * The trusted contact: who date mode texts and calls. Shown filled in, with a
 * way to change it, or as a short form when there is none yet.
 */
export function TrustedContactCard({ startEditing = false }: { startEditing?: boolean }): React.ReactElement {
  const contact = useProfileStore((s) => s.profile.trustedContact);
  const update = useProfileStore((s) => s.update);
  const [editing, setEditing] = useState(startEditing || !contact);
  const [name, setName] = useState(contact?.name ?? '');
  const [phone, setPhone] = useState(contact?.phone ?? '');
  const [error, setError] = useState<{ field: 'name' | 'phone'; text: string } | undefined>();

  const save = () => {
    if (!name.trim()) return setError({ field: 'name', text: t('contact.needName') });
    if (!validPhone(phone)) return setError({ field: 'phone', text: t('contact.badPhone') });
    update({ trustedContact: { name: name.trim().slice(0, 40), phone: phone.trim().slice(0, 30) } });
    haptics.success();
    setEditing(false);
  };

  if (!editing && contact) {
    return (
      <View style={styles.row} testID="contact-card">
        <View style={styles.icon}>
          <Icon name="user-check" size={18} color="positive" />
        </View>
        <View style={styles.flex}>
          <Text variant="caption" color="textSecondary">
            {t('contact.label')}
          </Text>
          <Text variant="bodyStrong" numberOfLines={1}>
            {contact.name}
          </Text>
          <Text variant="caption" color="textTertiary" numberOfLines={1}>
            {contact.phone}
          </Text>
        </View>
        <Button testID="contact-edit" label={t('contact.change')} size="sm" variant="ghost" onPress={() => setEditing(true)} />
      </View>
    );
  }

  return (
    <View style={styles.form} testID="contact-form">
      <Text variant="bodyStrong">{t('contact.title')}</Text>
      <Text variant="small" color="textSecondary">
        {t('contact.explain')}
      </Text>
      <TextField
        testID="contact-name"
        label={t('contact.name')}
        placeholder={t('contact.namePlaceholder')}
        value={name}
        onChangeText={(v) => {
          setName(v);
          if (error?.field === 'name') setError(undefined);
        }}
        maxLength={40}
        error={error?.field === 'name' ? error.text : undefined}
        returnKeyType="next"
      />
      <TextField
        testID="contact-phone"
        label={t('contact.phone')}
        placeholder="06 12 34 56 78"
        value={phone}
        onChangeText={(v) => {
          setPhone(v);
          if (error?.field === 'phone') setError(undefined);
        }}
        keyboardType="phone-pad"
        autoComplete="tel"
        maxLength={30}
        error={error?.field === 'phone' ? error.text : undefined}
        returnKeyType="done"
        onSubmitEditing={save}
      />
      <View style={styles.actions}>
        <Button testID="contact-save" label={t('common.save')} icon="check" size="sm" onPress={save} />
        {contact ? (
          <Button
            testID="contact-cancel"
            label={t('common.cancel')}
            size="sm"
            variant="ghost"
            onPress={() => {
              setName(contact.name);
              setPhone(contact.phone);
              setError(undefined);
              setEditing(false);
            }}
          />
        ) : null}
      </View>
      <Text variant="caption" color="textTertiary">
        {t('contact.private')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  icon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.positiveSoft },
  form: { gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  actions: { flexDirection: 'row', gap: space.sm },
});
