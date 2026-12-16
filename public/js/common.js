// Shared browser helpers: calling our API, the page header, and small formatting functions.
document.querySelectorAll('[data-current-year]').forEach((el) => {
  el.textContent = new Date().getFullYear();
});

const skeletonBlock = (classes = '') => `<span class="skeleton-block ${classes}"></span>`;
const skeletonHeader = `
  <div class="skeleton-header">
    ${skeletonBlock('skeleton-logo')}
    ${skeletonBlock('skeleton-user')}
  </div>
  <div class="skeleton-nav">${skeletonBlock()}${skeletonBlock()}${skeletonBlock()}${skeletonBlock()}</div>`;
const skeletonRows = (count = 6) => Array.from({ length: count }, () =>
  `<div class="skeleton-row">${skeletonBlock()}${skeletonBlock()}${skeletonBlock()}${skeletonBlock()}</div>`
).join('');
const skeletonLayouts = {
  browse: `
    <div class="skeleton-heading">${skeletonBlock('skeleton-heading-title')}</div>
    <div class="skeleton-filter-grid">${Array.from({ length: 5 }, () => `<div>${skeletonBlock('skeleton-label')}${skeletonBlock('skeleton-input')}</div>`).join('')}</div>
    <div class="skeleton-card-grid">${Array.from({ length: 3 }, () => `<div class="skeleton-card">${skeletonBlock('skeleton-card-image')}${skeletonBlock('skeleton-line')}${skeletonBlock('skeleton-line skeleton-line-short')}${skeletonBlock('skeleton-button')}</div>`).join('')}</div>`,
  table: `
    <div class="skeleton-heading">${skeletonBlock('skeleton-heading-title')}</div>
    <div class="skeleton-toolbar">${skeletonBlock('skeleton-input')}${skeletonBlock('skeleton-button')}</div>
    <div class="skeleton-table">${skeletonRows()}</div>`,
  activities: `
    <div class="skeleton-heading">${skeletonBlock('skeleton-heading-title')}</div>
    <div class="skeleton-section-heading">${skeletonBlock('skeleton-line skeleton-line-short')}</div>
    <div class="skeleton-card-grid skeleton-card-grid-two">${Array.from({ length: 2 }, () => `<div class="skeleton-card">${skeletonBlock('skeleton-line')}${skeletonBlock('skeleton-line skeleton-line-short')}${skeletonBlock('skeleton-line')}${skeletonBlock('skeleton-line skeleton-line-medium')}</div>`).join('')}</div>
    <div class="skeleton-section-heading">${skeletonBlock('skeleton-line skeleton-line-short')}</div>
    <div class="skeleton-table">${skeletonRows(3)}</div>`,
  dashboard: `
    <div class="skeleton-heading">${skeletonBlock('skeleton-heading-title')}</div>
    <div class="skeleton-metrics">${Array.from({ length: 4 }, () => `<div class="skeleton-card">${skeletonBlock('skeleton-line skeleton-line-short')}${skeletonBlock('skeleton-metric')}</div>`).join('')}</div>
    <div class="skeleton-toolbar">${skeletonBlock('skeleton-button')}${skeletonBlock('skeleton-button')}${skeletonBlock('skeleton-button')}</div>
    <div class="skeleton-table">${skeletonRows()}</div>`,
  aging: `
    <div class="skeleton-heading">${skeletonBlock('skeleton-heading-title')}</div>
    <div class="skeleton-metrics">${Array.from({ length: 3 }, () => `<div class="skeleton-card">${skeletonBlock('skeleton-line skeleton-line-short')}${skeletonBlock('skeleton-metric')}</div>`).join('')}</div>
    <div class="skeleton-table">${skeletonRows()}</div>`,
  form: `
    <div class="skeleton-heading">${skeletonBlock('skeleton-heading-title')}</div>
    <div class="skeleton-form">${Array.from({ length: 5 }, () => `<div>${skeletonBlock('skeleton-label')}${skeletonBlock('skeleton-input')}</div>`).join('')}${skeletonBlock('skeleton-button')}</div>`,
  detail: `
    <div class="skeleton-heading">${skeletonBlock('skeleton-heading-title')}</div>
    <div class="skeleton-detail-grid">
      <div class="skeleton-card">${skeletonBlock('skeleton-detail-image')}${skeletonBlock('skeleton-line')}${skeletonBlock('skeleton-line skeleton-line-short')}</div>
      <div class="skeleton-card">${skeletonBlock('skeleton-line')}${skeletonBlock('skeleton-line skeleton-line-short')}${skeletonBlock('skeleton-input')}${skeletonBlock('skeleton-input')}${skeletonBlock('skeleton-button')}</div>
    </div>`
};
const pageLoader = document.getElementById('page-loader');
if (pageLoader) {
  const layout = skeletonLayouts[document.body.dataset.loadingLayout] || skeletonLayouts.form;
  pageLoader.innerHTML = `<span class="sr-only">Loading page…</span><div class="skeleton-page" aria-hidden="true">${skeletonHeader}<main class="skeleton-main">${layout}</main></div>`;
}

export async function api(path, { method = 'GET', body, form } = {}) {
  const options = { method, headers: {}, credentials: 'same-origin' };
  if (form) options.body = form; // FormData: the browser sets the multipart header
  else if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(path, options);
  } catch {
    throw new Error('Cannot reach the server. Check your connection and try again.');
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.error || `Request failed (${res.status})`);
    error.status = res.status;
    error.details = data.details;
    throw error;
  }
  return data;
}

export function setupPasswordToggle(form) {
  form.querySelectorAll('[data-password-toggle]').forEach((toggle) => {
    const input = form.elements.namedItem(toggle.getAttribute('aria-controls'));
    const eye = toggle.querySelector('[data-password-eye]');
    const eyeOff = toggle.querySelector('[data-password-eye-off]');

    toggle.addEventListener('click', () => {
      const showPassword = input.type === 'password';
      const label = showPassword ? 'Hide password' : 'Show password';
      input.type = showPassword ? 'text' : 'password';
      toggle.setAttribute('aria-label', label);
      toggle.title = label;
      toggle.setAttribute('aria-pressed', String(showPassword));
      eye.hidden = showPassword;
      eyeOff.hidden = !showPassword;
    });
  });
}

export const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const param = (name) => new URLSearchParams(location.search).get(name);

export function formatDate(value) {
  if (!value) return '';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  return date.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function appointmentWallTime(value) {
  const match = typeof value === 'string' && value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59
  ) return null;
  return date;
}

export function formatAppointmentDateTime(value) {
  const date = appointmentWallTime(value);
  if (!date) return null;
  const formatted = new Intl.DateTimeFormat('en-PH', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC'
  }).format(date);
  return `${formatted} Philippine Time`;
}

export const ITEM_STATUS = {
  reported: ['Reported', 'bg-[#f1f1ee] text-[#44474c]'],
  in_custody: ['Held by staff', 'bg-[#e6f0ff] text-[#1d4ed8]'],
  claim_pending: ['Claim pending', 'bg-[#fdf0e1] text-[#9a4a06]'],
  awaiting_pickup: ['Awaiting pickup', 'bg-[#ede9fe] text-[#5b21b6]'],
  released: ['Released', 'bg-brand-50 text-brand-900'],
  donated: ['Donated', 'bg-[#f1f1ee] text-[#44474c]'],
  disposed: ['Disposed', 'bg-[#f1f1ee] text-[#44474c]']
};

export const CLAIM_STATUS = {
  pending: ['Pending review', 'bg-[#fdf0e1] text-[#9a4a06]'],
  approved: ['Approved: ready for pickup', 'bg-brand-50 text-brand-900'],
  completed: ['Item received', 'bg-brand-50 text-brand-900'],
  rejected: ['Not approved', 'bg-red-50 text-red-800'],
  withdrawn: ['Withdrawn', 'bg-[#f1f1ee] text-[#44474c]']
};

export function badge(map, status) {
  const [label, classes] = map[status] || [status, 'bg-[#f1f1ee] text-[#44474c]'];
  return `<span class="chip ${classes}">${escapeHtml(label)}</span>`;
}

export function showMessage(el, message, type = 'error') {
  if (!el) return;
  const styles = {
    error: 'border-red-300 bg-red-50 text-red-800',
    success: 'border-brand-100 bg-brand-50 text-brand-900',
    info: 'border-line bg-white text-muted'
  };
  el.className = `rounded-lg border px-4 py-3 text-sm ${styles[type]}`;
  el.textContent = message;
  el.hidden = false;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
}

let confirmationDialogSequence = 0;

export function confirmDialog({
  title = 'Confirm action',
  message,
  confirmLabel = 'Okay',
  cancelLabel = 'Cancel',
  danger = false,
  filledDanger = false
} = {}) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    const id = `confirmation-${++confirmationDialogSequence}`;
    dialog.className = 'confirmation-dialog';
    dialog.setAttribute('aria-labelledby', `${id}-title`);
    dialog.setAttribute('aria-describedby', `${id}-message`);
    dialog.innerHTML = `
      <form method="dialog" class="flex flex-col gap-5 p-6">
        <div class="flex flex-col gap-2">
          <h2 id="${id}-title" class="text-xl font-bold">${escapeHtml(title)}</h2>
          <p id="${id}-message" class="text-sm text-muted">${escapeHtml(message)}</p>
        </div>
        <div class="flex justify-end gap-3">
          <button class="btn-outline" type="submit" value="cancel">${escapeHtml(cancelLabel)}</button>
          <button class="${danger ? (filledDanger ? 'btn-danger-filled' : 'btn-danger') : 'btn-primary'}" type="submit" value="confirm">${escapeHtml(confirmLabel)}</button>
        </div>
      </form>`;
    dialog.addEventListener(
      'close',
      () => {
        const confirmed = dialog.returnValue === 'confirm';
        dialog.remove();
        resolve(confirmed);
      },
      { once: true }
    );
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close('cancel');
    });
    document.body.append(dialog);
    dialog.showModal();
    dialog.querySelector(danger ? '[value="cancel"]' : '[value="confirm"]').focus();
  });
}

export const hide = (el) => el && (el.hidden = true);

export function completePageLoading() {
  document.getElementById('page-loader')?.remove();
  document.body.classList.remove('page-loading');
  document.body.setAttribute('aria-busy', 'false');
}

const NAV = {
  student: [['/', 'Found items'], ['/report', 'Report found item'], ['/my-claims', 'My Activities'], ['/profile', 'Profile']],
  faculty: [['/', 'Found items'], ['/report', 'Report found item'], ['/my-claims', 'My Activities'], ['/profile', 'Profile']],
  staff: [['/', 'Public view'], ['/staff-claims', 'Claims'], ['/referral-cases', 'Referral cases'], ['/appointments', 'Appointments'], ['/staff-items', 'Items'], ['/aging', 'Aging report'], ['/report', 'Log item'], ['/profile', 'Profile']]
};
const ROLE_LABEL = { student: 'Student', faculty: 'Faculty', staff: 'Security staff' };
const HEADER_USER_CACHE = 'campus-lost-and-found.header-user';
const STAFF_WORKSPACE_PATHS = new Set(['/', '/staff-claims', '/referral-cases', '/appointments', '/staff-items', '/aging', '/report', '/item', '/item-edit', '/claim-review', '/profile']);

export function cacheHeaderUser(user) {
  sessionStorage.setItem(HEADER_USER_CACHE, JSON.stringify({ name: user.name, role: user.role }));
}

function getCachedHeaderUser() {
  const cached = sessionStorage.getItem(HEADER_USER_CACHE);
  if (!cached) return null;
  try {
    const user = JSON.parse(cached);
    if (typeof user.name === 'string' && Object.prototype.hasOwnProperty.call(ROLE_LABEL, user.role)) return user;
  } catch {
    // Ignore a malformed presentation-only cache and fetch the verified user.
  }
  sessionStorage.removeItem(HEADER_USER_CACHE);
  return null;
}

function clearCachedHeaderUser() {
  sessionStorage.removeItem(HEADER_USER_CACHE);
}

function renderHeader(user) {
  const header = document.getElementById('site-header');
  if (!header) return;
  const here = location.pathname.replace(/\.html$/, '').replace(/\/index$/, '/') || '/';
  document.body.classList.toggle('staff-theme', user.role === 'staff' && STAFF_WORKSPACE_PATHS.has(here));
  const links = (NAV[user.role] || [])
    .map(([href, label]) => {
      const active = href === here;
      return `<a href="${href}" class="inline-flex min-h-11 w-full items-center justify-center px-4 py-2 text-center text-brand-900 hover:font-semibold md:w-auto ${active ? 'font-semibold underline underline-offset-4' : ''}" ${active ? 'aria-current="page"' : ''}>${label}</a>`;
    })
    .join('');
  header.className = 'bg-brand-900 text-white';
  header.innerHTML = `
    <div class="mx-auto max-w-6xl px-5 py-3 flex items-center gap-2 sm:gap-4">
      <a href="${user.role === 'staff' ? '/staff-claims' : '/'}" class="inline-flex items-center" aria-label="PSU Lost and Found home">
        <img src="/images/psu-lost-and-found-logo.png" alt="PSU Lost and Found" class="h-10 w-auto max-w-[140px] object-contain sm:max-w-[190px]">
      </a>
      <div class="ml-auto flex items-center gap-2 text-xs sm:gap-3 sm:text-sm">
        <span class="sr-only sm:not-sr-only" data-user-summary>${escapeHtml(user.name)} · ${ROLE_LABEL[user.role]}</span>
        <button id="nav-toggle" type="button" class="inline-flex h-10 w-10 items-center justify-center rounded-md text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:hidden" aria-expanded="false" aria-controls="primary-navigation">
          <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.75" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
          <span class="sr-only">Toggle navigation</span>
        </button>
        <button id="logout-btn" class="btn-primary min-h-9 px-3 py-1 text-sm">Log out</button>
      </div>
    </div>
    <div id="primary-navigation-shell" class="hidden bg-ground text-ink md:block">
      <div class="mx-auto max-w-6xl px-5 py-2 flex flex-wrap items-center justify-center gap-2">
        <nav id="primary-navigation" aria-label="Main" class="hidden w-full flex-col items-center gap-1 text-[15px] md:flex md:w-auto md:flex-row md:gap-2">${links}</nav>
      </div>
    </div>`;
  const nav = document.getElementById('primary-navigation');
  const navShell = document.getElementById('primary-navigation-shell');
  const navToggle = document.getElementById('nav-toggle');
  navToggle.addEventListener('click', () => {
    const expanded = navToggle.getAttribute('aria-expanded') === 'true';
    navToggle.setAttribute('aria-expanded', String(!expanded));
    nav.classList.toggle('hidden', expanded);
    nav.classList.toggle('flex', !expanded);
    navShell.classList.toggle('hidden', expanded);
  });
  nav.addEventListener('click', (event) => {
    if (event.target.closest('a')) {
      nav.classList.add('hidden');
      nav.classList.remove('flex');
      navShell.classList.add('hidden');
      navToggle.setAttribute('aria-expanded', 'false');
    }
  });
  document.getElementById('logout-btn').addEventListener('click', async () => {
    clearCachedHeaderUser();
    await api('/api/auth/logout', { method: 'POST' }).catch(() => null);
    location.href = '/login';
  });
}

// Call at the top of every logged-in page. Redirects to /login when there is no session.
export async function requireUser(roles) {
  const cachedUser = getCachedHeaderUser();
  const canRenderCachedUser = cachedUser && (!roles || roles.includes(cachedUser.role));
  if (canRenderCachedUser) renderHeader(cachedUser);

  try {
    const { user } = await api('/api/auth/me');
    if (roles && !roles.includes(user.role)) {
      clearCachedHeaderUser();
      location.href = user.role === 'staff' ? '/staff-claims' : '/';
      return new Promise(() => {});
    }
    cacheHeaderUser(user);
    if (!canRenderCachedUser || cachedUser.name !== user.name || cachedUser.role !== user.role) renderHeader(user);
    return user;
  } catch {
    clearCachedHeaderUser();
    location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`;
    return new Promise(() => {}); // stop the page script while redirecting
  }
}

export async function loadLookups() {
  const [{ categories }, { locations }] = await Promise.all([api('/api/categories'), api('/api/locations')]);
  return { categories, locations };
}

export const options = (rows, selected, placeholder) =>
  (placeholder ? `<option value="">${placeholder}</option>` : '') +
  rows.map((r) => `<option value="${r.id}" ${String(r.id) === String(selected) ? 'selected' : ''}>${escapeHtml(r.name)}</option>`).join('');

export function photoBlock(item, classes = 'aspect-[4/3]') {
  if (item.photo_url) {
    return `<img src="${escapeHtml(item.photo_url)}" alt="Photo of ${escapeHtml(item.title)}" class="w-full ${classes} object-cover bg-brand-50">`;
  }
  return `<div class="w-full ${classes} bg-brand-50 text-brand-900 flex flex-col items-center justify-center gap-1 text-sm" aria-hidden="true">
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-8 8"/></svg>
    <span>${escapeHtml(item.category)}</span></div>`;
}

export const today = () => new Date().toISOString().slice(0, 10);

// Header for pages used before logging in.
export function renderPublicHeader() {
  const header = document.getElementById('site-header');
  if (!header) return;
  header.className = 'bg-brand-900 text-white';
  header.innerHTML = `<div class="mx-auto max-w-6xl px-5 py-3.5"><a href="/" class="inline-flex items-center" aria-label="PSU Lost and Found home"><img src="/images/psu-lost-and-found-logo.png" alt="PSU Lost and Found" class="h-10 w-auto max-w-[190px] object-contain"></a></div>`;
}
