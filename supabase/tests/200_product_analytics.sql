-- Product analytics: daily totals per event, counted by triggers, read only by moderators.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

reset role;
select set_config('request.jwt.claims', '{"aal": "aal2"}', false);
create temp table metrics_before as
select metric, count from public.analytics_daily where day = (now() at time zone 'UTC')::date;
create function t.counted(p_metric text) returns integer language sql as $$
  select coalesce((select count from public.analytics_daily
                   where day = (now() at time zone 'UTC')::date and metric = p_metric::public.analytics_metric), 0)
       - coalesce((select count from metrics_before where metric = p_metric::public.analytics_metric), 0);
$$;

-- sign-ups and listings
insert into auth.users (id) values ('00000000-0000-0000-0000-000000000071'), ('00000000-0000-0000-0000-000000000072');
-- Requests reach only listings whose owner gave the art. 9 consent (190_community_rules.sql).
insert into public.listing_consents (user_id, policy_version) values ('00000000-0000-0000-0000-000000000071', 1);
select t.ok(t.counted('sign_up') = 2, 'each new account counts as a sign-up');
insert into public.listings (owner_id, status, title, country_code, city)
values ('00000000-0000-0000-0000-000000000071', 'draft', 'Room by the river', 'PL', 'Kraków');
select t.ok(t.counted('listing_published') = 0, 'a draft is not a published listing');
update public.listings set status = 'active' where owner_id = '00000000-0000-0000-0000-000000000071';
update public.listings set title = 'Room by the old river' where owner_id = '00000000-0000-0000-0000-000000000071';
select t.ok(t.counted('listing_published') = 1, 'publishing counts once, edits do not');
update public.listings set status = 'paused' where owner_id = '00000000-0000-0000-0000-000000000071';
update public.listings set status = 'active' where owner_id = '00000000-0000-0000-0000-000000000071';
select t.ok(t.counted('listing_published') = 2, 'republishing counts again');

-- requests and meetings
insert into public.connection_requests (listing_id, owner_id, requester_id, message)
select id, owner_id, '00000000-0000-0000-0000-000000000072', '' from public.listings
where owner_id = '00000000-0000-0000-0000-000000000071';
select t.ok(t.counted('request_sent') = 1 and t.counted('request_accepted') = 0, 'a sent request counts');
update public.connection_requests set status = 'accepted' where requester_id = '00000000-0000-0000-0000-000000000072';
update public.connection_requests set message = 'hi' where requester_id = '00000000-0000-0000-0000-000000000072';
select t.ok(t.counted('request_accepted') = 1, 'accepting counts once');
insert into public.meetings (request_id, owner_id, requester_id, starts_at, ends_at)
select id, owner_id, requester_id, now() - interval '1 hour', now() - interval '30 minutes' from public.connection_requests
where requester_id = '00000000-0000-0000-0000-000000000072';
select t.ok(t.counted('meeting_booked') = 1 and t.counted('meeting_met') = 0, 'a booked meeting counts');
update public.meetings set status = 'missed' where requester_id = '00000000-0000-0000-0000-000000000072';
select t.ok(t.counted('meeting_met') = 0, 'a missed meeting is not met');
update public.meetings set status = 'completed' where requester_id = '00000000-0000-0000-0000-000000000072';
select t.ok(t.counted('meeting_met') = 1, 'a meeting both women joined counts as met');

-- no personal data, and the totals outlive the account
select t.ok((select array_agg(column_name::text order by ordinal_position) from information_schema.columns
  where table_schema = 'public' and table_name = 'analytics_daily') = '{day,metric,count}', 'only day, event and count are stored');
delete from auth.users where id in ('00000000-0000-0000-0000-000000000071', '00000000-0000-0000-0000-000000000072');
select t.ok(t.counted('sign_up') = 2 and t.counted('meeting_met') = 1, 'deleting accounts keeps the totals');

-- access
select t.as_user('00000000-0000-0000-0000-000000000001');
select t.ok(t.err('authenticated', $q$ select count(*) from public.analytics_daily $q$) like '%permission denied%',
  'members cannot read the totals');
select t.ok(t.err('authenticated', $q$ select * from public.admin_analytics(current_date - 7, current_date) $q$) like '%not_admin%',
  'members cannot call admin_analytics');
select t.ok(t.err('authenticated', $q$ select public.count_event('sign_up') $q$) like '%permission denied%',
  'members cannot add to the totals');
select t.ok(t.err('anon', $q$ select * from public.admin_analytics(current_date - 7, current_date) $q$) like '%permission denied%',
  'guests cannot call admin_analytics');
select t.as_user('00000000-0000-0000-0000-000000000010');
create temp table seen_analytics as select * from public.admin_analytics((now() at time zone 'UTC')::date - 1, (now() at time zone 'UTC')::date);
select t.ok((select count from seen_analytics where metric = 'meeting_met' and day = (now() at time zone 'UTC')::date)
  >= 1, 'a moderator reads the daily totals');
select t.ok(t.err('authenticated', $q$ select * from public.admin_analytics(current_date, current_date - 1) $q$) like '%invalid_range%'
  and t.err('authenticated', $q$ select * from public.admin_analytics(current_date - 400, current_date) $q$) like '%invalid_range%',
  'the range must be in order and at most a year');

reset role;
