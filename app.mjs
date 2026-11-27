import { bindScene, enterPage, chooseMotion, mochiGesture, printTicket, startDust } from './motion.mjs';
import { counters, times, statusLabels, days, dayLabel, timeLabel, canCancel, initialState, available, waitingQueue, activeCounter, applyAction, bookingProvider } from './model.mjs';

import { allAreas, nearbyArea, providers, defaultProvider, areas, providerFor, matchProviders, findNearby, distanceLabel } from './locations.mjs';

const app = document.querySelector('#app');
const live = document.querySelector('#announcement');
const dataKey = 'q-studio-demo-v1';
const routes = new Set(['book', 'review', 'appointments', 'staff']);
const selection = { providerId: defaultProvider, day: days()[0], time: '10:30', name: '' };
let area = providerFor(defaultProvider).area;
let nearby = [];
let locationStatus = '';
let locationRequest = 0;
let locating = false;
let staffProvider = defaultProvider;
let selectedCounter = '1';
let cancelId;
let memory = initialState();
let busy = false;
let renderedRoute;
let issuedTicket = false;
let lastRoute = currentRoute();

function readState() {
  try {
    const json = localStorage.getItem(dataKey);
    if (json) {
      const decoded = JSON.parse(json);
      if (Array.isArray(decoded.bookings) && Number.isInteger(decoded.nextTicket)) return decoded;
    }
  } catch {}
  return memory;
}

function currentRoute() {
  const route = location.hash.slice(1);
  return routes.has(route) ? route : 'book';
}

function safe(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function go(next) {
  if (location.hash === '#' + next) render();
  else location.hash = next;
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

function dateText(day) {
  return dayLabel(day, { weekday: 'short', day: 'numeric', month: 'short' });
}

function statusPill(status) {
  const tone = status === 'cancelled' ? ' alert' : status === 'confirmed' || status === 'completed' ? ' neutral' : '';
  return '<span class="pill' + tone + '">' + safe(statusLabels[status]) + '</span>';
}

function act(type, label, { data = '', variant = '', disabled = false } = {}) {
  return '<button class="button ' + variant + '" type="button" data-action="' + type + '"' + (data ? ' data-value="' + safe(data) + '"' : '') +
    (disabled ? ' disabled' : '') + '>' + label + '</button>';
}

function summary(time = selection.time, day = selection.day, slotAvailable = true) {
  const provider = providerFor(selection.providerId);
  return '<aside class="card"><div class="section-head"><h2>' + safe(provider.name) + '</h2><span class="pill">Pay at venue</span></div>' +
    '<p class="caption">' + safe(provider.service + ' · ' + provider.address) + '</p>' +
    '<ul class="lines"><li><span>Duration</span><span>' + provider.duration + ' min</span></li><li><span>Appointment</span><span>' + (slotAvailable ? safe(dateText(day)) + ' · ' + safe(timeLabel(time)) + ' IST' : 'Choose an available time') +
    '</span></li><li><span>Total</span><span class="price">₹' + provider.price + '</span></li></ul>' +
    '<p class="small">' + safe(provider.instructions) + ' Cancel up to one hour before your appointment.</p></aside>';
}

function locationPanel(matches) {
  const options = [...areas.map(name => [name, name]), [allAreas, 'All demo areas']];
  if (area === nearbyArea) options.unshift([nearbyArea, 'Near my location']);
  const places = matches.map(({ id, km }) => {
    const p = providerFor(id);
    return '<button type="button" class="choice provider-choice" data-action="provider" data-value="' + id +
      '" aria-pressed="' + (selection.providerId === id) + '"><strong>' + safe(p.name) + '</strong><span>' +
      safe(p.service) + ' · ₹' + p.price + '</span><span>' + safe(p.address) +
      (Number.isFinite(km) ? ' · ' + distanceLabel(km) : '') + '</span></button>';
  }).join('');
  return '<section class="card location-panel" aria-labelledby="location-heading">' +
    '<div class="location-head"><div><h2 id="location-heading">Find a provider near you</h2>' +
    '<p class="small">Use your location to sort by distance, or choose a demo area.</p></div>' +
    '<div class="location-actions"><label class="sr-only" for="area">Choose an area</label><select id="area">' +
    options.map(([id, label]) => '<option value="' + safe(id) + '"' + (area === id ? ' selected' : '') + '>' + safe(label) + '</option>').join('') +
    '</select>' + act('locate', locating ? 'Finding your location…' : '<span aria-hidden="true">◎</span> Use my location', { variant:'secondary', disabled:locating }) +
    '</div></div>' +
    (locationStatus ? '<p class="small location-status" role="status">' + safe(locationStatus) + '</p>' : '') +
    (places ? '<div class="provider-options" aria-label="Available providers">' + places + '</div>' :
      '<p class="empty">There are no demo providers within 25 km. Choose Chandigarh, Mohali, or all demo areas.</p>') +
    '</section>';
}

function bookPage(state) {
  const matches = matchProviders(area, nearby);
  const canBookProvider = matches.some(p => p.id === selection.providerId);
  const location = locationPanel(matches);
  const heading = hero('Book a visit', 'Book ahead. Wait less.', 'Find a nearby provider, reserve a time, and follow your place in line.');
  if (!canBookProvider) return heading + location;
  const provider = providerFor(selection.providerId);
  const selectedSlotAvailable = available(state, selection.day, selection.time, selection.providerId);
  const tabs = days().map(day => '<button class="choice" type="button" data-action="day" data-value="' + day + '" aria-pressed="' + (selection.day === day) +
    '" aria-label="' + dateText(day) + '"><span>' + dayLabel(day, { weekday: 'short' }) + '</span><strong>' + Number(day.slice(-2)) +
    '</strong><span>' + dayLabel(day, { month: 'short' }) + '</span></button>').join('');
  const slots = times.map(time => {
    const availableSlot = available(state, selection.day, time, selection.providerId);
    return '<button class="choice" type="button" data-action="time" data-value="' + time + '" aria-pressed="' + (selection.time === time && availableSlot) +
      '" aria-label="' + timeLabel(time) + (availableSlot ? '' : ', unavailable') + '"' + (availableSlot ? '' : ' disabled') + '>' + timeLabel(time) + '</button>';
  }).join('');
  return heading + location + '<div class="grid"><section class="card"><div class="section-head"><h2>Choose a date</h2><span class="small">India Standard Time</span></div>' +
    '<div class="date-grid" aria-label="Available dates">' + tabs + '</div><div class="section-head"><h2>Choose a time</h2></div><div class="time-grid" aria-label="Available times">' +
    slots + '</div><div class="actions split"><p class="small">' +
    (selectedSlotAvailable ? provider.duration + '-minute appointment' : 'Choose another time to continue.') + '</p>' +
    act('review', 'Continue to review <span aria-hidden="true">→</span>', { disabled: !selectedSlotAvailable }) + '</div></section>' + summary(selection.time, selection.day, selectedSlotAvailable) + '</div>';
}

function reviewPage() {
  return hero('Review', 'Review your visit.', 'Check the time and price before confirming. Payment is due at the venue.', providerFor(selection.providerId).name) +
    '<div class="grid"><section class="card"><h2>Your details</h2><form id="book-form" novalidate><label for="name">Name on the booking</label>' +
    '<input type="text" id="name" name="name" autocomplete="name" required maxlength="55" value="' + safe(selection.name) +
    '" aria-describedby="booking-error"><p id="booking-error" class="form-note" aria-live="polite"></p>' +
    '<div class="actions"><button class="button" type="submit">Confirm appointment</button><a class="button secondary" href="#book">Change time</a></div></form></section>' + summary() + '</div>';
}

function visitCard(booking, waiting) {
  const provider = providerFor(bookingProvider(booking));
  const position = waiting.findIndex(n => n.id === booking.id) + 1;
  const statusCopy = {
    confirmed: 'Show your ticket at reception when you arrive.',
    waiting: position === 1 ? 'You’re next in line. Wait for your ticket to be called.' : 'There ' + (position === 2 ? 'is 1 person' : 'are ' + (position - 1) + ' people') + ' ahead of you.',
    called: 'Go to Counter ' + booking.counter + '.',
    serving: 'Your visit is underway at Counter ' + booking.counter + '.',
    completed: 'Your visit is complete.',
    cancelled: 'Your appointment was cancelled.',
  };
  const action = cancelId === booking.id
    ? '<div class="actions">' + act('cancel', 'Cancel appointment', { data: booking.id, variant: 'danger' }) + act('keep', 'Keep appointment', { variant: 'secondary' }) + '</div>'
    : canCancel(booking) ? '<div class="actions">' + act('ask-cancel', 'Cancel appointment', { data: booking.id, variant: 'secondary' }) + '</div>' : '';
  return '<article class="card visit-pass"><div class="section-head"><h2>' + safe(provider.service) + '</h2>' + statusPill(booking.status) + '</div><p class="small">' + safe(provider.name) + ' · ' +
     safe(dateText(booking.day)) + ' · ' + safe(timeLabel(booking.time)) + ' IST</p><div class="ticket">' + safe(booking.id) + '</div>' +
     '<p class="caption">' + statusCopy[booking.status] + '</p>' +
     (cancelId === booking.id ? '<p class="small">Your time will be released. No advance payment was collected.</p>' : '') + action + '</article>';
}

function appointmentsPage(state) {
  const ongoing = state.bookings.filter(item => !['completed', 'cancelled'].includes(item.status)).reverse();
  const past = state.bookings.filter(item => ['completed', 'cancelled'].includes(item.status)).reverse();
  return hero('Customer', 'My appointments.', 'Follow your booking from confirmation through to the end of your visit.') +
    (ongoing.length ? '<div class="stack">' + ongoing.map(n => visitCard(n, waitingQueue(state, bookingProvider(n)))).join('') + '</div>' :
      '<section class="card"><div class="section-head"><h2>No upcoming appointments</h2></div><p class="caption">Choose a provider and a time to get started.</p><div class="actions"><a class="button" href="#book">Choose a time</a></div></section>') +
    (past.length ? '<section class="card" style="margin-top:16px"><div class="section-head"><h2>Appointment history</h2></div>' +
      past.map(item => '<div class="entry"><div><h3>' + safe(item.id + ' · ' + providerFor(bookingProvider(item)).service) + '</h3><p class="small">' + safe(providerFor(bookingProvider(item)).name) + ' · ' + safe(dateText(item.day)) + ' · ' + safe(timeLabel(item.time)) + ' IST</p></div>' + statusPill(item.status) + '</div>').join('') + '</section>' : '');
}

function staffPage(state) {
  const provider = providerFor(staffProvider);
  const waiting = waitingQueue(state, staffProvider);
  const active = activeCounter(state, selectedCounter, staffProvider);
  const confirmed = state.bookings.filter(item => bookingProvider(item) === staffProvider && item.status === 'confirmed')
    .sort((a, b) => (a.day + a.time).localeCompare(b.day + b.time));
  const tabs = counters.map(counter => '<button class="choice" type="button" data-action="counter" data-value="' + counter + '" aria-pressed="' + (selectedCounter === counter) +
    '">Counter ' + counter + '</button>').join('');
  const operation = active ? act(active.status === 'called' ? 'start' : 'complete', active.status === 'called' ? 'Start service' : 'Complete appointment', { data: active.id })
    : act('call', 'Call next', { disabled: !waiting.length });
  const queue = waiting.map(item => '<div class="entry"><div><h3>' + safe(item.name) + '</h3><p class="small">' + safe(item.id) + '</p></div>' + statusPill('waiting') + '</div>').join('');
  const upcoming = confirmed.map(item => '<div class="entry"><div><h3>' + safe(item.name) + '</h3><p class="small">' + safe(item.id) + ' · ' +
    safe(dateText(item.day)) + ' · ' + safe(timeLabel(item.time)) + ' IST</p></div>' + act('checkIn', 'Check in', { data: item.id, variant: 'secondary' }) + '</div>').join('');
  return hero('Staff', 'Today’s queue.', 'Check in arrivals, call the next ticket and close each visit.', provider.name) +
    '<div class="staff-provider"><label for="staff-provider">Provider</label><select id="staff-provider">' +
    Object.entries(providers).map(([id, p]) => '<option value="' + id + '"' + (id === staffProvider ? ' selected' : '') + '>' + safe(p.name) + '</option>').join('') +
    '</select></div><div class="grid"><section class="card"><div class="section-head"><h2>Appointment schedule</h2><span class="pill neutral">' + confirmed.length +
    ' confirmed</span></div>' + (upcoming || '<p class="empty">No confirmed appointments to check in.</p>') + '</section><div class="stack"><section class="card"><div class="section-head"><h2>Service counter</h2></div>' +
    '<div class="counter-buttons" aria-label="Service counters">' + tabs + '</div>' +
    (active ? statusPill(active.status) + '<div class="ticket">' + safe(active.id) + '</div><p class="caption">' + safe(active.name) + '</p>' :
      '<p class="caption">Counter ' + selectedCounter + ' is free.</p>') +
    '<div class="actions">' + operation + '</div></section><section class="card"><div class="section-head"><h2>Waiting</h2><span class="pill">' + waiting.length + '</span></div>' +
    (queue || '<p class="empty">No checked-in customers waiting.</p>') + '</section></div></div>';
}

function render({ focus = false } = {}) {
  const route = currentRoute(), state = readState();
  const previous = document.activeElement;
  const priorAction = previous?.dataset.action;
  const priorValue = previous?.dataset.value;
  for (const link of document.querySelectorAll('[data-route]')) {
    if (link.dataset.route === (route === 'review' ? 'book' : route)) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const routeChanged = renderedRoute !== route;
  const template = document.createElement('template');
  template.innerHTML = route === 'staff' ? staffPage(state) : route === 'appointments' ? appointmentsPage(state) : route === 'review' ? reviewPage() : bookPage(state);
  if (routeChanged) {
    app.replaceChildren(template.content);
  } else {
    // Keep the animated heading and artwork mounted during form and queue updates.
    const existingHero = app.firstElementChild;
    existingHero.querySelector('.crumb b').textContent = template.content.querySelector('.crumb b').textContent;
    template.content.firstElementChild.remove();
    while (existingHero.nextSibling) existingHero.nextSibling.remove();
    app.append(template.content);
  }
  if (routeChanged) {
    renderedRoute = route;
    bindScene(app.querySelector('.hero'), route);
    enterPage(app);
    if (route === 'appointments' && issuedTicket) {
      printTicket(app.querySelector('.visit-pass'));
      issuedTicket = false;
    }
    mochiGesture(route);
  }
  if (focus) app.querySelector('h1')?.focus({ preventScroll: true });
  else if (priorAction) Array.from(app.querySelectorAll('[data-action]')).find(n => n.dataset.action === priorAction && n.dataset.value === priorValue)?.focus({ preventScroll: true });
}

function pickProvider(id) {
  selection.providerId = id;
  const state = readState();
  if (!available(state, selection.day, selection.time, id)) selection.time = times.find(time => available(state, selection.day, time, id)) || times[0];
}

function locate() {
  if (!navigator.geolocation) {
    locationStatus = 'Location is unavailable in this browser. Choose a demo area instead.';
    render();
    return;
  }
  const request = ++locationRequest;
  locating = true;
  locationStatus = 'Your coordinates are used on this device to sort the demo providers.';
  render();
  const finish = message => {
    locating = false;
    locationStatus = message;
    tell(message);
    if (currentRoute() === 'book') render();
  };
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    if (request !== locationRequest || currentRoute() !== 'book') return;
    nearby = findNearby(coords.latitude, coords.longitude);
    area = nearbyArea;
    if (nearby.length) pickProvider(nearby[0].id);
    finish(nearby.length ? 'Providers near you, sorted by approximate distance.' : 'No demo providers near your location.');
  }, error => {
    if (request !== locationRequest || currentRoute() !== 'book') return;
    finish(error.code === 1 ? 'Location access is off. You can still choose a demo area.' :
      'We couldn’t get your location. Try again or choose a demo area.');
  }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 120000 });
}

app.addEventListener('change', event => {
  if (event.target.id === 'area') {
    area = event.target.value;
    locationRequest++;
    locating = false;
    locationStatus = '';
    if (area !== nearbyArea) nearby = [];
    const matches = matchProviders(area, nearby);
    if (matches.length && !matches.some(p => p.id === selection.providerId)) pickProvider(matches[0].id);
    render();
    document.querySelector('#area')?.focus({ preventScroll:true });
  }
  if (event.target.id === 'staff-provider') {
    staffProvider = event.target.value;
    selectedCounter = '1';
    render();
    document.querySelector('#staff-provider')?.focus({ preventScroll:true });
  }
});

function tell(message) {
  live.textContent = message;
}

async function mutate(action) {
  if (busy) return;
  busy = true;
  const commit = () => {
    const result = applyAction(readState(), action);
    if (!result.error) {
      memory = result.state;
      try { localStorage.setItem(dataKey, JSON.stringify(result.state)); } catch {}
    }
    return result;
  };
  try {
    const result = navigator.locks ? await navigator.locks.request(dataKey, commit) : commit();
    if (result.error) {
      tell(result.error);
      const msg = document.querySelector('#booking-error');
      if (msg) msg.textContent = result.error;
      else {
        render();
        const heading = app.querySelector('.hero');
        if (heading) {
          const note = document.createElement('p');
          note.className = 'form-note';
          note.textContent = result.error;
          heading.append(note);
        }
      }
      return;
    }
    tell(result.message);
    if (action.type === 'book') { issuedTicket = true; selection.name = ''; go('appointments'); }
    else {
      cancelId = undefined;
      render();
      mochiGesture(action.type);
      chooseMotion(app.querySelector(action.type === 'cancel' ? '.entry:last-child' : '.grid .stack .card'));
    }
  } finally { busy = false; }
}

app.addEventListener('click', event => {
  const n = event.target.closest('button[data-action]');
  if (!n || n.disabled) return;
  const type = n.dataset.action, value = n.dataset.value;
  if (type === 'browse') {
    const heading = app.querySelector('#location-heading');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    return;
  }
  if (type === 'locate') { locate(); }
  else if (type === 'provider') { pickProvider(value); render(); }
  else if (type === 'day') {
    selection.day = value;
    const state = readState();
    if (!available(state, value, selection.time, selection.providerId)) selection.time = times.find(time => available(state, value, time, selection.providerId)) || times[0];
    render();
  } else if (type === 'time') { selection.time = value; render(); }
  else if (type === 'review') go('review');
  else if (type === 'counter') { selectedCounter = value; render(); }
  else if (type === 'ask-cancel') { cancelId = value; render(); }
  else if (type === 'keep') { cancelId = undefined; render(); }
  else { mutate({ type, id: value, counter: selectedCounter, providerId: staffProvider }); return; }
  if (['day', 'time', 'provider', 'counter'].includes(type)) chooseMotion(app.querySelector('[data-action="' + type + '"][aria-pressed=true]'));
});

app.addEventListener('input', event => {
  if (event.target.id === 'name') selection.name = event.target.value;
});
app.addEventListener('submit', event => {
  if (event.target.id !== 'book-form') return;
  event.preventDefault();
  mutate({ type: 'book', ...selection });
});
window.addEventListener('hashchange', () => {
  const destination = currentRoute();
  if (destination !== lastRoute) {
    cancelId = undefined;
    if (destination !== 'book' && locating) {
      locationRequest++;
      locating = false;
      locationStatus = '';
    }
    if (destination === 'staff') staffProvider = selection.providerId;
    window.scrollTo(0, 0);
  }
  lastRoute = destination;
  render({ focus: true });
});
window.addEventListener('storage', event => {
  if (event.key === dataKey && currentRoute() !== 'review') render();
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
