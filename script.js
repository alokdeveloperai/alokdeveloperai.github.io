import { startTournament } from './js/public.js';

const tabs = Array.from(document.querySelectorAll('.sport-tab'));
const panels = Array.from(document.querySelectorAll('.sport-panel'));
const resetFilter = document.querySelector('.roster-reset');
const navToggle = document.querySelector('.nav-toggle');
const masthead = document.querySelector('.masthead');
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

export function filterTeam(team) {
  selectedTeam = team;
  document.querySelectorAll('.roster-col').forEach(column => {
    const matches = !team || column.dataset.team === team;
    column.classList.toggle('is-muted', Boolean(team) && !matches);
    column.classList.toggle('is-highlighted', Boolean(team) && matches);
  });
  resetFilter.hidden = !team;
}

document.querySelector('.teams-grid').addEventListener('click', event => {
  const link = event.target.closest('.team-card');
  if (link) filterTeam(link.dataset.team);
});

resetFilter.addEventListener('click', () => {
  filterTeam('');
  document.querySelector('.team-card')?.focus();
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

startTournament(filterTeam);
