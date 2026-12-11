import { connect, read } from '../js/supabase-client.js';

const login = document.getElementById('login');
const setPassword = document.getElementById('set-password');
const status = document.getElementById('auth-status');

function showStatus(message, error = false) {
  status.textContent = message;
  status.dataset.state = error ? 'error' : '';
}

for (const button of document.querySelectorAll('[data-password]')) {
  button.addEventListener('click', () => {
    const input = document.getElementById(button.dataset.password);
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    button.textContent = show ? 'Hide password' : 'Show password';
  });
}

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
    document.getElementById('login-title').textContent = 'Set your password';
    document.querySelector('.login-description').hidden = true;
    setPassword.hidden = false;
    showStatus('');
  } else if (session) {
    try {
      await enter(client);
    } catch (error) {
      login.hidden = false;
      showStatus(error.message, true);
    }
  } else {
    login.hidden = false;
    if (hash.has('error_description')) showStatus('This link has expired. Ask the organizer for a new one.', true);
    else showStatus('');
  }

  for (const form of [login, setPassword]) {
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const button = form.querySelector('[type="submit"]');
      const label = button.textContent;
      button.disabled = true;
      button.textContent = form === login ? 'Signing in…' : 'Saving password…';
      showStatus('');
      try {
        const credentials = Object.fromEntries(new FormData(form));
        const response = await (form === login ? client.auth.signInWithPassword(credentials) : client.auth.updateUser(credentials));
        if (response.error?.code === 'invalid_credentials') {
          throw new Error('The email or password was incorrect. Check both and try again.');
        }
        await read(response);
        await enter(client);
      } catch (error) {
        showStatus(error.message, true);
      } finally {
        button.disabled = false;
        button.textContent = label;
      }
    });
  }
}

initialize().catch(error => { showStatus(error.message, true); });
