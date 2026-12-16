// Computes perceptual hashes of photos waiting for review and flags near-duplicates across
// accounts. Called every minute by pg_cron while work is waiting (see the migration).
// Deploy: supabase functions deploy photo-hash --no-verify-jwt
// Secrets: supabase secrets set PHOTO_HASH_SECRET=...
import { createClient } from '../_shared/supabase-client.ts';
import { Image } from 'https://deno.land/x/imagescript@1.3.0/mod.ts';

import { json } from '../_shared/daily-http.ts';
import { hashPendingPhotos } from '../_shared/photo-hash.ts';
import { hasBearer } from '../_shared/secret.ts';
import { reporterFromEnv, withErrorReporting } from '../_shared/error-report.ts';

const reporter = reporterFromEnv((name) => Deno.env.get(name));

Deno.serve(withErrorReporting('photo-hash', reporter, async (req) => {
  if (!hasBearer(req.headers.get('Authorization'), Deno.env.get('PHOTO_HASH_SECRET'))) {
    return json({ error: 'unauthorized' }, 401);
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const result = await hashPendingPhotos({
    pending: async (limit) => {
      const { data, error } = await admin
        .from('photo_reviews')
        .select('id, bucket_id, path')
        .is('phash', null)
        .neq('status', 'rejected') // every photo not taken down, approved at upload since T70a
        .lt('hash_attempts', 3)
        .order('created_at')
        .limit(limit);
      if (error) throw error;
      return data ?? [];
    },
    download: async (bucket, path) => {
      const { data, error } = await admin.storage.from(bucket).download(path);
      if (error || !data) throw error ?? new Error('download_failed');
      return new Uint8Array(await data.arrayBuffer());
    },
    decode: async (bytes) => {
      const image = await Image.decode(bytes);
      if (!(image instanceof Image)) throw new Error('unsupported_image');
      return { width: image.width, height: image.height, data: image.bitmap };
    },
    record: async (id, hash) => {
      // A bigint does not survive JSON, so it travels as a decimal string (Postgres casts it).
      const { data, error } = await admin.rpc('record_photo_hash', { p_review_id: id, p_hash: hash.toString() });
      if (error) throw error;
      return { duplicate_of: data?.duplicate_of ?? null };
    },
    recordFailure: async (id) => {
      const { error } = await admin.rpc('record_photo_hash_failure', { p_review_id: id });
      if (error) throw error;
    },
    log: (message, detail) => console.error(message, detail),
  });
  return json(result);
}));
