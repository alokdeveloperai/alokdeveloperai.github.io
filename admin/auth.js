import { connect, read } from '../js/supabase-client.js';

const login = document.getElementById('login');
const setPassword = document.getElementById('set-password');
const status = document.getElementById('auth-status');

async function enter(client) {
  if (!await read(client.rpc('mpl_is_admin'))) {
    await client.auth.signOut({ scope: 'local' });
    throw new Error('This account is not listed as an MPL administrator.');
  }
  location.replace('./dashboard.html');
}

async function initialize() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const invited = ['invite', 'recovery'].includes(hash.get('type'));
  const client = await connect({ admin: true });
  const session = (await read(client.auth.getSession())).session;
  if (session && invited) {
    if (!await read(client.rpc('mpl_is_admin'))) {
      await client.auth.signOut({ scope: 'local' });
      throw new Error('An organizer must authorize this account before it can administer MPL.');
    }
    setPassword.hidden = false;
    status.textContent = 'Choose your admin password.';
  } else if (session) {
    try {
      await enter(client);
    } catch (error) {
      login.hidden = false;
      status.textContent = error.message;
    }
  } else {
    login.hidden = false;
    status.textContent = hash.has('error_description') ? 'This invite or recovery link has expired.' : '';
  }

  for (const form of [login, setPassword]) {
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const button = form.querySelector('button');
      button.disabled = true;
      status.textContent = '';
      try {
        const credentials = Object.fromEntries(new FormData(form));
        await read(form === login ? client.auth.signInWithPassword(credentials) : client.auth.updateUser(credentials));
        await enter(client);
      } catch (error) {
        status.textContent = error.message;
      } finally {
        button.disabled = false;
      }
    });
  }
}

initialize().catch(error => { status.textContent = error.message; });
