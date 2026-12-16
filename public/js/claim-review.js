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

function render({ claim, item, match }, forensics = null) {
  const barColor = match.score >= 60 ? 'bg-brand-700' : match.score >= 30 ? 'bg-[#d97706]' : 'bg-red-700';
  const decided = claim.status !== 'pending';
  const pendingClaimCount = forensics?.claims.filter((entry) => entry.status === 'pending').length || 0;
  const referralAvailable = forensics && (pendingClaimCount >= 2 || forensics.referrals.length);
  const latestClaimFinding = forensics?.referrals
    .filter((referral) => referral.finding && referral.claim_ids.includes(claim.id))
    .sort((a, b) => b.id - a.id)[0];
  const conflictingFinding =
    latestClaimFinding?.finding_claim_id && latestClaimFinding.finding_claim_id !== claim.id ? latestClaimFinding : null;
  const findingClaimant = conflictingFinding
    ? forensics.claims.find((entry) => entry.claim_id === conflictingFinding.finding_claim_id)?.claimant_name || `Claim #${conflictingFinding.finding_claim_id}`
    : '';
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
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 class="text-3xl font-bold mb-1.5">Claim #${claim.id} · <a class="link" href="/item?id=${item.id}">${escapeHtml(item.title)}</a></h1>
        <p class="text-muted flex flex-wrap gap-2 items-center">Submitted by ${escapeHtml(claim.claimant_name)} (${escapeHtml(claim.claimant_role)}, ID ${escapeHtml(claim.claimant_id_number || 'none')}) on ${formatDate(claim.created_at)} ${badge(CLAIM_STATUS, claim.status)}</p>
      </div>
      ${referralAvailable ? `<a class="btn-primary shrink-0" href="/item?id=${item.id}#external-review">Open item secondary review</a>` : ''}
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
    ${conflictingFinding ? `<p class="rounded-lg border border-[#f2c48d] bg-[#fffaf3] p-4 text-sm" role="alert">The examiner finding names ${escapeHtml(findingClaimant)}, not ${escapeHtml(claim.claimant_name)}. Check the report before deciding. The finding is advisory and does not determine ownership.</p>` : ''}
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
              <label class="field">Decision rationale <span class="font-normal text-muted">(required when rejecting or after an examiner finding)</span><input class="input" name="notes" maxlength="300" placeholder="Summarize how the evidence informed your decision"></label>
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
    if (forensics?.referrals.some((referral) => referral.finding && referral.claim_ids.includes(claim.id)) && notes.length < 5) {
      return showMessage(message, 'Write how the examiner finding and other evidence informed your decision.');
    }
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

async function load() {
  try {
    const data = await api(`/api/claims/${encodeURIComponent(id)}`);
    const forensics = await api(`/api/items/${data.item.id}/forensics`);
    render(data, forensics);
  } catch (err) {
    content.innerHTML = '';
    showMessage(message, err.message);
  }
}
await load();
completePageLoading();
