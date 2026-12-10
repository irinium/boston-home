-- B48: my_account() also says where her profile photo stands in moderation, so the app can
-- tell "your photo is being reviewed" apart from "add a photo". Until a moderator approves the
-- photo she is not trusted (is_trusted), and the app used to ask her to add a photo she had.
--
-- photo_status:
--   'none'      no profile photo, and the last one was not rejected
--   'pending'   a photo waiting for a moderator (also when its review row is missing: not approved)
--   'approved'  the current photo is approved
--   'rejected'  a moderator rejected her last photo (decide_photo clears photo_path then)
create or replace function public.my_account() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id,
    'display_name', p.display_name,
    'verification_status', p.verification_status,
    'trusted', public.is_trusted(p.id),
    'photo_path', p.photo_path,
    'photo_status', case
      when p.photo_path is not null then coalesce(
        (select r.status::text from public.photo_reviews r
         where r.bucket_id = 'profile-photos' and r.path = p.photo_path),
        'pending')
      when (select r.status from public.photo_reviews r
            where r.bucket_id = 'profile-photos' and r.owner_id = p.id
            order by r.created_at desc limit 1) = 'rejected' then 'rejected'
      else 'none'
    end,
    'age_band', p.age_band,
    'languages', p.languages,
    'is_suspended', p.is_suspended,
    'credits', public.credit_balance(p.id),
    'has_listing', exists (select 1 from public.listings l where l.owner_id = p.id)
  )
  from public.profiles p where p.id = auth.uid();
$$;
