-- Moderator alerts (T45): serious reports email the moderators once on arrival and once more
-- after 18 hours if still open. Runs after the earlier files, in one psql session.

-- ---------------------------------------------------------------- moderator alerts (T45)
reset role;
select t.as_user(null);
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d5', 'hanna@example.com'),  -- reporter
  ('00000000-0000-0000-0000-0000000000d6', 'hedda@example.com'),  -- reported member
  ('00000000-0000-0000-0000-0000000000d7', 'Mod.One@Example.com'), -- moderator
  ('00000000-0000-0000-0000-0000000000d8', 'mod.two@example.com'), -- suspended moderator
  ('00000000-0000-0000-0000-0000000000d9', null);                  -- moderator without an address
create function t.alerts(p_report uuid) returns bigint language sql as $$
  select count(*) from public.moderator_alerts where report_id = p_report
$$;
create function t.alert(p_report uuid, p_kind text) returns public.moderator_alerts language sql as $$
  select * from public.moderator_alerts where report_id = p_report and kind = p_kind
$$;
create function t.report(p_reason public.report_reason, p_age interval default '0') returns uuid language sql as $$
  insert into public.reports (reporter_id, reported_id, reason, created_at)
  values ('00000000-0000-0000-0000-0000000000d5', '00000000-0000-0000-0000-0000000000d6', p_reason, now() - p_age)
  returning id
$$;
-- Earlier files leave serious reports of their own; these tests only look at their own rows.
create temp table mod_reports (name text primary key, id uuid);

insert into mod_reports values ('threat', t.report('threat')), ('scam', t.report('scam'));
select t.ok(t.alerts((select id from mod_reports where name = 'threat')) = 1
  and (t.alert((select id from mod_reports where name = 'threat'), 'new_report')).sent_at is null,
  'a serious report queues one alert for the moderators');
select t.ok(t.alerts((select id from mod_reports where name = 'scam')) = 0, 'a report that is not serious queues none');

-- Without a moderator, nothing is claimed and nothing is lost.
select t.ok(not public.moderator_alerts_due(), 'no moderator yet: the alert is not due');
select t.ok(not exists (select 1 from public.claim_moderator_alerts(100)), 'and nothing is claimed');
select t.ok(t.alerts((select id from mod_reports where name = 'threat')) = 1, 'the alert waits for a moderator');

insert into public.admin_users (user_id) values
  ('00000000-0000-0000-0000-0000000000d7'), ('00000000-0000-0000-0000-0000000000d8'), ('00000000-0000-0000-0000-0000000000d9');
update public.profiles set is_suspended = true where id = '00000000-0000-0000-0000-0000000000d8';
select t.ok(public.moderator_alert_recipients() = '{mod.one@example.com}',
  'recipients: moderators with an address who are not suspended, lower-cased');
select t.ok(public.moderator_alerts_due(), 'with a moderator the alert is due');

create temp table claimed as select * from public.claim_moderator_alerts(100);
select t.ok((select count(*) from claimed c join public.moderator_alerts m on m.id = c.id
             where m.report_id = (select id from mod_reports where name = 'threat')) = 1, 'the alert is claimed');
select t.ok((select c.respond_by - c.report_created_at from claimed c join public.moderator_alerts m on m.id = c.id
             where m.report_id = (select id from mod_reports where name = 'threat')) = interval '24 hours',
  'the claim names the 24-hour response deadline');
select t.ok((select bool_and(recipients = '{mod.one@example.com}') from claimed), 'with the recipients');
select t.ok(not exists (select 1 from public.claim_moderator_alerts(100) c
                        where c.id in (select id from claimed)), 'a claimed alert is locked for the next run');

-- A failed send retries later; a sent one is done.
select public.finish_moderator_alerts('{}', array(select id from claimed));
select t.ok((t.alert((select id from mod_reports where name = 'threat'), 'new_report')).next_attempt_at > now()
  and (t.alert((select id from mod_reports where name = 'threat'), 'new_report')).locked_until is null,
  'a failed send waits before the retry');
update public.moderator_alerts set next_attempt_at = now() where id in (select id from claimed);
select t.ok(exists (select 1 from public.claim_moderator_alerts(100) c where c.id in (select id from claimed)), 'and is claimed again');
select public.finish_moderator_alerts(array(select id from claimed), '{}');
select t.ok((t.alert((select id from mod_reports where name = 'threat'), 'new_report')).sent_at is not null
  and (t.alert((select id from mod_reports where name = 'threat'), 'new_report')).attempts = 2, 'a sent alert is marked sent');
select t.ok(not exists (select 1 from public.claim_moderator_alerts(100) c where c.id in (select id from claimed)), 'and never sent twice');

-- The 18-hour reminder
insert into mod_reports values ('old', t.report('stalking', interval '19 hours')), ('young', t.report('underage', interval '17 hours')),
  ('old_done', t.report('is_man', interval '20 hours')), ('old_minor', t.report('fake', interval '20 hours'));
update public.reports set status = 'resolved' where id = (select id from mod_reports where name = 'old_done');
select public.queue_overdue_report_alerts();
select t.ok((t.alert((select id from mod_reports where name = 'old'), 'overdue_report')).id is not null,
  'a serious report still open after 18 hours gets a reminder');
select t.ok((t.alert((select id from mod_reports where name = 'young'), 'overdue_report')).id is null, 'not before 18 hours');
select t.ok((t.alert((select id from mod_reports where name = 'old_done'), 'overdue_report')).id is null, 'not for a resolved report');
select t.ok(t.alerts((select id from mod_reports where name = 'old_minor')) = 0, 'not for a report that is not serious');
select t.ok(public.queue_overdue_report_alerts() = 0, 'the reminder is queued only once');

-- An alert for a report handled before sending is dropped.
select t.ok((t.alert((select id from mod_reports where name = 'old_done'), 'new_report')).id is not null, 'the resolved one had an alert queued');
truncate claimed;
insert into claimed select * from public.claim_moderator_alerts(100);
select t.ok((t.alert((select id from mod_reports where name = 'old_done'), 'new_report')).id is null,
  'and it is dropped at claim time once the report is resolved');
select t.ok((select count(*) from claimed c join public.moderator_alerts m on m.id = c.id
             where m.report_id in (select id from mod_reports where name in ('old', 'young'))) = 3,
  'the waiting reports are claimed oldest first');
select t.ok((select c.kind from claimed c join public.moderator_alerts m on m.id = c.id
             where m.report_id = (select id from mod_reports where name = 'old') order by c.id limit 1) = 'new_report',
  'arrival and reminder are separate alerts');

-- Failed sends keep retrying while the report is open, at most 15 minutes apart.
select t.ok(public.moderator_alert_retry_after(1) = interval '2 minutes'
  and public.moderator_alert_retry_after(3) = interval '8 minutes'
  and public.moderator_alert_retry_after(4) = interval '15 minutes'
  and public.moderator_alert_retry_after(40) = interval '15 minutes', 'retries back off up to 15 minutes');
update public.moderator_alerts set attempts = 50, locked_until = null, next_attempt_at = now()
where report_id = (select id from mod_reports where name = 'young');
truncate claimed;
insert into claimed select * from public.claim_moderator_alerts(100);
select t.ok(exists (select 1 from claimed c join public.moderator_alerts m on m.id = c.id
                    where m.report_id = (select id from mod_reports where name = 'young')), 'an alert never gives up while the report is open');

-- Health check: alerts unsent after 15 minutes for open reports are a backlog.
update public.moderator_alerts set created_at = now() - interval '20 minutes'
where report_id = (select id from mod_reports where name = 'young');
select t.ok((public.health_report() ->> 'moderator_alert_backlog')::int
            = (select count(*) from public.moderator_alerts m join public.reports r on r.id = m.report_id
               where m.sent_at is null and m.created_at < now() - interval '15 minutes' and r.status in ('open', 'reviewing'))
  and (public.health_report() ->> 'moderator_alert_backlog')::int >= 1, 'health_report counts overdue moderator alerts');
select t.ok(public.health_report() ? 'photo_hash_backlog', 'health_report keeps the earlier checks');

-- Sent alerts are pruned after 7 days.
update public.moderator_alerts set sent_at = now() - interval '8 days' where report_id = (select id from mod_reports where name = 'threat');
select public.prune_moderator_alerts();
select t.ok(t.alerts((select id from mod_reports where name = 'threat')) = 0, 'sent alerts are pruned after 7 days');
select t.ok(t.alerts((select id from mod_reports where name = 'young')) >= 1, 'unsent alerts for open reports stay');
select t.ok(t.alerts((select id from mod_reports where name = 'old')) = 2, 'recent ones stay');

-- Clients have no access.
select t.as_user('00000000-0000-0000-0000-0000000000d5');
select t.ok(t.err('authenticated', 'select * from public.moderator_alerts') like '%permission denied%', 'clients cannot read alerts');
select t.ok(t.err('authenticated', 'select * from public.claim_moderator_alerts(10)') like '%permission denied%', 'clients cannot claim alerts');
select t.ok(t.err('authenticated', 'select public.moderator_alert_recipients()') like '%permission denied%', 'clients cannot list moderator addresses');
select t.ok(t.err('anon', 'select public.queue_overdue_report_alerts()') like '%permission denied%', 'guests cannot queue reminders');
reset role;
select t.as_user(null);
drop table claimed;
-- Later files start without these moderators.
delete from public.admin_users where user_id in
  ('00000000-0000-0000-0000-0000000000d7', '00000000-0000-0000-0000-0000000000d8', '00000000-0000-0000-0000-0000000000d9');
