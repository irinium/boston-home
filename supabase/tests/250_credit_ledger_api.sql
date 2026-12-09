-- T10: one credit ledger API. spend_credit, refund_credit and post_credit are the only writers of
-- credit_ledger, and spend once and refund once hold in the database whatever the caller does.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

reset role;
select t.as_user(null);
create function t.t10_uid(p text) returns uuid language sql as $$ select ('00000000-0000-0000-0010-0000000000' || p)::uuid $$;
insert into auth.users (id, created_at) select t.t10_uid(n), now() - interval '30 days' from unnest(array['f1', 'f2']) n;
select public.post_credit(t.t10_uid('f1'), 2, 'admin_adjustment');

-- ---------------------------------------------------------------- one writer
select t.ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname not in ('spend_credit', 'refund_credit', 'post_credit')
    and p.prosrc ~* '(insert\s+into|update|delete\s+from)\s+public\.credit_ledger'
), 'no database function but the ledger API writes to credit_ledger');

-- ---------------------------------------------------------------- spend_credit
create temp table t10 (name text primary key, id uuid not null default gen_random_uuid());
insert into t10 (name) values ('req'), ('req2'), ('meeting'), ('poor'), ('unknown');

select t.ok(t.err('service_role', format($q$ select public.spend_credit(%L, 'request_sent', %L) $q$,
  t.t10_uid('f1'), (select id from t10 where name = 'req'))) is null, 'spend_credit takes a credit');
select t.ok(public.credit_balance(t.t10_uid('f1')) = 1, 'the balance goes down by one');
select t.ok(t.err('service_role', format($q$ select public.spend_credit(%L, 'request_sent', %L) $q$,
  t.t10_uid('f1'), (select id from t10 where name = 'req'))) like '%already_spent%', 'one ref is spent once');
select t.ok(t.err('service_role', format($q$ select public.spend_credit(%L, 'meeting_booked', %L, 2) $q$,
  t.t10_uid('f1'), (select id from t10 where name = 'poor'))) like '%insufficient_credits%',
  'a spend larger than the balance is refused');
select t.ok(t.err('service_role', format($q$ select public.spend_credit(%L, 'meeting_booked', %L) $q$,
  t.t10_uid('f1'), (select id from t10 where name = 'meeting'))) is null, 'the last credit can be spent');
select t.ok(public.credit_balance(t.t10_uid('f1')) = 0
  and not exists (select 1 from public.credit_ledger where ref_id = (select id from t10 where name = 'poor')),
  'a refused spend writes nothing');
select t.ok(t.err('service_role', format($q$ select public.spend_credit(%L, 'request_sent', %L) $q$,
  t.t10_uid('f1'), (select id from t10 where name = 'req2'))) like '%insufficient_credits%', 'an empty balance cannot spend');
select t.ok(t.err('service_role', format($q$ select public.spend_credit(%L, 'purchase', gen_random_uuid()) $q$,
  t.t10_uid('f1'))) like '%not_a_spend_reason%', 'spend_credit takes only spend reasons');
select t.ok(t.err('service_role', format($q$ select public.spend_credit(%L, 'request_sent', gen_random_uuid(), 0) $q$,
  t.t10_uid('f1'))) like '%invalid_spend%', 'spend_credit takes only a positive amount');
select t.ok(t.err('service_role', $q$ select public.spend_credit(null, 'request_sent', gen_random_uuid()) $q$)
  like '%invalid_spend%', 'spend_credit needs a user');
select t.ok(t.err('service_role', format($q$ select public.spend_credit(%L, 'request_sent', null) $q$,
  t.t10_uid('f1'))) like '%invalid_spend%', 'spend_credit needs a ref');

-- ---------------------------------------------------------------- refund_credit
select t.ok(public.refund_credit((select id from t10 where name = 'req'), 'refund_declined'), 'refund_credit gives a spend back');
select t.ok(public.credit_balance(t.t10_uid('f1')) = 1, 'to the user who paid it');
select t.ok(not public.refund_credit((select id from t10 where name = 'req'), 'refund_declined'), 'a second refund is a no-op');
select t.ok(not public.refund_credit((select id from t10 where name = 'req'), 'refund_expired'), 'also with another reason');
select t.ok(public.credit_balance(t.t10_uid('f1')) = 1
  and (select count(*) from public.credit_ledger where ref_id = (select id from t10 where name = 'req') and delta > 0) = 1,
  'one spend is refunded once');
select t.ok(not public.refund_credit((select id from t10 where name = 'unknown'), 'refund_withdrawn'), 'nothing spent, nothing refunded');
select t.ok(t.err('service_role', format($q$ select public.refund_credit(%L, 'refund_declined') $q$,
  (select id from t10 where name = 'meeting'))) like '%refund_reason_mismatch%', 'a meeting is not refunded as a request');
select t.ok(t.err('service_role', format($q$ select public.refund_credit(%L, 'purchase') $q$,
  (select id from t10 where name = 'meeting'))) like '%not_a_refund_reason%', 'refund_credit takes only refund reasons');
select t.ok(public.refund_credit((select id from t10 where name = 'meeting'), 'refund_meeting_missed')
  and not public.refund_credit((select id from t10 where name = 'meeting'), 'refund_meeting_cancelled'),
  'a meeting is refunded as missed or cancelled, never both');
select public.spend_credit(t.t10_uid('f1'), 'request_sent', (select id from t10 where name = 'req2'));
select public.refund_request_credit((select id from t10 where name = 'req2'), 'refund_withdrawn');
select public.refund_request_credit((select id from t10 where name = 'req2'), 'refund_expired');
select t.ok(public.credit_balance(t.t10_uid('f1')) = 2, 'refund_request_credit refunds once through the API');

-- ---------------------------------------------------------------- post_credit
select t.ok(t.err('service_role', format($q$ select public.post_credit(%L, -1, 'request_sent', gen_random_uuid()) $q$,
  t.t10_uid('f2'))) like '%use_spend_or_refund_credit%', 'post_credit refuses spends');
select t.ok(t.err('service_role', format($q$ select public.post_credit(%L, 1, 'refund_declined', gen_random_uuid()) $q$,
  t.t10_uid('f2'))) like '%use_spend_or_refund_credit%', 'post_credit refuses refunds of spends');
select t.ok(t.err('service_role', format($q$
  select public.post_credit(%1$L, 5, 'purchase', %2$L), public.post_credit(%1$L, -5, 'refund', %2$L),
         public.post_credit(%1$L, 5, 'refund_reversed', %2$L), public.post_credit(%1$L, -5, 'refund', %2$L)
$q$, t.t10_uid('f2'), (select id from t10 where name = 'unknown'))) is null,
  'a store refund and its reversal may alternate for one purchase');
select t.ok(t.err('service_role', format($q$ select public.post_credit(%L, 5, 'purchase', %L) $q$,
  t.t10_uid('f2'), (select id from t10 where name = 'unknown'))) like '%credit_ledger_ref_reason_once%',
  'a purchase is granted once');
select t.ok(t.err('service_role', format($q$
  select public.post_credit(%1$L, 1, 'admin_adjustment', %2$L), public.post_credit(%1$L, 1, 'admin_adjustment', %2$L),
         public.post_credit(%1$L, 1, 'monthly_listing_bonus', %2$L), public.post_credit(%1$L, 1, 'monthly_listing_bonus', %2$L)
$q$, t.t10_uid('f2'), (select id from t10 where name = 'req2'))) is null,
  'adjustments and bonuses may repeat for one ref');

-- ---------------------------------------------------------------- guarantees without the API
select t.ok(t.err('service_role', format($q$
  insert into public.credit_ledger (user_id, delta, reason, ref_id) values (%L, -1, 'request_sent', %L)
$q$, t.t10_uid('f1'), (select id from t10 where name = 'req'))) like '%credit_ledger_ref_reason_once%',
  'the database refuses a second spend of one ref');
select t.ok(t.err('service_role', format($q$
  insert into public.credit_ledger (user_id, delta, reason, ref_id) values (%L, 1, 'refund_expired', %L)
$q$, t.t10_uid('f1'), (select id from t10 where name = 'req'))) like '%credit_ledger_refund_once%',
  'the database refuses a second refund of one spend');

-- ---------------------------------------------------------------- clients
select t.as_user(t.t10_uid('f1'));
select t.ok(t.err('authenticated', format($q$ select public.post_credit(%L, 100, 'admin_adjustment') $q$, t.t10_uid('f1')))
  like '%permission denied%', 'clients cannot post credits');
select t.ok(t.err('authenticated', format($q$ select public.refund_credit(%L, 'refund_declined') $q$,
  (select id from t10 where name = 'req2'))) like '%permission denied%', 'clients cannot refund');
select t.ok(t.err('authenticated', format($q$ select public.spend_credit(%L, 'request_sent', gen_random_uuid()) $q$,
  t.t10_uid('f2'))) like '%permission denied%', 'clients cannot spend for someone else');
select t.as_user(null);
reset role;
