// Use case behind the `retention-cleanup` Edge Function (see the data retention migration):
// deletes accounts that stayed inactive through the 6-month grace period after their warning
// email. The email itself is sent by the transactional emails (T29) from `inactivity_notices_due`,
// which then calls `mark_inactivity_notified`. It depends only on the ports below, so the Deno
// entry point stays thin and this logic is covered by Jest.

export type RetentionPorts = {
  /** `inactive_accounts_due`: notified accounts whose grace period ran out without activity, oldest first. */
  dueAccounts(limit: number): Promise<string[]>;
  /** `is_due_for_deletion`: re-checked right before deleting, in case she came back meanwhile. */
  isStillDue(userId: string): Promise<boolean>;
  /** Removes her photos and the auth user (which cascades to every table). */
  deleteAccount(userId: string): Promise<void>;
  log(message: string, detail?: unknown): void;
};

export type RetentionResult = { deleted: number; kept: number; failed: number };

/** Deletes up to `limit` due accounts one by one; a failure is logged and retried on the next run. */
export async function deleteInactiveAccounts(ports: RetentionPorts, limit = 50): Promise<RetentionResult> {
  const result: RetentionResult = { deleted: 0, kept: 0, failed: 0 };
  for (const userId of await ports.dueAccounts(limit)) {
    try {
      if (!(await ports.isStillDue(userId))) {
        result.kept++;
        continue;
      }
      await ports.deleteAccount(userId);
      result.deleted++;
    } catch (e) {
      result.failed++;
      ports.log('retention delete failed', { userId, error: String(e) });
    }
  }
  return result;
}
