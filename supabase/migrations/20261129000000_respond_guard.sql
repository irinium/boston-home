-- respond_to_request: accepting needs both women able to meet (can_meet: neither suspended,
-- no block). A suspension already declines and withdraws her open requests; this closes the
-- remaining window and keeps one guard for every interaction. Declining stays allowed.
create or replace function public.respond_to_request(p_request_id uuid, p_accept boolean)
returns public.request_status
language plpgsql security definer set search_path = '' as $$
declare
  req public.connection_requests;
  new_status public.request_status;
begin
  select * into req from public.connection_requests where id = p_request_id for update;
  if not found or req.owner_id <> auth.uid() then
    raise exception 'request_not_found' using errcode = 'P0002';
  end if;
  if req.status <> 'pending' then
    raise exception 'request_not_pending' using errcode = '22023';
  end if;
  if p_accept and not public.can_meet(req.owner_id, req.requester_id) then
    raise exception 'cannot_meet' using errcode = '42501';
  end if;
  new_status := case when p_accept then 'accepted' else 'declined' end;
  update public.connection_requests set status = new_status, responded_at = now() where id = p_request_id;
  if not p_accept then
    perform public.refund_request_credit(p_request_id, 'refund_declined');
  end if;
  return new_status;
end $$;
