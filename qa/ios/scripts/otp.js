/* global http, json, output, SUPABASE_URL, SUPABASE_SECRET_KEY, QA_EMAIL */
// Maestro runScript: asks the TEST project's Auth admin API for a fresh sign-in code for the QA
// account, so no mailbox is needed (docs/ios-qa.md). Needs SUPABASE_URL, SUPABASE_SECRET_KEY, QA_EMAIL.
if (!/^https:\/\/gfqlkrcgqvufgoknnxlm\.supabase\.co$/.test(SUPABASE_URL)) throw new Error('QA runs only against the test project');
const res = http.post(SUPABASE_URL + '/auth/v1/admin/generate_link', {
  headers: { apikey: SUPABASE_SECRET_KEY, Authorization: 'Bearer ' + SUPABASE_SECRET_KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify({ type: 'magiclink', email: QA_EMAIL }),
});
const otp = json(res.body).email_otp || (json(res.body).properties || {}).email_otp;
if (!otp) throw new Error('No code from generate_link: ' + res.status);
output.otp = otp;
