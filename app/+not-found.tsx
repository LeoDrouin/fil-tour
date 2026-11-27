import React from 'react';
import { router } from 'expo-router';
import { EmptyState } from '@/fil/States';
import { Screen } from '@/ui/Screen';
import { t } from '@/i18n';

export default function NotFound(): React.ReactElement {
  return (
    <Screen back>
      <EmptyState mood="curious" title={t('notFound.title')} body={t('notFound.body')} action={{ label: t('notFound.home'), icon: 'home', onPress: () => router.replace('/') }} />
    </Screen>
  );
}
