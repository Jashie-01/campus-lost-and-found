import { api, requireUser, param, escapeHtml, formatDate, formatAppointmentDateTime, badge, CLAIM_STATUS, showMessage, confirmDialog, completePageLoading } from './common.js';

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
      <h1 class="text-3xl font-bold mb-1.5">Claim #${claim.id} · <a class="link" href="/item?id=${item.id}">${escapeHtml(item.title)}</a></h1>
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
    ${forensics && (pendingClaimCount >= 2 || forensics.referrals.length) ? '<section id="external-review" class="card p-5 flex flex-col gap-4 border-[#c9bdf2] bg-[#faf8ff]"></section>' : ''}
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
  if (forensics && (pendingClaimCount >= 2 || forensics.referrals.length)) renderExternalReview(forensics, claim);
}

const REFERRAL_STATUS = {
  referred: 'Referred',
  appointment_scheduled: 'Appointment scheduled',
  item_handed_off: 'Item handed to examiner',
  finding_recorded: 'Examiner finding recorded',
  closed: 'Closed',
  cancelled: 'Cancelled'
};

const FINDINGS = {
  associated: 'Associated with a claimant reference sample',
  excluded: 'Claimant reference sample excluded',
  inconclusive: 'Inconclusive',
  not_suitable: 'Item not suitable for examination',
  no_usable_prints: 'No usable prints recovered'
};

const caseNumber = (referral) => `FR-${String(referral.id).padStart(6, '0')}`;

function renderExternalReview(data, claim) {
  const section = document.getElementById('external-review');
  if (!section) return;

  const tiedClaims = data.claims.filter((entry) => entry.in_tie);
  const pendingClaims = data.claims.filter((entry) => entry.status === 'pending');
  const activeReferral = data.referrals.find((entry) => !['closed', 'cancelled'].includes(entry.status));
  const history = data.referrals.filter((entry) => entry !== activeReferral);
  const cancelForm = activeReferral?.finding
    ? ''
    : `<form class="grid gap-3 rounded-lg border border-line p-3" data-cancel-referral novalidate>
        <label class="field">Cancel referral reason<input class="input" name="cancelReason" maxlength="300" required placeholder="Explain why this referral is being cancelled"></label>
        <button class="btn-outline self-start" type="submit">Cancel referral</button>
      </form>`;
  const claimantName = (claimId) =>
    data.claims.find((entry) => entry.claim_id === claimId)?.claimant_name || `Claim #${claimId}`;
  const timeline = ['referred', 'appointment_scheduled', 'item_handed_off', 'finding_recorded'];

  const referralCard = activeReferral
    ? `<div class="flex flex-col gap-4 rounded-lg border border-line bg-white p-4">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 class="font-semibold">${caseNumber(activeReferral)}</h3>
            <p class="text-sm text-muted">${escapeHtml(REFERRAL_STATUS[activeReferral.status] || activeReferral.status)}</p>
          </div>
          <span class="chip bg-brand-50 text-brand-900">Staff-managed case</span>
        </div>
        ${!activeReferral.current_claims_pending ? `<p class="rounded-lg border border-[#f2c48d] bg-[#fffaf3] p-3 text-sm">${activeReferral.finding ? 'One or more claims in this referral were resolved after the examiner finding. Use the recorded report and finish the staff decision.' : 'One or more claims in this referral are no longer pending. Cancel it with a reason before creating another referral.'}</p>` : ''}
        <ol class="grid gap-2 sm:grid-cols-4" aria-label="External examination case progress">
          ${timeline.map((step, index) => {
            const currentIndex = timeline.indexOf(activeReferral.status);
            const complete = activeReferral.status === 'finding_recorded' || index <= currentIndex;
            return `<li class="rounded-lg border border-line p-3 text-sm"><span class="text-xs text-muted">Step ${index + 1}</span><p class="font-medium">${escapeHtml(REFERRAL_STATUS[step])}</p><p class="text-xs text-muted">${complete ? 'Recorded' : 'Not yet recorded'}</p></li>`;
          }).join('')}
        </ol>
        <dl class="grid gap-2 text-sm sm:grid-cols-2">
          <div><dt class="text-muted">Reason for referral</dt><dd>${escapeHtml(activeReferral.reason)}</dd></div>
          <div><dt class="text-muted">Claimants in this case</dt><dd>${activeReferral.claim_ids.map((claimId) => escapeHtml(claimantName(claimId))).join(', ')}</dd></div>
          <div><dt class="text-muted">External case reference</dt><dd>${escapeHtml(activeReferral.external_case_id || 'Not entered')}</dd></div>
          <div><dt class="text-muted">Appointment</dt><dd>${escapeHtml(formatAppointmentDateTime(activeReferral.appointment_at) || 'Not scheduled')}</dd></div>
          <div><dt class="text-muted">Item handoff</dt><dd>${escapeHtml(activeReferral.item_handoff_at || 'Not recorded')}</dd></div>
          ${activeReferral.handoff_recipient ? `<div><dt class="text-muted">Received by</dt><dd>${escapeHtml(activeReferral.handoff_recipient)}</dd></div>` : ''}
          <div><dt class="text-muted">Examiner finding</dt><dd>${activeReferral.finding ? escapeHtml(FINDINGS[activeReferral.finding]) : 'Awaiting examiner report'}</dd></div>
          ${activeReferral.finding_claim_id ? `<div><dt class="text-muted">Claimant named in finding</dt><dd>${escapeHtml(claimantName(activeReferral.finding_claim_id))}</dd></div>` : ''}
          ${activeReferral.report_reference ? `<div><dt class="text-muted">Report reference</dt><dd>${escapeHtml(activeReferral.report_reference)}</dd></div>` : ''}
          ${activeReferral.examiner_notes ? `<div class="sm:col-span-2"><dt class="text-muted">Examiner summary entered by staff</dt><dd>${escapeHtml(activeReferral.examiner_notes)}</dd></div>` : ''}
          ${activeReferral.cancel_reason ? `<div class="sm:col-span-2"><dt class="text-muted">Cancellation reason</dt><dd>${escapeHtml(activeReferral.cancel_reason)}</dd></div>` : ''}
        </dl>
        ${
          activeReferral.current_claims_pending
            ? `<form class="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-2" data-referral-details novalidate>
                <label class="field">External examiner case reference<input class="input" name="externalCaseId" maxlength="100" value="${escapeHtml(activeReferral.external_case_id || '')}" placeholder="Optional until assigned"></label>
                <label class="field">Appointment date and time<input class="input" type="datetime-local" name="appointmentAt" value="${escapeHtml(activeReferral.appointment_at || '')}"></label>
                <button class="btn-outline self-start sm:col-span-2" type="submit">Save case details</button>
              </form>
              ${
                !activeReferral.item_handoff_at
                  ? activeReferral.appointment_at
                    ? `<form class="grid gap-3 rounded-lg border border-line p-3" data-item-handoff novalidate>
                        <label class="field">Examiner or laboratory receiving the item<input class="input" name="handoffRecipient" maxlength="160" required placeholder="Name or organization"></label>
                        <button class="btn-outline self-start" type="submit">Record item handoff</button>
                      </form>`
                    : '<p class="text-sm text-muted">Schedule the examiner appointment before recording the item handoff.</p>'
                  : ''
              }
              ${
                activeReferral.item_handoff_at && !activeReferral.finding
                  ? `<form class="grid gap-3 rounded-lg border border-line p-3" data-examiner-finding novalidate>
                      <h4 class="font-semibold">Record the examiner’s report</h4>
                      <p class="text-sm text-muted">Enter the authorized finding and report reference. This app does not collect fingerprints or perform the examination.</p>
                      <label class="field">Finding
                        <select class="input" name="finding" required>
                          <option value="">Choose a finding</option>
                          ${Object.entries(FINDINGS).map(([value, label]) => `<option value="${value}">${escapeHtml(label)}</option>`).join('')}
                        </select>
                      </label>
                      <label class="field" data-finding-claimant>Claimant named in an associated/excluded finding
                        <select class="input" name="findingClaimId" disabled>
                          <option value="">Choose claimant if the report names one</option>
                          ${activeReferral.claim_ids.map((claimId) => `<option value="${claimId}">${escapeHtml(claimantName(claimId))}</option>`).join('')}
                        </select>
                      </label>
                      <label class="field">Examiner report reference<input class="input" name="reportReference" maxlength="160" required></label>
                      <label class="field">Authorized summary, if needed<textarea class="input" name="examinerNotes" maxlength="1000" rows="3"></textarea></label>
                      <button class="btn-primary self-start" type="submit">Record examiner finding</button>
                    </form>`
                  : ''
              }
              ${cancelForm}`
            : cancelForm
        }
      </div>`
    : pendingClaims.length >= 2
      ? `<div class="rounded-lg border border-line bg-white p-4">
          <button class="btn-outline" type="button" data-toggle-review-form aria-expanded="false" aria-controls="create-referral-form">Request second review</button>
          <form class="mt-4 grid gap-3" id="create-referral-form" hidden novalidate>
            <h3 class="font-semibold">Request a second review</h3>
            <p class="text-sm text-muted">${data.tie.tied ? `The top ${tiedClaims.length} pending claims tie at ${data.tie.score}%.` : 'There is no exact score tie, but staff may request a review when other evidence leaves uncertainty.'} All ${pendingClaims.length} pending claimants for this item will be included. This creates an internal tracker only; staff must contact the examiner and arrange the appointment and handoff outside this app.</p>
            <label class="field">Reason for referral<textarea class="input" name="reason" maxlength="500" rows="3" required placeholder="Why is an external examination warranted for this item?"></textarea></label>
            <label class="field">External examiner case reference<input class="input" name="externalCaseId" maxlength="100" placeholder="Optional until assigned"></label>
            <button class="btn-primary self-start" type="submit">Request second review and notify claimants</button>
          </form>
        </div>`
      : '';

  section.innerHTML = `
    <div>
      <p class="text-xs font-semibold uppercase tracking-wide text-muted">Staff-led secondary review</p>
      <h2 class="text-xl font-semibold">External examination referral tracking</h2>
    </div>
    ${
      data.tie.tied
        ? `<p class="text-sm">The top ${tiedClaims.length} pending claims share the highest answer score (${data.tie.score}%). Staff review other evidence first; a tie does not prove that forensic examination is appropriate.</p>
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Claimant</th><th>Answer score</th></tr></thead>
                <tbody>${tiedClaims.map((entry) => `<tr><td>${escapeHtml(entry.claimant_name)}</td><td>${entry.match_score}%</td></tr>`).join('')}</tbody>
              </table>
            </div>`
        : `<p class="text-sm">${pendingClaims.length >= 2 ? `There is no current top-score tie. Staff may still request a review when other evidence leaves uncertainty. All ${pendingClaims.length} pending claimants will be included.` : pendingClaims.length === 1 ? 'A second review request requires at least two pending claims. This section preserves the external review history for staff.' : 'There are no pending claims. This section preserves the external review history for staff.'}</p>`
    }
    <p class="rounded-lg border border-line bg-white p-3 text-sm">This app creates an internal case record only; staff contact the examiner and arrange the appointment and handoff outside the app. It tracks referral details, appointment, item handoff, report reference, and the staff-entered finding. Do not enter fingerprint images, templates, or other biometric data. An examiner finding informs but does not decide the ownership claim.</p>
    ${referralCard}
    ${
      history.length
        ? `<details class="rounded-lg border border-line bg-white p-3">
            <summary class="cursor-pointer font-medium">Previous referrals (${history.length})</summary>
            <ul class="mt-3 flex flex-col gap-2 text-sm">
              ${history.map((entry) => `<li class="rounded border border-line p-3"><strong>${caseNumber(entry)}</strong> · ${escapeHtml(REFERRAL_STATUS[entry.status] || entry.status)} · ${escapeHtml(entry.reason)}${entry.finding ? ` · ${escapeHtml(FINDINGS[entry.finding])}` : ''}${entry.cancel_reason ? ` · ${escapeHtml(entry.cancel_reason)}` : ''}</li>`).join('')}
            </ul>
          </details>`
        : ''
    }`;

  const reviewForm = document.getElementById('create-referral-form');
  const reviewToggle = section.querySelector('[data-toggle-review-form]');
  const setReviewFormOpen = (open) => {
    if (!reviewForm || !reviewToggle) return;
    reviewForm.hidden = !open;
    reviewToggle.setAttribute('aria-expanded', String(open));
    reviewToggle.textContent = open ? 'Hide request form' : 'Request second review';
  };
  reviewToggle?.addEventListener('click', () => {
    const open = reviewForm.hidden;
    setReviewFormOpen(open);
    if (open) reviewForm.elements.reason.focus();
  });
  if (param('requestReview') === '1' && reviewForm && reviewToggle) {
    setReviewFormOpen(true);
    reviewForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
    reviewForm.elements.reason.focus();
  }

  reviewForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const reason = form.elements.reason.value.trim();
    if (reason.length < 5) return showMessage(message, 'Explain why an external examination is appropriate (at least 5 characters).');
    await referralAction(
      `/api/items/${claim.item_id}/forensics/referrals`,
      'POST',
      {
        reason,
        externalCaseId: form.elements.externalCaseId.value.trim()
      },
      'Referral created. Follow up with claimants about the appointment details.'
    );
  });

  section.querySelector('[data-referral-details]')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const body = {};
    if (form.elements.externalCaseId.value.trim()) body.externalCaseId = form.elements.externalCaseId.value.trim();
    if (form.elements.appointmentAt.value && form.elements.appointmentAt.value !== activeReferral.appointment_at) {
      body.appointmentAt = form.elements.appointmentAt.value;
    }
    if (!Object.keys(body).length) return showMessage(message, 'Enter an external case reference or appointment date and time.');
    await referralAction(
      `/api/items/${claim.item_id}/forensics/referrals/${activeReferral.id}`,
      'PATCH',
      body,
      'Referral details saved.'
    );
  });

  section.querySelector('[data-item-handoff]')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const handoffRecipient = event.currentTarget.elements.handoffRecipient.value.trim();
    if (handoffRecipient.length < 2) return showMessage(message, 'Enter the examiner or laboratory receiving the item.');
    if (!(await confirmDialog({
      title: 'Record item handoff?',
      message: 'Only continue after the item has physically been handed to the external examiner.',
      confirmLabel: 'Record handoff'
    }))) return;
    await referralAction(
      `/api/items/${claim.item_id}/forensics/referrals/${activeReferral.id}`,
      'PATCH',
      { itemHandoff: true, handoffRecipient },
      'Item handoff recorded.'
    );
  });

  section.querySelector('[data-examiner-finding]')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const finding = form.elements.finding.value;
    const findingClaimId = form.elements.findingClaimId.value;
    const reportReference = form.elements.reportReference.value.trim();
    if (!finding || !reportReference) return showMessage(message, 'Choose a finding and enter its report reference.');
    if (['associated', 'excluded'].includes(finding) && !findingClaimId) {
      return showMessage(message, 'Select the claimant named in the associated or excluded finding.');
    }
    const body = {
      finding,
      reportReference,
      examinerNotes: form.elements.examinerNotes.value.trim()
    };
    if (findingClaimId) body.findingClaimId = Number(findingClaimId);
    await referralAction(
      `/api/items/${claim.item_id}/forensics/referrals/${activeReferral.id}`,
      'PATCH',
      body,
      'Examiner finding recorded. Review it alongside the other claim evidence.'
    );
  });

  const findingForm = section.querySelector('[data-examiner-finding]');
  if (findingForm) {
    const claimantField = findingForm.querySelector('[data-finding-claimant]');
    const claimantSelect = findingForm.elements.findingClaimId;
    const syncClaimantField = () => {
      const needsClaimant = ['associated', 'excluded'].includes(findingForm.elements.finding.value);
      claimantSelect.disabled = !needsClaimant;
      claimantSelect.required = needsClaimant;
      claimantField.hidden = !needsClaimant;
      if (!needsClaimant) claimantSelect.value = '';
    };
    findingForm.elements.finding.addEventListener('change', syncClaimantField);
    syncClaimantField();
  }

  section.querySelector('[data-cancel-referral]')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const cancelReason = event.currentTarget.elements.cancelReason.value.trim();
    if (cancelReason.length < 5) return showMessage(message, 'Give a cancellation reason of at least 5 characters.');
    if (!(await confirmDialog({ title: 'Cancel this referral?', message: 'This will stop tracking the current external review.', confirmLabel: 'Cancel referral', danger: true }))) return;
    await referralAction(
      `/api/items/${claim.item_id}/forensics/referrals/${activeReferral.id}`,
      'PATCH',
      { cancel: true, cancelReason },
      'Referral cancelled.'
    );
  });
}

async function referralAction(url, method, body, success) {
  try {
    const result = await api(url, { method, body });
    const calendarSync = result.calendarSync;
    if (calendarSync?.status === 'failed') {
      showMessage(message, `${success} Google Calendar sync failed: ${calendarSync.message || 'Check the appointment page for details.'}`);
    } else if (calendarSync?.status === 'not_configured') {
      showMessage(message, `${success} Google Calendar is not configured; the appointment is saved in this app only.`, 'info');
    } else if (calendarSync?.status === 'synced') {
      showMessage(message, `${success} Google Calendar was updated.`, 'success');
    } else if (calendarSync?.status === 'cancelled') {
      showMessage(message, `${success} The Google Calendar event was removed.`, 'success');
    } else {
      showMessage(message, success, 'success');
    }
    await load();
  } catch (err) {
    showMessage(message, err.message);
  }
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
