/**
 * The one place that connects to Supabase. The Supabase library is loaded only
 * when it is first needed, so pages still open if it can't be reached.
 */
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const LIBRARY_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

/** Thrown when js/config.js hasn't been filled in yet. */
export class SetupError extends Error {}

export const isConfigured = () => Boolean(SUPABASE_URL && SUPABASE_KEY);

let clientPromise = null;

export function getClient() {
  if (!isConfigured()) {
    return Promise.reject(new SetupError(
      'Sign-in isn’t set up yet. Add the Supabase Project URL and key to js/config.js (see docs/supabase-setup.md).',
    ));
  }
  if (!clientPromise) {
    clientPromise = import(LIBRARY_URL).then(({ createClient }) => createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'passmatric.auth' },
    }));
    clientPromise.catch(() => { clientPromise = null; }); // allow a retry after a network failure
  }
  return clientPromise;
}

/** True when an error means "no internet" rather than "wrong password" etc. */
export function isNetworkError(err) {
  return err instanceof TypeError
    || err?.name === 'AuthRetryableFetchError'
    || /failed to fetch|network|load failed/i.test(err?.message || '');
}
