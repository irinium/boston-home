// The community rules a member accepts before publishing a listing or sending a request.
// The texts live in i18n (`rules.items.*`); their version must match the server's
// `app_settings.community_rules_version`. Raise both together when the rules change.

export const COMMUNITY_RULES_VERSION = 1;

export const RULE_KEYS = ['womenOnly', 'adultsOnly', 'noCommerce', 'noInsults', 'noChildFaces'] as const;
export type RuleKey = (typeof RULE_KEYS)[number];

export type RulesStatus = { current_version: number; accepted: boolean; accepted_at: string | null };

/** `accept`: show the rules; `update_app`: the server has newer rules than this app can show. */
export type RulesNeed = 'none' | 'accept' | 'update_app';

export function rulesNeed(status: RulesStatus, appVersion = COMMUNITY_RULES_VERSION): RulesNeed {
  if (status.accepted) return 'none';
  return status.current_version === appVersion ? 'accept' : 'update_app';
}

export type GatePorts = {
  status(): Promise<RulesStatus>;
  /** Opens the rules screen (or explains that the app needs an update). */
  ask(need: Exclude<RulesNeed, 'none'>): void;
};

/**
 * True when the action may go ahead. When the status cannot be read, the action goes ahead:
 * the database enforces the gate anyway, and a network error is not a reason to send her
 * to the rules screen.
 */
export async function ensureRulesAccepted(ports: GatePorts): Promise<boolean> {
  const status = await ports.status().catch(() => null);
  if (!status) return true;
  const need = rulesNeed(status);
  if (need === 'none') return true;
  ports.ask(need);
  return false;
}

/** Both boxes must be ticked on purpose; nothing is pre-ticked. */
export function canSubmit(adult: boolean, rules: boolean): boolean {
  return adult && rules;
}
