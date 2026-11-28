// The service wired to the real adapters (Expo and the keychain on the device, Supabase on the server).
import { supabasePushBackend } from './api';
import { expoPushDevice } from './device';
import { createPushService } from './service';
import { secureTokenStore } from './token-store';

export const pushService = createPushService({
  device: expoPushDevice,
  backend: supabasePushBackend,
  store: secureTokenStore,
});
