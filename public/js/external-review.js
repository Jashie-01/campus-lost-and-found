import { api, escapeHtml, formatAppointmentDateTime, showMessage, confirmDialog } from './common.js';

const REFERRAL_STATUS = {
  referred: 'Referred',
  appointment_scheduled: 'Appointment scheduled',
  item_handed_off: 'Item handed to examiner',
  finding_recorded: 'Examiner finding recorded',
  closed: 'Closed',
  cancelled: 'Cancelled'
};

const FINDINGS = {
  associated: 'Item print is associated with this claimant’s sample',
  excluded: 'Examiner ruled out this claimant as the source of the compared print',
  inconclusive: 'Examiner could not reach a conclusion',
  not_suitable: 'Item could not be examined',
  no_usable_prints: 'No usable fingerprints were found'
};

const caseNumber = (referral) => `FR-${String(referral.id).padStart(6, '0')}`;

export function renderExternalReview(data, itemId, message, reload) {
  const section = document.getElementById('external-review');
  if (!section) return;

  const tiedClaims = data.claims.filter((entry) => entry.in_tie);
  const pendingClaims = data.claims.filter((entry) => entry.status === 'pending');
  const activeReferral = data.referrals.find((entry) => !['closed', 'cancelled'].includes(entry.status));
  const canRequestReview = !activeReferral && pendingClaims.length >= 2;
  const examinerReference = activeReferral?.external_case_id || activeReferral?.report_reference || '';
  const history = data.referrals.filter((entry) => entry !== activeReferral);
  const cancelForm = activeReferral?.finding
    ? ''
    : `<form class="grid gap-3 rounded-lg border border-line p-3" data-cancel-referral novalidate>
        <label class="field">Cancel referral reason<input class="input" name="cancelReason" maxlength="300" required placeholder="Explain why this referral is being cancelled"></label>
        <button class="btn-danger-filled self-start" type="submit">Cancel referral</button>
      </form>`;
  const claimantName = (claimId) =>
    data.claims.find((entry) => entry.claim_id === claimId)?.claimant_name || `Claim #${claimId}`;
  const timeline = ['referred', 'appointment_scheduled', 'item_handed_off', 'finding_recorded'];

  const referralCard = activeReferral
    ? `<div class="flex flex-col gap-4 rounded-lg border border-line bg-white p-4">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 class="font-semibold">App referral ID · ${caseNumber(activeReferral)}</h3>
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
          <div><dt class="text-muted">Examiner/lab reference</dt><dd>${escapeHtml(examinerReference || 'Not entered')}</dd></div>
          <div>
            <dt class="text-muted">Appointment</dt>
            <dd>${escapeHtml(formatAppointmentDateTime(activeReferral.appointment_at) || 'Not scheduled')}</dd>
            ${activeReferral.appointment_at ? '<a class="link text-sm font-medium text-brand-700 underline hover:text-brand-900" href="/appointments">Open appointments and Google Calendar</a>' : ''}
          </div>
          <div><dt class="text-muted">Item handoff</dt><dd>${escapeHtml(activeReferral.item_handoff_at || 'Not recorded')}</dd></div>
          ${activeReferral.handoff_recipient ? `<div><dt class="text-muted">Received by</dt><dd>${escapeHtml(activeReferral.handoff_recipient)}</dd></div>` : ''}
          <div><dt class="text-muted">Examiner finding</dt><dd>${activeReferral.finding ? escapeHtml(FINDINGS[activeReferral.finding]) : 'Awaiting examiner report'}</dd></div>
          ${activeReferral.finding_claim_id ? `<div><dt class="text-muted">Claimant named in finding</dt><dd>${escapeHtml(claimantName(activeReferral.finding_claim_id))}</dd></div>` : ''}
          ${activeReferral.examiner_notes ? `<div class="sm:col-span-2"><dt class="text-muted">Examiner summary entered by staff</dt><dd>${escapeHtml(activeReferral.examiner_notes)}</dd></div>` : ''}
          ${activeReferral.cancel_reason ? `<div class="sm:col-span-2"><dt class="text-muted">Cancellation reason</dt><dd>${escapeHtml(activeReferral.cancel_reason)}</dd></div>` : ''}
        </dl>
        ${
          activeReferral.current_claims_pending
            ? `<form class="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-2" data-referral-details novalidate>
                <label class="field">Examiner/lab reference (case or report)<input class="input" name="externalCaseId" maxlength="160" value="${escapeHtml(examinerReference)}" placeholder="Optional until assigned"></label>
                <label class="field">Appointment date and time<input class="input" type="datetime-local" name="appointmentAt" value="${escapeHtml(activeReferral.appointment_at || '')}"></label>
                <button class="btn-primary self-start sm:col-span-2" type="submit">Save case details</button>
              </form>
              ${
                !activeReferral.item_handoff_at
                  ? activeReferral.appointment_at
                    ? `<form class="grid gap-3 rounded-lg border border-line p-3" data-item-handoff novalidate>
                        <label class="field">Examiner or laboratory receiving the item<input class="input" name="handoffRecipient" maxlength="160" required placeholder="Name or organization"></label>
                        <button class="btn-primary self-start" type="submit">Record item handoff</button>
                      </form>`
                    : '<p class="text-sm text-muted">Schedule the examiner appointment before recording the item handoff.</p>'
                  : ''
              }
              ${
                activeReferral.item_handoff_at && !activeReferral.finding
                  ? `<form class="grid gap-3 rounded-lg border border-line p-3" data-examiner-finding novalidate>
                      <h4 class="font-semibold">Record the examiner’s report</h4>
                      <p class="text-sm text-muted">Use the examiner/lab reference entered above and choose the result stated in the report. These findings describe the fingerprint comparison; they do not determine ownership. This app does not collect fingerprints or perform the examination.</p>
                      <label class="field">Finding
                        <select class="input" name="finding" required>
                          <option value="">Choose a finding</option>
                          ${Object.entries(FINDINGS).map(([value, label]) => `<option value="${value}">${escapeHtml(label)}</option>`).join('')}
                        </select>
                      </label>
                      <label class="field" data-finding-claimant>Claimant named by the examiner
                        <select class="input" name="findingClaimId" disabled>
                          <option value="">Choose the claimant named in the report</option>
                          ${activeReferral.claim_ids.map((claimId) => `<option value="${claimId}">${escapeHtml(claimantName(claimId))}</option>`).join('')}
                        </select>
                      </label>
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
      ? `<form class="mt-4 grid gap-3 rounded-lg border border-line bg-white p-4" id="create-referral-form" hidden novalidate>
            <h3 class="font-semibold">Request a second review</h3>
            <p class="text-sm text-muted">${data.tie.tied ? `The top ${tiedClaims.length} pending claims tie at ${data.tie.score}%.` : 'There is no exact score tie, but staff may request a review when other evidence leaves uncertainty.'} All ${pendingClaims.length} pending claimants for this item will be included. This creates an internal tracker only; staff must contact the examiner and arrange the appointment and handoff outside this app.</p>
            <label class="field">Reason for referral<textarea class="input" name="reason" maxlength="500" rows="3" required placeholder="Why is an external examination warranted for this item?"></textarea></label>
            <label class="field">Examiner/lab reference (case or report)<input class="input" name="externalCaseId" maxlength="160" placeholder="Optional until assigned"></label>
            <button class="btn-primary self-start" type="submit">Request second review and notify claimants</button>
          </form>`
      : '';

  section.innerHTML = `
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p class="text-xs font-semibold uppercase tracking-wide text-muted">Staff-led secondary review</p>
        <h2 class="text-xl font-semibold">External examination referral tracking</h2>
      </div>
      ${canRequestReview ? '<button class="btn-primary shrink-0" type="button" data-toggle-review-form aria-expanded="false" aria-controls="create-referral-form">Request second review</button>' : ''}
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
    <p class="rounded-lg border border-line bg-white p-3 text-sm">This app creates an internal case record only; staff contact the examiner and arrange the appointment and handoff outside the app. It tracks referral details, the examiner/lab reference, appointment, item handoff, and staff-entered finding. Do not enter fingerprint images, templates, or other biometric data. An examiner finding informs but does not decide the ownership claim.</p>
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
  if (new URLSearchParams(window.location.search).get('requestReview') === '1' && reviewForm && reviewToggle) {
    setReviewFormOpen(true);
    section.scrollIntoView({ behavior: 'smooth', block: 'center' });
    reviewForm.elements.reason.focus();
  } else if (window.location.hash === '#external-review') {
    section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  reviewForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const reason = form.elements.reason.value.trim();
    if (reason.length < 5) return showMessage(message, 'Explain why an external examination is appropriate (at least 5 characters).');
    await referralAction(
      `/api/items/${encodeURIComponent(itemId)}/forensics/referrals`,
      'POST',
      {
        reason,
        externalCaseId: form.elements.externalCaseId.value.trim()
      },
      'Referral created. Follow up with claimants about the appointment details.',
      message,
      reload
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
    if (!Object.keys(body).length) return showMessage(message, 'Enter an examiner/lab reference or appointment date and time.');
    await referralAction(
      `/api/items/${encodeURIComponent(itemId)}/forensics/referrals/${activeReferral.id}`,
      'PATCH',
      body,
      'Referral details saved.',
      message,
      reload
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
      `/api/items/${encodeURIComponent(itemId)}/forensics/referrals/${activeReferral.id}`,
      'PATCH',
      { itemHandoff: true, handoffRecipient },
      'Item handoff recorded.',
      message,
      reload
    );
  });

  section.querySelector('[data-examiner-finding]')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const finding = form.elements.finding.value;
    const findingClaimId = form.elements.findingClaimId.value;
    const examinerReferenceInput = section.querySelector('[data-referral-details]')?.elements.externalCaseId.value.trim();
    const externalCaseId = examinerReferenceInput || activeReferral.external_case_id || activeReferral.report_reference || '';
    if (!finding) return showMessage(message, 'Choose a finding.');
    if (!externalCaseId) return showMessage(message, 'Enter the examiner/lab reference in the case details before recording a finding.');
    if (['associated', 'excluded'].includes(finding) && !findingClaimId) {
      return showMessage(message, 'Select the claimant named in the associated or excluded finding.');
    }
    const body = {
      finding,
      externalCaseId,
      examinerNotes: form.elements.examinerNotes.value.trim()
    };
    if (findingClaimId) body.findingClaimId = Number(findingClaimId);
    await referralAction(
      `/api/items/${encodeURIComponent(itemId)}/forensics/referrals/${activeReferral.id}`,
      'PATCH',
      body,
      'Examiner finding recorded. Review it alongside the other claim evidence.',
      message,
      reload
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
      `/api/items/${encodeURIComponent(itemId)}/forensics/referrals/${activeReferral.id}`,
      'PATCH',
      { cancel: true, cancelReason },
      'Referral cancelled.',
      message,
      reload
    );
  });
}

async function referralAction(url, method, body, success, message, reload) {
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
    await reload();
  } catch (err) {
    showMessage(message, err.message);
  }
}
