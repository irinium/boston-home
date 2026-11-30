-- B21: deleting a listing (by its owner, or with her account) ends its requests the same way as
-- pausing it (D13), before the rows are cascaded away. Senders who have not met get their request
-- credit back, and scheduled meetings that both women have not joined are cancelled, so paid ones
-- are refunded by the meeting triggers. Without this the cascade removed the rows with no refund.

-- One place for "this listing keeps no open requests", used by the pause and the delete triggers.
create function public.end_listing_requests(p_listing_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in
    update public.connection_requests set status = 'declined', responded_at = now()
    where listing_id = p_listing_id and status in ('pending', 'accepted')
    returning id
  loop
    update public.meetings set status = 'cancelled'
    where request_id = r.id and status = 'scheduled' and not public.both_joined(id);
    if not public.request_met(r.id) then
      perform public.refund_request_credit(r.id, 'refund_declined');
    end if;
  end loop;
end $$;
revoke all on function public.end_listing_requests(uuid) from public, anon, authenticated;

create or replace function public.end_requests_when_listing_inactive() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'active' and new.status <> 'active' then
    perform public.end_listing_requests(new.id);
  end if;
  return new;
end $$;

-- Runs before the cascade, also when the listing goes with its owner's account. The owner's
-- profile is already gone then, and every refund goes to a sender, whose profile still exists.
create function public.end_requests_on_listing_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.end_listing_requests(old.id);
  return old;
end $$;
revoke all on function public.end_requests_on_listing_delete() from public, anon, authenticated;

create trigger listings_end_requests_on_delete before delete on public.listings
  for each row execute function public.end_requests_on_listing_delete();

-- The cancellations above can notify the owner while her account is being deleted, after her
-- profile is gone; the outbox row would break the deletion (FK), so a gone account gets nothing.
create or replace function public.enqueue_notification(
  p_user uuid, p_kind public.notification_kind, p_ref uuid, p_send_after timestamptz default now()
) returns void
language sql security definer set search_path = '' as $$
  insert into public.notification_outbox (user_id, kind, ref_id, send_after)
  select p_user, p_kind, p_ref, p_send_after
  where exists (select 1 from public.profiles where id = p_user)
  on conflict (user_id, kind, ref_id) do nothing;
$$;
