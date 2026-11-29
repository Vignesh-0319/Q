import { bindScene, enterPage, mochiGesture, startDust } from './motion.mjs';

const app = document.querySelector('#app');
const screens = {
  book: {
    crumb: 'Book a visit', title: 'Book ahead. Wait less.',
    intro: 'Find a nearby provider and book a time.',
    heading: 'Find a provider near you', message: 'Online booking is not available yet.'
  },
  appointments: {
    crumb: 'Customer', title: 'My appointments.',
    intro: 'Follow your visit from booking to completion.',
    heading: 'Appointment history', message: 'Appointment history will be available once customer accounts are connected.'
  },
  staff: {
    crumb: 'Staff', title: 'Today’s queue.',
    intro: 'Manage arrivals and follow each visit.',
    heading: 'Your workspace', message: 'Staff access will be available once business accounts are connected.'
  }
};

function currentRoute() {
  const route = location.hash.slice(1);
  return Object.hasOwn(screens, route) ? route : 'book';
}

function safe(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function hero(crumb, title, description, provider = 'Q') {
  const home = currentRoute() === 'book';
  const titleParts = home ? ['Book ahead.', 'Wait less.'] : [title];
  const lines = titleParts.map((line, i) => '<span class="headline-line' + (i === 1 ? ' italic' : '') + '">' + safe(line) + '</span>').join(' ');
  return '<section class="hero' + (home ? ' booking-hero' : '') + '"><div class="hero-copy">' +
    '<div class="crumb"><i aria-hidden="true"></i><b>' + safe(provider) + '</b><span aria-hidden="true">/</span>' + safe(crumb) + '</div>' +
    '<h1 tabindex="-1">' + lines + '</h1><p>' + safe(description) + '</p>' +
    (home ? '<button type="button" class="discover" data-action="browse">Find a provider <span aria-hidden="true">↓</span></button>' : '') +
    '</div><div class="art-stage" aria-hidden="true"><canvas class="sculpture"></canvas></div></section>';
}

function render() {
  const route = currentRoute();
  const screen = screens[route];
  for (const link of document.querySelectorAll('[data-route]')) {
    if (link.dataset.route === route) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  app.innerHTML = hero(screen.crumb, screen.title, screen.intro) +
    '<section class="card"><h2 id="section-heading" tabindex="-1">' + screen.heading +
    '</h2><p class="caption">' + screen.message + '</p></section>';
  bindScene(app.querySelector('.hero'), route);
  enterPage(app);
  mochiGesture(route);
}

app.addEventListener('click', event => {
  if (!event.target.closest('[data-action="browse"]')) return;
  const heading = document.querySelector('#section-heading');
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
});
window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
  app.querySelector('h1').focus({ preventScroll: true });
});

const mochi = document.querySelector('#mochi');
let boopTimer;
mochi.addEventListener('click', () => {
  clearTimeout(boopTimer);
  mochi.classList.remove('boop');
  void mochi.offsetWidth;
  mochi.classList.add('boop');
  boopTimer = setTimeout(() => mochi.classList.remove('boop'), 850);
});

render();
startDust();
