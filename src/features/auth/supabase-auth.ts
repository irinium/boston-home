// Supabase and expo-web-browser adapters for the sign-in flows.
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { supabase } from '@/lib/supabase';

import { normalizeEmail } from './domain/email-code';
import { type OAuthPorts, signInWithOAuth } from './domain/oauth';

/** The deep link the browser returns to; it must be in Supabase Auth's redirect URL allow-list. */
export const authRedirectUrl = () => Linking.createURL('auth-callback');

export const googlePorts: OAuthPorts = {
  async authorizeUrl(redirectTo) {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      // Only what sign-in needs: Supabase requires the email, nothing else is requested.
      options: { redirectTo, skipBrowserRedirect: true, scopes: 'openid email' },
    });
    if (error || !data.url) throw error ?? new Error('no_url');
    return data.url;
  },
  async openBrowser(url, redirectTo) {
    const result = await WebBrowser.openAuthSessionAsync(url, redirectTo);
    return result.type === 'success' ? result.url : null;
  },
  async exchangeCode(code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
  },
};

export const signInWithGoogle = () => signInWithOAuth(googlePorts, authRedirectUrl());

/**
 * Sends a one-time sign-in code. New accounts are created on first verification. Supabase Auth
 * checks the CAPTCHA token (Attack Protection) before it sends anything.
 */
export async function sendEmailCode(email: string, captchaToken: string): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({
    email: normalizeEmail(email),
    options: { shouldCreateUser: true, captchaToken },
  });
  if (error) throw error;
}

export async function verifyEmailCode(email: string, code: string): Promise<void> {
  const { error } = await supabase.auth.verifyOtp({ email: normalizeEmail(email), token: code.trim(), type: 'email' });
  if (error) throw error;
}

/** Local test accounts only (supabase/seed.sql); the form that calls it is in dev-password-sign-in.tsx. */
export async function signInWithPassword(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email: normalizeEmail(email), password });
  if (error) throw error;
}
