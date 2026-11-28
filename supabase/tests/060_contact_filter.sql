-- contains_contact_info: what counts as contact details.
-- Runs after the earlier files in this folder, in one psql session (scripts/test-db.sh).

select t.ok(public.contains_contact_info('пиши на anna.k@gmail.com'), 'filter: email');
select t.ok(public.contains_contact_info('insta: anna_k'), 'filter: insta');
select t.ok(public.contains_contact_info('мій тг anna'), 'filter: тг');
select t.ok(public.contains_contact_info('@anna_kyiv'), 'filter: handle');
select t.ok(not public.contains_contact_info('У мене двоє дітей, 4 і 7 років, і кіт.'), 'filter: no false positive on ordinary text');
select t.ok(not public.contains_contact_info('Працюю в стартапі, люблю театр.'), 'filter: no false positive on "стартапі"');
