-- Waitlist landing page (T26): double opt-in, attempt limits, confirm, remove and prune.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

reset role;
-- T26: waitlist (double opt-in)
create function t.wl(p_email text, p_client text, p_token text, p_locale text default 'uk') returns text
language plpgsql as $$
begin
  return public.waitlist_request(p_email, p_locale, p_client, sha256(convert_to(p_token, 'UTF8')))::text;
exception when others then
  return sqlerrm;
end $$;
create function t.tok(n int) returns text language sql as $$ select 'token-' || lpad(n::text, 40, '0') $$;

select t.ok(t.wl('  Olena@Example.COM ', 'ip-a', t.tok(1)) = 'true', 'a new address gets a confirmation mail');
select t.ok((select locale = 'uk' and confirmed_at is null from public.waitlist where email = 'olena@example.com'),
  'the address is stored trimmed, lower-cased and unconfirmed');
select t.ok(t.wl('olena@example.com', 'ip-b', t.tok(2), 'en') = 'false',
  'a second sign-up within a day sends no second mail (no inbox flooding)');
select t.ok((select token_hash = sha256(convert_to(t.tok(1), 'UTF8')) and locale = 'uk' from public.waitlist where email = 'olena@example.com'),
  'and changes nothing, so the first link still works');
select t.ok(t.wl('not-an-email', 'ip-a', t.tok(3)) like '%invalid_email%', 'a malformed address is refused');
select t.ok(t.wl(repeat('a', 250) || '@x.io', 'ip-a', t.tok(3)) like '%invalid_email%', 'an over-long address is refused');
select t.ok(t.wl('a@b.io', 'ip-a', t.tok(3), 'de') like '%invalid_locale%', 'an unknown language is refused');
select t.ok(t.wl('a@b.io', '', t.tok(3)) like '%invalid_request%', 'a request without a visitor key is refused');

-- Confirming
select t.ok(t.err('anon', $q$ select public.confirm_waitlist('wrong-token-0000000000000000000000000') $q$) is null
  and not public.confirm_waitlist('wrong-token-0000000000000000000000000'), 'an unknown link confirms nothing');
select t.ok(not public.confirm_waitlist('short'), 'a malformed link confirms nothing');
select t.ok((select r from (select public.confirm_waitlist(t.tok(1)) r) x), 'the link from the mail confirms her address');
select t.ok((select confirmed_at is not null from public.waitlist where email = 'olena@example.com'), 'she is confirmed');
select t.ok(public.confirm_waitlist(t.tok(1)), 'opening the link again still says confirmed');
select t.ok(t.wl('olena@example.com', 'ip-c', t.tok(4)) = 'false', 'a confirmed address gets no more confirmation mails');

-- Unconfirmed addresses expire; the per-address mail gap reopens after a day.
select t.wl('nina@example.com', 'ip-c', t.tok(5));
update public.waitlist set created_at = now() - interval '49 hours', mailed_at = now() - interval '49 hours' where email = 'nina@example.com';
select t.ok(not public.confirm_waitlist(t.tok(5)), 'a link older than 48 hours no longer confirms');
select public.prune_waitlist();
select t.ok(not exists (select 1 from public.waitlist where email = 'nina@example.com'), 'unconfirmed addresses are deleted after 48 hours');

select t.wl('iva@example.com', 'ip-d', t.tok(6));
update public.waitlist set mailed_at = now() - interval '25 hours' where email = 'iva@example.com';
select t.ok(t.wl('iva@example.com', 'ip-d', t.tok(7)) = 'true', 'after a day an unconfirmed address can get a fresh link');
select t.ok(not public.confirm_waitlist(t.tok(6)) and public.confirm_waitlist(t.tok(7)), 'only the newest link works');

select t.wl('mila@example.com', 'ip-e', t.tok(8));
select public.waitlist_mail_failed(sha256(convert_to(t.tok(8), 'UTF8')));
select t.ok(t.wl('mila@example.com', 'ip-e', t.tok(9)) = 'true', 'when the mail could not be sent, she can try again at once');

-- Limits count attempts per visitor, never stored rows: no answer depends on who is listed.
select t.ok(t.wl('x' || g || '@example.com', 'ip-f', t.tok(100 + g)) = 'true', 'attempt ' || g || ' of the hour goes through')
  from generate_series(1, public.waitlist_attempts_per_hour()) g;
select t.ok(t.wl('olena@example.com', 'ip-f', t.tok(200)) like '%waitlist_busy%'
  and t.wl('new-person@example.com', 'ip-f', t.tok(201)) like '%waitlist_busy%',
  'above the hourly limit a visitor is refused the same way for listed and new addresses');
select t.ok(t.wl('someone@example.com', 'ip-g', t.tok(202)) = 'true', 'other visitors are not affected');
update public.waitlist_attempts set window_start = window_start - interval '1 hour' where bucket = 'client:ip-f';
select t.ok(t.wl('later@example.com', 'ip-f', t.tok(203)) = 'true', 'the limit frees up the next hour');

-- Leaving
select t.ok(t.err('anon', format('select public.leave_waitlist(%L)', t.tok(1))) is null, 'a guest can remove herself with her link');
select t.ok(not exists (select 1 from public.waitlist where email = 'olena@example.com'), 'and the address is deleted');
select t.ok(t.err('anon', $q$ select public.leave_waitlist('nobody-0000000000000000000000000000000') $q$) is null,
  'an unknown link answers the same way');

-- Access
select t.ok(t.err('anon', 'select * from public.waitlist') like '%permission denied%', 'guests cannot read the waitlist');
select t.ok(t.err('authenticated', 'select * from public.waitlist_attempts') like '%permission denied%', 'members cannot read the counters');
select t.ok(t.err('anon', $q$ select public.waitlist_request('a@b.io', 'uk', 'ip', sha256('x'::bytea)) $q$) like '%permission denied%',
  'guests cannot call the sign-up step directly (it must go through the function)');
select t.ok(t.err('anon', $q$ select public.waitlist_mail_failed(sha256('x'::bytea)) $q$) like '%permission denied%',
  'guests cannot reset the mail gap');
select t.ok(t.err('anon', 'select * from public.waitlist_size()') like '%permission denied%', 'guests cannot count the waitlist');
select t.ok((select sum(people) from public.waitlist_size()) = (select count(*) from public.waitlist where confirmed_at is not null),
  'the team count includes confirmed addresses only');

