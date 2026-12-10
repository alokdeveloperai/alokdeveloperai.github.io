const tabs = Array.from(document.querySelectorAll('.sport-tab'));
const panels = Array.from(document.querySelectorAll('.sport-panel'));
const teamLinks = Array.from(document.querySelectorAll('.team-card'));
const rosterColumns = Array.from(document.querySelectorAll('.roster-col'));
const resetFilter = document.querySelector('.roster-reset');
const navToggle = document.querySelector('.nav-toggle');
const masthead = document.querySelector('.masthead');
const dateButtons = Array.from(document.querySelectorAll('.date-options button'));
const selectedDate = document.querySelector('#selected-date');
let selectedTeam = '';

function selectSport(tab, moveFocus = false) {
  const sport = tab.dataset.sport;

  tabs.forEach(item => {
    const isSelected = item === tab;
    item.classList.toggle('active', isSelected);
    item.setAttribute('aria-selected', String(isSelected));
    item.tabIndex = isSelected ? 0 : -1;
  });

  panels.forEach(panel => {
    const isSelected = panel.id === `panel-${sport}`;
    panel.hidden = !isSelected;
    panel.classList.toggle('active', isSelected);
  });

  if (moveFocus) tab.focus();
}

tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => selectSport(tab));
  tab.addEventListener('keydown', event => {
    let nextIndex;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
    if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = tabs.length - 1;
    if (nextIndex === undefined) return;

    event.preventDefault();
    selectSport(tabs[nextIndex], true);
  });
});

function filterTeam(team) {
  selectedTeam = team;
  rosterColumns.forEach(column => {
    const matches = !team || column.classList.contains(`roster-${team}`);
    column.classList.toggle('is-muted', Boolean(team) && !matches);
    column.classList.toggle('is-highlighted', Boolean(team) && matches);
  });
  resetFilter.hidden = !team;
}

teamLinks.forEach(link => {
  link.addEventListener('click', () => filterTeam(link.dataset.team));
});

resetFilter.addEventListener('click', () => {
  filterTeam('');
  teamLinks[0].focus();
});

document.querySelectorAll('.player-name').forEach(name => {
  const words = name.textContent.replace(/^[&\s]+/, '').trim().split(/\s+/).filter(Boolean);
  const initials = words.slice(0, 2).map(word => word[0]).join('').toUpperCase();
  const avatar = document.createElement('span');
  avatar.className = 'player-avatar';
  avatar.setAttribute('aria-hidden', 'true');
  avatar.textContent = initials;
  name.before(avatar);
});

function setNavigationOpen(isOpen) {
  masthead.classList.toggle('nav-open', isOpen);
  navToggle.setAttribute('aria-expanded', String(isOpen));
  navToggle.setAttribute('aria-label', isOpen ? 'Close navigation' : 'Open navigation');
  navToggle.querySelector('path').setAttribute(
    'd',
    isOpen ? 'm6 6 12 12M18 6 6 18' : 'M4 7h16M4 12h16M4 17h16'
  );
  navToggle.querySelector('span').textContent = isOpen ? 'Close' : 'Menu';
}

navToggle.addEventListener('click', () => {
  setNavigationOpen(navToggle.getAttribute('aria-expanded') !== 'true');
});

document.querySelectorAll('.main-nav a').forEach(link => {
  link.addEventListener('click', () => setNavigationOpen(false));
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && navToggle.getAttribute('aria-expanded') === 'true') {
    setNavigationOpen(false);
    navToggle.focus();
  }
});

window.addEventListener('resize', () => {
  if (window.innerWidth > 640 && navToggle.getAttribute('aria-expanded') === 'true') {
    setNavigationOpen(false);
  }
});

dateButtons.forEach(button => {
  button.addEventListener('click', () => {
    const day = Number(button.dataset.day);
    const date = new Date(2026, 11, day);
    dateButtons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    selectedDate.textContent = new Intl.DateTimeFormat('en', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).format(date);
  });
});

const countdownValue = document.querySelector('#countdown-value');
const countdownLabel = document.querySelector('#countdown-label');
const today = new Date();
const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
const firstDayUtc = Date.UTC(2026, 11, 14);
const daysUntilStart = Math.round((firstDayUtc - todayUtc) / 86400000);

if (daysUntilStart > 1) {
  countdownValue.textContent = daysUntilStart;
  countdownLabel.textContent = 'days until play';
} else if (daysUntilStart === 1) {
  countdownValue.textContent = '1';
  countdownLabel.textContent = 'day until play';
} else if (daysUntilStart === 0) {
  countdownValue.textContent = 'Today';
  countdownLabel.textContent = 'the tournament begins';
} else if (daysUntilStart >= -5) {
  countdownValue.textContent = 'On';
  countdownLabel.textContent = 'tournament week';
} else {
  countdownValue.textContent = '03';
  countdownLabel.textContent = 'season complete';
}

const standings = document.querySelector('.standings');
standings.classList.add('is-animated');
if ('IntersectionObserver' in window) {
  const standingsObserver = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) {
      standings.classList.add('is-visible');
      standingsObserver.disconnect();
    }
  }, { threshold: 0.2 });
  standingsObserver.observe(standings);
} else {
  standings.classList.add('is-visible');
}
