import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { colors } from '@/design/colors';
import { t } from '@/i18n';

/** Shown while the session is being checked, so the app never sits on a blank screen. */
export function Loading(): React.ReactElement {
  return (
    <View style={styles.root} accessibilityLabel={t('common.loading')} testID="loading">
      <ActivityIndicator color={colors.primary} size="large" />
    </View>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg } });
