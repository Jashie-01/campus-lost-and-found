// Shared browser helpers: calling our API, the page header, and small formatting functions.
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

export const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const param = (name) => new URLSearchParams(location.search).get(name);

export function formatDate(value) {
  if (!value) return '';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  return date.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}

export const ITEM_STATUS = {
  reported: ['Reported', 'bg-[#f1f1ee] text-[#44474c]'],
  in_custody: ['In custody', 'bg-[#e6f0ff] text-[#1d4ed8]'],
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

export const hide = (el) => el && (el.hidden = true);

const NAV = {
  student: [['/', 'Found items'], ['/report', 'Report found item'], ['/my-claims', 'My claims']],
  faculty: [['/', 'Found items'], ['/report', 'Report found item'], ['/my-claims', 'My claims']],
  staff: [['/staff-claims', 'Claims'], ['/staff-items', 'Items'], ['/aging', 'Aging report'], ['/report', 'Log item'], ['/', 'Public view']]
};
const ROLE_LABEL = { student: 'Student', faculty: 'Faculty', staff: 'Security staff' };

function renderHeader(user) {
  const header = document.getElementById('site-header');
  if (!header) return;
  const here = location.pathname.replace(/\.html$/, '').replace(/\/index$/, '/') || '/';
  const links = (NAV[user.role] || [])
    .map(([href, label]) => {
      const active = href === here;
      return `<a href="${href}" class="py-1 ${active ? 'text-white font-semibold underline underline-offset-8 decoration-2' : 'text-brand-100 hover:text-white'}" ${active ? 'aria-current="page"' : ''}>${label}</a>`;
    })
    .join('');
  header.className = 'bg-brand-900 text-white';
  header.innerHTML = `
    <div class="mx-auto max-w-6xl px-5 py-3 flex flex-wrap items-center gap-x-6 gap-y-2">
      <a href="${user.role === 'staff' ? '/staff-claims' : '/'}" class="font-display text-xl font-bold text-white">PSU Lost &amp; Found</a>
      <nav aria-label="Main" class="flex flex-wrap gap-x-5 gap-y-1 text-[15px] w-full order-last md:w-auto md:order-none md:flex-1">${links}</nav>
      <div class="flex items-center gap-3 text-sm ml-auto">
        <span>${escapeHtml(user.name)} · ${ROLE_LABEL[user.role]}</span>
        <button id="logout-btn" class="rounded-md border border-brand-100/40 px-3 py-1.5 hover:bg-brand-950">Log out</button>
      </div>
    </div>`;
  document.getElementById('logout-btn').addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => null);
    location.href = '/login';
  });
}

// Call at the top of every logged-in page. Redirects to /login when there is no session.
export async function requireUser(roles) {
  try {
    const { user } = await api('/api/auth/me');
    if (roles && !roles.includes(user.role)) {
      location.href = user.role === 'staff' ? '/staff-claims' : '/';
      return new Promise(() => {});
    }
    renderHeader(user);
    return user;
  } catch {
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
  header.innerHTML = `<div class="mx-auto max-w-6xl px-5 py-3.5"><a href="/" class="font-display text-xl font-bold text-white">PSU Lost &amp; Found</a></div>`;
}
