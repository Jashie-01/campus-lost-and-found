// Forensic lab (SIMULATION): capture claimant prints, dust the item with blue light, examine every print found.
// The server decides everything (src/services/forensicLab.js); this page only draws it, step by step.
import { api, requireUser, param, escapeHtml, showMessage, hide, confirmDialog, completePageLoading } from './common.js';
import { ridgeArt, snapAll, snapPoint, markCenter, MARK_RADIUS, printSvg } from './fingerprint-art.js';

await requireUser(['staff']);
const itemId = param('item');
const $ = (id) => document.getElementById(id);
const message = $('message');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const SWEEP_MS = reduceMotion ? 1 : 4200;
const DWELL_MS = reduceMotion ? 1 : 1500;
const COLORS = ['#2f6fd6', '#1f9d73', '#d98a00', '#b44fd0'];
const INK = '#2f6fd6'; // fingerprint ridge ink
const NAVY = '#16385f';
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const artId = (seed) => `art-${String(seed).replace(/[^a-z0-9]/gi, '_')}`;

// ---------- the item on the scan bed ----------
const SILHOUETTES = {
  phone: {
    svg: `<rect x="300" y="106" width="200" height="310" rx="30" fill="#dfe6ee" stroke="#aab6c4" stroke-width="2"/><rect x="314" y="126" width="172" height="270" rx="18" fill="#f4f7fa" stroke="#c9d3de"/><circle cx="400" cy="116" r="4" fill="#aab6c4"/>`,
    bounds: { x: 322, y: 134, w: 156, h: 254, cols: 4, rows: 6 }
  },
  wallet: {
    svg: `<rect x="245" y="140" width="310" height="210" rx="16" fill="#eadcc7" stroke="#c4a784" stroke-width="2"/><rect x="256" y="151" width="288" height="188" rx="11" fill="none" stroke="#b79670" stroke-width="1.5" stroke-dasharray="6 5"/><path d="M400 140V350" stroke="#c4a784" stroke-width="3"/>`,
    bounds: { x: 262, y: 160, w: 276, h: 170, cols: 6, rows: 4 }
  },
  tumbler: {
    svg: `<rect x="322" y="84" width="156" height="36" rx="9" fill="#c5d0db" stroke="#9fb0bf"/><rect x="332" y="116" width="136" height="310" rx="20" fill="#dbe4ec" stroke="#9fb0bf" stroke-width="2"/><rect x="346" y="130" width="12" height="280" rx="6" fill="#ffffff" opacity=".7"/><rect x="332" y="300" width="136" height="44" fill="#c9d4df"/>`,
    bounds: { x: 342, y: 140, w: 116, h: 270, cols: 4, rows: 6 }
  },
  bag: {
    svg: `<path d="M340 200c0-60 120-60 120 0" fill="none" stroke="#9fb0bf" stroke-width="10" stroke-linecap="round"/><rect x="250" y="190" width="300" height="240" rx="26" fill="#d9e1ea" stroke="#9fb0bf" stroke-width="2"/><rect x="250" y="250" width="300" height="10" fill="#c3cfdb"/><rect x="385" y="238" width="30" height="34" rx="6" fill="#b3c0ce"/>`,
    bounds: { x: 270, y: 276, w: 260, h: 140, cols: 6, rows: 4 }
  },
  box: {
    svg: `<rect x="240" y="140" width="320" height="230" rx="14" fill="#ebe1cd" stroke="#c4b393" stroke-width="2"/><rect x="240" y="140" width="320" height="46" rx="14" fill="#dccfb5"/><path d="M400 140v46" stroke="#c4b393" stroke-width="2"/>`,
    bounds: { x: 262, y: 196, w: 276, h: 160, cols: 6, rows: 4 }
  }
};
const silhouetteFor = (category) =>
  ({ Electronics: 'phone', 'Wallets and Purses': 'wallet', 'IDs and Cards': 'wallet', 'Bottles and Tumblers': 'tumbler', Bags: 'bag' })[category] ?? 'box';

// ---------- state ----------
let data = null;
let phase = 'capture'; // capture | ready | sweep | examine | result
let sweepT = 0;
let exIndex = 0; // index of the print being examined
let dwell = 0;
let playing = true;
let speed = 1;
let busy = false;
let lastTs = 0;
let positions = [];
let silhouette = SILHOUETTES.box;

// ---------- the scanner LEDs ----------
const ledXs = Array.from({ length: 30 }, (_, i) => 48 + i * 24);
$('leds').innerHTML = ledXs.map((x) => `<rect x="${x}" y="23" width="14" height="8" rx="3" fill="#c3d2e3"/>`).join('');
const ledEls = [...$('leds').children];

// ---------- loading ----------
async function refresh() {
  data = await api(`/api/items/${encodeURIComponent(itemId)}/lab`);
  silhouette = SILHOUETTES[silhouetteFor(data.item.category)];
  $('item').innerHTML = silhouette.svg;
  $('item-name').textContent = data.item.title;
  $('item-sub').textContent = `Item #${data.item.id} · ${data.item.category}`;
  const firstClaim = data.claimants[0]?.claim_id;
  if (firstClaim) $('back-link').href = `/claim-review?id=${firstClaim}`;
  buildMarks();
}

const claimantColor = (claimId) => COLORS[Math.max(0, data.claimants.findIndex((c) => c.claim_id === claimId)) % COLORS.length];

// ---------- latent prints on the item ----------
function buildMarks() {
  const sim = data.simulation;
  if (!sim) {
    $('marks').innerHTML = '';
    positions = [];
    return;
  }
  const seeds = [...new Set(sim.marks.map((m) => m.art_seed))];
  const defs = `<defs>${seeds.map((s) => `<path id="${artId(s)}" d="${ridgeArt(s).d}" fill="none" stroke="${INK}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}</defs>`;
  const b = silhouette.bounds;
  positions = sim.marks.map((_, i) => {
    const col = i % b.cols;
    const row = Math.floor(i / b.cols);
    return [b.x + ((col + 0.5) * b.w) / b.cols + (((i * 37) % 11) - 5) * 1.1, b.y + ((row + 0.5) * b.h) / b.rows + (((i * 53) % 9) - 4) * 1.1];
  });
  $('marks').innerHTML =
    defs +
    sim.marks
      .map((m, i) => {
        const [mx, my] = markCenter(m);
        return `<g id="mk-${i}" opacity="0" transform="translate(${positions[i][0].toFixed(1)} ${positions[i][1].toFixed(1)})">
          <g transform="scale(.3)"><clipPath id="mkc-${i}"><circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="${MARK_RADIUS}"/></clipPath>
          <g transform="translate(${(-mx).toFixed(1)} ${(-my).toFixed(1)})" filter="url(#lab-glow)"><g clip-path="url(#mkc-${i})"><use href="#${artId(m.art_seed)}"/></g></g></g>
          <circle id="ring-${i}" r="21" fill="none" stroke="transparent" stroke-width="2.4"/></g>`;
      })
      .join('');
}

// ---------- drawing each frame ----------
const STATUS_COLOR = (m) => (m.status === 'claimant' ? claimantColor(m.claim_id) : m.status === 'eliminated' ? '#d98a00' : m.status === 'unusable' ? '#aab4c0' : '#8794a3');

function drawChamber() {
  const marks = data?.simulation?.marks ?? [];
  const s = phase === 'sweep' ? clamp01(sweepT / SWEEP_MS) : phase === 'examine' || phase === 'result' ? 1 : 0;
  const sweeping = phase === 'sweep' && sweepT < SWEEP_MS;
  const sx = 40 + s * 720;
  $('beam').setAttribute('transform', `translate(${sx} 0)`);
  $('beam').setAttribute('opacity', sweeping ? Math.min(1, sweepT / 200, (SWEEP_MS - sweepT) / 200) : 0);
  $('wash').setAttribute('width', phase === 'sweep' ? sx - 40 : 0);
  ledEls.forEach((el, i) => el.setAttribute('fill', sweeping && Math.abs(ledXs[i] + 7 - sx) < 40 ? '#2f8cff' : '#c3d2e3'));

  marks.forEach((m, i) => {
    const g = $(`mk-${i}`);
    if (!g) return;
    const visible = phase === 'sweep' ? clamp01((sx - positions[i][0]) / 40) : phase === 'examine' || phase === 'result' ? 1 : 0;
    g.setAttribute('opacity', visible);
    const ring = $(`ring-${i}`);
    const judged = phase === 'result' || (phase === 'examine' && i <= exIndex);
    ring.setAttribute('stroke', judged ? STATUS_COLOR(m) : 'transparent');
    ring.setAttribute('stroke-dasharray', m.status === 'unidentified' || m.status === 'unusable' ? '4 3' : '0');
    const current = phase === 'examine' && i === exIndex;
    ring.setAttribute('r', current ? 25 : 21);
    ring.setAttribute('stroke-width', current ? 3.4 : 2.4);
    if (current) ring.setAttribute('stroke', NAVY);
  });
}

// ---------- the readout column ----------
const STEP_NAMES = ['Claimant prints captured', 'Blue-light sweep', 'Latent prints found', 'Prints examined', 'Report ready'];
function tally(upTo) {
  const counts = new Map(data.claimants.map((c) => [c.claim_id, 0]));
  let usable = 0;
  let eliminated = 0;
  (data.simulation?.marks ?? []).slice(0, upTo).forEach((m) => {
    if (m.status === 'eliminated') eliminated += 1;
    if (m.status === 'unusable' || m.status === 'eliminated') return;
    usable += 1;
    if (m.status === 'claimant') counts.set(m.claim_id, counts.get(m.claim_id) + 1);
  });
  return { counts, usable, eliminated };
}

function drawReadout() {
  const n = data.simulation?.marks.length ?? 0;
  const capturedAll = data.claimants.length > 0 && data.claimants.every((c) => c.captured);
  const sweepDone = phase === 'examine' || phase === 'result';
  const done = [capturedAll, sweepDone, sweepDone, phase === 'result', phase === 'result'];
  const active = [phase === 'capture', phase === 'sweep', phase === 'sweep', phase === 'examine', false];
  [...$('steps').children].forEach((li, i) => {
    li.className = done[i] ? 'ok' : active[i] ? 'on' : '';
    li.textContent = STEP_NAMES[i];
  });

  const s = phase === 'sweep' ? clamp01(sweepT / SWEEP_MS) : sweepDone ? 1 : 0;
  const sx = 40 + s * 720;
  const found = phase === 'sweep' ? positions.filter((p) => p[0] < sx).length : sweepDone ? n : 0;
  const examined = phase === 'examine' ? exIndex + 1 : phase === 'result' ? n : 0;
  const matches = tally(examined).counts;
  $('m-sweep').textContent = `${Math.round(s * 100)}%`;
  $('m-found').textContent = found;
  $('m-exam').textContent = n ? `${examined}/${n}` : '0';
  $('m-match').textContent = [...matches.values()].reduce((a, b) => a + b, 0);

  const captured = data.claimants.filter((c) => c.captured).length;
  const statusText = {
    capture: () => `Capture a fingerprint from each tied claimant (${captured} of ${data.claimants.length} done).`,
    ready: () => 'All claimant prints are captured. The item is on the scan bed, ready to be dusted.',
    sweep: () => 'Sweeping the item with blue LED light. Latent prints glow as the beam passes.',
    examine: () => examineText(data.simulation.marks[exIndex]),
    result: () => 'Examination complete. The report is ready below.'
  };
  $('status').textContent = statusText[phase]();
}

// ---------- the controls under the chamber ----------
function drawControls() {
  const bar = $('controls');
  const btn = (act, label, extra = '') => `<button class="lab-btn ${extra}" data-act="${act}">${label}</button>`;
  const html = {
    capture: data.claimants.some((c) => c.captured) ? btn('reset', 'Start over') : '<span class="lab-note">Use the cards below to capture each claimant\'s fingerprint.</span>',
    ready: btn('start', 'Start blue-light scan', 'primary') + btn('reset', 'Start over'),
    sweep: btn('skip-sweep', 'Skip the sweep'),
    examine:
      btn('toggle', playing ? 'Pause' : 'Play') +
      btn('next', 'Next print') +
      [1, 2, 4].map((v) => `<button class="lab-btn" data-act="speed" data-speed="${v}" aria-pressed="${speed === v}">${v}x</button>`).join('') +
      btn('skip-exam', 'Skip to report'),
    result: btn('replay', 'Replay examination', 'primary') + btn('reset', 'Start over')
  }[phase];
  bar.innerHTML = html;
  bar.querySelectorAll('button').forEach((b) => (b.disabled = busy));
}

// ---------- the panel under the lab ----------
function barsHtml(rows, usable) {
  return rows
    .map((r, i) => `<div class="lab-bar-row"><div class="flex justify-between gap-3"><span>${escapeHtml(r.name)}</span><span>${r.pct}% · ${r.matched} of ${usable} usable print${usable === 1 ? '' : 's'}</span></div>
      <span class="track" role="img" aria-label="${escapeHtml(r.name)} ${r.pct} percent"><span class="fill" style="width:${r.pct}%;background:${COLORS[i % COLORS.length]}"></span></span></div>`)
    .join('');
}

function claimantCard(c, idx) {
  const color = COLORS[idx % COLORS.length];
  const minutiae = c.template ? snapAll(c.art_seed, c.template).filter((_, i) => i % 3 === 0) : [];
  return `<article class="lab-card" data-card="${c.claim_id}">
    <div class="flex items-start justify-between gap-3"><div><h3><span style="color:${color}">●</span> ${escapeHtml(c.claimant_name)}</h3><p class="meta">${escapeHtml(c.claimant_role)} · claim #${c.claim_id} · answers matched ${c.match_score}%</p></div>
      <span class="lab-chip ${c.captured ? 'done' : 'todo'}">${c.captured ? 'Captured' : 'Not captured'}</span></div>
    <div class="lab-print">${c.captured ? printSvg(c.art_seed, { minutiae, label: `Simulated fingerprint of ${escapeHtml(c.claimant_name)}` }) : '<svg viewBox="-95 -110 190 220" aria-hidden="true"><text x="0" y="6" fill="#7a8896" font-size="16" text-anchor="middle">no print yet</text></svg>'}<span class="scanline"></span></div>
    <p class="meta" data-note>${c.captured ? `Template ${escapeHtml(c.template_id)} stored (fake data).` : 'Place the claimant\'s finger on the scanner pad.'}</p>
    ${c.captured ? '' : `<label class="lab-check"><input type="checkbox" data-consent="${c.claim_id}"> <span>${escapeHtml(c.claimant_name)} is here and agrees to this simulated fingerprint scan.</span></label>
      <button class="lab-btn primary" data-capture="${c.claim_id}">Place finger on scanner</button>`}
  </article>`;
}

// ----- one print compared with one candidate -----
function examineText(mark) {
  if (!mark) return '';
  const pct = Math.round(mark.similarity * 100);
  const claimant = data.claimants.find((c) => c.claim_id === (mark.claim_id ?? mark.compared_with));
  return {
    unusable: `Print #${mark.id}: only ${mark.points.length} ridge points, too smudged to compare. Set aside.`,
    eliminated: `Print #${mark.id} matches the ${String(mark.eliminated_as).toLowerCase()} (${pct}%). Eliminated: they handled the item for a good reason.`,
    claimant: `Print #${mark.id} matches ${claimant?.claimant_name} (${pct}% of its ridge points line up).`,
    unidentified: `Print #${mark.id} matches nobody on file (best ${pct}%). Set aside.`
  }[mark.status];
}

function candidateFor(mark) {
  if (mark.status === 'eliminated') {
    const e = data.simulation.eliminations.find((x) => x.label === mark.eliminated_as);
    return e && { name: e.label, art_seed: e.art_seed, template: e.template, color: '#d98a00' };
  }
  const claimId = mark.status === 'claimant' ? mark.claim_id : mark.compared_with;
  const c = data.claimants.find((x) => x.claim_id === claimId);
  return c && { name: c.claimant_name, art_seed: c.art_seed, template: c.template, color: mark.status === 'claimant' ? claimantColor(c.claim_id) : '#8794a3' };
}

function compareSvg(mark) {
  const L = [105, 120];
  const R = [315, 120];
  const [mx, my] = markCenter(mark);
  const srcArt = ridgeArt(mark.art_seed);
  const leftPts = mark.points.map((p) => snapPoint(srcArt, p));
  const leftPos = leftPts.map(([x, y]) => [L[0] + x - mx, L[1] + y - my]);
  const inside = leftPos.map(([x, y]) => Math.hypot(x - L[0], y - L[1]) <= MARK_RADIUS + 2);
  const cand = candidateFor(mark);
  let right = '';
  let rightPos = [];
  if (cand) {
    const art = ridgeArt(cand.art_seed);
    rightPos = snapAll(cand.art_seed, cand.template).map(([x, y]) => [R[0] + x, R[1] + y]);
    right = `<g transform="translate(${R[0]} ${R[1]})" filter="url(#lab-glow)" opacity=".85"><path d="${art.d}" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/></g>`;
  }
  const lineColor = cand?.color ?? '#8794a3';
  const lines = mark.matched_pairs
    .filter(([i]) => inside[i])
    .map(([i, j]) => `<line x1="${leftPos[i][0].toFixed(1)}" y1="${leftPos[i][1].toFixed(1)}" x2="${rightPos[j][0].toFixed(1)}" y2="${rightPos[j][1].toFixed(1)}" stroke="${lineColor}" stroke-width="1.4" opacity=".75"/>`)
    .join('');
  const matchedLeft = new Set(mark.matched_pairs.map(([i]) => i));
  const leftDots = leftPos.map(([x, y], i) => (inside[i] ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="none" stroke="${matchedLeft.has(i) ? lineColor : NAVY}" stroke-width="1.8" opacity="${matchedLeft.has(i) ? 1 : 0.4}"/>` : '')).join('');
  const matchedRight = new Set(mark.matched_pairs.map(([, j]) => j));
  const rightDots = rightPos.map(([x, y], j) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.6" fill="none" stroke="${matchedRight.has(j) ? lineColor : NAVY}" stroke-width="1.5" opacity="${matchedRight.has(j) ? 1 : 0.28}"/>`).join('');
  const smudge = mark.status === 'unusable' ? `<text x="${L[0]}" y="${L[1] + 4}" fill="#c0392b" font-size="34" text-anchor="middle" opacity=".9">✕</text>` : '';
  return `<svg viewBox="0 0 420 240" role="img" aria-label="Latent print ${mark.id} compared with ${escapeHtml(cand?.name ?? 'no candidate')}">
    <clipPath id="cmp-clip"><circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="${MARK_RADIUS}"/></clipPath>
    <g transform="translate(${L[0]} ${L[1]})"><g transform="translate(${(-mx).toFixed(1)} ${(-my).toFixed(1)})" filter="url(#lab-glow)"><g clip-path="url(#cmp-clip)"><path d="${srcArt.d}" fill="none" stroke="${INK}" stroke-width="1.7" stroke-linecap="round"/></g></g></g>
    <circle cx="${L[0]}" cy="${L[1]}" r="${MARK_RADIUS}" fill="none" stroke="#9fb0bf" stroke-dasharray="4 4"/>
    ${right}${lines}${leftDots}${rightDots}${smudge}
    <text x="${L[0]}" y="228" fill="#5b6b7b" font-size="12" text-anchor="middle">Latent print #${mark.id}</text>
    <text x="${R[0]}" y="228" fill="#5b6b7b" font-size="12" text-anchor="middle">${cand ? escapeHtml(cand.name) : 'No candidate'}</text></svg>`;
}

function drawPanel() {
  const panel = $('panel');
  if (phase === 'capture' || phase === 'ready') {
    panel.innerHTML = `<h2 class="text-lg font-semibold mb-1" style="font-family:inherit">Step 1: capture the claimants' fingerprints</h2>
      <p class="lab-note mb-3">These ${data.claimants.length} claimants answered equally well. In a real lab an examiner would take clean reference prints; here a simulated scanner makes a fake pattern for each person. Capturing needs the claimant's consent.</p>
      <div class="lab-cards">${data.claimants.map(claimantCard).join('')}</div>`;
  } else if (phase === 'sweep') {
    panel.innerHTML = '<p class="lab-note">Watch the item: each glowing patch is a latent print left by whoever touched it.</p>';
  } else if (phase === 'examine') {
    const mark = data.simulation.marks[exIndex];
    const { counts, usable } = tally(exIndex + 1);
    const rows = data.claimants.map((c) => ({ name: c.claimant_name, matched: counts.get(c.claim_id), pct: usable ? Math.round((counts.get(c.claim_id) / usable) * 100) : 0 }));
    panel.innerHTML = `<div class="grid gap-5 md:grid-cols-[1.3fr_1fr]">
      <div class="lab-compare"><h2 class="text-lg font-semibold" style="font-family:inherit">Step 3: examining print ${exIndex + 1} of ${data.simulation.marks.length}</h2>${compareSvg(mark)}
        <p class="lab-note">Left: the print found on the item. Right: the print it is compared with. Lines join ridge points that line up; at least 60% must match.</p></div>
      <div><h3 class="font-semibold mb-2" style="font-family:inherit">Running tally (usable prints so far: ${usable})</h3><div class="lab-bars">${barsHtml(rows, usable)}</div></div></div>`;
  } else {
    drawResultPanel(panel);
  }
}

const VERDICT = {
  strong: (name) => `<strong>Strong evidence.</strong> The prints on the item point clearly to ${escapeHtml(name)}. You still make the decision, and approving someone else will ask for a written reason.`,
  inconclusive: () => '<strong>Inconclusive.</strong> The prints do not clearly favour one claimant. Verify in person: valid ID, proof of purchase, or photos of the owner using the item.',
  insufficient_evidence: () => '<strong>Insufficient evidence.</strong> Too few usable prints were found. Use in-person verification instead.'
};

function drawResultPanel(panel) {
  const r = data.latest;
  const rows = r.ranking.map((x) => ({ name: x.claimant_name, matched: x.matched, pct: x.pct }));
  const leader = r.ranking.find((x) => x.claim_id === r.leader_claim_id);
  panel.innerHTML = `<h2 class="text-lg font-semibold mb-1" style="font-family:inherit">Step 4: examination report <span class="lab-sim-tag">SIMULATED</span></h2>
    <p class="lab-note mb-3">${r.total_marks} latent prints were found: ${r.unusable_marks} too smudged, ${r.eliminated_marks} matched the finder or staff (eliminated), ${r.unidentified_marks} matched nobody, and ${r.usable_marks} were usable for comparing the claimants.</p>
    <div class="lab-bars mb-4">${barsHtml(rows, r.usable_marks)}</div>
    <div class="lab-verdict">${VERDICT[r.verdict](leader?.claimant_name)}</div>
    <div class="flex flex-wrap gap-3 mt-4">${data.claimants.map((c) => `<a class="lab-btn" href="/claim-review?id=${c.claim_id}">Review claim #${c.claim_id} (${escapeHtml(c.claimant_name)})</a>`).join('')}</div>
    <p class="lab-note mt-3">Fake fingerprint patterns and a preset touch history are used. Real prints are partial and can be wiped, so evidence like this supports a decision but never makes it. The captured patterns are deleted when a claim is decided.</p>`;
}

// ---------- stepper above the lab ----------
function drawStepper() {
  const stage = { capture: 0, ready: 1, sweep: 1, examine: 2, result: 3 }[phase];
  const names = ['1. Capture claimant prints', '2. Scan the item', '3. Examine the prints', '4. Report'];
  $('stepper').innerHTML = names
    .map((name, i) => `<li class="rounded-lg border px-3 py-2 ${i === stage ? 'border-brand-700 bg-brand-50 font-semibold' : i < stage ? 'border-line bg-white text-muted' : 'border-line bg-white text-muted opacity-70'}" ${i === stage ? 'aria-current="step"' : ''}>${name}</li>`)
    .join('');
}

function renderAll(panel = true) {
  drawStepper();
  drawChamber();
  drawReadout();
  drawControls();
  if (panel) drawPanel();
}

// ---------- animation loop ----------
function frame(ts) {
  const dt = Math.min(60, ts - lastTs);
  lastTs = ts;
  if (data) {
    if (phase === 'sweep') {
      sweepT += dt;
      if (sweepT >= SWEEP_MS) {
        phase = 'examine';
        exIndex = 0;
        dwell = 0;
        renderAll();
      } else {
        drawChamber();
        drawReadout();
      }
    } else if (phase === 'examine' && playing) {
      dwell += dt * speed;
      if (dwell >= DWELL_MS) advance();
    }
  }
  requestAnimationFrame(frame);
}

function advance() {
  dwell = 0;
  if (exIndex < data.simulation.marks.length - 1) exIndex += 1;
  else phase = 'result';
  renderAll();
}

// ---------- actions ----------
async function guarded(work) {
  busy = true;
  drawControls();
  try {
    hide(message);
    await work();
  } catch (err) {
    showMessage(message, err.message);
  } finally {
    busy = false;
    drawControls();
  }
}

async function captureFor(claimId) {
  const c = data.claimants.find((x) => x.claim_id === claimId);
  const card = $('panel').querySelector(`[data-card="${claimId}"]`);
  if (!card.querySelector('input[type=checkbox]').checked) return showMessage(message, 'Tick the consent box first. The claimant must agree to the simulated scan.');
  await guarded(async () => {
    const box = card.querySelector('.lab-print');
    const line = card.querySelector('.scanline');
    box.querySelector('svg')?.remove();
    box.insertAdjacentHTML('afterbegin', printSvg(c.art_seed, { reveal: 0, label: 'Scanning' }));
    const rect = box.querySelector('[data-reveal]');
    card.querySelector('[data-note]').textContent = 'Scanning… hold still.';
    card.querySelectorAll('button, input').forEach((el) => (el.disabled = true));
    const duration = reduceMotion ? 1 : 2400;
    const animation = new Promise((resolve) => {
      const start = performance.now();
      const tick = (now) => {
        const p = clamp01((now - start) / duration);
        rect.setAttribute('height', (220 * p).toFixed(1));
        line.style.opacity = p < 1 ? 1 : 0;
        line.style.top = `${p * 100}%`;
        p < 1 ? requestAnimationFrame(tick) : resolve();
      };
      requestAnimationFrame(tick);
    });
    const [result] = await Promise.all([api(`/api/items/${encodeURIComponent(itemId)}/lab/capture/${claimId}`, { method: 'POST', body: { consent: true } }), animation]);
    const quality = (parseInt(result.template_id.slice(3, 5), 16) % 19) + 78;
    card.querySelector('[data-note]').textContent = `Print captured. Quality ${quality}%. Template ${result.template_id}.`;
    box.innerHTML = printSvg(c.art_seed, { minutiae: snapAll(c.art_seed, result.template).filter((_, i) => i % 3 === 0), label: 'Captured fingerprint' }) + '<span class="scanline"></span>';
    await new Promise((resolve) => setTimeout(resolve, reduceMotion ? 0 : 1100));
    await refresh();
    phase = data.can_examine ? 'ready' : 'capture';
    renderAll();
  }).catch(() => {});
}

async function startScan() {
  await guarded(async () => {
    data = await api(`/api/items/${encodeURIComponent(itemId)}/lab/examine`, { method: 'POST' });
    buildMarks();
    sweepT = 0;
    exIndex = 0;
    dwell = 0;
    playing = true;
    phase = 'sweep';
    renderAll();
  });
}

function replay() {
  sweepT = 0;
  exIndex = 0;
  dwell = 0;
  playing = true;
  phase = 'sweep';
  renderAll();
}

async function resetLab() {
  const ok = await confirmDialog({ title: 'Start the lab over?', message: 'The captured fingerprints and the examination for this item will be cleared.', confirmLabel: 'Start over' });
  if (!ok) return;
  await guarded(async () => {
    data = await api(`/api/items/${encodeURIComponent(itemId)}/lab/reset`, { method: 'POST' });
    buildMarks();
    phase = 'capture';
    renderAll();
  });
}

$('controls').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b || busy) return;
  const act = b.dataset.act;
  if (act === 'start') startScan();
  else if (act === 'reset') resetLab();
  else if (act === 'replay') replay();
  else if (act === 'skip-sweep') sweepT = SWEEP_MS;
  else if (act === 'toggle') { playing = !playing; drawControls(); }
  else if (act === 'next') advance();
  else if (act === 'speed') { speed = Number(b.dataset.speed); drawControls(); }
  else if (act === 'skip-exam') { phase = 'result'; renderAll(); }
});
$('panel').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-capture]');
  if (b && !busy) captureFor(Number(b.dataset.capture));
});

// ---------- start ----------
try {
  await refresh();
  if (!data.tie.tied && !data.latest) {
    showMessage(message, 'These claims are not tied, so no fingerprint check is needed. Decide them on their answers.', 'info');
    $('stepper').innerHTML = '';
  } else if (!data.has_touch_history) {
    showMessage(message, 'This item has no simulated touch history, so the demo lab cannot lift prints from it. Use the seeded blue tumbler case to demonstrate the lab.', 'info');
  } else {
    phase = data.simulation && data.latest ? 'result' : data.can_examine ? 'ready' : 'capture';
    $('lab').hidden = false;
    renderAll();
  }
} catch (err) {
  showMessage(message, err.message);
}
completePageLoading();
requestAnimationFrame((ts) => {
  lastTs = ts;
  requestAnimationFrame(frame);
});
