import { requireAdmin } from '../js/admin-access.js';

const status = document.getElementById('scoring-access');
try {
  const client = await requireAdmin('../admin/');
  if (client) {
    const { loadTournament } = await import('./scorecard.mjs');
    await loadTournament(client);
    document.getElementById('scoring-app').hidden = false;
    status.hidden = true;
  }
} catch (error) {
  status.textContent = error.message;
  const dashboard = document.createElement('a');
  dashboard.href = '../admin/dashboard.html';
  dashboard.textContent = 'Back to admin dashboard';
  status.append(document.createElement('br'), dashboard);
}
