import { api, requireUser, param, escapeHtml, formatDate, badge, ITEM_STATUS, CLAIM_STATUS, photoBlock, showMessage, confirmDialog, completePageLoading } from './common.js';

const content = document.getElementById('content');
const message = document.getElementById('message');
const user = await requireUser();
const id = param('id');
if (user.role === 'staff') document.getElementById('back-link').href = '/staff-items';

function details(item) {
  return `<section class="card overflow-hidden self-start">
    ${photoBlock(item)}
    <div class="p-5 flex flex-col gap-3">
      <div class="flex flex-wrap gap-2"><span class="chip bg-brand-50 text-brand-900">${escapeHtml(item.category)}</span>${badge(ITEM_STATUS, item.status)}</div>
      <h1 class="text-3xl font-bold">${escapeHtml(item.title)}</h1>
      <p>${escapeHtml(item.description)}</p>
      <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt class="text-muted">Found at</dt><dd>${escapeHtml(item.location)}</dd>
        <dt class="text-muted">Date found</dt><dd>${formatDate(item.date_found)}</dd>
        <dt class="text-muted">Item number</dt><dd>#${item.id}</dd>
      </dl>
    </div>
  </section>`;
}

function claimPanel(data) {
  const { item, questions, my_claim: myClaim, can_claim: canClaim } = data;
  if (myClaim) {
    return `<section class="card p-5 flex flex-col gap-3 self-start">
      <h2 class="text-xl font-semibold">Your claim</h2>
      <p>${badge(CLAIM_STATUS, myClaim.status)}</p>
      <p class="text-sm text-muted">Track it and get your claim code on <a class="link" href="/my-claims">My Activities</a>.</p>
    </section>`;
  }
  if (!canClaim) {
    const reason = item.reported_by === user.id ? 'You reported this item, so you cannot claim it.' : 'This item cannot be claimed right now.';
    return `<section class="card p-5 self-start"><p class="text-muted">${reason}</p></section>`;
  }
  const fields = questions
    .map((q, i) => `<label class="field">${i + 1}. ${escapeHtml(q)}<textarea class="input" name="answer${i}" required minlength="2" maxlength="300" rows="2"></textarea></label>`)
    .join('');
  return `<section class="card p-5 flex flex-col gap-4 self-start">
    <div>
      <h2 class="text-xl font-semibold mb-1">Is this yours?</h2>
      <p class="text-sm text-muted">Answer with details only the owner would know. Staff compare your answers with details that are not shown publicly. You can have up to 3 pending claims.</p>
    </div>
    <form id="claim-form" class="flex flex-col gap-4" novalidate>
      ${fields}
      <label class="field">Where and when did you lose it? <span class="font-normal text-muted">(optional)</span><input class="input" name="lostDetails" maxlength="300"></label>
      <div id="form-message" hidden></div>
      <button class="btn-primary" type="submit">Submit claim</button>
    </form>
  </section>`;
}

function staffPanel(data, lab) {
  const { item, claims, activity, next_statuses: next } = data;
  const statusButtons = next.length
    ? next.map((s) => `<button class="btn-outline" data-status="${s.value}">Mark as ${escapeHtml(s.label.toLowerCase())}</button>`).join('')
    : '';
  const pendingClaims = claims.filter((claim) => claim.status === 'pending');
  const privateAnswers = item.private_answers ?? [];
  const privateAnswersMarkup = privateAnswers.length
    ? `<div class="flex flex-col gap-2">${privateAnswers.map(({ question, answer }) => `
        <div><p class="text-sm font-semibold">${escapeHtml(question)}</p><p>${escapeHtml(answer || 'Not provided')}</p></div>`).join('')}</div>`
    : '';
  const privateDetailsLabel = privateAnswers.length ? 'Additional private notes' : 'Private details (staff only)';
  const claimRows = claims.length
    ? claims
        .map((c) => `<li class="flex flex-wrap items-center justify-between gap-2 py-2 border-b border-line last:border-0">
          <span><a class="link font-medium" href="/claim-review?id=${c.id}">Claim #${c.id}</a> by ${escapeHtml(c.claimant_name)}</span>
          <span class="flex gap-2 items-center"><span class="text-sm text-muted">Match ${c.match_score}%</span>${badge(CLAIM_STATUS, c.status)}</span></li>`)
        .join('')
    : '<li class="text-sm text-muted">No claims yet.</li>';
  const log = activity
    .map((a) => `<li class="text-sm"><span class="text-muted">${formatDate(a.created_at)}</span> · ${escapeHtml(a.action.replaceAll('_', ' '))}${a.actor_name ? ` by ${escapeHtml(a.actor_name)}` : ''}${a.details ? ` <span class="text-muted">(${escapeHtml(a.details)})</span>` : ''}</li>`)
    .join('');
  return `<div class="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
      ${details(item)}
      <div class="flex flex-col gap-5">
        <section class="card p-5 flex flex-col gap-2 border-[#f2c48d] bg-[#fffaf3]">
          <h2 class="text-lg font-semibold">Private verification details (staff only)</h2>
          ${privateAnswersMarkup}
          <p><span class="font-semibold">${privateDetailsLabel}:</span> ${escapeHtml(item.private_details || (privateAnswers.length ? 'None recorded.' : 'None recorded yet. Add details so claims can be checked.'))}</p>
        </section>
        <section class="card p-5 flex flex-col gap-3">
          <h2 class="text-lg font-semibold">Actions</h2>
          ${next.length ? '' : '<p class="text-sm text-muted">Status changes for this item happen through its claims.</p>'}
          <div class="flex flex-nowrap items-center gap-2 overflow-x-auto pb-1">${statusButtons}<a class="btn-outline whitespace-nowrap" href="/item-edit?id=${item.id}">Edit item</a><button class="btn-danger-filled whitespace-nowrap" id="delete-btn">Delete</button></div>
        </section>
        <section class="card p-5"><h2 class="text-lg font-semibold mb-2">Claims</h2><ul>${claimRows}</ul></section>
      </div>
    </div>
    <div class="flex flex-col gap-5">
      ${lab.tie.tied ? `<section class="card p-5 flex flex-col gap-3 border-brand-100 bg-brand-50"><h2 class="text-lg font-semibold">Forensic lab examination (simulation)</h2><p class="text-sm text-muted">The top claims are tied. Staff can run the simulated lab demonstration to compare them.</p><a class="btn-primary self-start" href="/forensic-lab?item=${item.id}">Open forensic lab</a></section>` : ''}
      <section class="card p-5"><h2 class="text-lg font-semibold mb-2">Activity</h2><ul class="flex flex-col gap-1.5">${log}</ul></section>
    </div>`;
}

async function load() {
  try {
    const [data, lab] = await Promise.all([
      api(`/api/items/${encodeURIComponent(id)}`),
      user.role === 'staff' ? api(`/api/items/${encodeURIComponent(id)}/lab`) : Promise.resolve(null)
    ]);
    if (user.role === 'staff') {
      content.classList.remove('lg:grid-cols-[1fr_1.1fr]');
      content.innerHTML = staffPanel(data, lab);
    } else {
      content.innerHTML = details(data.item) + claimPanel(data);
    }
    content.removeAttribute('aria-busy');
    document.title = `${data.item.title} · PSU Lost & Found`;
    wire(data);
  } catch (err) {
    content.innerHTML = '';
    showMessage(message, err.message);
  }
}

function wire(data) {
  const claimForm = document.getElementById('claim-form');
  claimForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const formMessage = document.getElementById('form-message');
    const button = claimForm.querySelector('button');
    const answers = data.questions.map((_, i) => claimForm[`answer${i}`].value);
    if (answers.some((a) => a.trim().length < 2)) return showMessage(formMessage, 'Please answer every question.');
    button.disabled = true;
    button.textContent = 'Submitting…';
    try {
      await api(`/api/items/${data.item.id}/claims`, { method: 'POST', body: { answers, lostDetails: claimForm.lostDetails.value } });
      showMessage(message, 'Claim submitted. Staff will review your answers; check My Activities for updates.', 'success');
      load();
    } catch (err) {
      showMessage(formMessage, err.message);
      button.disabled = false;
      button.textContent = 'Submit claim';
    }
  });

  content.querySelectorAll('button[data-status]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      try {
        await api(`/api/items/${data.item.id}/status`, { method: 'PATCH', body: { status: btn.dataset.status } });
        showMessage(message, 'Status updated.', 'success');
        load();
      } catch (err) {
        showMessage(message, err.message);
      }
    })
  );

  document.getElementById('delete-btn')?.addEventListener('click', async () => {
    if (
      !(await confirmDialog({
        title: 'Delete this item?',
        message: `Delete "${data.item.title}" and all of its claims? This cannot be undone.`,
        confirmLabel: 'Delete',
        danger: true,
        filledDanger: true
      }))
    ) return;
    try {
      await api(`/api/items/${data.item.id}`, { method: 'DELETE' });
      location.href = '/staff-items';
    } catch (err) {
      showMessage(message, err.message);
    }
  });
}

await load();
completePageLoading();
