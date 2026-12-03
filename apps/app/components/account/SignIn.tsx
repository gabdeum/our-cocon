import { useState } from 'react';
import { View } from 'react-native';
import { Button, Link, StatusBanner, Text, TextField } from '@cocon/ui';
import type { Tracker } from '@cocon/schemas';
import { useFailureToast } from '../../lib/toast';
import { strings } from '../../strings';
import { isReviewEmail, sendMagicLink, signInNatively, signInWithPassword, signInWithProvider, type SendLinkResult, type SignInOptions } from '../../lib/auth';
import { safeNext } from '../../lib/links';
import { signInOptions } from '../../lib/native-sign-in';
import type { Client } from '../../lib/supabase';
import { WelcomeHeader } from './WelcomeHeader';

const t = strings.welcome;

const sendError = (reason: Exclude<SendLinkResult, { ok: true }>['reason']) =>
  ({ invalid_email: t.invalidEmail, rate_limited: t.rateLimited, failed: t.sendFailed })[reason];

export interface SignInProps {
  /** `signInWithPassword` for the reviewers' sign-in (spec 093); every page passes the real client. */
  auth: Pick<Client['auth'], 'signInWithOtp' | 'signInWithOAuth'> & Partial<Pick<Client['auth'], 'signInWithPassword'>>;
  /** Where to land after signing in (an invite page). */
  next?: string;
  title?: string;
  lead?: string;
  /** Google's redirect on the web; the iPhone's own Apple and Google sheets in a build (spec 045). */
  options?: SignInOptions;
  /** What the iPhone's sheets need: they sign in here, so this page tracks it and moves on. */
  native?: {
    /** Also where a review account's password sign-in (spec 093) moves on to. */
    client: { auth: Pick<Client['auth'], 'signInWithIdToken' | 'updateUser'>; functions: Pick<Client['functions'], 'invoke'> };
    tracker: Tracker;
    onSignedIn: (next: string) => void;
  };
}

/** Sign in or sign up, with Apple (iPhone), Google or a magic link (specs 003 FR-001, 045; OC-Welcome.md › Sign in). */
export function SignIn({ auth, next, title = t.title, lead = t.lead, options = signInOptions, native }: SignInProps) {
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  // Failures are warn toasts (spec 053 FR-015).
  useFailureToast(error);
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState(false);
  // Spec 093 FR-003: a password field, only for the reviewers' addresses.
  const [password, setPassword] = useState('');
  const [passwordWarning, setPasswordWarning] = useState<string | undefined>();
  const review = isReviewEmail(email);

  async function passwordSignIn() {
    setBusy(true);
    setError(null);
    const result = auth.signInWithPassword ? await signInWithPassword({ signInWithPassword: auth.signInWithPassword.bind(auth) }, email, password) : ({ ok: false, reason: 'failed' } as const);
    setBusy(false);
    if (result.ok) {
      // The session changes; the sign-in page moves on (an assistant's Approve access just shows itself).
      native?.onSignedIn(safeNext(next));
    } else if (result.reason === 'invalid_email') {
      setWarning(t.invalidEmail);
    } else if (result.reason === 'wrong_password') {
      setPasswordWarning(t.wrongPassword);
    } else {
      setError(result.reason === 'rate_limited' ? t.rateLimited : t.passwordFailed);
    }
  }

  async function send(again = false) {
    setBusy(true);
    const result = await sendMagicLink(auth, sentTo ?? email, next);
    setBusy(false);
    if (result.ok) {
      setSentTo(result.email);
      setWarning(undefined);
      setError(null);
      setResent(again);
    } else if (result.reason === 'invalid_email') {
      setWarning(t.invalidEmail);
    } else {
      setError(sendError(result.reason));
    }
  }

  async function google() {
    setError(null);
    const { ok } = await signInWithProvider(auth, 'google', next);
    if (!ok) setError(t.googleFailed);
  }

  const sheets = native ? options.native : null;
  async function signInWith(provider: 'apple' | 'google') {
    if (!native || !sheets) return;
    setError(null);
    const result = await signInNatively(native.client, sheets, provider, next);
    if (result.ok) {
      native.tracker.track(result.event, { method: result.method });
      native.onSignedIn(result.next);
    } else if (result.reason === 'failed') {
      setError(provider === 'apple' ? t.appleFailed : t.googleFailed);
    }
  }

  if (sentTo) {
    return (
      <View className="gap-18">
        <WelcomeHeader title={t.checkTitle} lead={t.checkBody(sentTo)} />
        <Button label={t.sendAgain} variant="outline" block busy={busy} busyLabel={t.sending} onPress={() => void send(true)} />
        {resent ? <StatusBanner message={t.sentAgain} /> : null}
        <Link
          label={t.differentEmail}
          onPress={() => {
            setSentTo(null);
            setResent(false);
            setError(null);
          }}
        />
      </View>
    );
  }

  return (
    <View className="gap-18">
      <WelcomeHeader title={title} lead={lead} />
      {sheets ? <Button label={t.apple} variant="outline" brand="apple" block onPress={() => void signInWith('apple')} /> : null}
      {sheets?.google ? <Button label={t.google} variant="outline" brand="google" block onPress={() => void signInWith('google')} /> : null}
      {options.webGoogle ? <Button label={t.google} variant="outline" brand="google" block onPress={() => void google()} /> : null}
      {sheets || options.webGoogle ? (
        <Text size={15} weight="700" color="ink-muted" align="center">
          {t.or}
        </Text>
      ) : null}
      <TextField
        label={t.emailLabel}
        hint={review ? undefined : t.emailHint}
        warning={warning}
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          setWarning(undefined);
        }}
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect={false}
        onSubmitEditing={() => {
          if (!review) void send();
        }}
      />
      {review ? (
        <>
          <TextField
            label={t.password}
            warning={passwordWarning}
            value={password}
            onChangeText={(v) => {
              setPassword(v);
              setPasswordWarning(undefined);
            }}
            secureTextEntry
            autoComplete="current-password"
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={() => void passwordSignIn()}
          />
          <Button label={t.signIn} block busy={busy} busyLabel={t.signingIn} onPress={() => void passwordSignIn()} />
        </>
      ) : (
        <Button label={t.sendLink} block busy={busy} busyLabel={t.sending} onPress={() => void send()} />
      )}
    </View>
  );
}
