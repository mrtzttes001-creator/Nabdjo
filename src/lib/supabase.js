import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const publishableKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  ''
).trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && publishableKey);

const authOptions = {
  autoRefreshToken: true,
  persistSession: true,
  detectSessionInUrl: true,
};

const legacyClient = isSupabaseConfigured
  ? createClient(supabaseUrl, publishableKey, { auth: authOptions })
  : null;

const clients = new Map();
const LOGIN_STORAGE_KEY = 'nabdjo.auth.login';
const ACTIVE_STORAGE_KEY = 'nabdjo.activeAuthStorageKey';

function createAccountClient(storageKey) {
  if (!isSupabaseConfigured) return null;
  if (clients.has(storageKey)) return clients.get(storageKey);
  const client = createClient(supabaseUrl, publishableKey, {
    auth: { ...authOptions, storageKey },
  });
  clients.set(storageKey, client);
  return client;
}

function storageKeyForEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) throw new Error('أدخل البريد الإلكتروني أولاً.');
  return 'nabdjo.auth.account.' + encodeURIComponent(normalized);
}

let activeStorageKey = (() => {
  try { return localStorage.getItem(ACTIVE_STORAGE_KEY) || 'legacy'; }
  catch { return 'legacy'; }
})();

let activeClient = !isSupabaseConfigured
  ? null
  : activeStorageKey === 'legacy'
    ? legacyClient
    : createAccountClient(activeStorageKey);

export function getActiveSupabaseClient() {
  return activeClient;
}

export function getActiveSupabaseStorageKey() {
  return activeStorageKey;
}

function setActiveClient(storageKey, client) {
  activeStorageKey = storageKey;
  activeClient = client;
  try { localStorage.setItem(ACTIVE_STORAGE_KEY, storageKey); }
  catch { /* Session storage may be unavailable in private browsing. */ }
  return { client, storageKey };
}

/**
 * Each remembered email gets its own Supabase Auth storage key.
 * This allows different accounts to keep independent refresh-token sessions
 * in the same browser without logging one another out.
 */
export async function activateSupabaseAccount(email) {
  if (!isSupabaseConfigured) return { client: null, storageKey: LOGIN_STORAGE_KEY };
  const storageKey = storageKeyForEmail(email);
  const client = createAccountClient(storageKey);
  const { data: current } = await client.auth.getSession();

  // One-time migration from the previous single-session client.
  if (!current.session && legacyClient) {
    const { data: legacy } = await legacyClient.auth.getSession();
    if (legacy.session?.user?.email?.toLowerCase() === String(email).trim().toLowerCase()) {
      const { error } = await client.auth.setSession({
        access_token: legacy.session.access_token,
        refresh_token: legacy.session.refresh_token,
      });
      if (!error) await legacyClient.auth.signOut({ scope: 'local' });
    }
  }

  return setActiveClient(storageKey, client);
}

/** Switch to a clean login client without destroying the saved account sessions. */
export function activateLoginSupabaseClient() {
  if (!isSupabaseConfigured) return { client: null, storageKey: LOGIN_STORAGE_KEY };
  return setActiveClient(LOGIN_STORAGE_KEY, createAccountClient(LOGIN_STORAGE_KEY));
}

/** Remove one saved session from this browser only. Other devices remain signed in. */
export async function forgetSupabaseAccount(email) {
  if (!isSupabaseConfigured) return;
  const storageKey = storageKeyForEmail(email);
  if (storageKey === activeStorageKey) {
    throw new Error('لا يمكن إزالة الحساب النشط. بدّل إلى حساب آخر أو سجّل الخروج أولاً.');
  }
  const client = createAccountClient(storageKey);
  await client.auth.signOut({ scope: 'local' }).catch(() => {});
  try { localStorage.removeItem(storageKey); } catch { /* Ignore unavailable storage. */ }
  clients.delete(storageKey);
}

export const supabase = !isSupabaseConfigured ? null : new Proxy({}, {
  get(_target, property) {
    const value = activeClient?.[property];
    return typeof value === 'function' ? value.bind(activeClient) : value;
  },
});
