-- A block cancels the pair's scheduled meetings on behalf of the blocker (meetings.cancelled_by),
-- so the refund rule treats it like her own cancel (D14): a payer who skipped the call cannot
-- block the woman who came to get her credit back, while a payer who is blocked is refunded.
create or replace function public.after_block() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.connection_requests
  set status = 'declined', responded_at = now()
  where status in ('pending', 'accepted')
    and ((owner_id = new.blocker_id and requester_id = new.blocked_id)
      or (owner_id = new.blocked_id and requester_id = new.blocker_id));
  update public.meetings
  set status = 'cancelled', cancelled_by = new.blocker_id
  where status = 'scheduled'
    and ((owner_id = new.blocker_id and requester_id = new.blocked_id)
      or (owner_id = new.blocked_id and requester_id = new.blocker_id));
  return new;
end $$;

comment on column public.meetings.cancelled_by is
  'Who cancelled: set by cancel_meeting and by a block (the blocker); null for a suspension or a pause.';
