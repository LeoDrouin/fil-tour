import React, { useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { space } from '@/design/layout';
import { t } from '@/i18n';
import { haptics } from '@/services/haptics';
import { claimReferral, cleanCode } from '@/services/referral';
import { signIn, signUp } from '@/services/supabase';
import { REFERRAL_CREDITS } from '@/domain/plans';
import { toast } from '@/state/toastStore';
import { Button } from '@/ui/Button';
import { TextField } from '@/ui/TextField';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Email + password form: creates the account or signs in, no email to confirm. */
type Field = 'username' | 'email' | 'password';

export function SignIn(): React.ReactElement {
  const [mode, setMode] = useState<'signUp' | 'signIn'>('signUp');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // A friend's code (optional): both get a few AI requests.
  const [referral, setReferral] = useState('');
  const [showReferral, setShowReferral] = useState(false);
  const [busy, setBusy] = useState(false);
  // Each error shows under the field it is about (server errors under the password).
  const [error, setError] = useState<{ field: Field; text: string } | undefined>();
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const usernameRef = useRef<TextInput>(null);
  const errorFor = (field: Field) => (error?.field === field ? error.text : undefined);

  const fail = (field: Field, text: string) => {
    setError({ field, text });
    ({ username: usernameRef, email: emailRef, password: passwordRef })[field].current?.focus();
  };

  const submit = async () => {
    const name = username.trim();
    if (mode === 'signUp' && (name.length < 2 || name.length > 30)) return fail('username', t('account.badUsername'));
    if (!EMAIL.test(email.trim())) return fail('email', t('account.badEmail'));
    if (password.length < 8) return fail('password', t('account.weak'));
    setBusy(true);
    setError(undefined);
    const res = mode === 'signUp' ? await signUp(email, password, name) : await signIn(email, password);
    if (res.ok && mode === 'signUp' && cleanCode(referral)) {
      // Signed in now: the code counts. Wrong or unreachable, the account is still made,
      // and the code can be entered again from the invite page during the first week.
      const claimed = await claimReferral(referral).catch(() => 'network' as const);
      setBusy(false);
      haptics.success();
      if (claimed === 'ok') toast.success(t('invite.claimed', { count: REFERRAL_CREDITS }));
      else toast.info(t('invite.signUpCodeLater'));
      return;
    }
    setBusy(false);
    if (res.ok) {
      haptics.success();
      if (mode === 'signUp') toast.success(t('account.welcome'));
    } else setError({ field: 'password', text: t(`account.${res.reason === 'not_configured' ? 'network' : res.reason}`) });
  };

  return (
    <View style={styles.form}>
      {mode === 'signUp' ? (
        <TextField
          ref={usernameRef}
          testID="account-username"
          label={t('account.username')}
          placeholder={t('account.usernamePlaceholder')}
          value={username}
          onChangeText={(v) => {
            setUsername(v);
            if (error?.field === 'username') setError(undefined);
          }}
          autoCapitalize="none"
          autoComplete="username"
          maxLength={30}
          error={errorFor('username')}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => emailRef.current?.focus()}
        />
      ) : null}
      <TextField
        ref={emailRef}
        testID="account-email"
        label={t('account.email')}
        placeholder={t('account.emailPlaceholder')}
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          if (error?.field === 'email') setError(undefined);
        }}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        error={errorFor('email')}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <TextField
        ref={passwordRef}
        testID="account-password"
        label={t('account.password')}
        hint={mode === 'signUp' ? t('account.passwordHint') : undefined}
        value={password}
        onChangeText={(v) => {
          setPassword(v);
          if (error?.field === 'password') setError(undefined);
        }}
        secureTextEntry
        autoCapitalize="none"
        autoComplete={mode === 'signUp' ? 'new-password' : 'current-password'}
        error={errorFor('password')}
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
      />
      {mode === 'signUp' ? (
        showReferral ? (
          <TextField
            testID="account-referral"
            label={t('invite.signUpLabel')}
            hint={t('invite.signUpHint', { count: REFERRAL_CREDITS })}
            placeholder="ABC234"
            value={referral}
            onChangeText={setReferral}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={12}
          />
        ) : (
          <Button testID="account-referral-open" label={t('invite.signUpOpen')} icon="gift" variant="ghost" size="sm" onPress={() => setShowReferral(true)} />
        )
      ) : null}
      <Button
        testID="account-submit"
        label={mode === 'signUp' ? t('account.signUp') : t('account.signIn')}
        icon="log-in"
        size="lg"
        full
        loading={busy}
        disabled={!email.trim() || !password || (mode === 'signUp' && !username.trim())}
        onPress={() => void submit()}
      />
      <Button
        testID="account-switch"
        label={mode === 'signUp' ? t('account.haveAccount') : t('account.noAccount')}
        variant="ghost"
        onPress={() => {
          setMode((m) => (m === 'signUp' ? 'signIn' : 'signUp'));
          setError(undefined);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({ form: { gap: space.md } });
