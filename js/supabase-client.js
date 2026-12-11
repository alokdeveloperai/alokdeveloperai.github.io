import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';

function isPublicKey(key) {
  if (/^sb_publishable_[\w-]+$/.test(key)) return true;
  try {
    const payload = key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload)).role === 'anon';
  } catch {
    return false;
  }
}

export async function connect({ admin = false } = {}) {
  if (!SUPABASE_URL || !isPublicKey(SUPABASE_PUBLISHABLE_KEY)) {
    throw new Error('Tournament data connection is awaiting configuration.');
  }
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm');
  return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: admin, autoRefreshToken: admin, detectSessionInUrl: admin }
  });
}

export async function read(query) {
  const { data, error } = await query;
  if (error) throw new Error(error.message, { cause: error });
  return data;
}
