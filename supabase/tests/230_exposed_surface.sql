-- T57: what the Data API exposes in `public`. A new table, view or function must not widen it by accident.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

reset role;

-- Every table in public has Row Level Security on.
select t.ok(
  (select coalesce(string_agg(c.relname, ', ' order by c.relname), '') from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity) = '',
  'every public table has RLS on');

-- A view runs with its owner's rights unless security_invoker is set, which skips RLS. So a view the
-- client roles can read must be security_invoker.
select t.ok(
  (select coalesce(string_agg(c.relname, ', ' order by c.relname), '') from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm')
     and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'select'))
     and not coalesce('security_invoker=true' = any (c.reloptions), false)) = '',
  'client-readable public views are security_invoker');

-- A SECURITY DEFINER function with no fixed search_path can be hijacked through objects on the path.
select t.ok(
  (select coalesce(string_agg(p.proname, ', ' order by p.proname), '') from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')) = '',
  'SECURITY DEFINER functions set search_path');

-- Supabase grants EXECUTE on new public functions to anon by default, so a migration must revoke it.
-- Signed-out callers may run only the functions below. Trigger functions are left out: PostgREST
-- cannot call them. To add one, check that it reveals nothing to a stranger and add it here in review.
create temp table t57_anon_allowed (name text primary key);
insert into t57_anon_allowed values
  ('contains_contact_info'),
  ('listing_text_key'),
  ('meeting_window'),
  ('moderator_alert_retry_after'),
  ('report_reminder_after'),
  ('report_response_target'),
  ('search_listings'),
  ('suspension_bans_device'),
  ('unsubscribe_emails'),
  ('valid_country_codes');

select t.ok(
  (select coalesce(string_agg(distinct p.proname, ', ' order by p.proname), '') from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.prorettype <> 'trigger'::regtype
     and has_function_privilege('anon', p.oid, 'execute')
     and p.proname not in (select name from t57_anon_allowed)) = '',
  'anon can execute only the reviewed public functions');

-- Of those, only these two run with the owner's rights: the guest showcase and the email unsubscribe link.
select t.ok(
  (select coalesce(string_agg(distinct p.proname, ', ' order by p.proname), '') from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prosecdef
     and p.prorettype <> 'trigger'::regtype
     and has_function_privilege('anon', p.oid, 'execute')) = 'search_listings, unsubscribe_emails',
  'anon can execute only two SECURITY DEFINER functions');

-- The check itself works: a new function without a revoke is caught.
create function public.t57_probe() returns int language sql as $$ select 1 $$;
select t.ok(has_function_privilege('anon', 'public.t57_probe()', 'execute'), 'default privileges reach a new function');
drop function public.t57_probe();
drop table t57_anon_allowed;
