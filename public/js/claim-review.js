import { api, requireUser, param, escapeHtml, formatDate, badge, CLAIM_STATUS, showMessage, confirmDialog, completePageLoading } from './common.js';

await requireUser(['staff']);
const id = param('id');
const content = document.getElementById('content');
const message = document.getElementById('message');

const highlight = (text, words) =>
  escapeHtml(text).replace(/[A-Za-z0-9]+/g, (w) => {
    const plain = w.toLowerCase();
    const stem = plain.length > 4 && plain.endsWith('s') && !plain.endsWith('ss') ? plain.slice(0, -1) : plain;
    return words.includes(stem) ? `<mark class="bg-brand-100 text-ink rounded px-0.5">${w}</mark>` : w;
  });

function render({ claim, item, match }) {
  const barColor = match.score >= 60 ? 'bg-brand-700' : match.score >= 30 ? 'bg-[#d97706]' : 'bg-red-700';
  const decided = claim.status !== 'pending';
  const privateAnswers = item.private_answers ?? [];
  const claimantAnswers = new Map(claim.answers.map((answer) => [answer.question, answer.answer]));
  const answerComparisons = privateAnswers.length
    ? privateAnswers.map(({ question, answer }) => `
        <article class="rounded-lg border border-line p-3">
          <h3 class="font-semibold">${escapeHtml(question)}</h3>
          <div class="mt-2 grid gap-3 sm:grid-cols-2">
            <p class="text-sm"><span class="font-medium">Reporter’s private answer:</span><br>${answer ? highlight(answer, match.matched) : '<span class="text-muted">Not provided</span>'}</p>
            <p class="text-sm"><span class="font-medium">Claimant’s answer:</span><br>${claimantAnswers.has(question) ? highlight(claimantAnswers.get(question), match.matched) : '<span class="text-muted">No answer for this question</span>'}</p>
          </div>
        </article>`).join('')
    : `<p class="text-sm text-muted">This item has no structured reporter answers. Existing private details are shown separately.</p>
       ${claim.answers.map((answer) => `<div><p class="text-sm font-semibold">${escapeHtml(answer.question)}</p><p>${highlight(answer.answer, match.matched)}</p></div>`).join('')}`;
  content.innerHTML = `
    <div>
      <h1 class="text-3xl font-bold mb-1.5">Claim #${claim.id} · ${escapeHtml(item.title)}</h1>
      <p class="text-muted flex flex-wrap gap-2 items-center">Submitted by ${escapeHtml(claim.claimant_name)} (${escapeHtml(claim.claimant_role)}, ID ${escapeHtml(claim.claimant_id_number || 'none')}) on ${formatDate(claim.created_at)} ${badge(CLAIM_STATUS, claim.status)}</p>
    </div>
    <div class="grid gap-5 md:grid-cols-2">
      <section class="card p-5 flex flex-col gap-3 border-[#f2c48d] bg-[#fffaf3]">
        <h2 class="text-lg font-semibold">${privateAnswers.length ? 'Additional private notes' : 'Private details'} (staff only)</h2>
        <p>${highlight(item.private_details || 'No private notes recorded.', match.matched)}</p>
        <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt class="text-muted">Category</dt><dd>${escapeHtml(item.category)}</dd>
          <dt class="text-muted">Found</dt><dd>${escapeHtml(item.location)}, ${formatDate(item.date_found)}</dd>
        </dl>
        <a class="link text-sm" href="/item?id=${item.id}">Open item</a>
      </section>
      <section class="card p-5 flex flex-col gap-3">
        <h2 class="text-lg font-semibold">Verification answers</h2>
        ${answerComparisons}
        ${claim.lost_details ? `<div><p class="text-sm font-semibold">Where and when they lost it</p><p>${escapeHtml(claim.lost_details)}</p></div>` : ''}
      </section>
    </div>
    <section id="simulated-forensics" class="card p-5 flex flex-col gap-4 border-[#c9bdf2] bg-[#faf8ff]" hidden></section>
    <section class="card p-5 flex flex-col gap-4">
      <div class="flex flex-col gap-2">
        <p class="text-sm font-semibold">Match score (advisory): ${match.score}%, ${match.label}</p>
        <div class="h-2.5 rounded-full bg-brand-50" role="img" aria-label="Match score ${match.score} percent"><div class="h-2.5 rounded-full ${barColor}" style="width:${match.score}%"></div></div>
        <p class="text-sm text-muted">${match.matched.length} of ${match.total} private keywords appear in the answers.${match.missing.length ? ` Not mentioned: ${escapeHtml(match.missing.join(', '))}.` : ''} You make the final decision.</p>
      </div>
      ${
        decided
          ? `<p class="text-sm">Decided by ${escapeHtml(claim.decided_by_name || 'staff')} on ${formatDate(claim.decided_at)}${claim.decision_notes ? `: ${escapeHtml(claim.decision_notes)}` : ''}${claim.claim_code ? ` · Claim code <strong>${escapeHtml(claim.claim_code)}</strong>` : ''}</p>`
          : `<form id="decision-form" class="flex flex-col gap-3" novalidate>
              <label class="field">Notes <span class="font-normal text-muted">(required when rejecting)</span><input class="input" name="notes" maxlength="300" placeholder="e.g. Name on ID did not match"></label>
              <div class="flex flex-wrap gap-3">
                <button class="btn-danger" type="submit" value="reject">Reject</button>
                <button class="btn-primary" type="submit" value="approve">Approve and issue claim code</button>
              </div>
            </form>`
      }
    </section>`;

  document.getElementById('decision-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const decision = e.submitter.value;
    const notes = e.target.notes.value.trim();
    if (decision === 'reject' && notes.length < 5) return showMessage(message, 'Write a short reason before rejecting.');
    if (
      decision === 'approve' &&
      !(await confirmDialog({
        title: 'Approve this claim?',
        message: 'Other pending claims for this item will be rejected.',
        confirmLabel: 'Approve'
      }))
    ) return;
    e.target.querySelectorAll('button').forEach((b) => (b.disabled = true));
    try {
      const { claim: updated } = await api(`/api/claims/${claim.id}/decision`, { method: 'PATCH', body: { decision, notes } });
      showMessage(message, decision === 'approve' ? `Approved. Claim code ${updated.claim_code} was sent to the claimant.` : 'Claim rejected and the claimant was notified.', 'success');
      load();
    } catch (err) {
      showMessage(message, err.message);
      e.target.querySelectorAll('button').forEach((b) => (b.disabled = false));
    }
  });
}

const SIMULATION_VERDICT = {
  illustrative_match: (name) => `In this preset scenario, the generated feature pattern is most consistent with ${name}. This synthetic result does not establish ownership.`,
  inconclusive: () => 'The generated patterns do not separate the tied claims. Continue with in-person checks such as ID, proof of purchase, or owner photos.',
  insufficient: () => 'There are too few usable generated features for a comparison. Continue with in-person verification.'
};

function renderSimulatedForensics(data, claim) {
  const section = document.getElementById('simulated-forensics');
  if (!section || claim.status !== 'pending' || !data.tie.tied) return;

  const tiedClaims = data.claims.filter((entry) => entry.in_tie);
  const rows = (data.latest?.ranking ?? [])
    .map((entry) => `<li class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-white p-3"><span>${escapeHtml(entry.claimant_name)}</span><strong>${entry.matched_marks} of ${entry.usable_marks} generated features</strong></li>`)
    .join('');
  const leader = data.latest?.ranking.find((entry) => entry.claim_id === data.latest.leader_claim_id);
  const allRequested = tiedClaims.every((entry) => entry.requested);
  const acknowledgedCount = tiedClaims.filter((entry) => entry.scanned).length;
  const sampleProgress = `${acknowledgedCount} of ${tiedClaims.length} acknowledged`;

  section.hidden = false;
  section.innerHTML = `
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p class="text-xs font-semibold uppercase tracking-wide text-muted">Secondary ownership review</p>
        <h2 class="text-xl font-semibold">Fingerprint comparison workflow</h2>
      </div>
      <span class="chip bg-[#ede9fe] text-[#5b21b6]">SIMULATED DEMO</span>
    </div>
    <p class="text-sm">The top ${tiedClaims.length} pending claims share an answer score of ${data.tie.score}%. Review the claimant steps and generated report below.</p>
    <ol class="grid gap-3 sm:grid-cols-3" aria-label="Comparison workflow">
      <li class="rounded-lg border border-line bg-white p-3">
        <p class="text-xs font-semibold uppercase tracking-wide text-muted">Step 1</p>
        <p class="mt-1 font-medium">Reference samples</p>
        <p class="text-sm text-muted">${sampleProgress}</p>
      </li>
      <li class="rounded-lg border border-line bg-white p-3">
        <p class="text-xs font-semibold uppercase tracking-wide text-muted">Step 2</p>
        <p class="mt-1 font-medium">Item impression</p>
        <p class="text-sm text-muted">${data.simulation_available ? 'Preset synthetic evidence ready' : 'No demo evidence configured'}</p>
      </li>
      <li class="rounded-lg border border-line bg-white p-3">
        <p class="text-xs font-semibold uppercase tracking-wide text-muted">Step 3</p>
        <p class="mt-1 font-medium">Comparison report</p>
        <p class="text-sm text-muted">${data.latest ? `Generated ${formatDate(data.latest.created_at)}` : 'Not generated'}</p>
      </li>
    </ol>
    <p class="text-sm text-muted">This review is illustrative only: the app generates synthetic data and does not collect fingerprints or establish ownership.</p>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>Claimant</th><th>Answer score</th><th>Reference sample status</th></tr></thead>
        <tbody>${tiedClaims.map((entry) => `<tr><td>${escapeHtml(entry.claimant_name)}</td><td>${entry.match_score}%</td><td>${entry.scanned ? 'Acknowledged' : entry.requested ? 'Awaiting acknowledgement' : 'Not requested'}</td></tr>`).join('')}</tbody>
      </table>
    </div>
    ${
      !data.simulation_available
        ? '<p class="text-sm text-muted">This item has no preset demo scenario. Continue with the normal in-person verification process.</p>'
        : !allRequested
          ? `<button class="btn-primary self-start" type="button" id="request-simulated-check">Request claimant samples</button>`
          : data.can_run
            ? `<button class="btn-primary self-start" type="button" id="run-simulated-check">${data.latest ? 'Generate updated report' : 'Generate comparison report'}</button>`
            : '<p class="text-sm text-muted">The request is active. Waiting for all tied claimants to complete the sample step in My Activities.</p>'
    }
    ${
      data.latest
        ? `<div class="flex flex-col gap-2 border-t border-line pt-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="text-lg font-semibold">Comparison report</h3>
              <span class="chip bg-[#ede9fe] text-[#5b21b6]">SIMULATED</span>
            </div>
            <p class="text-sm text-muted">${data.latest.total_marks} synthetic impressions generated · ${data.latest.unusable_marks} unusable · ${data.latest.eliminated_marks} excluded · ${data.latest.usable_marks} usable.</p>
            <ul class="flex flex-col gap-2 text-sm">${rows}</ul>
            <p class="rounded-lg border border-line bg-white p-3 text-sm"><strong>Illustrative finding.</strong> ${SIMULATION_VERDICT[data.latest.verdict](leader?.claimant_name || 'no claimant')}</p>
          </div>`
        : ''
    }
    <p class="text-xs text-muted">Demo notice: claimant steps and item impressions are generated from preset data. No real fingerprints are collected, compared, or stored. Staff make the claim decision.</p>`;

  document.getElementById('request-simulated-check')?.addEventListener('click', () =>
    act(`/api/items/${claim.item_id}/forensics/request`, 'Sample requests sent. Claimants will see them in My Activities.')
  );
  document.getElementById('run-simulated-check')?.addEventListener('click', () =>
    act(`/api/items/${claim.item_id}/forensics/lift`, 'Comparison report generated. Review the illustrative finding.')
  );
}

async function act(url, success) {
  try {
    await api(url, { method: 'POST' });
    showMessage(message, success, 'success');
    await load();
  } catch (err) {
    showMessage(message, err.message);
  }
}

async function load() {
  try {
    const data = await api(`/api/claims/${encodeURIComponent(id)}`);
    render(data);
    if (data.claim.status === 'pending') {
      renderSimulatedForensics(await api(`/api/items/${data.item.id}/forensics`), data.claim);
    }
  } catch (err) {
    content.innerHTML = '';
    showMessage(message, err.message);
  }
}
await load();
completePageLoading();
