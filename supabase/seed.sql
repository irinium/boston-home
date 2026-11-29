-- Local test accounts (T13). Loaded by `supabase start` and `supabase db reset` on the LOCAL
-- stack only (config.toml [db.seed]); `supabase db push` never runs it, so these never reach the
-- hosted project. Sign in with them through the dev-only password form (docs/local-stack.md).
--
--   new@local.test        a new account: no profile yet, so every onboarding step shows
--   member@local.test     a trusted member: profile with a photo, rules and listing consent given
--   owner@local.test      another trusted member, to send requests to and from member@
--   moderator@local.test  a staff account (admin panel, moderator alerts); staff are never members
--
-- Password for all of them: local-password-1

do $$
declare
  accounts constant jsonb := '[
    {"id": "00000000-0000-4000-8000-00000000a001", "email": "new@local.test"},
    {"id": "00000000-0000-4000-8000-00000000a002", "email": "member@local.test"},
    {"id": "00000000-0000-4000-8000-00000000a003", "email": "owner@local.test"},
    {"id": "00000000-0000-4000-8000-00000000a004", "email": "moderator@local.test"}
  ]';
  a jsonb;
begin
  for a in select * from jsonb_array_elements(accounts) loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change, email_change_token_new)
    values ('00000000-0000-0000-0000-000000000000', (a ->> 'id')::uuid, 'authenticated', 'authenticated', a ->> 'email',
            extensions.crypt('local-password-1', extensions.gen_salt('bf')), now(),
            '{"provider": "email", "providers": ["email"]}', '{}', now(), now(), '', '', '', '')
    on conflict (id) do nothing;

    insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
    values (a ->> 'id', (a ->> 'id')::uuid, jsonb_build_object('sub', a ->> 'id', 'email', a ->> 'email', 'email_verified', true),
            'email', now(), now())
    on conflict (provider_id, provider) do nothing;
  end loop;
end $$;

-- The trusted members: a profile with an approved photo (enough while the selfie check is off), the current
-- community rules and listing consent, as if they had gone through onboarding.
do $$
declare
  members constant jsonb := '{"00000000-0000-4000-8000-00000000a002": "Member", "00000000-0000-4000-8000-00000000a003": "Owner"}';
  m record;
  settings public.app_settings;
begin
  select * into settings from public.app_settings;
  for m in select key::uuid as id, value as name from jsonb_each_text(members) loop
    -- Approved by moderation and already hashed, so photo-hash leaves it alone. There is no image
    -- file behind it: the app shows the empty avatar. Upload a photo in the app to see a real one.
    insert into public.photo_reviews (bucket_id, path, owner_id, status, phash, decided_at)
    values ('profile-photos', m.id || '/seed.jpg', m.id, 'approved', 0, now())
    on conflict (bucket_id, path) do nothing;

    update public.profiles
    set display_name = m.name, age_band = '25_34', languages = '{uk,en}', photo_path = m.id || '/seed.jpg'
    where id = m.id;

    insert into public.rules_acceptances (user_id, rules_version, adult_confirmed)
    values (m.id, settings.community_rules_version, true)
    on conflict do nothing;

    if not exists (select 1 from public.listing_consents c where c.user_id = m.id and c.withdrawn_at is null) then
      insert into public.listing_consents (user_id, policy_version) values (m.id, settings.privacy_policy_version);
    end if;
  end loop;
end $$;

insert into public.admin_users (user_id) values ('00000000-0000-4000-8000-00000000a004') on conflict do nothing;

-- Vault secrets for the pg_cron jobs, so they call the local functions (`supabase functions serve`
-- with supabase/functions/.env from .env.example, which has the same values). The database
-- container reaches the API gateway by its container name.
do $$
declare
  s record;
begin
  for s in select * from (values
    ('project_url', 'http://supabase_kong_boston-home:8000'),
    ('notify_secret', 'local-notify-secret'),
    ('send_emails_secret', 'local-send-emails-secret'),
    ('video_cleanup_secret', 'local-video-cleanup-secret'),
    ('photo_hash_secret', 'local-photo-hash-secret'),
    ('retention_cleanup_secret', 'local-retention-cleanup-secret'),
    ('health_check_secret', 'local-health-check-secret'),
    ('moderator_alerts_secret', 'local-moderator-alerts-secret')
  ) as v (name, value) loop
    if not exists (select 1 from vault.secrets where name = s.name) then
      perform vault.create_secret(s.value, s.name);
    end if;
  end loop;
end $$;
