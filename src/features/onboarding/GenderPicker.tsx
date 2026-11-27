import React from 'react';
import { StyleSheet, View } from 'react-native';
import { space } from '@/design/layout';
import { USER_GENDERS, type UserGender } from '@/domain/types';
import { useProfileStore } from '@/state/profileStore';
import { Chip, ChipRow } from '@/ui/Chip';
import { Text } from '@/ui/Text';
import { t, type Key } from '@/i18n';

const LABEL: Record<UserGender, Key> = { man: 'gender.man', woman: 'gender.woman', other: 'gender.other' };

/** "You are: a man / a woman / other", so Fil talks to the user the right way. Tapping the choice again clears it. */
export function GenderPicker({ hint = true }: { hint?: boolean }): React.ReactElement {
  const gender = useProfileStore((s) => s.profile.gender);
  const update = useProfileStore((s) => s.update);
  return (
    <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel={t('gender.label')}>
      <Text variant="subheading">{t('gender.label')}</Text>
      <ChipRow scroll={false}>
        {USER_GENDERS.map((g) => (
          <Chip key={g} testID={`gender-${g}`} label={t(LABEL[g])} selected={gender === g} onPress={() => update({ gender: gender === g ? undefined : g })} />
        ))}
      </ChipRow>
      {hint ? (
        <Text variant="small" color="textSecondary">
          {t('gender.hint')}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: space.sm } });
