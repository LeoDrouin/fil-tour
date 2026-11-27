import React from 'react';
import { Redirect } from 'expo-router';
import { supabase, useSession } from '@/services/supabase';
import { useAccountStore } from '@/state/accountStore';
import { useIntroStore } from '@/state/introStore';
import { Loading } from '@/ui/Loading';
import { useProfileStore } from '@/state/profileStore';

/** A new install sees the welcome tour first; then sign in (when accounts are set up), pick a username, onboard, then the app. */
export default function Index(): React.ReactElement {
  const onboarded = useProfileStore((s) => !!s.profile.onboardedAt);
  const session = useSession();
  const account = useAccountStore();
  const introSeen = useIntroStore((s) => s.seen);
  if (supabase) {
    if (session === undefined) return <Loading />;
    if (!session) return <Redirect href={introSeen ? '/login' : '/welcome'} />;
    if (!account.loaded || account.userId !== session.user.id) return <Loading />;
    if (!account.username) return <Redirect href="/pseudo" />;
  }
  if (!onboarded && !introSeen) return <Redirect href="/welcome" />;
  return <Redirect href={onboarded ? '/(tabs)' : '/onboarding'} />;
}
