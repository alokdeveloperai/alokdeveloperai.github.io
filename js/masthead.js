(() => {
  const header = document.querySelector('.site-masthead');
  const toggle = header.querySelector('.nav-toggle');
  const desktop = window.matchMedia('(min-width: 641px)');
  const isOpen = () => toggle.getAttribute('aria-expanded') === 'true';

  function setOpen(open) {
    header.classList.toggle('nav-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
    toggle.querySelector('path').setAttribute('d', open ? 'm6 6 12 12M18 6 6 18' : 'M4 6h16M4 12h16M4 18h16');
    toggle.querySelector('span').textContent = open ? 'Close' : 'Menu';
  }

  toggle.addEventListener('click', () => setOpen(!isOpen()));
  for (const link of header.querySelectorAll('.main-nav a')) {
    link.addEventListener('click', () => setOpen(false));
  }
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !isOpen()) return;
    setOpen(false);
    toggle.focus();
  });
  desktop.addEventListener('change', event => { if (event.matches && isOpen()) setOpen(false); });
})();
