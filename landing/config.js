// Public settings for the landing page. Fill these in before deploying.
// Only the public anon key belongs here; never the service role key.
export const config = {
  // Supabase → Project Settings → API.
  supabaseUrl: 'https://YOUR-PROJECT.supabase.co',
  supabaseAnonKey: 'YOUR-ANON-KEY',
  // Shown next to the form (GDPR art. 13): who handles the addresses and how to reach them.
  // During closed testing this is the sole proprietor (ФОП, full name); switch it to the LLC (ТОВ, full name)
  // before the public release.
  controller: 'ФОП <FULL NAME>',
  contactEmail: 'privacy@your-domain',
  // Full privacy policy; leave empty to hide the link.
  privacyUrl: '',
};
