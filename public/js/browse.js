import { api, requireUser, loadLookups, options, escapeHtml, formatDate, badge, ITEM_STATUS, photoBlock, showMessage, hide, completePageLoading } from './common.js';

const form = document.getElementById('filters');
const grid = document.getElementById('grid');
const count = document.getElementById('count');
const pager = document.getElementById('pager');
const message = document.getElementById('message');
const pageLoader = document.getElementById('page-loader');
let page = 1;

try {
  const user = await requireUser();
  const { categories, locations } = await loadLookups();
  form.category.innerHTML = options(categories, '', 'All categories');
  form.location.innerHTML = options(locations, '', 'All locations');

  function card(item) {
    return `<article class="card overflow-hidden flex flex-col">
    ${photoBlock(item)}
    <div class="p-4 pb-2 flex flex-col gap-2 flex-1">
      <div class="flex justify-between gap-2 flex-wrap">
        <span class="chip bg-brand-50 text-brand-900">${escapeHtml(item.category)}</span>${badge(ITEM_STATUS, item.status)}
      </div>
      <h2 class="text-[17px] font-semibold font-sans">${escapeHtml(item.title)}</h2>
      <p class="text-sm text-muted flex-1">Found at ${escapeHtml(item.location)} on ${formatDate(item.date_found)}</p>
      <a class="btn-primary mt-1" href="/item?id=${item.id}">${user.role === 'staff' || item.status === 'reported' ? 'View details' : 'View and claim'}</a>
    </div>
  </article>`;
  }

  async function load() {
    hide(message);
    count.textContent = 'Loading items…';
    const params = new URLSearchParams(new FormData(form));
    [...params.keys()].filter((k) => !params.get(k)).forEach((k) => params.delete(k));
    params.set('page', page);
    try {
      const data = await api(`/api/items?${params}`);
      grid.innerHTML = data.items.map(card).join('');
      count.textContent = data.total
        ? `Showing ${data.items.length} of ${data.total} item${data.total === 1 ? '' : 's'}`
        : 'No items match your search. Try fewer filters, or check again later.';
      pager.innerHTML =
        data.pages > 1
          ? `<button class="btn-outline" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>Previous</button>
           <span class="text-sm text-muted">Page ${data.page} of ${data.pages}</span>
           <button class="btn-outline" data-page="${page + 1}" ${page >= data.pages ? 'disabled' : ''}>Next</button>`
          : '';
    } catch (err) {
      count.textContent = '';
      showMessage(message, err.message);
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    page = 1;
    load();
  });
  form.addEventListener('reset', () => setTimeout(() => { page = 1; load(); }));
  pager.addEventListener('click', (e) => {
    const target = e.target.closest('button[data-page]');
    if (!target) return;
    page = Number(target.dataset.page);
    load();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  await load();
  completePageLoading();
} catch (err) {
  document.body.setAttribute('aria-busy', 'false');
  showMessage(pageLoader, `Could not load Found Items. ${err.message}`);
}
