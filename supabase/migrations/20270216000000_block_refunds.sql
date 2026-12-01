-- B24: a block declines the pair's open requests, but gave no credit back, while every other
-- decline does (respond_to_request, a pause, a listing delete, a suspension). Now the sender gets
-- the request credit back once:
-- - a pending request, whoever blocks (the sender could have withdrawn it for a refund anyway);
-- - an accepted request only when the owner blocks and the pair has not met, as with a pause (D13).
--   A sender who blocks the owner of an accepted request keeps no refund: she cannot withdraw an
--   accepted request, and a block by the payer counts as her own cancel (D14).
-- Meetings are cancelled as before, on behalf of the blocker (meetings.cancelled_by), so paid ones
-- are refunded by the meeting triggers (D14).
--
-- The refunds are decided before the meetings are cancelled: a call the pair is in right now
-- must still count as met, which it stops doing once the meeting is cancelled.
create or replace function public.after_block() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in
    with open_requests as (
      select id, status as was from public.connection_requests
      where status in ('pending', 'accepted')
        and ((owner_id = new.blocker_id and requester_id = new.blocked_id)
          or (owner_id = new.blocked_id and requester_id = new.blocker_id))
      for update
    )
    update public.connection_requests c set status = 'declined', responded_at = now()
    from open_requests o where c.id = o.id
    returning c.id, c.owner_id, o.was
  loop
    if r.was = 'pending' or (r.owner_id = new.blocker_id and not public.request_met(r.id)) then
      perform public.refund_request_credit(r.id, 'refund_declined');
    end if;
  end loop;
  update public.meetings
  set status = 'cancelled', cancelled_by = new.blocker_id
  where status = 'scheduled'
    and ((owner_id = new.blocker_id and requester_id = new.blocked_id)
      or (owner_id = new.blocked_id and requester_id = new.blocker_id));
  return new;
end $$;
