import { api, mountWorkspace } from './workspace.mjs';
import { bindScene, unbindScene, enterPage, startDust } from './motion.mjs';

const app = document.querySelector('#app');
const screens = {
  book: {
    crumb: 'Book a visit', title: 'Book ahead. Wait less.',
    intro: 'Find a nearby provider and book a time.',
    heading: 'Find a provider near you'
  },
  appointments: {
    crumb: 'Customer', title: 'My appointments.',
    intro: 'Follow your visit from booking to completion.',
    heading: 'Appointment history'
  },
  staff: {
    crumb: 'Business', title: 'Business workspace.',
    intro: 'Publish services, manage availability and view scheduled appointments.',
    heading: 'Your workspace'
  },
  'staff-profile': {
    crumb: 'Business', title: 'Business profile.',
    intro: 'Update the details customers see when they book a visit.',
    heading: 'Profile'
  },
  'staff-today': {
    crumb: 'Business', title: 'Today’s log.',
    intro: 'See today’s appointments and manage open queue tickets.',
    heading: 'Today’s Log'
  }
};

const authRoutes = new Set(['sign-in', 'create-account']);
const customerNav = document.querySelector('#customer-nav');
const businessNav = document.querySelector('#business-nav');
const workspaceSwitch = document.querySelector('#workspace-switch');
const brand = document.querySelector('.brand');
const businessRoutes = {staff:'services','staff-profile':'profile','staff-today':'queue'};
const businessSelection = {id:''};
const signOut = document.querySelector('#sign-out');
let renderVersion = 0;
let signedIn = false;
let pendingSession;
let unmountWorkspace = () => {};

function routeState() {
  const [name, query] = location.hash.slice(1).split('?');
  const next = new URLSearchParams(query).get('next');
  return {
    route: authRoutes.has(name) || Object.hasOwn(screens, name) ? name : 'book',
    next: Object.hasOwn(screens, next) ? next : null,
  };
}

function authHref(mode, next) {
  return '#' + mode + (next ? '?next=' + next : '');
}

function goToSignIn(next) {
  signedIn = false;
  location.replace(authHref('sign-in', next));
}

function showNavigation(authenticated, route) {
  const business = authenticated && Object.hasOwn(businessRoutes, route);
  customerNav.hidden = !authenticated || business;
  businessNav.hidden = !business;
  workspaceSwitch.hidden = !authenticated;
  const destination = business ? '#book' : '#staff';
  const label = business ? 'Customer Workspace' : 'Business Workspace';
  workspaceSwitch.href = destination;
  workspaceSwitch.firstChild.nodeValue = label + ' ';
  brand.href = business ? '#staff' : '#book';
  brand.setAttribute('aria-label', business ? 'Q business home' : 'Q home');
  signOut.hidden = !authenticated;
}

function safe(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function hero(crumb, title, description, provider = 'Q') {
  const home = routeState().route === 'book';
  const titleParts = home ? ['Book ahead.', 'Wait less.'] : [title];
  const lines = titleParts.map((line, i) => '<span class="headline-line' + (i === 1 ? ' italic' : '') + '">' + safe(line) + '</span>').join(' ');
  return '<section class="hero' + (home ? ' booking-hero' : '') + '"><div class="hero-copy">' +
    '<div class="crumb"><i aria-hidden="true"></i><b>' + safe(provider) + '</b><span aria-hidden="true">/</span>' + safe(crumb) + '</div>' +
    '<h1 tabindex="-1">' + lines + '</h1><p>' + safe(description) + '</p>' +
    (home ? '<button type="button" class="discover" data-action="browse">Find a provider <span aria-hidden="true">↓</span></button>' : '') +
    '</div><button type="button" class="art-stage" aria-label="Boop Mochi"><canvas class="mochi-scene" aria-hidden="true"></canvas></button></section>';
}

function renderAuth(mode, next) {
  const creating = mode === 'create-account';
  const business = Object.hasOwn(businessRoutes,next);
  const title = business ? (creating ? 'Create a business account' : 'Sign in as a business') :
    (creating ? 'Create your Q account' : 'Sign in to Q');
  const alternate = creating ? 'sign-in' : 'create-account';
  app.innerHTML = '<section class="auth-layout"><div class="auth-intro"><h1 tabindex="-1">' + title +
    '</h1><p>' + (business ? 'Set up your business profile, publish services and manage appointments.' :
      'Find a business, book a visit and follow your appointments.') +
    '</p></div><div class="card auth-card"><nav class="auth-options" aria-label="Choose how to use Q">' +
    '<a href="' + authHref(mode,business?'book':next) + '"' + (!business?' aria-current="page"':'') + '>Customer</a>' +
    '<a href="' + authHref(mode,'staff') + '"' + (business?' aria-current="page"':'') + '>Business</a></nav><form>' +
    '<label>Email<input type="email" name="email" required maxlength="254" autocomplete="username"></label>' +
    '<label>Password<input type="password" name="password" required autocomplete="' +
    (creating ? 'new-password" minlength="12" maxlength="72" aria-describedby="password-hint auth-error"' : 'current-password" aria-describedby="auth-error"') + '></label>' +
    (creating ? '<p id="password-hint" class="caption">Use at least 12 characters.</p>' : '') +
    '<p id="auth-error" class="auth-error" role="alert"></p><button type="submit" class="button" disabled>' +
    (creating ? 'Create account' : business ? 'Sign in as a business' : 'Sign in') +
    '</button></form><p class="connection-status caption" role="status"></p>' +
    '<button type="button" class="button secondary connection-retry" hidden>Retry connection</button><p class="auth-switch">' +
    (creating ? 'Already have an account? ' : 'New to Q? ') + '<a href="' + authHref(alternate,next) + '">' +
    (creating ? 'Sign in' : 'Create an account') + '</a></p></div></section>';
  const form = app.querySelector('form');
  const button = form.querySelector('button');
  const passwordInput = form.elements.namedItem('password');
  const notice = form.querySelector('#auth-error');
  const defaultLabel = button.textContent;
  function clearError() {
    notice.textContent = '';
    passwordInput.removeAttribute('aria-invalid');
  }
  form.addEventListener('input', clearError);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    const {email, password} = Object.fromEntries(new FormData(form));
    button.disabled = true;
    clearError();
    button.textContent = creating ? 'Creating account…' : 'Signing in…';
    let registered = false;
    try {
      if (creating) {
        await api('/accounts', {email, password});
        registered = true;
      }
      await api('/login', {username: email, password}, true);
      if (!form.isConnected) return;
      signedIn = true;
      location.replace('#' + (next || 'book'));
    } catch (error) {
      if (!form.isConnected) return;
      if (!creating && error.status === 401) {
        passwordInput.setAttribute('aria-invalid', 'true');
        passwordInput.focus();
        passwordInput.select();
      }
      notice.textContent = registered ? 'Account created. Use the sign-in link to continue.' : error.message;
    } finally {
      button.textContent = defaultLabel;
      button.disabled = false;
    }
  });
  return {
    submit:button,
    status:app.querySelector('.connection-status'),
    retry:app.querySelector('.connection-retry'),
  };
}

async function readSession() {
  const session = await api('/session');
  if (!session || Array.isArray(session) || typeof session !== 'object') {
    throw new Error('Invalid session response');
  }
  return session;
}

function checkSession() {
  if (!pendingSession) {
    pendingSession = (async () => {
      const delays = [1000, 2000, 3000, 5000, 5000, 5000];
      for (const delay of delays) {
        try {
          return await readSession();
        } catch (error) {
          if (error.status && error.status < 500 && error.status !== 408) throw error;
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
      return readSession();
    })().finally(() => { pendingSession = undefined; });
  }
  return pendingSession;
}

function render({focus = false} = {}) {
  const version = ++renderVersion;
  const {route, next} = routeState();
  const authRoute = authRoutes.has(route);
  unbindScene();
  unmountWorkspace();
  showNavigation(false);

  let connection;
  if (authRoute || !signedIn) {
    connection = renderAuth(authRoute ? route : 'sign-in', authRoute ? next : route);
    if (focus) app.querySelector('h1').focus({preventScroll:true});
  } else {
    app.innerHTML = '<p class="session-status" role="status">Checking your session…</p>' +
      '<button type="button" class="button secondary connection-retry" hidden>Retry connection</button>';
    connection = {status:app.querySelector('.session-status'),retry:app.querySelector('.connection-retry')};
  }

  const {submit, status, retry} = connection;
  async function connect() {
    retry.hidden = true;
    status.textContent = submit ? '' : 'Checking your session…';
    const slow = setTimeout(() => {
      status.textContent = 'Connecting to Q. This may take a moment after the server has been idle.';
    }, 1200);
    let session;
    try {
      session = await checkSession();
    } catch {
      if (version === renderVersion) {
        status.textContent = 'We couldn’t connect to Q. Try again in a moment.';
        retry.hidden = false;
      }
      return;
    } finally {
      clearTimeout(slow);
    }
    if (version !== renderVersion) return;
    signedIn = Boolean(session?.email);
    if (!signedIn) {
      if (!submit) return goToSignIn(route);
      if (!authRoute) history.replaceState(null, '', authHref('sign-in', route));
      status.textContent = '';
      submit.disabled = false;
      return;
    }

    const destination = authRoute ? next || 'book' : route;
    if (authRoute) history.replaceState(null, '', '#' + destination);
    showNavigation(true, destination);
    const screen = screens[destination];
    for (const link of document.querySelectorAll('[data-route]')) {
      if (link.dataset.route === destination) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
    app.innerHTML = hero(screen.crumb, screen.title, screen.intro) +
      '<section class="card"><h2 id="section-heading" tabindex="-1">' + screen.heading + '</h2></section>';
    const staffView = businessRoutes[destination];
    unmountWorkspace = mountWorkspace(app.querySelector('.card'), staffView ? 'staff' : destination,
      () => goToSignIn(destination), {staffView, businessSelection});
    bindScene(app.querySelector('.hero'));
    enterPage(app);
    if (focus) app.querySelector('h1').focus({preventScroll:true});
  }

  retry.addEventListener('click', connect);
  connect();
}

signOut.addEventListener('click', async () => {
  signOut.disabled = true;
  const notice = document.querySelector('#announcement');
  notice.textContent = '';
  try {
    await api('/logout', {}, true);
    businessSelection.id='';
    goToSignIn(null);
  } catch {
    notice.textContent = 'Sign-out failed. Please try again.';
  } finally {
    signOut.disabled = false;
  }
});

app.addEventListener('click', event => {
  if (!event.target.closest('[data-action="browse"]')) return;
  const heading = document.querySelector('#section-heading');
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
});
window.addEventListener('hashchange', () => {
  window.scrollTo(0, 0);
  render({focus:true});
});

render();
startDust();
