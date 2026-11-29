// Support contact (App Store guideline 1.2): the address comes from EXPO_PUBLIC_SUPPORT_EMAIL, so
// each build can point at its own inbox. The prefilled email carries only the app version and the
// platform, never account data, so nothing private leaves the phone unless she writes it.

export function supportEmail(value: string | undefined = process.env.EXPO_PUBLIC_SUPPORT_EMAIL): string | null {
  const email = value?.trim() ?? '';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function supportMailUrl(email: string, subject: string, body: string): string {
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
