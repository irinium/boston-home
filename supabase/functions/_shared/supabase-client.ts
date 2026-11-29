// The one place Edge Functions get supabase-js from. The version is exact and the same as in the
// app's package.json (a Jest test checks this), so every deploy runs the same client and the
// app's npm audit and Dependabot updates cover it. Bump both together.
export { createClient } from 'npm:@supabase/supabase-js@2.119.2';
