import { connect, read } from './supabase-client.js';

export async function requireAdmin(loginUrl) {
  const client = await connect({ admin: true });
  const { session } = await read(client.auth.getSession());
  if (!session) {
    location.replace(loginUrl);
    return null;
  }
  if (!await read(client.rpc('mpl_is_admin'))) {
    await client.auth.signOut({ scope: 'local' });
    location.replace(loginUrl);
    return null;
  }
  client.auth.onAuthStateChange(event => {
    if (event === 'SIGNED_OUT') location.replace(loginUrl);
  });
  return client;
}
