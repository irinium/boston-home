// Safety tips and the checklist shown before the first video meeting with a person.
// Texts live in i18n (`safety.tips.*`, `safety.checklist.*`).

export const SAFETY_TIP_KEYS = ['publicPlace', 'noMoney', 'noAddress', 'tellFriend', 'trustYourself', 'reportBlock'] as const;
export type SafetyTipKey = (typeof SAFETY_TIP_KEYS)[number];

export const CHECKLIST_KEYS = ['noMoney', 'noAddress', 'publicPlace', 'toldSomeone'] as const;
export type ChecklistKey = (typeof CHECKLIST_KEYS)[number];
export type Checklist = Record<ChecklistKey, boolean>;

export const EMPTY_CHECKLIST: Checklist = { noMoney: false, noAddress: false, publicPlace: false, toldSomeone: false };

/** Every item must be ticked on purpose before the call opens. */
export function isComplete(checklist: Checklist): boolean {
  return CHECKLIST_KEYS.every((key) => checklist[key]);
}

export type MeetingRef = { id: string; starts_at: string; owner_id: string; requester_id: string };

export function counterpart(meeting: MeetingRef, me: string): string {
  return meeting.owner_id === me ? meeting.requester_id : meeting.owner_id;
}

export type ChecklistPorts = {
  /** Whether she already had a completed meeting with `otherId` before `beforeIso`. */
  hasMetBefore(otherId: string, beforeIso: string): Promise<boolean>;
};

/**
 * Whether to show the checklist before joining. Shown for the first meeting with a person,
 * once per meeting and app session (`confirmed`). When the history cannot be read, it is shown:
 * one extra checklist is cheaper than a missed one.
 */
export async function needsChecklist(
  ports: ChecklistPorts,
  meeting: MeetingRef,
  me: string,
  confirmed: ReadonlySet<string>,
): Promise<boolean> {
  if (confirmed.has(meeting.id)) return false;
  const metBefore = await ports.hasMetBefore(counterpart(meeting, me), meeting.starts_at).catch(() => false);
  return !metBefore;
}
