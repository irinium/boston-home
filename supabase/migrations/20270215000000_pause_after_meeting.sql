-- B22: "met" is a property of the pair, not of one request. After a pause and republish the pair
-- sends a new request; a call they had through the old one must still count, or the next meeting
-- is free again (meeting_cost) and a later pause gives the credit of an accepted new request back (D13).
-- request_met keeps its name and callers, and now answers for the pair of the request.

-- The two women have met in a call at least once, in either role and through any request.
create function public.pair_met(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.meetings m
    where ((m.owner_id = p_a and m.requester_id = p_b) or (m.owner_id = p_b and m.requester_id = p_a))
      and m.status <> 'cancelled' and public.both_joined(m.id)
  );
$$;
revoke all on function public.pair_met(uuid, uuid) from public, anon, authenticated;

-- The pair of this request has met in a call at least once, through this or an earlier request.
create or replace function public.request_met(p_request_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select public.pair_met(r.owner_id, r.requester_id) from public.connection_requests r where r.id = p_request_id
  ), false);
$$;

-- A pending request was never accepted, so nothing has happened through it yet: a pause or a
-- delete always gives its credit back, also to a pair that met through an earlier request. Only
-- an accepted request of a pair that met keeps its credit (D13).
create or replace function public.end_listing_requests(p_listing_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in
    with open_requests as (
      select id, status as was from public.connection_requests
      where listing_id = p_listing_id and status in ('pending', 'accepted')
      for update
    )
    update public.connection_requests c set status = 'declined', responded_at = now()
    from open_requests o where c.id = o.id
    returning c.id, o.was
  loop
    update public.meetings set status = 'cancelled'
    where request_id = r.id and status = 'scheduled' and not public.both_joined(id);
    if r.was = 'pending' or not public.request_met(r.id) then
      perform public.refund_request_credit(r.id, 'refund_declined');
    end if;
  end loop;
end $$;
