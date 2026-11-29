// Supabase calls of the email feature (kept out of the shared src/lib/api.ts).
import { supabase } from '@/lib/supabase';

export type EmailLocale = 'uk' | 'en';
export type EmailSettings = { locale: EmailLocale; requestEmails: boolean };

export const emailLocale = (language: string): EmailLocale => (language.toLowerCase().startsWith('en') ? 'en' : 'uk');

export async function myEmailSettings(): Promise<EmailSettings> {
  const { data, error } = await supabase.rpc('my_email_settings');
  if (error) throw new Error(error.message);
  const row = (data as { locale: EmailLocale; request_emails: boolean }[] | null)?.[0];
  return { locale: row?.locale ?? 'uk', requestEmails: row?.request_emails ?? true };
}

/** Saves what is given; leaves the rest as it is. */
export async function saveEmailSettings(settings: Partial<EmailSettings>): Promise<void> {
  const { error } = await supabase.rpc('set_email_settings', {
    p_locale: settings.locale ?? null,
    p_request_emails: settings.requestEmails ?? null,
  });
  if (error) throw new Error(error.message);
}
