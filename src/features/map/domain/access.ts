import type { MyAccount } from '@/lib/types';

/**
 * What the map screen shows. The database enforces who may see points (`map_listings`); this
 * only decides which prompt to show instead of an error.
 */
export type MapAccess = 'unavailable' | 'signed_out' | 'account_loading' | 'not_trusted' | 'allowed';

export function mapAccess(available: boolean, signedIn: boolean, account: Pick<MyAccount, 'trusted'> | null): MapAccess {
  if (!available) return 'unavailable';
  if (!signedIn) return 'signed_out';
  // Signed in but the account has not loaded (yet, or the load failed): never guess "not trusted".
  if (!account) return 'account_loading';
  return account.trusted ? 'allowed' : 'not_trusted';
}
