import { useCallback, useRef, useState } from 'react';

import { hasMetBefore } from './api';
import { FirstMeetingChecklist } from './components/first-meeting-checklist';
import { needsChecklist, type ChecklistPorts, type MeetingRef } from './domain/safety';

const defaultPorts: ChecklistPorts = { hasMetBefore };

/**
 * Wraps "join a meeting": `check(meeting, join)` runs `join` at once, or after the checklist
 * when it is her first meeting with that person. Render `element` once in the screen.
 */
export function useFirstMeetingGate(me: string | undefined, ports: ChecklistPorts = defaultPorts) {
  const confirmed = useRef(new Set<string>());
  const [pending, setPending] = useState<{ meetingId: string; join: () => void } | null>(null);

  const check = useCallback(
    async (meeting: MeetingRef, join: () => void) => {
      if (!me || !(await needsChecklist(ports, meeting, me, confirmed.current))) return join();
      setPending({ meetingId: meeting.id, join });
    },
    [me, ports],
  );

  const element = (
    <FirstMeetingChecklist
      visible={pending !== null}
      onCancel={() => setPending(null)}
      onContinue={() => {
        if (!pending) return;
        confirmed.current.add(pending.meetingId);
        setPending(null);
        pending.join();
      }}
    />
  );

  return { check, element };
}
