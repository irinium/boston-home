// When the app reports activity (so an account in use is never deleted for inactivity).

/** The server writes at most once an hour too; this just avoids pointless calls. */
export const TOUCH_INTERVAL_MS = 60 * 60 * 1000;

export function shouldTouch(lastTouchMs: number | null, nowMs: number, intervalMs = TOUCH_INTERVAL_MS): boolean {
  return lastTouchMs === null || nowMs - lastTouchMs >= intervalMs;
}

export type ActivityPorts = {
  touch(): Promise<string | null>;
  /** Tells her the account was due for deletion and is now kept. */
  notifyKept(deleteAfter: string): void;
  log(message: string, detail?: unknown): void;
};

/** Reports activity; never throws, because it runs in the background of every screen. */
export async function reportActivity(ports: ActivityPorts): Promise<void> {
  try {
    const cancelled = await ports.touch();
    if (cancelled) ports.notifyKept(cancelled);
  } catch (e) {
    ports.log('touch_activity failed', String(e));
  }
}
