import { useCallback, useState } from 'react';

import { incomingRequestSenders, signedSenderPhotos, type RequestSender } from './api';
import { byRequest } from './domain';

export type SenderCards = { senders: Record<string, RequestSender>; photos: Record<string, string> };

type Deps = { load: typeof incomingRequestSenders; sign: typeof signedSenderPhotos };
const DEFAULT_DEPS: Deps = { load: incomingRequestSenders, sign: signedSenderPhotos };

/**
 * The cards of the women who sent requests to her listing. A nicety on top of the inbox: when
 * they cannot be read, the requests stay listed without them; when a photo cannot be signed, the
 * card shows without it.
 */
export function useRequestSenders(deps: Deps = DEFAULT_DEPS) {
  const [cards, setCards] = useState<SenderCards>({ senders: {}, photos: {} });

  const reload = useCallback(async () => {
    try {
      const senders = await deps.load();
      const paths = senders.map((s) => s.photo_path).filter((p): p is string => !!p);
      const photos = await deps.sign(paths).catch(() => ({}));
      setCards({ senders: byRequest(senders), photos });
    } catch {
      setCards({ senders: {}, photos: {} });
    }
  }, [deps]);

  return { ...cards, reload };
}
