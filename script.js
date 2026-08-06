/* ==========================================================================
   ATTENDKEEPER — SCRIPT
   Vanilla JS only. Organised into small, single-purpose functions grouped
   by concern: state, validation, math, rendering, and event wiring.
   ========================================================================== */

'use strict';

/* ---------------------------------------------------------------------
   1. STATE
   All data the app needs lives here. Nothing is persisted to a server —
   this app runs fully offline in the browser.
   --------------------------------------------------------------------- */
const state = {
  student: { name: '', roll: '', className: '', semester: '' },
  subjects: [],        // [{ id, name, total, attended }]
  results: [],          // computed results per subject
  tableSort: 'default',
  tableFilter: ''
};

const SAFE_LIMIT = 75;     // the pass/fail attendance threshold
const WARNING_LOW = 70;    // below this -> critical, between this and SAFE_LIMIT -> warning

/* ---------------------------------------------------------------------
   2. DOM SHORTCUTS
   --------------------------------------------------------------------- */
const $ = (id) => document.getElementById(id);

const el = {
  themeToggle: $('themeToggle'),
  themeIcon: $('themeIcon'),

  studentForm: $('studentForm'),
  studentName: $('studentName'),
  rollNumber: $('rollNumber'),
  studentClass: $('studentClass'),
  semester: $('semester'),
  subjectCount: $('subjectCount'),
  generateBtn: $('generateBtn'),
  resetBtn: $('resetBtn'),

  subjectsSection: $('subjectsSection'),
  subjectsContainer: $('subjectsContainer'),
  calculateBtn: $('calculateBtn'),

  resultsSection: $('resultsSection'),
  overallRing: $('overallRing'),
  ringValue: $('ringValue'),
  overallBadge: $('overallBadge'),
  summaryName: $('summaryName'),
  summaryMeta: $('summaryMeta'),
  ledgerInsight: $('ledgerInsight'),
  statsGrid: $('statsGrid'),
  barGraph: $('barGraph'),
  searchSubject: $('searchSubject'),
  sortSelect: $('sortSelect'),
  subjectTableBody: $('subjectTableBody'),
  insightsList: $('insightsList'),

  printBtn: $('printBtn'),
  copyBtn: $('copyBtn'),
  resetAllBtn: $('resetAllBtn'),

  toast: $('toast')
};

/* ---------------------------------------------------------------------
   3. THEME (dark / light) — persisted so the choice sticks on reload
   --------------------------------------------------------------------- */
function initTheme() {
  const saved = localStorage.getItem('attendkeeper-theme');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = saved || (prefersDark ? 'dark' : 'light');
  applyTheme(theme);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  el.themeIcon.className = theme === 'dark' ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
  localStorage.setItem('attendkeeper-theme', theme);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme');
  applyTheme(current === 'dark' ? 'light' : 'dark');
}

/* ---------------------------------------------------------------------
   4. RIPPLE EFFECT — small reusable interaction for every .btn
   --------------------------------------------------------------------- */
function attachRipple(button) {
  button.addEventListener('click', (e) => {
    const rect = button.getBoundingClientRect();
    const ripple = document.createElement('span');
    const size = Math.max(rect.width, rect.height);
    ripple.className = 'ripple';
    ripple.style.width = ripple.style.height = `${size}px`;
    ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
    ripple.style.top = `${e.clientY - rect.top - size / 2}px`;
    button.appendChild(ripple);
    setTimeout(() => ripple.remove(), 650);
  });
}

/* ---------------------------------------------------------------------
   5. TOAST — lightweight feedback for copy / validation events
   --------------------------------------------------------------------- */
let toastTimer = null;
function showToast(message) {
  el.toast.textContent = message;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2600);
}

/* ---------------------------------------------------------------------
   6. VALIDATION HELPERS
   Rules: no empty fields, no negative numbers, no decimals, attended
   cannot exceed total, total cannot be zero, names must look like names.
   --------------------------------------------------------------------- */
const NAME_PATTERN = /^[A-Za-z][A-Za-z .'-]{1,49}$/;
const WHOLE_NUMBER_PATTERN = /^\d+$/; // digits only -> rejects negatives and decimals

function setFieldError(inputEl, errorEl, message) {
  if (message) {
    inputEl.classList.add('invalid');
    if (errorEl) errorEl.textContent = message;
    return false;
  }
  inputEl.classList.remove('invalid');
  if (errorEl) errorEl.textContent = '';
  return true;
}

function validateStudentForm() {
  let valid = true;

  const nameVal = el.studentName.value.trim();
  if (!nameVal) {
    valid = setFieldError(el.studentName, $('err-studentName'), 'Please enter the student name.') && valid;
  } else if (!NAME_PATTERN.test(nameVal)) {
    valid = setFieldError(el.studentName, $('err-studentName'), 'Use letters only (2–50 characters).') && valid;
  } else {
    setFieldError(el.studentName, $('err-studentName'), '');
  }

  const rollVal = el.rollNumber.value.trim();
  if (!rollVal) {
    valid = setFieldError(el.rollNumber, $('err-rollNumber'), 'Please enter a roll number.') && valid;
  } else {
    setFieldError(el.rollNumber, $('err-rollNumber'), '');
  }

  const countVal = el.subjectCount.value.trim();
  if (!countVal) {
    valid = setFieldError(el.subjectCount, $('err-subjectCount'), 'Please enter the number of subjects.') && valid;
  } else if (!WHOLE_NUMBER_PATTERN.test(countVal) || Number(countVal) < 1) {
    valid = setFieldError(el.subjectCount, $('err-subjectCount'), 'Enter a whole number, 1 or greater.') && valid;
  } else if (Number(countVal) > 20) {
    valid = setFieldError(el.subjectCount, $('err-subjectCount'), 'Maximum of 20 subjects at a time.') && valid;
  } else {
    setFieldError(el.subjectCount, $('err-subjectCount'), '');
  }

  return valid;
}

function validateSubjectCard(card) {
  let valid = true;
  const nameInput = card.querySelector('.subj-name');
  const totalInput = card.querySelector('.subj-total');
  const attendedInput = card.querySelector('.subj-attended');
  const nameErr = card.querySelector('.err-subj-name');
  const totalErr = card.querySelector('.err-subj-total');
  const attendedErr = card.querySelector('.err-subj-attended');

  const nameVal = nameInput.value.trim();
  if (!nameVal) {
    valid = setFieldError(nameInput, nameErr, 'Subject name is required.') && valid;
  } else if (nameVal.length < 2) {
    valid = setFieldError(nameInput, nameErr, 'Name looks too short.') && valid;
  } else {
    setFieldError(nameInput, nameErr, '');
  }

  const totalVal = totalInput.value.trim();
  if (!totalVal) {
    valid = setFieldError(totalInput, totalErr, 'Required.') && valid;
  } else if (!WHOLE_NUMBER_PATTERN.test(totalVal)) {
    valid = setFieldError(totalInput, totalErr, 'Whole numbers only.') && valid;
  } else if (Number(totalVal) === 0) {
    valid = setFieldError(totalInput, totalErr, 'Cannot be zero.') && valid;
  } else {
    setFieldError(totalInput, totalErr, '');
  }

  const attendedVal = attendedInput.value.trim();
  if (!attendedVal) {
    valid = setFieldError(attendedInput, attendedErr, 'Required.') && valid;
  } else if (!WHOLE_NUMBER_PATTERN.test(attendedVal)) {
    valid = setFieldError(attendedInput, attendedErr, 'Whole numbers only.') && valid;
  } else if (
    totalVal && WHOLE_NUMBER_PATTERN.test(totalVal) &&
    Number(attendedVal) > Number(totalVal)
  ) {
    valid = setFieldError(attendedInput, attendedErr, 'Cannot exceed total lectures.') && valid;
  } else {
    setFieldError(attendedInput, attendedErr, '');
  }

  return valid;
}

/* ---------------------------------------------------------------------
   7. MATH — attendance percentage and the 75% rule
   --------------------------------------------------------------------- */
function attendancePercent(attended, total) {
  if (total === 0) return 0;
  return (attended / total) * 100;
}

// How many more lectures (attended consecutively from now) are needed
// to bring attendance up to SAFE_LIMIT%.
// Solve for smallest integer x >= 0 such that (attended + x) / (total + x) >= limit/100
function lecturesNeededFor75(attended, total) {
  const limit = SAFE_LIMIT / 100;
  const raw = (limit * total - attended) / (1 - limit);
  return Math.max(0, Math.ceil(raw - 1e-9));
}

// How many upcoming lectures can be missed while staying at/above SAFE_LIMIT%.
// Solve for largest integer x >= 0 such that attended / (total + x) >= limit/100
function safeBunkCount(attended, total) {
  const limit = SAFE_LIMIT / 100;
  const raw = (attended / limit) - total;
  return Math.max(0, Math.floor(raw + 1e-9));
}

function statusFor(percent) {
  if (percent < WARNING_LOW) return 'critical';
  if (percent < SAFE_LIMIT) return 'warning';
  return 'safe';
}

const STATUS_META = {
  safe:     { label: 'SAFE',     icon: '🟢', color: 'var(--status-safe)' },
  warning:  { label: 'WARNING',  icon: '🟡', color: 'var(--status-warning)' },
  critical: { label: 'CRITICAL', icon: '🔴', color: 'var(--status-critical)' }
};

/* ---------------------------------------------------------------------
   8. GENERATE SUBJECT CARDS (Step 2)
   --------------------------------------------------------------------- */
function generateSubjectCards() {
  if (!validateStudentForm()) {
    showToast('Please fix the highlighted fields.');
    return;
  }

  const count = Number(el.subjectCount.value);
  el.subjectsContainer.innerHTML = '';

  for (let i = 1; i <= count; i++) {
    el.subjectsContainer.appendChild(buildSubjectCard(i));
  }

  el.subjectsSection.classList.remove('hidden');
  el.subjectsSection.querySelectorAll('[data-animate]').forEach(restartAnimation);
  el.resultsSection.classList.add('hidden');
  el.subjectsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function buildSubjectCard(index) {
  const card = document.createElement('div');
  card.className = 'subject-card';
  card.dataset.index = index;

  card.innerHTML = `
    <div class="subject-card-head">
      <h4>SUBJECT ${String(index).padStart(2, '0')}</h4>
      <i class="fa-solid fa-chevron-down collapse-icon"></i>
    </div>
    <div class="subject-card-body">
      <div class="field">
        <label>Subject Name</label>
        <input type="text" class="subj-name" placeholder="e.g. Data Structures">
        <small class="field-error err-subj-name"></small>
      </div>
      <div class="field">
        <label>Total Lectures Conducted</label>
        <input type="number" class="subj-total" min="1" step="1" inputmode="numeric" placeholder="e.g. 40">
        <small class="field-error err-subj-total"></small>
      </div>
      <div class="field">
        <label>Lectures Attended</label>
        <input type="number" class="subj-attended" min="0" step="1" inputmode="numeric" placeholder="e.g. 32">
        <small class="field-error err-subj-attended"></small>
      </div>
    </div>
  `;

  // Expand / collapse on header click
  card.querySelector('.subject-card-head').addEventListener('click', () => {
    card.classList.toggle('collapsed');
  });

  return card;
}

/* ---------------------------------------------------------------------
   9. CALCULATE (Step 3) — read cards, validate, compute, render
   --------------------------------------------------------------------- */
function calculateAttendance() {
  const cards = Array.from(el.subjectsContainer.querySelectorAll('.subject-card'));
  if (cards.length === 0) return;

  let allValid = true;
  const subjects = [];

  cards.forEach((card) => {
    const cardValid = validateSubjectCard(card);
    if (!cardValid) allValid = false;

    subjects.push({
      name: card.querySelector('.subj-name').value.trim(),
      total: Number(card.querySelector('.subj-total').value.trim() || 0),
      attended: Number(card.querySelector('.subj-attended').value.trim() || 0)
    });
  });

  if (!allValid) {
    showToast('Some subjects have invalid entries — please check the highlighted fields.');
    return;
  }

  state.student = {
    name: el.studentName.value.trim(),
    roll: el.rollNumber.value.trim(),
    className: el.studentClass.value.trim(),
    semester: el.semester.value.trim()
  };
  state.subjects = subjects;
  state.results = subjects.map((s) => computeSubjectResult(s));

  renderResults();
  el.resultsSection.classList.remove('hidden');
  el.resultsSection.querySelectorAll('[data-animate]').forEach(restartAnimation);
  el.resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function computeSubjectResult(subject) {
  const percent = attendancePercent(subject.attended, subject.total);
  const status = statusFor(percent);
  const missed = subject.total - subject.attended;

  let needToAttend = 0;
  let safeBunk = 0;
  let ruleMessage = '';

  if (Math.abs(percent - SAFE_LIMIT) < 1e-9) {
    ruleMessage = 'You are exactly at the safe attendance limit.';
  } else if (percent < SAFE_LIMIT) {
    needToAttend = lecturesNeededFor75(subject.attended, subject.total);
    ruleMessage = `You need to attend ${needToAttend} more lecture${needToAttend === 1 ? '' : 's'}.`;
  } else {
    safeBunk = safeBunkCount(subject.attended, subject.total);
    ruleMessage = `You can safely miss ${safeBunk} lecture${safeBunk === 1 ? '' : 's'}.`;
  }

  return {
    ...subject,
    percent,
    missed,
    status,
    needToAttend,
    safeBunk,
    ruleMessage
  };
}

/* ---------------------------------------------------------------------
   10. RENDER RESULTS DASHBOARD
   --------------------------------------------------------------------- */
function renderResults() {
  const results = state.results;

  const totalLectures = results.reduce((sum, r) => sum + r.total, 0);
  const totalAttended = results.reduce((sum, r) => sum + r.attended, 0);
  const totalMissed = totalLectures - totalAttended;
  const overallPercent = attendancePercent(totalAttended, totalLectures);
  const averagePercent = results.reduce((sum, r) => sum + r.percent, 0) / results.length;

  const highest = results.reduce((a, b) => (b.percent > a.percent ? b : a));
  const lowest = results.reduce((a, b) => (b.percent < a.percent ? b : a));

  renderRing(overallPercent);
  renderSummary(overallPercent);
  renderStats({
    overallPercent, subjectCount: results.length, totalLectures,
    totalAttended, totalMissed, averagePercent, highest, lowest
  });
  renderBarGraph(results);
  renderTable(results);
  renderInsights({ overallPercent, averagePercent, highest, lowest, results });
}

function renderRing(overallPercent) {
  const status = statusFor(overallPercent);
  const clamped = Math.min(100, Math.max(0, overallPercent));
  el.overallRing.style.setProperty('--ring-color', STATUS_META[status].color);

  // animate the ring fill
  animateValue(0, clamped, 1200, (v) => {
    el.overallRing.style.setProperty('--pct', v.toFixed(1));
  });
  animateCounter(el.ringValue, overallPercent, '%');

  el.overallBadge.textContent = `${STATUS_META[status].icon} ${STATUS_META[status].label}`;
  el.overallBadge.className = `status-badge badge-${status}`;
}

function renderSummary(overallPercent) {
  const s = state.student;
  el.summaryName.textContent = s.name;
  const metaParts = [`Roll No. ${s.roll}`];
  if (s.className) metaParts.push(s.className);
  if (s.semester) metaParts.push(s.semester);
  el.summaryMeta.textContent = metaParts.join(' · ');

  const status = statusFor(overallPercent);
  const lines = {
    safe: 'Solid standing overall — keep the streak going.',
    warning: 'You are hovering near the limit — a couple of subjects need attention.',
    critical: 'Overall attendance is below the safe zone — prioritise the critical subjects below.'
  };
  el.ledgerInsight.textContent = lines[status];
}

function renderStats(d) {
  const items = [
    { icon: 'fa-user', label: 'Student', value: state.student.name, isText: true },
    { icon: 'fa-id-card', label: 'Roll Number', value: state.student.roll, isText: true },
    { icon: 'fa-percent', label: 'Overall Attendance', value: d.overallPercent, suffix: '%' },
    { icon: 'fa-book', label: 'Subjects', value: d.subjectCount },
    { icon: 'fa-chalkboard', label: 'Total Lectures', value: d.totalLectures },
    { icon: 'fa-circle-check', label: 'Total Attended', value: d.totalAttended },
    { icon: 'fa-circle-xmark', label: 'Total Missed', value: d.totalMissed },
    { icon: 'fa-chart-simple', label: 'Average Attendance', value: d.averagePercent, suffix: '%' },
    { icon: 'fa-trophy', label: 'Highest Subject', value: `${d.highest.name} (${d.highest.percent.toFixed(1)}%)`, isText: true },
    { icon: 'fa-triangle-exclamation', label: 'Lowest Subject', value: `${d.lowest.name} (${d.lowest.percent.toFixed(1)}%)`, isText: true }
  ];

  el.statsGrid.innerHTML = items.map((item, i) => `
    <div class="stat-card" style="animation-delay:${i * 40}ms">
      <span class="stat-icon"><i class="fa-solid ${item.icon}"></i></span>
      <span class="stat-label">${item.label}</span>
      <span class="stat-value" data-counter="${item.isText ? '' : item.value}" data-suffix="${item.suffix || ''}">
        ${item.isText ? escapeHtml(item.value) : '0' + (item.suffix || '')}
      </span>
    </div>
  `).join('');

  // animate numeric stat counters
  el.statsGrid.querySelectorAll('[data-counter]').forEach((node) => {
    const target = node.getAttribute('data-counter');
    if (target === '') return;
    animateCounter(node, Number(target), node.getAttribute('data-suffix') || '');
  });
}

function renderBarGraph(results) {
  el.barGraph.innerHTML = results.map((r) => {
    const meta = STATUS_META[r.status];
    return `
      <div class="bar-col">
        <span class="bar-pct" style="color:${meta.color}">${r.percent.toFixed(0)}%</span>
        <div class="bar-track">
          <div class="bar-fill" style="background:${meta.color};" data-target="${Math.min(100, r.percent)}"></div>
        </div>
        <span class="bar-name" title="${escapeHtml(r.name)}">${escapeHtml(r.name)}</span>
      </div>
    `;
  }).join('');

  // trigger height animation on next frame
  requestAnimationFrame(() => {
    el.barGraph.querySelectorAll('.bar-fill').forEach((bar) => {
      bar.style.height = `${bar.getAttribute('data-target')}%`;
    });
  });
}

function renderTable(results) {
  let list = [...results];

  // filter
  if (state.tableFilter) {
    const q = state.tableFilter.toLowerCase();
    list = list.filter((r) => r.name.toLowerCase().includes(q));
  }

  // sort
  switch (state.tableSort) {
    case 'alpha':
      list.sort((a, b) => a.name.localeCompare(b.name));
      break;
    case 'attendance-desc':
      list.sort((a, b) => b.percent - a.percent);
      break;
    case 'attendance-asc':
      list.sort((a, b) => a.percent - b.percent);
      break;
    default:
      break; // keep original entry order
  }

  if (list.length === 0) {
    el.subjectTableBody.innerHTML = `<tr><td colspan="8" class="table-empty">No subjects match your search.</td></tr>`;
    return;
  }

  el.subjectTableBody.innerHTML = list.map((r) => {
    const meta = STATUS_META[r.status];
    return `
      <tr>
        <td class="name-cell">${escapeHtml(r.name)}</td>
        <td>${r.total}</td>
        <td>${r.attended}</td>
        <td>${r.missed}</td>
        <td>
          ${r.percent.toFixed(1)}%
          <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, r.percent)}%; background:${meta.color};"></div></div>
        </td>
        <td><span class="mini-badge" style="background:${meta.color}22; color:${meta.color}">${meta.icon} ${meta.label}</span></td>
        <td>${r.needToAttend > 0 ? r.needToAttend : '—'}</td>
        <td>${r.safeBunk > 0 ? r.safeBunk : '—'}</td>
      </tr>
    `;
  }).join('');
}

function renderInsights({ overallPercent, averagePercent, highest, lowest, results }) {
  const insights = [];

  insights.push(performanceLine(overallPercent));

  const critical = results.filter((r) => r.status === 'critical');
  const warning = results.filter((r) => r.status === 'warning');

  if (critical.length) {
    insights.push(`<i class="fa-solid fa-circle-exclamation"></i> ${critical.length} subject${critical.length === 1 ? ' is' : 's are'} in critical territory: ${critical.map((r) => escapeHtml(r.name)).join(', ')}.`);
  }
  if (warning.length) {
    insights.push(`<i class="fa-solid fa-triangle-exclamation"></i> ${warning.length} subject${warning.length === 1 ? ' is' : 's are'} borderline (70–75%): ${warning.map((r) => escapeHtml(r.name)).join(', ')}.`);
  }

  insights.push(`<i class="fa-solid fa-trophy"></i> Highest attendance: <strong>${escapeHtml(highest.name)}</strong> at ${highest.percent.toFixed(1)}%.`);
  insights.push(`<i class="fa-solid fa-chart-line"></i> Lowest attendance: <strong>${escapeHtml(lowest.name)}</strong> at ${lowest.percent.toFixed(1)}%.`);
  insights.push(`<i class="fa-solid fa-scale-balanced"></i> Average across all subjects: ${averagePercent.toFixed(1)}%.`);

  const totalSafeBunk = results.reduce((sum, r) => sum + r.safeBunk, 0);
  const totalNeed = results.reduce((sum, r) => sum + r.needToAttend, 0);
  if (totalSafeBunk > 0) {
    insights.push(`<i class="fa-solid fa-mug-hot"></i> Combined, you can safely miss up to ${totalSafeBunk} lecture${totalSafeBunk === 1 ? '' : 's'} across subjects that are above 75%.`);
  }
  if (totalNeed > 0) {
    insights.push(`<i class="fa-solid fa-book-open"></i> You need a combined ${totalNeed} extra lecture${totalNeed === 1 ? '' : 's'} attended to bring every subject to 75%.`);
  }

  el.insightsList.innerHTML = insights.map((line) => `<li>${line}</li>`).join('');
}

function performanceLine(overallPercent) {
  if (overallPercent >= 90) return '<i class="fa-solid fa-star"></i> Excellent attendance — you\'re in the top tier.';
  if (overallPercent >= 80) return '<i class="fa-solid fa-thumbs-up"></i> Very good attendance overall.';
  if (overallPercent >= 75) return '<i class="fa-solid fa-check"></i> Good — you\'re meeting the safe attendance threshold.';
  if (overallPercent >= 70) return '<i class="fa-solid fa-circle-exclamation"></i> Needs improvement — you\'re just under the safe line.';
  return '<i class="fa-solid fa-skull-crossbones"></i> Critical attendance — immediate action recommended.';
}

/* ---------------------------------------------------------------------
   11. ANIMATION HELPERS (counters + generic value tween)
   --------------------------------------------------------------------- */
function animateValue(from, to, duration, onFrame) {
  const start = performance.now();
  function tick(now) {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3); // ease-out cubic
    onFrame(from + (to - from) * eased);
    if (progress < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

function animateCounter(node, target, suffix = '') {
  animateValue(0, target, 1000, (v) => {
    node.textContent = `${v.toFixed(1).replace(/\.0$/, '')}${suffix}`;
  });
}

function restartAnimation(node) {
  const type = node.getAttribute('data-animate');
  node.style.animation = 'none';
  // force reflow so the animation can be re-triggered
  void node.offsetWidth;
  node.style.animation = '';
  node.classList.remove('hidden');
}

/* ---------------------------------------------------------------------
   12. UTIL
   --------------------------------------------------------------------- */
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildSummaryText() {
  const s = state.student;
  const r = state.results;
  const totalLectures = r.reduce((sum, x) => sum + x.total, 0);
  const totalAttended = r.reduce((sum, x) => sum + x.attended, 0);
  const overallPercent = attendancePercent(totalAttended, totalLectures);

  const lines = [
    `Attendance Report — ${s.name} (${s.roll})`,
    s.className ? `Class: ${s.className}` : null,
    s.semester ? `Semester: ${s.semester}` : null,
    `Overall Attendance: ${overallPercent.toFixed(1)}% (${STATUS_META[statusFor(overallPercent)].label})`,
    `Total Lectures: ${totalLectures} | Attended: ${totalAttended} | Missed: ${totalLectures - totalAttended}`,
    '',
    'Subject-wise:',
    ...r.map((x) => `  • ${x.name}: ${x.percent.toFixed(1)}% (${STATUS_META[x.status].label}) — ${x.ruleMessage}`)
  ].filter(Boolean);

  return lines.join('\n');
}

/* ---------------------------------------------------------------------
   13. RESET
   --------------------------------------------------------------------- */
function resetEverything() {
  el.studentForm.reset();
  el.subjectsContainer.innerHTML = '';
  el.subjectsSection.classList.add('hidden');
  el.resultsSection.classList.add('hidden');
  state.subjects = [];
  state.results = [];
  document.querySelectorAll('.field-error').forEach((n) => (n.textContent = ''));
  document.querySelectorAll('.invalid').forEach((n) => n.classList.remove('invalid'));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ---------------------------------------------------------------------
   14. EVENT WIRING
   --------------------------------------------------------------------- */
function init() {
  initTheme();
  el.themeToggle.addEventListener('click', toggleTheme);

  document.querySelectorAll('.btn').forEach(attachRipple);

  el.generateBtn.addEventListener('click', generateSubjectCards);
  el.calculateBtn.addEventListener('click', calculateAttendance);

  el.resetBtn.addEventListener('click', () => {
    // native reset fires first; also collapse the dynamic sections
    setTimeout(resetEverything, 0);
  });
  el.resetAllBtn.addEventListener('click', resetEverything);

  el.searchSubject.addEventListener('input', (e) => {
    state.tableFilter = e.target.value.trim();
    if (state.results.length) renderTable(state.results);
  });

  el.sortSelect.addEventListener('change', (e) => {
    state.tableSort = e.target.value;
    if (state.results.length) renderTable(state.results);
  });

  el.printBtn.addEventListener('click', () => window.print());

  el.copyBtn.addEventListener('click', async () => {
    const text = buildSummaryText();
    try {
      await navigator.clipboard.writeText(text);
      showToast('Summary copied to clipboard.');
    } catch (err) {
      showToast('Could not copy — please copy manually.');
    }
  });

  // Live-clear field errors as the user types (student form)
  [el.studentName, el.rollNumber, el.subjectCount].forEach((input) => {
    input.addEventListener('input', () => input.classList.remove('invalid'));
  });

  // Event delegation for subject card inputs clearing their own errors
  el.subjectsContainer.addEventListener('input', (e) => {
    if (e.target.matches('input')) e.target.classList.remove('invalid');
  });
}

document.addEventListener('DOMContentLoaded', init);
