/* =========================================================
   AFIH Course Coordinator Portal — Application Logic
   RLI Kolkata (48) & RLI Shillong (50) • Jan–Mar 2027
   Class Timings: 10:00 AM – 6:00 PM • Roll Numbers Only
   Attendance: Present (P) / Absent (A) only
   PPT Rounds 1 & 2: Presented / Not Presented only
   ========================================================= */

(() => {
  'use strict';

  const {
    STORAGE_KEY,
    PPT_STATUSES,
    PPT_STATUS_COLORS,
    PROJECT_STATUSES,
    PROJECT_STATUS_COLORS,
    PROJECT_MILESTONES,
    PHASE_MAP,
    getPhaseForDate,
    pad2,
    normalizePptStatus,
    normalizeProjectStatus,
    createEmptyPptRound,
    createEmptyStudent,
    applyExcelTopicsToState,
    createDefaultState,
    createDemoState
  } = window.AFIH_DATA;

  /* ---------------- Runtime State ---------------- */
  let state = loadState();
  let ui = {
    view: 'overview',
    institute: 'ALL', // 'ALL' | 'KOL' | 'SHL'
    // Attendance view state
    attDate: getInitialDate(),
    attInstitute: 'KOL',
    attSubtab: 'mark', // 'mark' | 'summary' | 'coverage' | 'calendar' | 'matrix'
    attSessionId: null,
    attTwiceType: 'FN',
    attCalMonth: getInitialDate().slice(0, 7),
    attMatrixMonth: 'ALL',
    attSumMonth: 'ALL', // 'ALL' | '2027-01' | '2027-02' | '2027-03' | 'CUSTOM'
    attSumFrom: '2027-01-01',
    attSumTo: '2027-03-31',
    attSumStudentFilter: 'ALL', // 'ALL' | 'ABSENT' | 'LOW'
    attSearch: '',
    // PPT view state (Round 1 & Round 2 — Presented / Not Presented only)
    pptRoundTab: 'round1', // 'round1' | 'round2' | 'both'
    pptStatusFilter: 'ALL',
    pptCategoryFilter: 'ALL',
    pptSearch: '',
    // Project view state
    projStatusFilter: 'ALL',
    projSearch: '',
    // Roster view state
    rosterSearch: '',
    rosterSort: 'roll',
    rosterSortDir: 'asc',
    rosterFlagFilter: 'ALL',
    // Drawer
    drawerRoll: null,
    unlocked: sessionStorage.getItem('afih_session_auth_2027') === '1'
  };

  /* Client-side entry gate hashes (not server-side auth on static GitHub Pages) */
  const AUTH_USER_HASHES = ['d0d0d4135378aa0258fb0ad0dd13b812196356bc9535976430d97013e70da73f', 'fb_616ac242'];
  const AUTH_PASS_HASHES = ['9fac8ac538489e9c7c404e558d80ae24044c45f763dd6bd0b61843f32dd1477a', 'fb_df846f1b'];

  async function hashAuth(val) {
    const str = `afih-auth-2027:${val}`;
    if (window.crypto && window.crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `fb_${(h >>> 0).toString(16)}`;
  }

  /* ---------------- Helpers ---------------- */
  function getTodayISO() {
    const now = new Date();
    return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  }

  function getInitialDate() {
    const iso = getTodayISO();
    if (iso >= '2027-01-01' && iso <= '2027-03-31') return iso;
    return '2027-01-01';
  }

  function getCurrentTimeHHMM() {
    const now = new Date();
    return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  }

  function getClampedClassTime() {
    const t = getCurrentTimeHHMM();
    const start = state.settings.randomWindowStart || '10:00';
    const end = state.settings.randomWindowEnd || '18:00';
    if (t >= start && t <= end) return t;
    return pickRandomTimeInWindow();
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(url) {
    const trimmed = String(url || '').trim();
    if (!trimmed) return '';
    return /^https?:\/\//i.test(trimmed) ? trimmed : '';
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    const [y, m, d] = iso.split('-').map(Number);
    if (!y || !m || !d) return iso;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${pad2(d)} ${months[m - 1]} ${y}`;
  }

  function fmtDateShort(iso) {
    if (!iso) return '—';
    const [, m, d] = iso.split('-').map(Number);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${pad2(d)} ${months[m - 1]}`;
  }

  function fmtTime12(hhmm) {
    if (!hhmm || !hhmm.includes(':')) return hhmm || '—';
    const [hStr, mStr] = hhmm.split(':');
    let h = parseInt(hStr, 10);
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${pad2(h)}:${mStr} ${ampm}`;
  }

  function fmtTimestamp(iso) {
    if (!iso) return 'Never';
    try {
      return new Date(iso).toLocaleString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
      });
    } catch {
      return iso;
    }
  }

  function uid(prefix = 's') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function toast(msg, type = 'info') {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 3000);
  }

  async function hashPin(pin) {
    const str = `afih-salt-2027:${pin}`;
    if (window.crypto && window.crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `fb_${(h >>> 0).toString(16)}`;
  }

  /* ---------------- Storage & Migration ---------------- */
  function loadState() {
    try {
      const rawV3 = localStorage.getItem(STORAGE_KEY);
      const rawV2 = localStorage.getItem('afih_portal_2027_v2');
      const rawV1 = localStorage.getItem('afih_portal_2027_v1');
      const raw = rawV3 || rawV2 || rawV1;
      if (!raw) return createDefaultState();

      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.students) || !parsed.settings) {
        return createDefaultState();
      }

      // Normalize students & simplify PPT statuses to Presented / Not Presented
      parsed.students.forEach((s) => {
        if (!s.ppt) {
          s.ppt = { round1: createEmptyPptRound(), round2: createEmptyPptRound() };
        } else if (!s.ppt.round1 || !s.ppt.round2) {
          const old = s.ppt;
          s.ppt = {
            round1: {
              category: '',
              topic: old.topic || '',
              presentedDate: old.presentedDate || '',
              status: normalizePptStatus(old.status),
              remarks: old.remarks || ''
            },
            round2: createEmptyPptRound()
          };
        } else {
          s.ppt.round1.status = normalizePptStatus(s.ppt.round1.status);
          s.ppt.round2.status = normalizePptStatus(s.ppt.round2.status);
        }
        if (!s.project) s.project = createEmptyStudent(s.roll, s.institute).project;
        s.project.status = normalizeProjectStatus(s.project.status);
        if (!s.project.milestones) s.project.milestones = createEmptyStudent(s.roll, s.institute).project.milestones;
      });

      // Normalize attendance records strictly to P / A (convert legacy L -> A)
      if (!Array.isArray(parsed.attendanceSessions)) parsed.attendanceSessions = [];
      parsed.attendanceSessions.forEach((sess) => {
        const rec = sess.records || {};
        Object.keys(rec).forEach((roll) => {
          rec[roll] = rec[roll] === 'P' ? 'P' : 'A';
        });
      });

      // Ensure 10 AM – 6 PM class timings defaults on migration from older versions
      if (!parsed.version || parsed.version < 2) {
        if (parsed.settings.randomWindowStart === '09:30') parsed.settings.randomWindowStart = '10:00';
        if (parsed.settings.randomWindowEnd === '17:00') parsed.settings.randomWindowEnd = '18:00';
        if (parsed.settings.fnDefaultTime === '09:30') parsed.settings.fnDefaultTime = '10:00';
      }
      if (!parsed.version || parsed.version < 4) {
        if (parsed.settings.anDefaultTime === '14:00') parsed.settings.anDefaultTime = '14:30';
      }
      if (parsed.settings.hourlyRandomReminder === undefined) {
        parsed.settings.hourlyRandomReminder = true;
      }
      parsed.version = 4;

      applyExcelTopicsToState(parsed, false);
      return parsed;
    } catch (err) {
      console.error('Failed to load state:', err);
      return createDefaultState();
    }
  }

  function saveState() {
    try {
      state.lastUpdated = new Date().toISOString();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      updateSidebarFooter();
    } catch (err) {
      console.error('Save failed:', err);
      toast('Browser storage limit reached. Export a JSON backup now.', 'error');
    }
  }

  function getStorageKB() {
    const raw = localStorage.getItem(STORAGE_KEY) || '';
    return ((raw.length * 2) / 1024).toFixed(1);
  }

  /* ---------------- Domain Calculations ---------------- */
  function getInstName(code, short = false) {
    const cfg = state.settings.institutes[code];
    if (!cfg) return code;
    return short ? cfg.shortName : cfg.name;
  }

  function getFilteredStudents(inst = ui.institute) {
    if (inst === 'ALL') return state.students;
    return state.students.filter((s) => s.institute === inst);
  }

  function getStudent(roll) {
    return state.students.find((s) => s.roll === roll) || null;
  }

  function calcAttendanceForStudent(roll, monthFilter = 'ALL', typeFilter = 'ALL') {
    let P = 0, A = 0;
    const entries = [];
    for (const sess of state.attendanceSessions) {
      if (monthFilter !== 'ALL' && !sess.date.startsWith(monthFilter)) continue;
      if (typeFilter === 'regular' && sess.type === 'random') continue;
      if (typeFilter === 'random' && sess.type !== 'random') continue;
      const status = sess.records && sess.records[roll];
      if (!status) continue;
      if (status === 'P') P++;
      else A++;
      entries.push({
        sessionId: sess.id,
        date: sess.date,
        time: sess.time,
        type: sess.type,
        label: sess.label,
        topic: sess.topic || '',
        status: status === 'P' ? 'P' : 'A'
      });
    }
    entries.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const total = P + A;
    const pct = total > 0 ? Math.round((P / total) * 1000) / 10 : null;
    return { P, A, checked: total, pct, entries };
  }

  function calcPptRoundStats(students, roundKey) {
    let presented = 0, notPresented = 0;
    students.forEach((s) => {
      if (s.ppt[roundKey].status === 'Presented') presented++;
      else notPresented++;
    });
    return {
      counts: { 'Presented': presented, 'Not Presented': notPresented },
      presented,
      notPresented,
      pct: students.length ? Math.round((presented / students.length) * 100) : 0
    };
  }

  function calcCohortStats(inst = ui.institute) {
    const students = getFilteredStudents(inst);
    const rollSet = new Set(students.map((s) => s.roll));
    let totalP = 0, totalA = 0;
    let janChecks = 0, twiceSessions = 0;

    state.attendanceSessions.forEach((sess) => {
      if (inst !== 'ALL' && sess.institute !== inst) return;
      if (sess.type === 'random') { janChecks++; return; }
      twiceSessions++;
      Object.entries(sess.records || {}).forEach(([roll, st]) => {
        if (!rollSet.has(roll)) return;
        if (st === 'P') totalP++;
        else totalA++;
      });
    });

    const totalMarked = totalP + totalA;
    const attPct = totalMarked > 0 ? Math.round((totalP / totalMarked) * 1000) / 10 : null;

    const r1 = calcPptRoundStats(students, 'round1');
    const r2 = calcPptRoundStats(students, 'round2');

    const projCounts = {};
    PROJECT_STATUSES.forEach((s) => (projCounts[s] = 0));
    let projDone = 0;

    const lowAttendance = [];
    const uncheckedJan = [];
    const projNotStarted = [];
    const threshold = Number(state.settings.attendanceThreshold) || 75;
    const hasJanSessions = state.attendanceSessions.some((sess) => sess.date.startsWith('2027-01') && (inst === 'ALL' || sess.institute === inst));

    students.forEach((s) => {
      const att = calcAttendanceForStudent(s.roll, 'ALL', 'regular');
      if (att.pct !== null && att.pct < threshold) {
        lowAttendance.push({ roll: s.roll, institute: s.institute, pct: att.pct, P: att.P, A: att.A });
      }
      if (hasJanSessions) {
        const janAtt = calcAttendanceForStudent(s.roll, '2027-01', 'random');
        if (janAtt.checked === 0) uncheckedJan.push({ roll: s.roll, institute: s.institute });
      }

      const prs = normalizeProjectStatus(s.project.status);
      projCounts[prs] = (projCounts[prs] || 0) + 1;
      if (prs === 'Completed') projDone++;
      if (prs === 'Proposed Topic') projNotStarted.push(s);
    });

    lowAttendance.sort((a, b) => a.pct - b.pct);

    return {
      totalStudents: students.length,
      totalP, totalA, attPct,
      janChecks, twiceSessions,
      totalSessions: janChecks + twiceSessions,
      r1, r2,
      projCounts, projDone,
      projPct: students.length ? Math.round((projDone / students.length) * 100) : 0,
      lowAttendance,
      uncheckedJan,
      projNotStarted
    };
  }

  function getMilestoneCount(project) {
    const m = (project && project.milestones) || {};
    return PROJECT_MILESTONES.reduce((acc, item) => acc + (m[item.key] ? 1 : 0), 0);
  }

  function getBadgeClassForProject(status) {
    if (status === 'Completed') return 'badge-success';
    if (status === 'Draft Submitted') return 'badge-primary';
    if (status === 'Final Topic Allotted') return 'badge-warning';
    return 'badge-neutral';
  }

  function getCategoryTagClass(cat) {
    const c = (cat || '').toLowerCase();
    if (c.includes('notifiable')) return 'cat-notifiable';
    if (c.includes('custom')) return 'cat-custom';
    if (c.includes('module')) return 'cat-module';
    return '';
  }

  function pickRandomStudents(institute, count, mode) {
    const pool = state.students.filter((s) => s.institute === institute).map((s) => s.roll);
    const n = Math.max(1, Math.min(pool.length, Number(count) || 10));
    if (mode === 'full') return pool;
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    if (mode === 'pure-random') return shuffled.slice(0, n).sort();
    const counts = {};
    pool.forEach((r) => (counts[r] = 0));
    state.attendanceSessions.forEach((sess) => {
      if (sess.institute !== institute || sess.type !== 'random') return;
      Object.keys(sess.records || {}).forEach((r) => {
        if (counts[r] !== undefined) counts[r]++;
      });
    });
    return shuffled.sort((a, b) => counts[a] - counts[b]).slice(0, n).sort();
  }

  function pickRandomTimeInWindow() {
    const toMin = (hhmm) => {
      const [h, m] = (hhmm || '10:00').split(':').map(Number);
      return h * 60 + m;
    };
    const start = toMin(state.settings.randomWindowStart || '10:00');
    const end = toMin(state.settings.randomWindowEnd || '18:00');
    const lo = Math.min(start, end);
    const hi = Math.max(start, end);
    const r = lo + Math.floor(Math.random() * Math.max(1, hi - lo));
    return `${pad2(Math.floor(r / 60))}:${pad2(r % 60)}`;
  }

  /* ---------------- Separate Institute Workspace Switching ---------------- */
  function setInstituteWorkspace(inst, syncIframe = true) {
    ui.institute = inst;
    if (inst === 'KOL' || inst === 'SHL') ui.attInstitute = inst;
    ui.attSessionId = null;
    ui.pptCategoryFilter = 'ALL';
    document.querySelectorAll('.ws-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.institute === inst);
    });
    document.body.classList.toggle('ws-mode-kol', inst === 'KOL');
    document.body.classList.toggle('ws-mode-shl', inst === 'SHL');

    // Live-sync GIS iframe without reloading it!
    if (ui.view === 'gis') {
      updateHeaderCounts();
      syncTopbarTitle();
      if (syncIframe) {
        const iframe = document.getElementById('gis-iframe');
        if (iframe && iframe.contentWindow) {
          iframe.contentWindow.postMessage({ type: 'AFIH_SET_INST', inst }, '*');
        }
      }
      return;
    }

    render();
  }

  function renderSeparateSplitBar(label) {
    const kolCount = state.students.filter((s) => s.institute === 'KOL').length;
    const shlCount = state.students.filter((s) => s.institute === 'SHL').length;
    if (ui.institute === 'KOL') {
      return `
        <div class="split-inst-bar no-print" style="border-left:4px solid var(--kol)">
          <div class="split-inst-label" style="color:var(--kol)">● RLI Kolkata Only (${kolCount} Students)</div>
          <div class="split-inst-btns">
            <button class="btn btn-sm btn-outline" data-switch-inst="ALL">← Back to Both Institutes</button>
          </div>
        </div>
      `;
    }
    if (ui.institute === 'SHL') {
      return `
        <div class="split-inst-bar no-print" style="border-left:4px solid var(--shl)">
          <div class="split-inst-label" style="color:var(--shl)">● RLI Shillong Only (${shlCount} Students)</div>
          <div class="split-inst-btns">
            <button class="btn btn-sm btn-outline" data-switch-inst="ALL">← Back to Both Institutes</button>
          </div>
        </div>
      `;
    }
    return `
      <div class="split-inst-bar no-print">
        <div class="split-inst-label">${esc(label)}</div>
        <div class="split-inst-btns">
          <button class="btn btn-sm btn-kol-outline" data-switch-inst="KOL">
            ● RLI Kolkata Only (${kolCount})
          </button>
          <button class="btn btn-sm btn-shl-outline" data-switch-inst="SHL">
            ● RLI Shillong Only (${shlCount})
          </button>
        </div>
      </div>
    `;
  }

  /* ---------------- UI Chrome ---------------- */
  function updateHeaderCounts() {
    const kol = state.students.filter((s) => s.institute === 'KOL').length;
    const shl = state.students.filter((s) => s.institute === 'SHL').length;
    document.getElementById('count-all').textContent = kol + shl;
    document.getElementById('count-kol').textContent = kol;
    document.getElementById('count-shl').textContent = shl;

    // Update left sidebar badge strictly to active institute(s)
    const sbText = document.getElementById('sidebar-inst-text');
    if (sbText) {
      if (ui.institute === 'KOL') sbText.textContent = getInstName('KOL');
      else if (ui.institute === 'SHL') sbText.textContent = getInstName('SHL');
      else sbText.textContent = `${getInstName('KOL')} & ${getInstName('SHL')}`;
    }

    document.querySelectorAll('.ws-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.institute === ui.institute);
    });
    document.body.classList.toggle('ws-mode-kol', ui.institute === 'KOL');
    document.body.classList.toggle('ws-mode-shl', ui.institute === 'SHL');

    // Update quick jump placeholder strictly for active institute & hide on GIS view
    const qWrap = document.querySelector('.quick-jump');
    if (qWrap) {
      qWrap.classList.toggle('hidden', ui.view === 'gis');
    }
    const qInput = document.getElementById('quick-roll-search');
    if (qInput) {
      qInput.placeholder = ui.institute === 'KOL'
        ? 'Jump to Roll No (e.g. KOL-07)'
        : ui.institute === 'SHL'
          ? 'Jump to Roll No (e.g. SHL-07)'
          : 'Jump to Roll No (e.g. KOL-07)';
    }

    const wb = document.getElementById('workspace-banner');
    if (ui.institute === 'KOL') {
      wb.className = 'workspace-banner wb-kol no-print';
      wb.innerHTML = `
        <div>
          <strong>● ${esc(getInstName('KOL').toUpperCase())} (${kol} Students: KOL-01–KOL-${pad2(kol)})</strong>
          <span class="workspace-banner-sub">Isolated view — showing ${esc(getInstName('KOL'))} only.</span>
        </div>
        <div class="workspace-banner-actions">
          <button class="btn-ws-ghost" data-switch-inst="ALL">Show Both Institutes</button>
        </div>
      `;
    } else if (ui.institute === 'SHL') {
      wb.className = 'workspace-banner wb-shl no-print';
      wb.innerHTML = `
        <div>
          <strong>● ${esc(getInstName('SHL').toUpperCase())} (${shl} Students: SHL-01–SHL-${pad2(shl)})</strong>
          <span class="workspace-banner-sub">Isolated view — showing ${esc(getInstName('SHL'))} only.</span>
        </div>
        <div class="workspace-banner-actions">
          <button class="btn-ws-ghost" data-switch-inst="ALL">Show Both Institutes</button>
        </div>
      `;
    } else {
      wb.className = 'workspace-banner hidden no-print';
      wb.innerHTML = '';
    }

    const dl = document.getElementById('roll-datalist');
    dl.innerHTML = getFilteredStudents(ui.institute).map((s) => `<option value="${esc(s.roll)}"></option>`).join('');
    document.getElementById('demo-banner').classList.toggle('hidden', !state.isDemo);
    document.getElementById('lock-now-btn').classList.remove('hidden');
  }

  function updateSidebarFooter() {
    // Sidebar footer now displays developer attribution permanently
  }

  function setView(view) {
    ui.view = view;
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === view);
    });
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-backdrop').classList.add('hidden');
    render();
  }

  function syncTopbarTitle() {
    const instSuffix = ui.institute === 'KOL'
      ? ` • ${getInstName('KOL')} Only`
      : ui.institute === 'SHL'
        ? ` • ${getInstName('SHL')} Only`
        : ' • Combined View';
    const classTime = `Class Timings: ${fmtTime12(state.settings.randomWindowStart)}–${fmtTime12(state.settings.randomWindowEnd)}`;
    const titles = {
      overview: [`Overview${instSuffix}`, `${state.settings.batchName} • ${classTime}`],
      attendance: [`Daily Attendance (P / A)${instSuffix}`, `${classTime} • Mandatory FN (10 AM) & AN (2:30 PM) all 3 months • Extra Random Checks in Jan`],
      ppt: [`PPTX Presentation for the Self Learning Modules${instSuffix}`, ''],
      project: [`Project Work${instSuffix}`, 'Proposed Topic • Final Topic Allotted • Draft Submitted • Completed'],
      gis: [ui.institute === 'ALL' ? 'GIS Student Distribution Map' : `GIS Map • ${getInstName(ui.institute)} Only`, 'Interactive PIN-code & gender pictogram map'],
      roster: [`Student Roster${instSuffix}`, 'Roll-number-only activity view (zero PII)'],
      reports: [`Reports & Backup${instSuffix}`, 'CSV exports & JSON backups'],
      settings: [`Settings${instSuffix}`, 'Class timings (10 AM–6 PM), institute name, PIN lock & resets']
    };
    const [title, sub] = titles[ui.view] || titles.overview;
    document.getElementById('page-title').textContent = title;
    document.getElementById('page-subtitle').textContent = sub;
    document.getElementById('print-title').textContent = `AFIH Portal — ${title}`;
    const instLabel = ui.institute === 'ALL'
      ? `${getInstName('KOL')} & ${getInstName('SHL')}`
      : getInstName(ui.institute);
    document.getElementById('print-meta').textContent = `${instLabel} • Batch: ${state.settings.batchName} • ${classTime} • Generated ${fmtTimestamp(new Date().toISOString())}`;
  }

  /* ---------------- Main Render Dispatcher ---------------- */
  function render() {
    updateHeaderCounts();
    updateSidebarFooter();
    syncTopbarTitle();

    const main = document.getElementById('main-content');
    switch (ui.view) {
      case 'overview': main.innerHTML = renderOverview(); break;
      case 'attendance': main.innerHTML = renderAttendance(); break;
      case 'ppt': main.innerHTML = renderPpt(); break;
      case 'project': main.innerHTML = renderProject(); break;
      case 'gis': main.innerHTML = renderGisMap(); break;
      case 'roster': main.innerHTML = renderRoster(); break;
      case 'reports': main.innerHTML = renderReports(); break;
      case 'settings': main.innerHTML = renderSettings(); break;
      default: main.innerHTML = renderOverview();
    }
    if (ui.drawerRoll) renderDrawerContent(ui.drawerRoll);
  }

  /* ---------------- Shared Visual Widgets ---------------- */
  function renderStackedBar(counts, statuses, colors, total) {
    if (!total) return '<div class="stacked-bar"></div><div class="stacked-legend">No students in view.</div>';
    const segs = statuses.map((st) => {
      const c = counts[st] || 0;
      if (!c) return '';
      return `<div style="width:${(c / total) * 100}%;background:${colors[st] || '#94a3b8'}" title="${esc(st)}: ${c}"></div>`;
    }).join('');
    const legend = statuses.map((st) => `<span><span class="legend-dot" style="background:${colors[st] || '#94a3b8'}"></span>${esc(st)}: <strong>${counts[st] || 0}</strong></span>`).join('');
    return `<div class="stacked-bar">${segs}</div><div class="stacked-legend">${legend}</div>`;
  }

  function renderPptToggleBtn(roll, roundKey, status) {
    const isPres = status === 'Presented';
    return `
      <button class="ppt-toggle-btn ${isPres ? 'is-presented' : ''}" data-toggle-ppt="${esc(roll)}" data-toggle-round="${roundKey}" title="Click to toggle Presented / Not Presented">
        ${isPres ? '✓ Presented' : '○ Not Presented'}
      </button>
    `;
  }

  function renderMonthlySvgChart() {
    const months = [
      { key: '2027-01', label: 'Jan (FN/AN)' },
      { key: '2027-02', label: 'Feb (FN/AN)' },
      { key: '2027-03', label: 'Mar (FN/AN)' }
    ];
    const data = months.map((m) => {
      const pctFor = (inst) => {
        if (ui.institute !== 'ALL' && ui.institute !== inst) return null;
        let P = 0, A = 0;
        state.attendanceSessions.forEach((sess) => {
          if (sess.institute !== inst || sess.type === 'random' || !sess.date.startsWith(m.key)) return;
          Object.values(sess.records || {}).forEach((st) => { if (st === 'P') P++; else A++; });
        });
        const d = P + A;
        return d > 0 ? Math.round((P / d) * 100) : 0;
      };
      return { label: m.label, kol: pctFor('KOL'), shl: pctFor('SHL') };
    });

    const w = 520, h = 190, padL = 38, padB = 34, padT = 16, padR = 16;
    const plotW = w - padL - padR, plotH = h - padT - padB;
    const groupW = plotW / data.length;

    const gridLines = [0, 25, 50, 75, 100].map((v) => {
      const y = padT + plotH - (v / 100) * plotH;
      return `
        <line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="${v === state.settings.attendanceThreshold ? '#f59e0b' : '#e2e8f0'}" stroke-dasharray="${v === state.settings.attendanceThreshold ? '4 3' : ''}" stroke-width="1"/>
        <text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="10" fill="#64748b">${v}%</text>
      `;
    }).join('');

    const bars = data.map((d, i) => {
      const gx = padL + i * groupW + groupW / 2;
      const bw = ui.institute === 'ALL' ? 28 : 44;
      let inner = '';
      if (d.kol !== null) {
        const bh = (d.kol / 100) * plotH;
        const bx = ui.institute === 'ALL' ? gx - bw - 4 : gx - bw / 2;
        const by = padT + plotH - bh;
        inner += `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="4" fill="#0e7490"/>`;
        inner += `<text x="${bx + bw / 2}" y="${by - 4}" text-anchor="middle" font-size="10" font-weight="700" fill="#0e7490">${d.kol}%</text>`;
      }
      if (d.shl !== null) {
        const bh = (d.shl / 100) * plotH;
        const bx = ui.institute === 'ALL' ? gx + 4 : gx - bw / 2;
        const by = padT + plotH - bh;
        inner += `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="4" fill="#6d28d9"/>`;
        inner += `<text x="${bx + bw / 2}" y="${by - 4}" text-anchor="middle" font-size="10" font-weight="700" fill="#6d28d9">${d.shl}%</text>`;
      }
      inner += `<text x="${gx}" y="${h - 10}" text-anchor="middle" font-size="11" font-weight="600" fill="#334155">${d.label}</text>`;
      return inner;
    }).join('');

    return `
      <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block" role="img" aria-label="Monthly attendance percentage">
        ${gridLines}
        ${bars}
      </svg>
      <div class="stacked-legend" style="margin-top:6px">
        ${ui.institute !== 'SHL' ? '<span><span class="legend-dot" style="background:#0e7490"></span>RLI Kolkata</span>' : ''}
        ${ui.institute !== 'KOL' ? '<span><span class="legend-dot" style="background:#6d28d9"></span>RLI Shillong</span>' : ''}
        <span><span class="legend-dot" style="background:#f59e0b"></span>Threshold (${state.settings.attendanceThreshold}%)</span>
      </div>
    `;
  }

  /* ---------------- View: Overview ---------------- */
  function renderOverview() {
    const stats = calcCohortStats(ui.institute);
    const kolStats = calcCohortStats('KOL');
    const shlStats = calcCohortStats('SHL');
    const recent = [...state.attendanceSessions]
      .filter((s) => ui.institute === 'ALL' || s.institute === ui.institute)
      .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
      .slice(0, 6);

    const welcomeCard = state.attendanceSessions.length === 0 && !state.isDemo
      ? `
        <div class="card" style="background:linear-gradient(135deg,#0f3d5e 0%,#0e7490 100%);color:#fff;margin-bottom:16px;border:0">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
            <div>
              <h2 style="margin:0 0 4px;font-size:18px">AFIH Coordinator Portal Ready — 10:00 AM to 6:00 PM</h2>
              <p style="margin:0;color:#e0f2fe;font-size:13px;max-width:720px">
                Attendance tracks <strong>Present (P) / Absent (A)</strong> only. All <strong>98 PPT topics (Round 1 &amp; Round 2)</strong> are pre-assigned from your Excel files — just click <strong>Presented / Not Presented</strong>.
              </p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              ${ui.institute !== 'SHL' ? '<button class="btn" style="background:#fff;color:#0e7490" data-action="quick-check" data-inst="KOL">Kolkata Attendance</button>' : ''}
              ${ui.institute !== 'KOL' ? '<button class="btn" style="background:#ede9fe;color:#5b21b6" data-action="quick-check" data-inst="SHL">Shillong Attendance</button>' : ''}
              <button class="btn" style="background:rgba(255,255,255,0.16);color:#fff;border-color:rgba(255,255,255,0.35)" data-action="load-demo">Load Demo Preview</button>
            </div>
          </div>
        </div>
      `
      : '';

    const instCompareCard = (code, st) => {
      const isKol = code === 'KOL';
      const badgeCls = isKol ? 'badge-kol' : 'badge-shl';
      const barCls = isKol ? 'bar-kol' : 'bar-shl';
      const btnCls = isKol ? 'btn-kol' : 'btn-shl';
      const outlineCls = isKol ? 'btn-kol-outline' : 'btn-shl-outline';
      return `
        <div class="card" style="margin:0;border-top:4px solid ${isKol ? 'var(--kol)' : 'var(--shl)'}">
          <div class="card-header">
            <div>
              <span class="badge ${badgeCls}" style="font-size:12px;padding:4px 10px">${esc(getInstName(code))} (${st.totalStudents})</span>
              <div class="card-subtitle" style="margin-top:6px">${st.janChecks} Jan Random Checks • ${st.twiceSessions} FN/AN Sessions</div>
            </div>
            <button class="btn btn-sm ${btnCls}" data-switch-inst="${code}">Open Separate →</button>
          </div>
          <div style="display:flex;flex-direction:column;gap:11px;margin-bottom:14px">
            <div>
              <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px">
                <span>Attendance Rate (P / A)</span>
                <strong class="tabular">${st.attPct !== null ? st.attPct + '%' : 'No data yet'}</strong>
              </div>
              <div class="progress"><div class="progress-bar ${barCls}" style="width:${st.attPct || 0}%"></div></div>
            </div>
            <div>
              <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px">
                <span>PPT Round 1 Presented</span>
                <strong class="tabular">${st.r1.presented}/${st.totalStudents} (${st.r1.pct}%)</strong>
              </div>
              <div class="progress"><div class="progress-bar bar-success" style="width:${st.r1.pct}%"></div></div>
            </div>
            <div>
              <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px">
                <span>PPT Round 2 Presented</span>
                <strong class="tabular">${st.r2.presented}/${st.totalStudents} (${st.r2.pct}%)</strong>
              </div>
              <div class="progress"><div class="progress-bar bar-primary" style="width:${st.r2.pct}%"></div></div>
            </div>
            <div>
              <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px">
                <span>Project Work Completed</span>
                <strong class="tabular">${st.projDone}/${st.totalStudents} (${st.projPct}%)</strong>
              </div>
              <div class="progress"><div class="progress-bar bar-warning" style="width:${st.projPct}%"></div></div>
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button class="btn btn-xs ${outlineCls}" data-action="quick-check" data-inst="${code}">Attendance</button>
            <button class="btn btn-xs ${outlineCls}" data-action="goto-inst-ppt" data-inst="${code}">PPT R1 &amp; R2</button>
            <button class="btn btn-xs ${outlineCls}" data-action="goto-inst-proj" data-inst="${code}">Project Work</button>
            <button class="btn btn-xs ${outlineCls}" data-action="goto-inst-roster" data-inst="${code}">Roster</button>
          </div>
        </div>
      `;
    };

    const attentionItems = [];
    stats.lowAttendance.slice(0, 6).forEach((item) => {
      attentionItems.push(`
        <div class="alert-item">
          <div>
            <button class="roll-link" data-open-roll="${esc(item.roll)}">${esc(item.roll)}</button>
            <span class="badge ${item.institute === 'KOL' ? 'badge-kol' : 'badge-shl'}" style="margin-left:6px">${esc(getInstName(item.institute, true))}</span>
          </div>
          <span class="badge badge-danger tabular">${item.pct}% (${item.P}P / ${item.A}A)</span>
        </div>
      `);
    });
    if (stats.uncheckedJan.length > 0) {
      attentionItems.push(`
        <div class="alert-item">
          <div><strong>${stats.uncheckedJan.length}</strong> students have <strong>0</strong> random checks in January yet</div>
          <button class="btn btn-xs btn-outline" data-action="goto-coverage">View Unchecked</button>
        </div>
      `);
    }
    if (stats.r1.notPresented > 0) {
      attentionItems.push(`
        <div class="alert-item">
          <div><strong>${stats.r1.notPresented}</strong> PPT Round 1 topics <strong>Not Presented</strong> yet</div>
          <button class="btn btn-xs btn-outline" data-action="goto-ppt-r1-pending">View R1</button>
        </div>
      `);
    }
    if (stats.r2.notPresented > 0) {
      attentionItems.push(`
        <div class="alert-item">
          <div><strong>${stats.r2.notPresented}</strong> PPT Round 2 topics <strong>Not Presented</strong> yet</div>
          <button class="btn btn-xs btn-outline" data-action="goto-ppt-r2-pending">View R2</button>
        </div>
      `);
    }

    const compareSection = ui.institute === 'ALL'
      ? `<div class="grid-2">${instCompareCard('KOL', kolStats)}${instCompareCard('SHL', shlStats)}</div>`
      : `<div style="margin-bottom:18px">${instCompareCard(ui.institute, ui.institute === 'KOL' ? kolStats : shlStats)}</div>`;

    return `
      ${renderSeparateSplitBar('Separate Institute Tasks')}
      ${welcomeCard}

      <div class="grid-kpi">
        <div class="kpi-card">
          <div class="kpi-label">Active Students</div>
          <div class="kpi-value">${stats.totalStudents}</div>
          <div class="kpi-meta">${ui.institute === 'ALL' ? '48 Kolkata + 50 Shillong' : getInstName(ui.institute) + ' Only'}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Overall Attendance</div>
          <div class="kpi-value">${stats.attPct !== null ? stats.attPct + '%' : '—'}</div>
          <div class="kpi-meta tabular">${stats.totalP} Present • ${stats.totalA} Absent</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">PPT R1 Presented</div>
          <div class="kpi-value">${stats.r1.presented}/${stats.totalStudents}</div>
          <div class="kpi-meta tabular">${stats.r1.pct}% presented • ${stats.r1.notPresented} pending</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">PPT R2 Presented</div>
          <div class="kpi-value">${stats.r2.presented}/${stats.totalStudents}</div>
          <div class="kpi-meta tabular">${stats.r2.pct}% presented • ${stats.r2.notPresented} pending</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Project Work</div>
          <div class="kpi-value">${stats.projDone}/${stats.totalStudents}</div>
          <div class="kpi-meta tabular">${stats.projPct}% completed</div>
        </div>
      </div>

      ${compareSection}

      <div class="grid-2">
        <div class="card" style="margin:0">
          <div class="card-header">
            <div>
              <h2 class="card-title">Monthly Attendance Trend</h2>
              <p class="card-subtitle">Class Hours: ${fmtTime12(state.settings.randomWindowStart)}–${fmtTime12(state.settings.randomWindowEnd)} • Present / Absent</p>
            </div>
            <button class="btn btn-sm btn-outline" data-action="goto-gis">View GIS Map</button>
          </div>
          ${renderMonthlySvgChart()}
        </div>

        <div class="card" style="margin:0">
          <div class="card-header">
            <div>
              <h2 class="card-title">Attention Needed</h2>
              <p class="card-subtitle">Low attendance (&lt;${state.settings.attendanceThreshold}%), unchecked &amp; not presented</p>
            </div>
          </div>
          ${attentionItems.length > 0
            ? `<div class="alert-list">${attentionItems.join('')}</div>`
            : `<div class="empty-state" style="padding:22px 12px"><p style="margin:0">Everything is on track!</p></div>`
          }
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Recent Attendance Checks</h2>
            <p class="card-subtitle">${ui.institute === 'ALL' ? 'Both institutes' : getInstName(ui.institute) + ' only'} • ${stats.janChecks} Random • ${stats.twiceSessions} FN/AN</p>
          </div>
          <button class="btn btn-sm btn-outline" data-action="goto-attendance">Open Attendance</button>
        </div>
        ${recent.length === 0
          ? `<div class="empty-state" style="padding:18px"><p style="margin:0">No attendance sessions recorded yet.</p></div>`
          : `
            <div class="table-wrap">
              <table>
                <thead><tr><th>Date &amp; Time</th><th>Institute</th><th>Session</th><th>Type</th><th>Present / Absent</th><th></th></tr></thead>
                <tbody>
                  ${recent.map((s) => {
                    const vals = Object.values(s.records || {});
                    const p = vals.filter((v) => v === 'P').length;
                    const a = vals.length - p;
                    return `
                      <tr>
                        <td class="tabular"><strong>${fmtDate(s.date)}</strong> • ${fmtTime12(s.time)}</td>
                        <td><span class="badge ${s.institute === 'KOL' ? 'badge-kol' : 'badge-shl'}">${esc(getInstName(s.institute, true))}</span></td>
                        <td>${esc(s.label)}${s.topic ? `<div class="field-hint">${esc(s.topic)}</div>` : ''}</td>
                        <td><span class="badge ${s.type === 'random' ? 'badge-warning' : 'badge-primary'}">${s.type === 'random' ? 'Random' : s.type}</span></td>
                        <td class="tabular"><span style="color:var(--success);font-weight:700">${p} P</span> / <span style="color:var(--danger);font-weight:700">${a} A</span></td>
                        <td style="text-align:right"><button class="btn btn-xs btn-outline" data-open-session="${esc(s.id)}">Open</button></td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          `
        }
      </div>
    `;
  }

  /* ---------------- Hourly Random Reminder Scheduler ---------------- */
  let reminderTimer = null;
  let nextReminderTarget = null; // Date object for next random hourly popup
  let lastFiredHourKey = ''; // 'YYYY-MM-DD-HH'

  function pickNextHourlyReminder(fromDate = new Date()) {
    const startH = parseInt((state.settings.randomWindowStart || '10:00').split(':')[0], 10);
    const endH = parseInt((state.settings.randomWindowEnd || '18:00').split(':')[0], 10);
    const d = new Date(fromDate);
    const curH = d.getHours();
    const curM = d.getMinutes();

    let targetH = curH;
    let targetM;

    if (curH < startH) {
      targetH = startH;
      targetM = 2 + Math.floor(Math.random() * 54);
    } else if (curH >= endH) {
      // Next day starting hour
      d.setDate(d.getDate() + 1);
      targetH = startH;
      targetM = 2 + Math.floor(Math.random() * 54);
    } else {
      const hourKey = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}-${pad2(curH)}`;
      if (lastFiredHourKey === hourKey || curM >= 55) {
        targetH = curH + 1;
        if (targetH >= endH) {
          d.setDate(d.getDate() + 1);
          targetH = startH;
        }
        targetM = 2 + Math.floor(Math.random() * 54);
      } else {
        const minM = Math.min(56, curM + 2);
        targetM = minM + Math.floor(Math.random() * Math.max(1, 58 - minM));
      }
    }

    const tgt = new Date(d);
    tgt.setHours(targetH, targetM, 0, 0);
    return tgt;
  }

  function fmtNextReminderLabel() {
    if (!state.settings.hourlyRandomReminder) return 'Reminders OFF';
    if (!nextReminderTarget) nextReminderTarget = pickNextHourlyReminder();
    const hhmm = `${pad2(nextReminderTarget.getHours())}:${pad2(nextReminderTarget.getMinutes())}`;
    const today = new Date();
    const isToday = nextReminderTarget.toDateString() === today.toDateString();
    return isToday ? `Next reminder: ${fmtTime12(hhmm)}` : `Next: Tomorrow ${fmtTime12(hhmm)}`;
  }

  let _audioCtx = null;

  function unlockAudioCtx() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!_audioCtx) _audioCtx = new Ctx();
      if (_audioCtx.state === 'suspended') _audioCtx.resume();
      return _audioCtx;
    } catch {
      return null;
    }
  }

  function playReminderSound() {
    try {
      const ctx = unlockAudioCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      // Clear, pleasant 2-round ascending chime (D5 → G5 → C6)
      const notes = [
        { f: 587.33, t: 0.00, d: 0.22 },
        { f: 783.99, t: 0.18, d: 0.22 },
        { f: 1046.5, t: 0.36, d: 0.38 },
        { f: 587.33, t: 0.85, d: 0.22 },
        { f: 783.99, t: 1.03, d: 0.22 },
        { f: 1046.5, t: 1.21, d: 0.45 }
      ];
      notes.forEach(({ f, t, d }) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now + t);
        gain.gain.setValueAtTime(0.001, now + t);
        gain.gain.linearRampToValueAtTime(0.28, now + t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + t + d);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + t);
        osc.stop(now + t + d + 0.03);
      });
    } catch {}
  }

  function showHourlyReminderPopup(isTest = false) {
    if (!ui.unlocked) return;
    playReminderSound();

    // Optional browser notification if tab is in background & permitted
    if (!isTest && 'Notification' in window && Notification.permission === 'granted' && document.hidden) {
      try {
        new Notification('AFIH Random Spot Check Reminder', {
          body: 'Time to run an hourly random check for RLI Kolkata & RLI Shillong!'
        });
      } catch {}
    }

    const nowLabel = fmtTime12(getCurrentTimeHHMM());
    openModal('⏰ Hourly Random Attendance Check Reminder', `
      <div style="text-align:center;padding:4px 0 8px">
        <div style="font-size:13px;color:var(--text-secondary);margin-bottom:14px">
          ${isTest ? '<span class="badge badge-warning" style="margin-bottom:6px">Test Preview</span><br/>' : ''}
          It is <strong>${nowLabel}</strong>. Time to conduct a <strong>random spot check</strong> for both institutes!
        </div>
        <div class="grid-2" style="margin-bottom:14px;gap:10px">
          <button type="button" class="btn btn-kol" style="padding:12px 14px;font-size:13px;flex-direction:column;gap:2px" data-action="reminder-start-check" data-inst="KOL">
            <strong>● RLI Kolkata (48)</strong>
            <span style="font-size:11px;opacity:0.9;font-weight:500">Start Random Check Now</span>
          </button>
          <button type="button" class="btn btn-shl" style="padding:12px 14px;font-size:13px;flex-direction:column;gap:2px" data-action="reminder-start-check" data-inst="SHL">
            <strong>● RLI Shillong (50)</strong>
            <span style="font-size:11px;opacity:0.9;font-weight:500">Start Random Check Now</span>
          </button>
        </div>
        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;padding-top:8px;border-top:1px solid var(--border)">
          <button type="button" class="btn btn-sm btn-outline" data-action="reminder-snooze">Snooze 10 Min</button>
          <button type="button" class="btn btn-sm btn-outline" data-action="close-modal">Dismiss</button>
        </div>
      </div>
    `);
  }

  function startReminderScheduler() {
    if (reminderTimer) clearInterval(reminderTimer);
    nextReminderTarget = pickNextHourlyReminder();
    reminderTimer = setInterval(() => {
      if (!state.settings.hourlyRandomReminder || !ui.unlocked) return;
      const now = new Date();
      if (!nextReminderTarget) nextReminderTarget = pickNextHourlyReminder(now);
      if (now >= nextReminderTarget) {
        const hourKey = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}-${pad2(now.getHours())}`;
        if (lastFiredHourKey !== hourKey || nextReminderTarget.datasetSnooze) {
          lastFiredHourKey = hourKey;
          nextReminderTarget = pickNextHourlyReminder(now);
          showHourlyReminderPopup(false);
          if (ui.view === 'attendance') {
            const lbl = document.getElementById('next-reminder-label');
            if (lbl) lbl.textContent = fmtNextReminderLabel();
          }
        }
      }
    }, 15000);
  }

  /* ---------------- View: Daily Attendance (P / A Only) ---------------- */
  function renderAttendance() {
    const phase = getPhaseForDate(ui.attDate);
    if (ui.institute === 'KOL' || ui.institute === 'SHL') ui.attInstitute = ui.institute;

    const phaseStrip = `
      <div class="phase-strip">
        ${Object.values(PHASE_MAP).map((p) => `
          <button class="phase-card ${phase.monthKey === p.monthKey ? 'active' : ''}" data-select-phase="${p.monthKey}">
            <div class="phase-top">
              <span class="phase-month">${p.monthLabel}<br/>(${p.shortLabel})</span>
              <span class="badge ${p.mode === 'random' ? 'badge-warning' : 'badge-primary'}">${p.title}</span>
            </div>
            <div class="phase-desc">${p.description}</div>
          </button>
        `).join('')}
      </div>
    `;

    const subtabs = `
      <div class="subtabs">
        <button class="subtab ${ui.attSubtab === 'mark' ? 'active' : ''}" data-att-subtab="mark">Mark P / A</button>
        <button class="subtab ${ui.attSubtab === 'summary' ? 'active' : ''}" data-att-subtab="summary">Daily Summary (FN &amp; AN)</button>
        <button class="subtab ${ui.attSubtab === 'coverage' ? 'active' : ''}" data-att-subtab="coverage">Jan Random Coverage</button>
        <button class="subtab ${ui.attSubtab === 'calendar' ? 'active' : ''}" data-att-subtab="calendar">Calendar History</button>
        <button class="subtab ${ui.attSubtab === 'matrix' ? 'active' : ''}" data-att-subtab="matrix">Attendance Matrix</button>
      </div>
    `;

    let body = '';
    if (ui.attSubtab === 'mark') body = renderAttendanceMark(phase);
    else if (ui.attSubtab === 'summary') body = renderAttendanceSummary();
    else if (ui.attSubtab === 'coverage') body = renderJanCoverage();
    else if (ui.attSubtab === 'calendar') body = renderAttendanceCalendar();
    else body = renderAttendanceMatrix();

    const reminderBar = `
      <div class="split-inst-bar no-print" style="background:var(--surface-subtle);border-style:dashed;margin-bottom:14px">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="badge ${state.settings.hourlyRandomReminder ? 'badge-success' : 'badge-neutral'}">
            ${state.settings.hourlyRandomReminder ? '⏰ Hourly Reminder ON' : '⏸ Hourly Reminder OFF'}
          </span>
          <span id="next-reminder-label" class="field-hint tabular" style="font-weight:600">${esc(fmtNextReminderLabel())}</span>
          <span class="field-hint">(random minute every hour, ${fmtTime12(state.settings.randomWindowStart)}–${fmtTime12(state.settings.randomWindowEnd)} for both institutes)</span>
        </div>
        <div class="split-inst-btns">
          <button class="btn btn-xs btn-outline" data-action="test-reminder">Test Pop-up</button>
          <button class="btn btn-xs ${state.settings.hourlyRandomReminder ? 'btn-outline' : 'btn-primary'}" data-action="toggle-reminder">
            ${state.settings.hourlyRandomReminder ? 'Turn Off' : 'Turn On'}
          </button>
        </div>
      </div>
    `;

    return renderSeparateSplitBar('Select Institute for Attendance') + phaseStrip + reminderBar + subtabs + body;
  }

  function renderAttendanceMark(phase) {
    const inst = ui.attInstitute;
    const date = ui.attDate;
    const isKol = inst === 'KOL';
    const daySessions = state.attendanceSessions
      .filter((s) => s.institute === inst && s.date === date)
      .sort((a, b) => a.time.localeCompare(b.time));

    const controls = `
      <div class="card" style="border-left:4px solid ${isKol ? 'var(--kol)' : 'var(--shl)'}">
        <div class="toolbar" style="margin-bottom:0">
          <div class="toolbar-group">
            <span class="badge ${isKol ? 'badge-kol' : 'badge-shl'}" style="font-size:12px;padding:5px 10px">${esc(getInstName(inst))}</span>
            <input id="att-date-input" class="input" type="date" value="${esc(date)}" min="2027-01-01" max="2027-03-31" />
            <span class="badge badge-neutral">10:00 AM – 6:00 PM</span>
            <span class="badge ${phase.mode === 'random' ? 'badge-warning' : 'badge-primary'}">${phase.title}</span>
          </div>
          <div class="toolbar-group">
            <button class="btn btn-outline btn-sm" data-action="open-twice-session" data-type="FN">FN (10 AM)</button>
            <button class="btn btn-outline btn-sm" data-action="open-twice-session" data-type="AN">AN (2:30 PM)</button>
            <button class="btn btn-sm ${isKol ? 'btn-kol' : 'btn-shl'}" data-action="new-random-check">+ Random Spot Check (${esc(getInstName(inst, true))})</button>
          </div>
        </div>
      </div>
    `;

    let activeSession = null;
    if (ui.attSessionId) activeSession = daySessions.find((s) => s.id === ui.attSessionId) || null;
    if (!activeSession && daySessions.length > 0) {
      activeSession = phase.mode === 'twice'
        ? (daySessions.find((s) => s.type === ui.attTwiceType) || daySessions[0])
        : daySessions[daySessions.length - 1];
      ui.attSessionId = activeSession.id;
    }

    const sessionPills = daySessions.length > 0 ? `
      <div class="session-tabs">
        ${daySessions.map((s) => {
          const vals = Object.values(s.records || {});
          const p = vals.filter((v) => v === 'P').length;
          const a = vals.length - p;
          return `
            <button class="session-pill ${activeSession && activeSession.id === s.id ? 'active' : ''}" data-select-session="${esc(s.id)}">
              <span class="pill-title">${esc(s.label)}</span>
              <span class="pill-meta">${fmtTime12(s.time)} • ${p}P / ${a}A</span>
            </button>
          `;
        }).join('')}
      </div>
    ` : '';

    if (!activeSession) {
      return controls + `
        <div class="card"><div class="empty-state">
          <h3>${phase.monthLabel} — Mandatory Twice-Daily Attendance (${esc(getInstName(inst))})</h3>
          <p>No session started yet for <strong>${fmtDate(date)}</strong>. Start mandatory <strong>FN (10:00 AM)</strong> or <strong>AN (2:30 PM)</strong> attendance${phase.mode === 'both' ? ', or run an additional <strong>Random Spot Check</strong>' : ''}.</p>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
            <button class="btn ${isKol ? 'btn-kol' : 'btn-shl'}" data-action="open-twice-session" data-type="FN">Start Morning (FN • 10:00 AM)</button>
            <button class="btn btn-outline" data-action="open-twice-session" data-type="AN">Start Afternoon (AN • 2:30 PM)</button>
            <button class="btn btn-outline" data-action="new-random-check">+ Extra Random Spot Check</button>
          </div>
        </div></div>
      `;
    }

    const sessionRolls = Object.keys(activeSession.records || {})
      .filter((r) => !ui.attSearch || r.toLowerCase().includes(ui.attSearch.toLowerCase()))
      .sort();
    const vals = Object.values(activeSession.records || {});
    const pCnt = vals.filter((v) => v === 'P').length;
    const aCnt = vals.length - pCnt;
    const allInstStudents = state.students.filter((s) => s.institute === inst);
    const missingRolls = allInstStudents.map((s) => s.roll).filter((r) => !(r in activeSession.records));

    return controls + `
      <div class="card">
        ${sessionPills}
        <div class="toolbar">
          <div>
            <h2 class="card-title" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <span>${esc(activeSession.label)}</span>
              <span class="badge ${activeSession.type === 'random' ? 'badge-warning' : 'badge-primary'}">${activeSession.type === 'random' ? 'Random Check' : activeSession.type}</span>
              <span class="badge badge-neutral tabular">${fmtDate(activeSession.date)} • ${fmtTime12(activeSession.time)}</span>
            </h2>
            <p class="card-subtitle">
              ${activeSession.topic ? `Topic: <strong>${esc(activeSession.topic)}</strong> • ` : ''}
              <span style="color:var(--success);font-weight:700">${pCnt} Present</span> •
              <span style="color:var(--danger);font-weight:700">${aCnt} Absent</span>
              (${vals.length} of ${allInstStudents.length})
            </p>
          </div>
          <div class="toolbar-group">
            <input id="att-search-input" class="input" type="search" placeholder="Filter roll no..." value="${esc(ui.attSearch)}" style="width:140px" />
            <button class="btn btn-sm btn-success" data-action="mark-all-P" data-session="${esc(activeSession.id)}">All Present</button>
            ${activeSession.type === 'random' ? `<button class="btn btn-sm btn-outline" data-action="reroll-session" data-session="${esc(activeSession.id)}">Re-roll</button>` : ''}
            ${activeSession.type === 'AN' ? `<button class="btn btn-sm btn-outline" data-action="copy-fn-to-an" data-session="${esc(activeSession.id)}">Copy from FN</button>` : ''}
            <button class="btn btn-sm btn-outline" data-action="edit-session-meta" data-session="${esc(activeSession.id)}">Edit</button>
            <button class="btn btn-sm btn-outline" style="color:var(--danger);border-color:var(--danger-border)" data-action="delete-session" data-session="${esc(activeSession.id)}">Delete</button>
          </div>
        </div>

        <div class="rollcall-grid">
          ${sessionRolls.map((roll) => {
            const st = activeSession.records[roll] === 'P' ? 'P' : 'A';
            const overall = calcAttendanceForStudent(roll, 'ALL');
            return `
              <div class="rollcall-card status-${st}">
                <div class="rc-info">
                  <button class="roll-link rc-roll" data-open-roll="${esc(roll)}">${esc(roll)}</button>
                  <div class="rc-sub tabular">Overall: ${overall.pct !== null ? overall.pct + '%' : '—'} (${overall.checked} chks)</div>
                </div>
                <div class="pal-group">
                  <button class="pal-btn pal-btn-pa ${st === 'P' ? 'active-P' : ''}" data-mark-roll="${esc(roll)}" data-mark-val="P" data-session="${esc(activeSession.id)}" title="Present">P</button>
                  <button class="pal-btn pal-btn-pa ${st === 'A' ? 'active-A' : ''}" data-mark-roll="${esc(roll)}" data-mark-val="A" data-session="${esc(activeSession.id)}" title="Absent">A</button>
                  ${activeSession.type === 'random' ? `<button class="pal-btn" style="width:22px;color:var(--text-muted);border-color:transparent" data-remove-from-session="${esc(roll)}" data-session="${esc(activeSession.id)}" title="Remove">&times;</button>` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>

        ${missingRolls.length > 0 && activeSession.type === 'random' ? `
          <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <span class="field-hint"><strong>Add roll no.:</strong></span>
            <select id="add-roll-select" class="select" style="padding:4px 8px;font-size:12px">
              <option value="">Select...</option>
              ${missingRolls.map((r) => `<option value="${esc(r)}">${esc(r)}</option>`).join('')}
            </select>
            <button class="btn btn-xs btn-outline" data-action="add-roll-to-session" data-session="${esc(activeSession.id)}">Add</button>
            <span class="field-hint" style="margin-left:auto">${missingRolls.length} not in this random draw (not penalized).</span>
          </div>
        ` : ''}
      </div>
    `;
  }

  function renderJanCoverage() {
    const instList = ui.institute === 'ALL' ? ['KOL', 'SHL'] : [ui.institute];
    return instList.map((inst) => {
      const isKol = inst === 'KOL';
      const students = state.students.filter((s) => s.institute === inst);
      const janSessions = state.attendanceSessions.filter((s) => s.institute === inst && s.date.startsWith('2027-01') && s.type === 'random');
      const rows = students.map((s) => ({ roll: s.roll, ...calcAttendanceForStudent(s.roll, '2027-01', 'random') }));
      const checkedCount = rows.filter((r) => r.checked > 0).length;
      const unchecked = rows.filter((r) => r.checked === 0);
      const avgChecks = rows.length ? (rows.reduce((a, b) => a + b.checked, 0) / rows.length).toFixed(1) : '0';

      return `
        <div class="card" style="border-top:4px solid ${isKol ? 'var(--kol)' : 'var(--shl)'}">
          <div class="card-header">
            <div>
              <h2 class="card-title"><span class="badge ${isKol ? 'badge-kol' : 'badge-shl'}">${esc(getInstName(inst))}</span> Jan 2027 Random Coverage</h2>
              <p class="card-subtitle tabular">${janSessions.length} checks • <strong>${checkedCount}/${students.length}</strong> checked • Avg <strong>${avgChecks}×</strong>/student</p>
            </div>
            <button class="btn btn-sm ${isKol ? 'btn-kol' : 'btn-shl'}" data-action="quick-check" data-inst="${inst}">+ Random Check (${esc(getInstName(inst, true))})</button>
          </div>
          <div class="progress" style="margin-bottom:14px"><div class="progress-bar ${isKol ? 'bar-kol' : 'bar-shl'}" style="width:${students.length ? Math.round((checkedCount / students.length) * 100) : 0}%"></div></div>
          <div class="roll-chips">
            ${rows.map((r) => `<button class="roll-chip ${r.checked === 0 ? 'unchecked' : ''}" data-open-roll="${esc(r.roll)}">${esc(r.roll)}: ${r.checked}×</button>`).join('')}
          </div>
          ${unchecked.length ? `<div class="field-hint" style="margin-top:10px;color:var(--warning);font-weight:600">${unchecked.length} unchecked roll number(s) highlighted in amber.</div>` : ''}
        </div>
      `;
    }).join('');
  }

  function renderAttendanceCalendar() {
    const ym = ui.attCalMonth || '2027-01';
    const [year, month] = ym.split('-').map(Number);
    const firstDow = new Date(year, month - 1, 1).getDay();
    const daysInMonth = new Date(year, month, 0).getDate();
    const phase = PHASE_MAP[ym] || PHASE_MAP['2027-01'];

    const cells = [];
    for (let i = 0; i < firstDow; i++) cells.push('<div class="cal-cell empty"></div>');
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${pad2(month)}-${pad2(d)}`;
      const isSun = new Date(year, month - 1, d).getDay() === 0;
      const kolSess = state.attendanceSessions.filter((s) => s.date === iso && s.institute === 'KOL');
      const shlSess = state.attendanceSessions.filter((s) => s.date === iso && s.institute === 'SHL');
      const tagText = (arr, code) => {
        if (!arr.length) return '';
        const fn = arr.some((s) => s.type === 'FN') ? 'FN ' : '';
        const an = arr.some((s) => s.type === 'AN') ? 'AN ' : '';
        const rnd = arr.filter((s) => s.type === 'random').length;
        return `${code}: ${fn}${an}${rnd ? `+${rnd}R` : ''}`.trim();
      };
      cells.push(`
        <button class="cal-cell ${iso === ui.attDate ? 'selected' : ''} ${isSun ? 'sunday' : ''}" data-cal-date="${iso}">
          <span class="cal-day-num">${d}</span>
          <div class="cal-badges">
            ${(ui.institute !== 'SHL' && kolSess.length) ? `<span class="cal-tag cal-tag-kol">${tagText(kolSess, 'KOL')}</span>` : ''}
            ${(ui.institute !== 'KOL' && shlSess.length) ? `<span class="cal-tag cal-tag-shl">${tagText(shlSess, 'SHL')}</span>` : ''}
          </div>
        </button>
      `);
    }

    return `
      <div class="card">
        <div class="card-header">
          <div><h2 class="card-title">${phase.monthLabel} Calendar</h2><p class="card-subtitle">${phase.title} • Click any date to record or edit</p></div>
          <div class="toolbar-group">
            ${Object.values(PHASE_MAP).map((p) => `<button class="btn btn-sm ${ym === p.monthKey ? 'btn-primary' : 'btn-outline'}" data-cal-month="${p.monthKey}">${p.monthLabel.split(' ')[0]}</button>`).join('')}
          </div>
        </div>
        <div class="calendar-grid">
          ${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => `<div class="cal-head">${day}</div>`).join('')}
          ${cells.join('')}
        </div>
      </div>
    `;
  }

  function renderAttendanceMatrix() {
    const inst = ui.institute === 'ALL' ? ui.attInstitute : ui.institute;
    const students = state.students.filter((s) => s.institute === inst);
    const sessions = state.attendanceSessions
      .filter((s) => s.institute === inst && (ui.attMatrixMonth === 'ALL' || s.date.startsWith(ui.attMatrixMonth)))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

    return `
      <div class="card">
        <div class="card-header">
          <div><h2 class="card-title">Attendance Matrix — ${esc(getInstName(inst))}</h2><p class="card-subtitle">P = Present, A = Absent, · = Not in random draw</p></div>
          <div class="toolbar-group">
            ${ui.institute === 'ALL' ? `<select id="matrix-inst-select" class="select"><option value="KOL" ${inst === 'KOL' ? 'selected' : ''}>RLI Kolkata</option><option value="SHL" ${inst === 'SHL' ? 'selected' : ''}>RLI Shillong</option></select>` : ''}
            <select id="matrix-month-select" class="select">
              <option value="ALL" ${ui.attMatrixMonth === 'ALL' ? 'selected' : ''}>All 3 Months</option>
              <option value="2027-01" ${ui.attMatrixMonth === '2027-01' ? 'selected' : ''}>Jan 2027</option>
              <option value="2027-02" ${ui.attMatrixMonth === '2027-02' ? 'selected' : ''}>Feb 2027</option>
              <option value="2027-03" ${ui.attMatrixMonth === '2027-03' ? 'selected' : ''}>Mar 2027</option>
            </select>
            <button class="btn btn-sm btn-outline" data-action="export-matrix-csv">Export CSV</button>
          </div>
        </div>
        ${sessions.length === 0 ? `<div class="empty-state"><p style="margin:0">No attendance sessions recorded for this filter yet.</p></div>` : `
          <div class="table-wrap" style="max-height:560px">
            <table>
              <thead>
                <tr>
                  <th class="sticky-col">Roll No</th><th>%</th><th>P / A</th>
                  ${sessions.map((s) => `<th class="matrix-cell" title="${esc(s.label)} • ${fmtDate(s.date)} ${fmtTime12(s.time)}"><div>${fmtDateShort(s.date).split(' ')[0]}</div><div style="font-size:9px;color:var(--text-muted)">${s.type === 'random' ? s.time : s.type}</div></th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${students.map((stu) => {
                  const att = calcAttendanceForStudent(stu.roll, ui.attMatrixMonth);
                  return `<tr>
                    <td class="sticky-col"><button class="roll-link" data-open-roll="${esc(stu.roll)}">${esc(stu.roll)}</button></td>
                    <td class="tabular"><strong>${att.pct !== null ? att.pct + '%' : '—'}</strong></td>
                    <td class="tabular" style="white-space:nowrap;font-size:11px">${att.P} / ${att.A}</td>
                    ${sessions.map((s) => { const raw = s.records && s.records[stu.roll]; const v = raw ? (raw === 'P' ? 'P' : 'A') : ''; return `<td class="matrix-cell mc-${v || 'U'}">${v || '·'}</td>`; }).join('')}
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;
  }

  /* ---------------- Daily FN & AN Summary Engine ---------------- */
  function getDayNameShort(iso) {
    if (!iso) return '';
    const [y, m, d] = iso.split('-').map(Number);
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return days[new Date(y, m - 1, d).getDay()] || '';
  }

  function getNormalizedSumRange() {
    let from = ui.attSumFrom || '2027-01-01';
    let to = ui.attSumTo || '2027-03-31';
    if (from > to) { const tmp = from; from = to; to = tmp; }
    return { from, to };
  }

  function getSumPeriodLabel() {
    if (ui.attSumMonth === 'ALL') return 'All Months (Jan–Mar 2027)';
    if (PHASE_MAP[ui.attSumMonth]) return PHASE_MAP[ui.attSumMonth].monthLabel;
    const { from, to } = getNormalizedSumRange();
    return from === to ? fmtDate(from) : `${fmtDate(from)} to ${fmtDate(to)}`;
  }

  function sessionMatchesSumFilter(sess) {
    if (ui.attSumMonth === 'ALL') return true;
    if (ui.attSumMonth === 'CUSTOM') {
      const { from, to } = getNormalizedSumRange();
      return sess.date >= from && sess.date <= to;
    }
    return sess.date.startsWith(ui.attSumMonth);
  }

  function calcPct(p, total) {
    return total > 0 ? Math.round((p / total) * 1000) / 10 : null;
  }

  function fmtPct(pct) {
    return pct !== null && pct !== undefined ? `${Number(pct).toFixed(1)}%` : '—';
  }

  function buildFnAnInstituteSummary(inst) {
    const students = state.students.filter((s) => s.institute === inst).sort((a, b) => a.roll.localeCompare(b.roll));
    const rollSet = new Set(students.map((s) => s.roll));
    const threshold = Number(state.settings.attendanceThreshold) || 75;

    const allInPeriod = state.attendanceSessions.filter((s) => s.institute === inst && sessionMatchesSumFilter(s));
    const randomChecksCount = allInPeriod.filter((s) => s.type === 'random').length;
    const fnAnSessions = allInPeriod
      .filter((s) => s.type === 'FN' || s.type === 'AN')
      .sort((a, b) => (a.date + a.time + a.type).localeCompare(b.date + b.time + b.type));

    // Group sessions by date
    const byDate = {};
    fnAnSessions.forEach((sess) => {
      if (!byDate[sess.date]) byDate[sess.date] = { FN: [], AN: [] };
      byDate[sess.date][sess.type].push(sess);
    });

    const dates = Object.keys(byDate).sort();

    // Per-student accumulator
    const stuMap = {};
    students.forEach((s) => {
      stuMap[s.roll] = {
        roll: s.roll,
        institute: inst,
        fnP: 0, fnA: 0,
        anP: 0, anA: 0,
        absentByDate: {} // date -> Set('FN','AN')
      };
    });

    let fnSessions = 0, fnP = 0, fnA = 0;
    let anSessions = 0, anP = 0, anA = 0;
    let bothSessionsDays = 0;

    const buildSlot = (slotSessions, slotType, dateStr) => {
      if (!slotSessions || slotSessions.length === 0) return null;
      // Aggregate if more than one session of same type exists on the same date; latest status per roll wins
      const rec = {};
      const times = [];
      const topics = [];
      slotSessions.forEach((s) => {
        if (s.time) times.push(s.time);
        if (s.topic && !topics.includes(s.topic)) topics.push(s.topic);
        Object.entries(s.records || {}).forEach(([r, v]) => {
          if (rollSet.has(r)) rec[r] = v === 'P' ? 'P' : 'A';
        });
      });

      const absentees = [];
      let p = 0, a = 0;
      Object.entries(rec).sort(([r1], [r2]) => r1.localeCompare(r2)).forEach(([roll, st]) => {
        const acc = stuMap[roll];
        if (st === 'P') {
          p++;
          if (slotType === 'FN') acc.fnP++; else acc.anP++;
        } else {
          a++;
          absentees.push(roll);
          if (slotType === 'FN') acc.fnA++; else acc.anA++;
          if (!acc.absentByDate[dateStr]) acc.absentByDate[dateStr] = new Set();
          acc.absentByDate[dateStr].add(slotType);
        }
      });

      if (slotType === 'FN') { fnSessions += slotSessions.length; fnP += p; fnA += a; }
      else { anSessions += slotSessions.length; anP += p; anA += a; }

      const total = p + a;
      const pct = calcPct(p, total);
      let status = 'Conducted';
      if (total > 0 && a === 0) status = 'Full (100%)';
      else if (pct !== null && pct < 60) status = 'Critical';
      else if (pct !== null && pct < threshold) status = 'Low';

      return {
        exists: true,
        time: times[0] || (slotType === 'FN' ? '10:00' : '14:30'),
        topic: topics.join('; '),
        P: p,
        A: a,
        total,
        pct,
        absentees,
        status
      };
    };

    const dailyRows = dates.map((date) => {
      const fn = buildSlot(byDate[date].FN, 'FN', date);
      const an = buildSlot(byDate[date].AN, 'AN', date);
      if (fn && an) bothSessionsDays++;

      const fnAbsSet = new Set(fn ? fn.absentees : []);
      const anAbsSet = new Set(an ? an.absentees : []);
      const bothAbsent = [...fnAbsSet].filter((r) => anAbsSet.has(r)).sort();
      const onlyFnAbsent = [...fnAbsSet].filter((r) => !anAbsSet.has(r)).sort();
      const onlyAnAbsent = [...anAbsSet].filter((r) => !fnAbsSet.has(r)).sort();
      const uniqueAbsentees = [...new Set([...fnAbsSet, ...anAbsSet])].sort();

      const dayP = (fn ? fn.P : 0) + (an ? an.P : 0);
      const dayA = (fn ? fn.A : 0) + (an ? an.A : 0);
      const dayTotal = dayP + dayA;
      const dayPct = calcPct(dayP, dayTotal);

      let dailyStatus = 'Complete';
      if (fn && an) {
        dailyStatus = dayA === 0 && dayTotal > 0 ? 'Full (100%)' : 'Both FN & AN';
      } else if (fn && !an) {
        dailyStatus = 'FN Only';
      } else if (!fn && an) {
        dailyStatus = 'AN Only';
      }

      return {
        date,
        dayName: getDayNameShort(date),
        fn,
        an,
        dayP,
        dayA,
        dayTotal,
        dayPct,
        bothAbsent,
        onlyFnAbsent,
        onlyAnAbsent,
        uniqueAbsentees,
        dailyStatus
      };
    });

    const studentRows = students.map((s) => {
      const acc = stuMap[s.roll];
      const fnTotal = acc.fnP + acc.fnA;
      const anTotal = acc.anP + acc.anA;
      const totalP = acc.fnP + acc.anP;
      const totalA = acc.fnA + acc.anA;
      const total = totalP + totalA;
      const fnPct = calcPct(acc.fnP, fnTotal);
      const anPct = calcPct(acc.anP, anTotal);
      const pct = calcPct(totalP, total);

      let status = 'No Data';
      let statusKey = 'neutral';
      if (total > 0) {
        if (totalA === 0) { status = 'Perfect'; statusKey = 'perfect'; }
        else if (pct >= threshold) { status = 'Good'; statusKey = 'good'; }
        else if (pct >= 60) { status = 'Low'; statusKey = 'low'; }
        else { status = 'Critical'; statusKey = 'critical'; }
      }

      const absentDetails = Object.keys(acc.absentByDate).sort().map((d) => ({
        date: d,
        sessions: ['FN', 'AN'].filter((t) => acc.absentByDate[d].has(t))
      }));
      const absentText = absentDetails.length
        ? absentDetails.map((item) => `${fmtDateShort(item.date)} (${item.sessions.join(', ')})`).join(', ')
        : '—';

      return {
        roll: s.roll,
        institute: inst,
        fnP: acc.fnP, fnA: acc.fnA, fnTotal, fnPct,
        anP: acc.anP, anA: acc.anA, anTotal, anPct,
        totalP, totalA, total, pct,
        status, statusKey,
        absentDetails,
        absentText,
        isAbsentee: totalA > 0,
        isBelowThreshold: pct !== null && pct < threshold
      };
    });

    const absenteeRows = studentRows
      .filter((r) => r.isAbsentee)
      .sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0) || b.totalA - a.totalA || a.roll.localeCompare(b.roll));

    const overallP = fnP + anP;
    const overallA = fnA + anA;
    const overallTotal = overallP + overallA;
    const validDayPcts = dailyRows.filter((d) => d.dayPct !== null).map((d) => d.dayPct);
    const avgDailyPct = validDayPcts.length
      ? Math.round((validDayPcts.reduce((a, b) => a + b, 0) / validDayPcts.length) * 10) / 10
      : null;

    return {
      inst,
      name: getInstName(inst),
      shortName: getInstName(inst, true),
      totalStudents: students.length,
      threshold,
      dates,
      dailyRows,
      studentRows,
      absenteeRows,
      totals: {
        totalDays: dates.length,
        bothSessionsDays,
        fnSessions, fnP, fnA, fnTotal: fnP + fnA, fnPct: calcPct(fnP, fnP + fnA),
        anSessions, anP, anA, anTotal: anP + anA, anPct: calcPct(anP, anP + anA),
        overallSessions: fnSessions + anSessions,
        overallP, overallA, overallTotal,
        overallPct: calcPct(overallP, overallTotal),
        avgDailyPct,
        randomChecksCount,
        belowThresholdCount: studentRows.filter((r) => r.isBelowThreshold).length,
        criticalCount: studentRows.filter((r) => r.statusKey === 'critical').length,
        perfectCount: studentRows.filter((r) => r.statusKey === 'perfect').length,
        studentsWithAbsenceCount: absenteeRows.length
      }
    };
  }

  function calcCombinedFnAnTotals(summaries) {
    const sum = (fn) => summaries.reduce((acc, s) => acc + fn(s.totals), 0);
    const totalStudents = summaries.reduce((acc, s) => acc + s.totalStudents, 0);
    const fnP = sum((t) => t.fnP), fnA = sum((t) => t.fnA);
    const anP = sum((t) => t.anP), anA = sum((t) => t.anA);
    const overallP = fnP + anP, overallA = fnA + anA;
    const uniqueDates = new Set();
    summaries.forEach((s) => s.dates.forEach((d) => uniqueDates.add(d)));
    return {
      totalStudents,
      totalDays: uniqueDates.size,
      fnSessions: sum((t) => t.fnSessions),
      fnP, fnA, fnTotal: fnP + fnA, fnPct: calcPct(fnP, fnP + fnA),
      anSessions: sum((t) => t.anSessions),
      anP, anA, anTotal: anP + anA, anPct: calcPct(anP, anP + anA),
      overallSessions: sum((t) => t.overallSessions),
      overallP, overallA, overallTotal: overallP + overallA,
      overallPct: calcPct(overallP, overallP + overallA),
      randomChecksCount: sum((t) => t.randomChecksCount),
      belowThresholdCount: sum((t) => t.belowThresholdCount),
      criticalCount: sum((t) => t.criticalCount),
      perfectCount: sum((t) => t.perfectCount),
      studentsWithAbsenceCount: sum((t) => t.studentsWithAbsenceCount)
    };
  }

  function statusBadgeHtml(status, statusKey) {
    const cls = statusKey === 'perfect' ? 'badge-success'
      : statusKey === 'good' ? 'badge-primary'
      : statusKey === 'low' ? 'badge-warning'
      : statusKey === 'critical' ? 'badge-danger'
      : 'badge-neutral';
    return `<span class="badge ${cls}">${esc(status)}</span>`;
  }

  function dailyStatusBadgeHtml(status) {
    const cls = status === 'Full (100%)' ? 'badge-success'
      : status === 'Both FN & AN' ? 'badge-primary'
      : 'badge-warning';
    return `<span class="badge ${cls}">${esc(status)}</span>`;
  }

  function pctColorClass(pct, threshold) {
    if (pct === null) return '';
    if (pct < 60) return 'sum-pct-crit';
    if (pct < threshold) return 'sum-pct-low';
    return 'sum-pct-good';
  }

  function renderAttendanceSummary() {
    const instCodes = ui.institute === 'ALL' ? ['KOL', 'SHL'] : [ui.institute];
    const summaries = instCodes.map((code) => buildFnAnInstituteSummary(code));
    const combined = calcCombinedFnAnTotals(summaries);
    const periodLabel = getSumPeriodLabel();
    const threshold = Number(state.settings.attendanceThreshold) || 75;
    const { from, to } = getNormalizedSumRange();

    const filterBar = `
      <div class="card no-print" style="margin-bottom:16px">
        <div class="toolbar" style="margin-bottom:0">
          <div class="toolbar-group">
            <label for="att-sum-month" class="field-hint" style="font-weight:700;color:var(--text-secondary)">Period:</label>
            <select id="att-sum-month" class="select">
              <option value="ALL" ${ui.attSumMonth === 'ALL' ? 'selected' : ''}>All Months (Jan–Mar 2027)</option>
              <option value="2027-01" ${ui.attSumMonth === '2027-01' ? 'selected' : ''}>January 2027</option>
              <option value="2027-02" ${ui.attSumMonth === '2027-02' ? 'selected' : ''}>February 2027</option>
              <option value="2027-03" ${ui.attSumMonth === '2027-03' ? 'selected' : ''}>March 2027</option>
              <option value="CUSTOM" ${ui.attSumMonth === 'CUSTOM' ? 'selected' : ''}>Custom Date Range</option>
            </select>
            ${ui.attSumMonth === 'CUSTOM' ? `
              <input id="att-sum-from" class="input" type="date" value="${esc(from)}" min="2027-01-01" max="2027-03-31" aria-label="From date" />
              <span class="field-hint">to</span>
              <input id="att-sum-to" class="input" type="date" value="${esc(to)}" min="2027-01-01" max="2027-03-31" aria-label="To date" />
            ` : ''}
            <select id="att-sum-student-filter" class="select" aria-label="Filter student table">
              <option value="ALL" ${ui.attSumStudentFilter === 'ALL' ? 'selected' : ''}>Student Table: All</option>
              <option value="ABSENT" ${ui.attSumStudentFilter === 'ABSENT' ? 'selected' : ''}>Absentees Only</option>
              <option value="LOW" ${ui.attSumStudentFilter === 'LOW' ? 'selected' : ''}>Below ${threshold}% Only</option>
            </select>
          </div>
          <div class="toolbar-group">
            <button class="btn btn-sm btn-outline" data-action="export-fnan-summary-csv">Export CSV ↓</button>
            <button class="btn btn-sm btn-outline" data-action="print-page">Print ⎙</button>
            <button class="btn btn-sm btn-primary" data-action="download-att-pdf">Download PDF Report ↓</button>
          </div>
        </div>
      </div>
    `;

    // Executive KPI Strip
    const kpiStrip = `
      <div class="sum-kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Overall FN + AN %</div>
          <div class="kpi-value tabular ${pctColorClass(combined.overallPct, threshold)}">${combined.overallPct !== null ? combined.overallPct + '%' : '—'}</div>
          <div class="kpi-meta tabular">${combined.overallP}P / ${combined.overallA}A (${combined.overallTotal} marks)</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Morning (FN) %</div>
          <div class="kpi-value tabular ${pctColorClass(combined.fnPct, threshold)}">${combined.fnPct !== null ? combined.fnPct + '%' : '—'}</div>
          <div class="kpi-meta tabular">${combined.fnSessions} sess • ${combined.fnP}P / ${combined.fnA}A</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Afternoon (AN) %</div>
          <div class="kpi-value tabular ${pctColorClass(combined.anPct, threshold)}">${combined.anPct !== null ? combined.anPct + '%' : '—'}</div>
          <div class="kpi-meta tabular">${combined.anSessions} sess • ${combined.anP}P / ${combined.anA}A</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Reporting Days</div>
          <div class="kpi-value tabular">${combined.totalDays}</div>
          <div class="kpi-meta tabular">${combined.overallSessions} total FN/AN sessions</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Absentees / Low</div>
          <div class="kpi-value tabular ${combined.belowThresholdCount > 0 ? 'sum-pct-crit' : ''}">${combined.studentsWithAbsenceCount} <span style="font-size:14px;font-weight:600;color:var(--text-muted)">/ ${combined.belowThresholdCount} &lt;${threshold}%</span></div>
          <div class="kpi-meta tabular">${combined.perfectCount} perfect (100%)</div>
        </div>
      </div>
    `;

    // Institute-wise comparison table when viewing Both Institutes
    const compareCard = summaries.length > 1 ? `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Institute-wise FN &amp; AN Summary Comparison</h2>
            <p class="card-subtitle">Period: <strong>${esc(periodLabel)}</strong> • Attendance Threshold: <strong>${threshold}%</strong></p>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Institute</th>
                <th>Students</th>
                <th>Days</th>
                <th>FN Sess</th>
                <th>FN P / A</th>
                <th>FN %</th>
                <th>AN Sess</th>
                <th>AN P / A</th>
                <th>AN %</th>
                <th>Overall P / A</th>
                <th>Overall %</th>
                <th>Absentees</th>
                <th>&lt;${threshold}%</th>
              </tr>
            </thead>
            <tbody>
              ${summaries.map((sm) => {
                const t = sm.totals;
                const isKol = sm.inst === 'KOL';
                return `<tr>
                  <td><span class="badge ${isKol ? 'badge-kol' : 'badge-shl'}">${esc(sm.name)}</span></td>
                  <td class="tabular">${sm.totalStudents}</td>
                  <td class="tabular">${t.totalDays}</td>
                  <td class="tabular">${t.fnSessions}</td>
                  <td class="tabular">${t.fnP} / ${t.fnA}</td>
                  <td class="tabular ${pctColorClass(t.fnPct, threshold)}"><strong>${t.fnPct !== null ? t.fnPct + '%' : '—'}</strong></td>
                  <td class="tabular">${t.anSessions}</td>
                  <td class="tabular">${t.anP} / ${t.anA}</td>
                  <td class="tabular ${pctColorClass(t.anPct, threshold)}"><strong>${t.anPct !== null ? t.anPct + '%' : '—'}</strong></td>
                  <td class="tabular">${t.overallP} / ${t.overallA}</td>
                  <td class="tabular ${pctColorClass(t.overallPct, threshold)}"><strong>${t.overallPct !== null ? t.overallPct + '%' : '—'}</strong></td>
                  <td class="tabular">${t.studentsWithAbsenceCount}</td>
                  <td class="tabular ${t.belowThresholdCount > 0 ? 'sum-pct-crit' : ''}"><strong>${t.belowThresholdCount}</strong></td>
                </tr>`;
              }).join('')}
              <tr class="sum-total-row">
                <td><strong>Combined Total</strong></td>
                <td class="tabular"><strong>${combined.totalStudents}</strong></td>
                <td class="tabular"><strong>${combined.totalDays}</strong></td>
                <td class="tabular"><strong>${combined.fnSessions}</strong></td>
                <td class="tabular"><strong>${combined.fnP} / ${combined.fnA}</strong></td>
                <td class="tabular ${pctColorClass(combined.fnPct, threshold)}"><strong>${combined.fnPct !== null ? combined.fnPct + '%' : '—'}</strong></td>
                <td class="tabular"><strong>${combined.anSessions}</strong></td>
                <td class="tabular"><strong>${combined.anP} / ${combined.anA}</strong></td>
                <td class="tabular ${pctColorClass(combined.anPct, threshold)}"><strong>${combined.anPct !== null ? combined.anPct + '%' : '—'}</strong></td>
                <td class="tabular"><strong>${combined.overallP} / ${combined.overallA}</strong></td>
                <td class="tabular ${pctColorClass(combined.overallPct, threshold)}"><strong>${combined.overallPct !== null ? combined.overallPct + '%' : '—'}</strong></td>
                <td class="tabular"><strong>${combined.studentsWithAbsenceCount}</strong></td>
                <td class="tabular"><strong>${combined.belowThresholdCount}</strong></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    ` : '';

    const instSections = summaries.map((sm) => {
      const isKol = sm.inst === 'KOL';
      const t = sm.totals;
      const accentVar = isKol ? 'var(--kol)' : 'var(--shl)';
      const badgeCls = isKol ? 'badge-kol' : 'badge-shl';
      const barCls = isKol ? 'bar-kol' : 'bar-shl';

      const visibleStudents = ui.attSumStudentFilter === 'ABSENT'
        ? sm.studentRows.filter((r) => r.isAbsentee)
        : ui.attSumStudentFilter === 'LOW'
          ? sm.studentRows.filter((r) => r.isBelowThreshold)
          : sm.studentRows;

      const renderAbsRollList = (rolls) => {
        if (!rolls || rolls.length === 0) return '<span class="field-hint">None</span>';
        return rolls.map((r) => `<button class="sum-abs-pill" data-open-roll="${esc(r)}">${esc(r)}</button>`).join('');
      };

      const dailySection = sm.dailyRows.length === 0
        ? `<div class="empty-state" style="padding:26px 16px"><p style="margin:0">No FN or AN attendance sessions recorded for <strong>${esc(sm.name)}</strong> in <strong>${esc(periodLabel)}</strong>.</p></div>`
        : `
          <div class="table-wrap" style="margin-bottom:18px">
            <table>
              <thead>
                <tr>
                  <th>Date &amp; Day</th>
                  <th>FN Session</th>
                  <th>FN %</th>
                  <th>AN Session</th>
                  <th>AN %</th>
                  <th>Daily P / A</th>
                  <th>Daily %</th>
                  <th>Daily Status</th>
                  <th>FN Absentees</th>
                  <th>AN Absentees</th>
                </tr>
              </thead>
              <tbody>
                ${sm.dailyRows.map((d) => `
                  <tr>
                    <td style="white-space:nowrap"><strong>${fmtDate(d.date)}</strong><div class="field-hint">${esc(d.dayName)}</div></td>
                    <td class="tabular" style="white-space:nowrap">${d.fn ? `<strong>${d.fn.P}P / ${d.fn.A}A</strong><div class="field-hint">${fmtTime12(d.fn.time)}</div>` : '<span class="field-hint">Not recorded</span>'}</td>
                    <td class="tabular ${d.fn ? pctColorClass(d.fn.pct, threshold) : ''}"><strong>${d.fn && d.fn.pct !== null ? d.fn.pct + '%' : '—'}</strong></td>
                    <td class="tabular" style="white-space:nowrap">${d.an ? `<strong>${d.an.P}P / ${d.an.A}A</strong><div class="field-hint">${fmtTime12(d.an.time)}</div>` : '<span class="field-hint">Not recorded</span>'}</td>
                    <td class="tabular ${d.an ? pctColorClass(d.an.pct, threshold) : ''}"><strong>${d.an && d.an.pct !== null ? d.an.pct + '%' : '—'}</strong></td>
                    <td class="tabular" style="white-space:nowrap"><strong>${d.dayP} / ${d.dayA}</strong><div class="field-hint">${d.dayTotal} marks</div></td>
                    <td class="tabular ${pctColorClass(d.dayPct, threshold)}"><strong>${d.dayPct !== null ? d.dayPct + '%' : '—'}</strong></td>
                    <td style="white-space:nowrap">${dailyStatusBadgeHtml(d.dailyStatus)}${d.bothAbsent.length ? `<div class="field-hint" style="color:var(--danger);font-weight:600;margin-top:2px">${d.bothAbsent.length} absent both</div>` : ''}</td>
                    <td class="sum-abs-cell">${d.fn ? renderAbsRollList(d.fn.absentees) : '<span class="field-hint">—</span>'}</td>
                    <td class="sum-abs-cell">${d.an ? renderAbsRollList(d.an.absentees) : '<span class="field-hint">—</span>'}</td>
                  </tr>
                `).join('')}
                <tr class="sum-total-row">
                  <td><strong>Total / Avg</strong></td>
                  <td class="tabular"><strong>${t.fnP}P / ${t.fnA}A</strong></td>
                  <td class="tabular ${pctColorClass(t.fnPct, threshold)}"><strong>${t.fnPct !== null ? t.fnPct + '%' : '—'}</strong></td>
                  <td class="tabular"><strong>${t.anP}P / ${t.anA}A</strong></td>
                  <td class="tabular ${pctColorClass(t.anPct, threshold)}"><strong>${t.anPct !== null ? t.anPct + '%' : '—'}</strong></td>
                  <td class="tabular"><strong>${t.overallP} / ${t.overallA}</strong></td>
                  <td class="tabular ${pctColorClass(t.overallPct, threshold)}"><strong>${t.overallPct !== null ? t.overallPct + '%' : '—'}</strong></td>
                  <td colspan="3" class="field-hint"><strong>${t.totalDays}</strong> days (${t.bothSessionsDays} with both FN &amp; AN) • Avg daily: <strong>${t.avgDailyPct !== null ? t.avgDailyPct + '%' : '—'}</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
        `;

      const absenteeSection = `
        <h3 class="sum-subheading">Absentee Status Summary (${sm.absenteeRows.length} student${sm.absenteeRows.length === 1 ? '' : 's'} with absences)</h3>
        ${sm.absenteeRows.length === 0
          ? `<div class="sum-empty-inline">${t.overallTotal > 0 ? 'All students have 100% FN & AN attendance in this period!' : 'No attendance records in this period yet.'}</div>`
          : `
            <div class="table-wrap" style="margin-bottom:18px;max-height:360px">
              <table>
                <thead>
                  <tr>
                    <th class="sticky-col">Roll No</th>
                    <th>FN (P/T)</th>
                    <th>FN %</th>
                    <th>AN (P/T)</th>
                    <th>AN %</th>
                    <th>Absent</th>
                    <th>Overall %</th>
                    <th>Status</th>
                    <th>Absent Dates &amp; Sessions (FN / AN)</th>
                  </tr>
                </thead>
                <tbody>
                  ${sm.absenteeRows.map((r) => `
                    <tr>
                      <td class="sticky-col"><button class="roll-link" data-open-roll="${esc(r.roll)}">${esc(r.roll)}</button></td>
                      <td class="tabular">${r.fnP}/${r.fnTotal}</td>
                      <td class="tabular ${pctColorClass(r.fnPct, threshold)}">${r.fnPct !== null ? r.fnPct + '%' : '—'}</td>
                      <td class="tabular">${r.anP}/${r.anTotal}</td>
                      <td class="tabular ${pctColorClass(r.anPct, threshold)}">${r.anPct !== null ? r.anPct + '%' : '—'}</td>
                      <td class="tabular sum-pct-crit"><strong>${r.totalA}</strong></td>
                      <td class="tabular ${pctColorClass(r.pct, threshold)}"><strong>${r.pct !== null ? r.pct + '%' : '—'}</strong></td>
                      <td>${statusBadgeHtml(r.status, r.statusKey)}</td>
                      <td class="sum-dates-cell">${esc(r.absentText)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `}
      `;

      const studentSection = `
        <h3 class="sum-subheading">Student-wise FN &amp; AN Attendance Status (${visibleStudents.length} of ${sm.totalStudents})</h3>
        <div class="table-wrap" style="max-height:460px">
          <table>
            <thead>
              <tr>
                <th class="sticky-col">Roll No</th>
                <th>FN (P/T)</th>
                <th>FN %</th>
                <th>AN (P/T)</th>
                <th>AN %</th>
                <th>Total P / A</th>
                <th>Overall %</th>
                <th style="min-width:90px">Progress</th>
                <th>Status</th>
                <th>Absent Sessions</th>
              </tr>
            </thead>
            <tbody>
              ${visibleStudents.length === 0
                ? `<tr><td colspan="10" style="text-align:center;color:var(--text-muted);padding:18px">No students match the selected filter.</td></tr>`
                : visibleStudents.map((r) => `
                  <tr>
                    <td class="sticky-col"><button class="roll-link" data-open-roll="${esc(r.roll)}">${esc(r.roll)}</button></td>
                    <td class="tabular">${r.fnTotal ? `${r.fnP}/${r.fnTotal}` : '—'}</td>
                    <td class="tabular ${pctColorClass(r.fnPct, threshold)}">${r.fnPct !== null ? r.fnPct + '%' : '—'}</td>
                    <td class="tabular">${r.anTotal ? `${r.anP}/${r.anTotal}` : '—'}</td>
                    <td class="tabular ${pctColorClass(r.anPct, threshold)}">${r.anPct !== null ? r.anPct + '%' : '—'}</td>
                    <td class="tabular">${r.total ? `${r.totalP} / ${r.totalA}` : '—'}</td>
                    <td class="tabular ${pctColorClass(r.pct, threshold)}"><strong>${r.pct !== null ? r.pct + '%' : '—'}</strong></td>
                    <td><div class="progress" style="height:7px"><div class="progress-bar ${r.pct !== null && r.pct < threshold ? 'bar-danger' : barCls}" style="width:${r.pct || 0}%"></div></div></td>
                    <td>${statusBadgeHtml(r.status, r.statusKey)}</td>
                    <td class="sum-dates-cell">${esc(r.absentText)}</td>
                  </tr>
                `).join('')}
            </tbody>
          </table>
        </div>
      `;

      return `
        <div class="card sum-inst-card" style="border-top:4px solid ${accentVar}">
          <div class="card-header">
            <div>
              <h2 class="card-title" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <span class="badge ${badgeCls}" style="font-size:12px;padding:4px 10px">${esc(sm.name)}</span>
                <span>Daily FN &amp; AN Attendance Summary</span>
              </h2>
              <p class="card-subtitle tabular">
                Period: <strong>${esc(periodLabel)}</strong> •
                ${sm.totalStudents} students •
                FN: <strong>${t.fnPct !== null ? t.fnPct + '%' : '—'}</strong> •
                AN: <strong>${t.anPct !== null ? t.anPct + '%' : '—'}</strong> •
                Overall: <strong>${t.overallPct !== null ? t.overallPct + '%' : '—'}</strong>
                ${t.randomChecksCount ? ` • (${t.randomChecksCount} extra random spot check${t.randomChecksCount === 1 ? '' : 's'} excluded from FN/AN)` : ''}
              </p>
            </div>
            <button class="btn btn-sm ${isKol ? 'btn-kol' : 'btn-shl'} no-print" data-action="download-inst-pdf" data-inst="${sm.inst}">PDF (${esc(sm.shortName)}) ↓</button>
          </div>
          <h3 class="sum-subheading">Daily FN &amp; AN Attendance Log</h3>
          ${dailySection}
          ${absenteeSection}
          ${studentSection}
        </div>
      `;
    }).join('');

    return filterBar + kpiStrip + compareCard + instSections;
  }

  function exportFnAnSummaryCsv() {
    const instCodes = ui.institute === 'ALL' ? ['KOL', 'SHL'] : [ui.institute];
    const lines = [];
    const periodLabel = getSumPeriodLabel();
    lines.push(['AFIH Daily Attendance Summary (FN & AN)', periodLabel, `Threshold: ${state.settings.attendanceThreshold}%`].map(csvCell).join(','));
    lines.push('');

    instCodes.forEach((code) => {
      const sm = buildFnAnInstituteSummary(code);
      lines.push([`${sm.name} — Daily FN & AN Log`].map(csvCell).join(','));
      lines.push(['Date', 'Day', 'FN_Time', 'FN_Present', 'FN_Absent', 'FN_Pct', 'AN_Time', 'AN_Present', 'AN_Absent', 'AN_Pct', 'Daily_Present', 'Daily_Absent', 'Daily_Pct', 'Daily_Status', 'FN_Absentees', 'AN_Absentees', 'Absent_Both'].map(csvCell).join(','));
      sm.dailyRows.forEach((d) => {
        lines.push([
          d.date, d.dayName,
          d.fn ? d.fn.time : '', d.fn ? d.fn.P : '', d.fn ? d.fn.A : '', d.fn && d.fn.pct !== null ? d.fn.pct : '',
          d.an ? d.an.time : '', d.an ? d.an.P : '', d.an ? d.an.A : '', d.an && d.an.pct !== null ? d.an.pct : '',
          d.dayP, d.dayA, d.dayPct ?? '', d.dailyStatus,
          d.fn ? d.fn.absentees.join(' ') : '',
          d.an ? d.an.absentees.join(' ') : '',
          d.bothAbsent.join(' ')
        ].map(csvCell).join(','));
      });
      lines.push('');
      lines.push([`${sm.name} — Student-wise FN & AN Summary & Absentee Status`].map(csvCell).join(','));
      lines.push(['RollNo', 'Institute', 'FN_Present', 'FN_Total', 'FN_Pct', 'AN_Present', 'AN_Total', 'AN_Pct', 'Total_Present', 'Total_Absent', 'Overall_Pct', 'Status', 'Absent_Dates_Sessions'].map(csvCell).join(','));
      sm.studentRows.forEach((r) => {
        lines.push([
          r.roll, sm.name,
          r.fnP, r.fnTotal, r.fnPct ?? '',
          r.anP, r.anTotal, r.anPct ?? '',
          r.totalP, r.totalA, r.pct ?? '',
          r.status, r.absentText === '—' ? '' : r.absentText
        ].map(csvCell).join(','));
      });
      lines.push('');
    });

    downloadFile(`AFIH_FN_AN_Summary_${scopeTag()}_${dateStamp()}.csv`, lines.join('\n'));
    toast(`FN & AN Summary CSV downloaded (${scopeTag()}).`, 'success');
  }

  /* ---------------- Pure-JS PDF 1.4 Generator (Zero Dependencies) ---------------- */
  const PDF_HELV_WIDTHS = {
    32:278,33:278,34:355,35:556,36:556,37:889,38:667,39:191,40:333,41:333,42:389,43:584,44:278,45:333,46:278,47:278,
    48:556,49:556,50:556,51:556,52:556,53:556,54:556,55:556,56:556,57:556,58:278,59:278,60:584,61:584,62:584,63:556,
    64:1015,65:667,66:667,67:722,68:722,69:667,70:611,71:778,72:722,73:278,74:500,75:667,76:556,77:833,78:722,79:778,
    80:667,81:778,82:722,83:667,84:611,85:722,86:667,87:944,88:667,89:667,90:611,91:278,92:278,93:278,94:469,95:556,
    96:333,97:556,98:556,99:500,100:556,101:556,102:278,103:556,104:556,105:222,106:222,107:500,108:222,109:833,110:556,111:556,
    112:556,113:556,114:333,115:500,116:278,117:556,118:500,119:722,120:500,121:500,122:500,123:334,124:260,125:334,126:584
  };

  function pdfSanitize(str) {
    return String(str ?? '')
      .replace(/[\u2013\u2014\u2212]/g, '-')
      .replace(/[\u2022\u00B7]/g, '|')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/\u2265/g, '>=')
      .replace(/\u2264/g, '<=')
      .replace(/\u2192/g, '->')
      .replace(/\u00D7/g, 'x')
      .replace(/\u2026/g, '...')
      .replace(/[^\x20-\x7E]/g, '');
  }

  function pdfEsc(str) {
    return pdfSanitize(str).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  }

  function pdfHexRgb(hex) {
    const h = hex.replace('#', '');
    const r = parseInt(h.slice(0, 2), 16) / 255;
    const g = parseInt(h.slice(2, 4), 16) / 255;
    const b = parseInt(h.slice(4, 6), 16) / 255;
    return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}`;
  }

  function pdfTextWidth(str, fontSize, fontKey = 'R') {
    const clean = pdfSanitize(str);
    let w = 0;
    for (let i = 0; i < clean.length; i++) {
      w += PDF_HELV_WIDTHS[clean.charCodeAt(i)] || 556;
    }
    const boldFactor = fontKey === 'B' ? 1.05 : 1.0;
    return (w / 1000) * fontSize * boldFactor;
  }

  function pdfWrapText(str, maxWidth, fontSize, fontKey = 'R') {
    const clean = pdfSanitize(str).trim();
    if (!clean) return [''];
    if (maxWidth <= 8) return [clean];
    const words = clean.split(/\s+/);
    const lines = [];
    let cur = '';
    for (const word of words) {
      const candidate = cur ? `${cur} ${word}` : word;
      if (pdfTextWidth(candidate, fontSize, fontKey) <= maxWidth) {
        cur = candidate;
      } else {
        if (cur) lines.push(cur);
        // If single token exceeds maxWidth, split characters
        if (pdfTextWidth(word, fontSize, fontKey) > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (pdfTextWidth(chunk + ch, fontSize, fontKey) > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          cur = chunk;
        } else {
          cur = word;
        }
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function createPdfDoc() {
    // A4 Landscape
    const PW = 841.89;
    const PH = 595.28;
    const ML = 28;
    const MR = 28;
    const MT = 28;
    const MB = 34;
    const CW = PW - ML - MR;

    const pages = []; // array of command strings
    let cur = -1;
    let y = PH - MT;

    const fontMap = { R: '/F1', B: '/F2', I: '/F3' };

    const addPage = (onNewPageHeader) => {
      pages.push([]);
      cur = pages.length - 1;
      y = PH - MT;
      if (typeof onNewPageHeader === 'function') onNewPageHeader();
    };

    const cmd = (c) => pages[cur].push(c);

    const rectFill = (x, yTop, w, h, fillHex) => {
      cmd(`q ${pdfHexRgb(fillHex)} rg ${x.toFixed(2)} ${(yTop - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f Q`);
    };

    const rectStroke = (x, yTop, w, h, strokeHex, lw = 0.5) => {
      cmd(`q ${pdfHexRgb(strokeHex)} RG ${lw.toFixed(2)} w ${x.toFixed(2)} ${(yTop - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S Q`);
    };

    const rectBox = (x, yTop, w, h, fillHex, strokeHex, lw = 0.5) => {
      cmd(`q ${pdfHexRgb(fillHex)} rg ${pdfHexRgb(strokeHex)} RG ${lw.toFixed(2)} w ${x.toFixed(2)} ${(yTop - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re B Q`);
    };

    const line = (x1, y1, x2, y2, strokeHex, lw = 0.5) => {
      cmd(`q ${pdfHexRgb(strokeHex)} RG ${lw.toFixed(2)} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S Q`);
    };

    const text = (str, x, yBaseline, size, opts = {}) => {
      const fKey = opts.font || 'R';
      const color = opts.color || '#0f172a';
      const align = opts.align || 'left';
      const clean = pdfSanitize(str);
      if (!clean) return;
      let tx = x;
      if (align === 'center') tx = x - pdfTextWidth(clean, size, fKey) / 2;
      else if (align === 'right') tx = x - pdfTextWidth(clean, size, fKey);
      cmd(`BT ${fontMap[fKey] || '/F1'} ${size.toFixed(2)} Tf ${pdfHexRgb(color)} rg 1 0 0 1 ${tx.toFixed(2)} ${yBaseline.toFixed(2)} Tm (${pdfEsc(clean)}) Tj ET`);
    };

    const ensureSpace = (needed, onNewPage) => {
      if (y - needed < MB) {
        addPage(onNewPage);
        return true;
      }
      return false;
    };

    const drawTable = (cols, rows, opts = {}) => {
      const fontSize = opts.fontSize || 7.2;
      const headFontSize = opts.headFontSize || 7.0;
      const padX = opts.padX || 4;
      const padY = opts.padY || 3.5;
      const lineH = opts.lineH || (fontSize + 2.4);
      const minRowH = opts.minRowH || 15;
      const headColor = opts.headColor || '#0f3d5e';
      const onPageBreakHeader = opts.onPageBreakHeader || null;

      const drawHeaderRow = () => {
        const headLinesList = cols.map((c) => pdfWrapText(c.label, c.w - padX * 2, headFontSize, 'B'));
        const maxHeadLines = Math.max(1, ...headLinesList.map((l) => l.length));
        const headH = Math.max(18, maxHeadLines * (headFontSize + 1.8) + padY * 2);
        rectFill(ML, y, CW, headH, headColor);
        let cx = ML;
        cols.forEach((c, idx) => {
          const lines = headLinesList[idx];
          const blockH = lines.length * (headFontSize + 1.8);
          let ly = y - (headH - blockH) / 2 - headFontSize * 0.78;
          lines.forEach((ln) => {
            const ax = c.align === 'right' ? cx + c.w - padX : c.align === 'center' ? cx + c.w / 2 : cx + padX;
            text(ln, ax, ly, headFontSize, { font: 'B', color: '#ffffff', align: c.align || 'left' });
            ly -= (headFontSize + 1.8);
          });
          cx += c.w;
        });
        y -= headH;
      };

      ensureSpace(38, onPageBreakHeader);
      drawHeaderRow();

      rows.forEach((row, rIdx) => {
        const cells = cols.map((c) => {
          const raw = row[c.key];
          if (raw && typeof raw === 'object' && raw.text !== undefined) {
            return {
              text: String(raw.text),
              color: raw.color || '#0f172a',
              font: raw.font || (c.bold ? 'B' : 'R'),
              bg: raw.bg || null,
              lines: pdfWrapText(raw.text, c.w - padX * 2, fontSize, raw.font || (c.bold ? 'B' : 'R'))
            };
          }
          const txt = String(raw ?? '');
          const fKey = c.bold ? 'B' : 'R';
          return {
            text: txt,
            color: row._color || '#0f172a',
            font: row._bold ? 'B' : fKey,
            bg: null,
            lines: pdfWrapText(txt, c.w - padX * 2, fontSize, row._bold ? 'B' : fKey)
          };
        });

        const maxLines = Math.max(1, ...cells.map((cl) => cl.lines.length));
        const rowH = Math.max(minRowH, maxLines * lineH + padY * 2);

        if (y - rowH < MB) {
          addPage(onPageBreakHeader);
          drawHeaderRow();
        }

        const rowBg = row._bg || (rIdx % 2 === 1 ? '#f8fafc' : '#ffffff');
        rectFill(ML, y, CW, rowH, rowBg);

        let cx = ML;
        cols.forEach((c, cIdx) => {
          const cl = cells[cIdx];
          if (cl.bg) {
            const bw = Math.min(c.w - 4, pdfTextWidth(cl.text, fontSize - 0.3, cl.font) + 8);
            const bx = c.align === 'center' ? cx + (c.w - bw) / 2 : cx + 3;
            rectFill(bx, y - (rowH - (fontSize + 4.5)) / 2, bw, fontSize + 4.5, cl.bg);
          }
          const blockH = cl.lines.length * lineH;
          let ly = y - (rowH - blockH) / 2 - fontSize * 0.78 - 0.5;
          cl.lines.forEach((ln) => {
            const ax = c.align === 'right' ? cx + c.w - padX : c.align === 'center' ? cx + c.w / 2 : cx + padX;
            text(ln, ax, ly, fontSize, { font: cl.font, color: cl.color, align: c.align || 'left' });
            ly -= lineH;
          });
          // Subtle vertical divider
          if (cIdx > 0) line(cx, y, cx, y - rowH, '#e2e8f0', 0.3);
          cx += c.w;
        });

        line(ML, y - rowH, ML + CW, y - rowH, row._bold ? '#94a3b8' : '#e2e8f0', row._bold ? 0.7 : 0.4);
        y -= rowH;
      });
    };

    const finishAndBuild = (footerLeft) => {
      const total = pages.length;
      for (let i = 0; i < total; i++) {
        cur = i;
        line(ML, MB - 10, ML + CW, MB - 10, '#cbd5e1', 0.5);
        text(footerLeft, ML, MB - 21, 7, { font: 'R', color: '#64748b' });
        text(`Page ${i + 1} of ${total}`, ML + CW, MB - 21, 7, { font: 'B', color: '#475569', align: 'right' });
      }

      const objects = [];
      objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
      const kids = pages.map((_, i) => `${7 + i * 2} 0 R`).join(' ');
      objects.push(`2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${total} >>\nendobj\n`);
      objects.push(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`);
      objects.push(`4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n`);
      objects.push(`5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>\nendobj\n`);

      pages.forEach((cmds, i) => {
        const stream = cmds.join('\n');
        const cNum = 6 + i * 2;
        const pNum = 7 + i * 2;
        objects.push(`${cNum} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`);
        objects.push(`${pNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW.toFixed(2)} ${PH.toFixed(2)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${cNum} 0 R >>\nendobj\n`);
      });

      let pdf = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
      // Build bytes cleanly so binary comment bytes are accurate
      const encoder = (s) => {
        const arr = new Uint8Array(s.length);
        for (let i = 0; i < s.length; i++) arr[i] = s.charCodeAt(i) & 0xff;
        return arr;
      };
      const offsets = [0];
      let body = '';
      // header length = 15 bytes ("%PDF-1.4\n" + 4 binary bytes + "\n")
      const headerLen = pdf.length;
      objects.forEach((obj) => {
        offsets.push(headerLen + body.length);
        body += obj;
      });
      const xrefStart = headerLen + body.length;
      let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
      for (let i = 1; i <= objects.length; i++) {
        xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
      }
      const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
      return encoder(pdf + body + xref + trailer);
    };

    return {
      PW, PH, ML, MR, MT, MB, CW,
      getY: () => y,
      setY: (nv) => { y = nv; },
      moveY: (delta) => { y -= delta; },
      pageCount: () => pages.length,
      addPage,
      rectFill,
      rectStroke,
      rectBox,
      line,
      text,
      ensureSpace,
      drawTable,
      finishAndBuild
    };
  }

  function buildAttendanceSummaryPdfBytes(scopeInst = ui.institute) {
    const instCodes = scopeInst === 'ALL' ? ['KOL', 'SHL'] : [scopeInst];
    const summaries = instCodes.map((code) => buildFnAnInstituteSummary(code));
    const combined = calcCombinedFnAnTotals(summaries);
    const periodLabel = getSumPeriodLabel();
    const threshold = Number(state.settings.attendanceThreshold) || 75;
    const generatedAt = fmtTimestamp(new Date().toISOString());
    const scopeLabel = scopeInst === 'ALL'
      ? 'RLI Kolkata (48) & RLI Shillong (50) — Combined'
      : getInstName(scopeInst);

    const doc = createPdfDoc();
    const { ML, CW } = doc;

    const statusColors = (statusKey) => {
      if (statusKey === 'perfect') return { color: '#047857', bg: '#ecfdf5' };
      if (statusKey === 'good') return { color: '#0f3d5e', bg: '#e6eff6' };
      if (statusKey === 'low') return { color: '#b45309', bg: '#fffbeb' };
      if (statusKey === 'critical') return { color: '#b91c1c', bg: '#fef2f2' };
      return { color: '#475569', bg: '#f1f5f9' };
    };

    const pctColor = (pct) => {
      if (pct === null) return '#64748b';
      if (pct < 60) return '#b91c1c';
      if (pct < threshold) return '#b45309';
      return '#047857';
    };

    const drawContinuationBar = (label, accentHex) => {
      doc.rectFill(ML, doc.getY(), CW, 20, accentHex);
      doc.text(label, ML + 8, doc.getY() - 13, 8.2, { font: 'B', color: '#ffffff' });
      doc.text(`Period: ${periodLabel}`, ML + CW - 8, doc.getY() - 13, 7.5, { font: 'R', color: '#e2e8f0', align: 'right' });
      doc.moveY(26);
    };

    // Page 1: Executive Header & Summary
    doc.addPage();
    doc.rectFill(ML, doc.getY(), CW, 58, '#0f3d5e');
    doc.rectFill(ML, doc.getY() - 54, CW, 4, '#0891b2');
    doc.text('AFIH DAILY ATTENDANCE SUMMARY REPORT (FN & AN)', ML + 14, doc.getY() - 22, 15, { font: 'B', color: '#ffffff' });
    doc.text(`Scope: ${scopeLabel}   |   Period: ${periodLabel}`, ML + 14, doc.getY() - 36, 9, { font: 'R', color: '#bae6fd' });
    doc.text(`Batch: ${state.settings.batchName || 'January-March 2027'}   |   FN: ${fmtTime12(state.settings.fnDefaultTime || '10:00')}   |   AN: ${fmtTime12(state.settings.anDefaultTime || '14:30')}   |   Threshold: ${threshold}%`, ML + 14, doc.getY() - 48, 7.8, { font: 'R', color: '#e2e8f0' });
    doc.text(`Generated: ${generatedAt}`, ML + CW - 14, doc.getY() - 22, 7.6, { font: 'R', color: '#e0f2fe', align: 'right' });
    doc.text('Privacy-First: Roll Numbers Only', ML + CW - 14, doc.getY() - 35, 7.2, { font: 'I', color: '#bae6fd', align: 'right' });
    doc.moveY(68);

    // Executive KPI Cards
    const gap = 8;
    const cardW = (CW - gap * 4) / 5;
    const cardH = 54;
    const kpiItems = [
      { label: 'OVERALL FN + AN %', value: fmtPct(combined.overallPct), sub: `${combined.overallP}P / ${combined.overallA}A (${combined.overallTotal})`, pct: combined.overallPct, color: pctColor(combined.overallPct) },
      { label: 'MORNING (FN) %', value: fmtPct(combined.fnPct), sub: `${combined.fnSessions} sess | ${combined.fnP}P / ${combined.fnA}A`, pct: combined.fnPct, color: pctColor(combined.fnPct) },
      { label: 'AFTERNOON (AN) %', value: fmtPct(combined.anPct), sub: `${combined.anSessions} sess | ${combined.anP}P / ${combined.anA}A`, pct: combined.anPct, color: pctColor(combined.anPct) },
      { label: 'REPORTING DAYS', value: String(combined.totalDays), sub: `${combined.overallSessions} total FN/AN sessions`, pct: null, color: '#0f3d5e' },
      { label: 'ABSENTEES / BELOW THRESHOLD', value: `${combined.studentsWithAbsenceCount} / ${combined.belowThresholdCount}`, sub: `<${threshold}%: ${combined.belowThresholdCount} | 100%: ${combined.perfectCount}`, pct: null, color: combined.belowThresholdCount > 0 ? '#b91c1c' : '#047857' }
    ];
    const kpiTop = doc.getY();
    kpiItems.forEach((k, idx) => {
      const x = ML + idx * (cardW + gap);
      doc.rectBox(x, kpiTop, cardW, cardH, '#f8fafc', '#cbd5e1', 0.6);
      doc.rectFill(x, kpiTop, cardW, 3, k.color);
      doc.text(k.label, x + 8, kpiTop - 13, 6.2, { font: 'B', color: '#475569' });
      doc.text(k.value, x + 8, kpiTop - 32, 16, { font: 'B', color: k.color });
      doc.text(k.sub, x + 8, kpiTop - 44, 6.5, { font: 'R', color: '#64748b' });
      if (k.pct !== null) {
        const bw = cardW - 16;
        doc.rectFill(x + 8, kpiTop - 47, bw, 3.2, '#e2e8f0');
        doc.rectFill(x + 8, kpiTop - 47, bw * Math.max(0, Math.min(100, k.pct)) / 100, 3.2, k.color);
      }
    });
    doc.moveY(cardH + 14);

    // Institute-wise comparison table
    doc.text('1. INSTITUTE-WISE ATTENDANCE OVERVIEW (FN & AN)', ML, doc.getY() - 8, 9.2, { font: 'B', color: '#0f3d5e' });
    doc.moveY(14);

    const compCols = [
      { key: 'inst', label: 'Institute', w: 120, bold: true },
      { key: 'students', label: 'Students', w: 46, align: 'center' },
      { key: 'days', label: 'Days', w: 38, align: 'center' },
      { key: 'fnSess', label: 'FN Sess', w: 44, align: 'center' },
      { key: 'fnPA', label: 'FN P / A', w: 60, align: 'center' },
      { key: 'fnPct', label: 'FN %', w: 50, align: 'center', bold: true },
      { key: 'anSess', label: 'AN Sess', w: 44, align: 'center' },
      { key: 'anPA', label: 'AN P / A', w: 60, align: 'center' },
      { key: 'anPct', label: 'AN %', w: 50, align: 'center', bold: true },
      { key: 'allPA', label: 'Overall P / A', w: 72, align: 'center' },
      { key: 'allPct', label: 'Overall %', w: 56, align: 'center', bold: true },
      { key: 'perfect', label: '100%', w: 44, align: 'center' },
      { key: 'abs', label: 'Absentees', w: 52, align: 'center' },
      { key: 'low', label: `<${threshold}%`, w: CW - 736, align: 'center', bold: true }
    ];

    const compRows = summaries.map((sm) => {
      const t = sm.totals;
      return {
        inst: { text: sm.name, color: sm.inst === 'KOL' ? '#0e7490' : '#6d28d9', font: 'B' },
        students: sm.totalStudents,
        days: t.totalDays,
        fnSess: t.fnSessions,
        fnPA: `${t.fnP} / ${t.fnA}`,
        fnPct: { text: fmtPct(t.fnPct), color: pctColor(t.fnPct), font: 'B' },
        anSess: t.anSessions,
        anPA: `${t.anP} / ${t.anA}`,
        anPct: { text: fmtPct(t.anPct), color: pctColor(t.anPct), font: 'B' },
        allPA: `${t.overallP} / ${t.overallA}`,
        allPct: { text: fmtPct(t.overallPct), color: pctColor(t.overallPct), font: 'B' },
        perfect: t.perfectCount,
        abs: t.studentsWithAbsenceCount,
        low: { text: String(t.belowThresholdCount), color: t.belowThresholdCount > 0 ? '#b91c1c' : '#047857', font: 'B' }
      };
    });

    if (summaries.length > 1) {
      compRows.push({
        _bg: '#e6eff6',
        _bold: true,
        inst: 'Combined Total',
        students: combined.totalStudents,
        days: combined.totalDays,
        fnSess: combined.fnSessions,
        fnPA: `${combined.fnP} / ${combined.fnA}`,
        fnPct: { text: fmtPct(combined.fnPct), color: pctColor(combined.fnPct), font: 'B' },
        anSess: combined.anSessions,
        anPA: `${combined.anP} / ${combined.anA}`,
        anPct: { text: fmtPct(combined.anPct), color: pctColor(combined.anPct), font: 'B' },
        allPA: `${combined.overallP} / ${combined.overallA}`,
        allPct: { text: fmtPct(combined.overallPct), color: pctColor(combined.overallPct), font: 'B' },
        perfect: combined.perfectCount,
        abs: combined.studentsWithAbsenceCount,
        low: { text: String(combined.belowThresholdCount), color: combined.belowThresholdCount > 0 ? '#b91c1c' : '#047857', font: 'B' }
      });
    }

    doc.drawTable(compCols, compRows, { fontSize: 7.4, headFontSize: 6.9, headColor: '#0f3d5e' });
    doc.moveY(8);
    if (combined.randomChecksCount > 0) {
      doc.text(`Note: ${combined.randomChecksCount} extra random spot check session(s) in this period are excluded from mandatory FN & AN percentages above.`, ML, doc.getY() - 7, 7, { font: 'I', color: '#64748b' });
      doc.moveY(12);
    }

    // Per-Institute Detailed Sections
    summaries.forEach((sm, sIdx) => {
      const isKol = sm.inst === 'KOL';
      const accent = isKol ? '#0e7490' : '#6d28d9';
      const accentSoft = isKol ? '#ecfeff' : '#f5f3ff';
      const t = sm.totals;

      // Put the second institute on a fresh page for clean separate printing
      if (sIdx > 0 || doc.getY() < 310) {
        doc.addPage();
      } else {
        doc.moveY(8);
      }

      // Institute banner
      const contHeader = () => drawContinuationBar(`${sm.name} — Daily FN & AN Attendance Summary (continued)`, accent);
      doc.rectFill(ML, doc.getY(), CW, 30, accent);
      doc.text(`${sm.name.toUpperCase()} — DETAILED ATTENDANCE & ABSENTEE REPORT`, ML + 12, doc.getY() - 19, 11.2, { font: 'B', color: '#ffffff' });
      doc.text(`Students: ${sm.totalStudents}  |  Days: ${t.totalDays}  |  FN: ${fmtPct(t.fnPct)}  |  AN: ${fmtPct(t.anPct)}  |  Overall: ${fmtPct(t.overallPct)}`, ML + CW - 12, doc.getY() - 19, 8, { font: 'B', color: '#ffffff', align: 'right' });
      doc.moveY(38);

      // Section A: Daily FN & AN Attendance Log
      doc.ensureSpace(44, contHeader);
      doc.text(`A. Daily FN & AN Attendance Status & Absentees — ${sm.name}`, ML, doc.getY() - 8, 8.8, { font: 'B', color: accent });
      doc.moveY(13);

      if (sm.dailyRows.length === 0) {
        doc.rectBox(ML, doc.getY(), CW, 24, '#f8fafc', '#cbd5e1', 0.5);
        doc.text(`No FN or AN attendance sessions recorded for ${sm.name} during ${periodLabel}.`, ML + 10, doc.getY() - 15, 7.8, { font: 'I', color: '#64748b' });
        doc.moveY(32);
      } else {
        const dailyCols = [
          { key: 'date', label: 'Date / Day', w: 68, bold: true },
          { key: 'fnTime', label: 'FN Time', w: 42, align: 'center' },
          { key: 'fnPA', label: 'FN P / A', w: 46, align: 'center' },
          { key: 'fnPct', label: 'FN %', w: 40, align: 'center', bold: true },
          { key: 'anTime', label: 'AN Time', w: 42, align: 'center' },
          { key: 'anPA', label: 'AN P / A', w: 46, align: 'center' },
          { key: 'anPct', label: 'AN %', w: 40, align: 'center', bold: true },
          { key: 'dayPA', label: 'Day P/A', w: 46, align: 'center' },
          { key: 'dayPct', label: 'Day %', w: 40, align: 'center', bold: true },
          { key: 'status', label: 'Daily Status', w: 64, align: 'center' },
          { key: 'fnAbs', label: 'FN Absentees (Roll Nos)', w: 156 },
          { key: 'anAbs', label: 'AN Absentees (Roll Nos)', w: CW - 630 }
        ];

        const dailyTableRows = sm.dailyRows.map((d) => {
          const dsColors = d.dailyStatus === 'Full (100%)'
            ? { color: '#047857', bg: '#ecfdf5' }
            : d.dailyStatus === 'Both FN & AN'
              ? { color: '#0f3d5e', bg: '#e6eff6' }
              : { color: '#b45309', bg: '#fffbeb' };
          return {
            date: `${fmtDateShort(d.date)} (${d.dayName})`,
            fnTime: d.fn ? fmtTime12(d.fn.time) : '—',
            fnPA: d.fn ? `${d.fn.P} / ${d.fn.A}` : '—',
            fnPct: d.fn && d.fn.pct !== null ? { text: fmtPct(d.fn.pct), color: pctColor(d.fn.pct), font: 'B' } : '—',
            anTime: d.an ? fmtTime12(d.an.time) : '—',
            anPA: d.an ? `${d.an.P} / ${d.an.A}` : '—',
            anPct: d.an && d.an.pct !== null ? { text: fmtPct(d.an.pct), color: pctColor(d.an.pct), font: 'B' } : '—',
            dayPA: `${d.dayP} / ${d.dayA}`,
            dayPct: { text: fmtPct(d.dayPct), color: pctColor(d.dayPct), font: 'B' },
            status: { text: d.dailyStatus, color: dsColors.color, bg: dsColors.bg, font: 'B' },
            fnAbs: d.fn ? (d.fn.absentees.length ? d.fn.absentees.join(', ') : 'None (0)') : 'Not recorded',
            anAbs: d.an ? (d.an.absentees.length ? d.an.absentees.join(', ') : 'None (0)') : 'Not recorded'
          };
        });

        dailyTableRows.push({
          _bg: accentSoft,
          _bold: true,
          date: 'TOTAL / AVG',
          fnTime: `${t.fnSessions} sess`,
          fnPA: `${t.fnP} / ${t.fnA}`,
          fnPct: { text: fmtPct(t.fnPct), color: pctColor(t.fnPct), font: 'B' },
          anTime: `${t.anSessions} sess`,
          anPA: `${t.anP} / ${t.anA}`,
          anPct: { text: fmtPct(t.anPct), color: pctColor(t.anPct), font: 'B' },
          dayPA: `${t.overallP} / ${t.overallA}`,
          dayPct: { text: fmtPct(t.overallPct), color: pctColor(t.overallPct), font: 'B' },
          status: `${t.totalDays} days`,
          fnAbs: `Total absent marks: ${t.fnA}`,
          anAbs: `Total absent marks: ${t.anA}`
        });

        doc.drawTable(dailyCols, dailyTableRows, { fontSize: 6.4, headFontSize: 6.5, padX: 3, padY: 3, lineH: 8.2, headColor: accent, onPageBreakHeader: contHeader });
        doc.moveY(12);
      }

      // Section B: Absentee Status Summary
      doc.ensureSpace(44, contHeader);
      doc.text(`B. Absentee Status Summary — ${sm.name} (${sm.absenteeRows.length} student${sm.absenteeRows.length === 1 ? '' : 's'} with absences)`, ML, doc.getY() - 8, 8.8, { font: 'B', color: '#b91c1c' });
      doc.moveY(13);

      if (sm.absenteeRows.length === 0) {
        doc.rectBox(ML, doc.getY(), CW, 22, '#ecfdf5', '#a7f3d0', 0.5);
        doc.text(t.overallTotal > 0 ? 'All students have 100% FN & AN attendance during this period.' : 'No attendance records in this period yet.', ML + 10, doc.getY() - 14, 7.6, { font: 'B', color: '#047857' });
        doc.moveY(30);
      } else {
        const absCols = [
          { key: 'roll', label: 'Roll No', w: 54, bold: true },
          { key: 'fnPT', label: 'FN P/T', w: 46, align: 'center' },
          { key: 'fnPct', label: 'FN %', w: 44, align: 'center' },
          { key: 'anPT', label: 'AN P/T', w: 46, align: 'center' },
          { key: 'anPct', label: 'AN %', w: 44, align: 'center' },
          { key: 'totAbs', label: 'Total Abs', w: 48, align: 'center', bold: true },
          { key: 'pct', label: 'Overall %', w: 50, align: 'center', bold: true },
          { key: 'status', label: 'Status', w: 62, align: 'center' },
          { key: 'dates', label: 'Absent Dates & Sessions (FN / AN)', w: CW - 394 }
        ];
        const absRows = sm.absenteeRows.map((r) => {
          const sc = statusColors(r.statusKey);
          return {
            roll: r.roll,
            fnPT: `${r.fnP}/${r.fnTotal}`,
            fnPct: { text: fmtPct(r.fnPct), color: pctColor(r.fnPct), font: 'R' },
            anPT: `${r.anP}/${r.anTotal}`,
            anPct: { text: fmtPct(r.anPct), color: pctColor(r.anPct), font: 'R' },
            totAbs: { text: String(r.totalA), color: '#b91c1c', font: 'B' },
            pct: { text: fmtPct(r.pct), color: pctColor(r.pct), font: 'B' },
            status: { text: r.status, color: sc.color, bg: sc.bg, font: 'B' },
            dates: r.absentText
          };
        });
        doc.drawTable(absCols, absRows, { fontSize: 6.4, headFontSize: 6.5, padX: 3.5, padY: 2.0, minRowH: 12.2, lineH: 7.8, headColor: '#991b1b', onPageBreakHeader: contHeader });
        doc.moveY(12);
      }

      // Section C: Complete Student-wise FN & AN Summary
      doc.ensureSpace(44, contHeader);
      doc.text(`C. Complete Student-wise FN & AN Attendance Status — ${sm.name} (${sm.totalStudents} students)`, ML, doc.getY() - 8, 8.8, { font: 'B', color: accent });
      doc.moveY(13);

      const stuCols = [
        { key: 'roll', label: 'Roll No', w: 54, bold: true },
        { key: 'fnPT', label: 'FN (P/T)', w: 48, align: 'center' },
        { key: 'fnPct', label: 'FN %', w: 44, align: 'center' },
        { key: 'anPT', label: 'AN (P/T)', w: 48, align: 'center' },
        { key: 'anPct', label: 'AN %', w: 44, align: 'center' },
        { key: 'totPA', label: 'Total P/A', w: 54, align: 'center' },
        { key: 'pct', label: 'Overall %', w: 50, align: 'center', bold: true },
        { key: 'status', label: 'Status', w: 62, align: 'center' },
        { key: 'absentDates', label: 'Absent Dates & Sessions (FN / AN)', w: CW - 404 }
      ];
      const stuRows = sm.studentRows.map((r) => {
        const sc = statusColors(r.statusKey);
        return {
          roll: r.roll,
          fnPT: r.fnTotal ? `${r.fnP}/${r.fnTotal}` : '—',
          fnPct: { text: fmtPct(r.fnPct), color: pctColor(r.fnPct), font: 'R' },
          anPT: r.anTotal ? `${r.anP}/${r.anTotal}` : '—',
          anPct: { text: fmtPct(r.anPct), color: pctColor(r.anPct), font: 'R' },
          totPA: r.total ? `${r.totalP} / ${r.totalA}` : '—',
          pct: { text: fmtPct(r.pct), color: pctColor(r.pct), font: 'B' },
          status: { text: r.status, color: sc.color, bg: sc.bg, font: 'B' },
          absentDates: r.absentText
        };
      });
      doc.drawTable(stuCols, stuRows, { fontSize: 6.3, headFontSize: 6.5, padX: 3.5, padY: 1.9, minRowH: 11.8, lineH: 7.6, headColor: accent, onPageBreakHeader: contHeader });
    });

    // Verification / Signature Footer Box
    doc.ensureSpace(58);
    doc.moveY(14);
    const sigTop = doc.getY();
    doc.rectBox(ML, sigTop, CW, 42, '#f8fafc', '#cbd5e1', 0.5);
    doc.text('Status Legend:  Perfect = 100%  |  Good = >=' + threshold + '%  |  Low = 60% to <' + threshold + '%  |  Critical = <60%', ML + 10, sigTop - 15, 7.0, { font: 'B', color: '#334155' });
    doc.text('Privacy Notice: Generated strictly using anonymized student roll numbers (no PII).', ML + 10, sigTop - 28, 6.8, { font: 'I', color: '#64748b' });
    doc.line(ML + CW - 210, sigTop - 25, ML + CW - 20, sigTop - 25, '#475569', 0.6);
    doc.text('Course Coordinator Signature & Date', ML + CW - 115, sigTop - 35, 6.8, { font: 'B', color: '#475569', align: 'center' });

    return doc.finishAndBuild(`AFIH Course Coordinator Portal  |  FN & AN Daily Attendance Summary  |  ${periodLabel}  |  Generated: ${generatedAt}`);
  }

  function downloadAttendanceSummaryPdf(scopeInst = ui.institute) {
    try {
      const bytes = buildAttendanceSummaryPdfBytes(scopeInst);
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const tag = scopeInst === 'ALL' ? 'Combined' : scopeInst;
      const periodTag = ui.attSumMonth === 'CUSTOM'
        ? `${getNormalizedSumRange().from}_to_${getNormalizedSumRange().to}`
        : ui.attSumMonth;
      const filename = `AFIH_Daily_Attendance_FN_AN_${tag}_${periodTag}_${dateStamp()}.pdf`;
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast(`PDF report downloaded: ${filename}`, 'success');
    } catch (err) {
      console.error('PDF generation failed:', err);
      toast('Could not generate PDF report. Please check console for details.', 'error');
    }
  }

  /* ---------------- View: PPT Topics (Presented / Not Presented Only) ---------------- */
  function renderPpt() {
    const stats = calcCohortStats(ui.institute);
    const students = getFilteredStudents(ui.institute);
    const activeTab = ui.pptRoundTab; // 'round1' | 'round2' | 'both'

    const catSet = new Set();
    if (activeTab !== 'both') {
      students.forEach((s) => { if (s.ppt[activeTab].category) catSet.add(s.ppt[activeTab].category); });
    }
    const categories = [...catSet].sort();

    const list = students.filter((s) => {
      if (activeTab !== 'both') {
        const r = s.ppt[activeTab];
        if (ui.pptStatusFilter !== 'ALL' && r.status !== ui.pptStatusFilter) return false;
        if (ui.pptCategoryFilter !== 'ALL' && r.category !== ui.pptCategoryFilter) return false;
        if (ui.pptSearch) {
          const q = ui.pptSearch.toLowerCase();
          return s.roll.toLowerCase().includes(q) || (r.topic || '').toLowerCase().includes(q) || (r.category || '').toLowerCase().includes(q);
        }
        return true;
      }
      if (ui.pptSearch) {
        const q = ui.pptSearch.toLowerCase();
        return s.roll.toLowerCase().includes(q)
          || (s.ppt.round1.topic || '').toLowerCase().includes(q)
          || (s.ppt.round2.topic || '').toLowerCase().includes(q);
      }
      return true;
    });

    const roundTabs = `
      <div class="subtabs">
        <button class="subtab ${activeTab === 'round1' ? 'active' : ''}" data-ppt-tab="round1">Round 1 (${stats.r1.presented}/${stats.totalStudents} Presented)</button>
        <button class="subtab ${activeTab === 'round2' ? 'active' : ''}" data-ppt-tab="round2">Round 2 (${stats.r2.presented}/${stats.totalStudents} Presented)</button>
        <button class="subtab ${activeTab === 'both' ? 'active' : ''}" data-ppt-tab="both">Both Rounds Side-by-Side</button>
      </div>
    `;

    const summaryStats = activeTab === 'round2' ? stats.r2 : stats.r1;
    const summaryLabel = activeTab === 'round2' ? 'Round 2' : 'Round 1';

    let tableHtml = '';
    if (activeTab === 'both') {
      tableHtml = `
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Roll No</th><th>Institute</th><th>Round 1 Topic (Click to Mark)</th><th>Round 2 Topic (Click to Mark)</th></tr>
            </thead>
            <tbody>
              ${list.map((s) => `
                <tr>
                  <td><button class="roll-link" data-open-roll="${esc(s.roll)}">${esc(s.roll)}</button></td>
                  <td><span class="badge ${s.institute === 'KOL' ? 'badge-kol' : 'badge-shl'}">${esc(getInstName(s.institute, true))}</span></td>
                  <td style="min-width:260px">
                    ${s.ppt.round1.category ? `<span class="topic-cat-tag ${getCategoryTagClass(s.ppt.round1.category)}">${esc(s.ppt.round1.category)}</span><br/>` : ''}
                    <strong>${esc(s.ppt.round1.topic || '—')}</strong>
                    <div style="margin-top:6px;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                      ${renderPptToggleBtn(s.roll, 'round1', s.ppt.round1.status)}
                      <input type="date" class="input ppt-date-input" value="${esc(s.ppt.round1.presentedDate)}" data-ppt-date="${esc(s.roll)}" data-ppt-round="round1" aria-label="Round 1 presentation date for ${esc(s.roll)}" title="Enter presentation date" />
                    </div>
                  </td>
                  <td style="min-width:260px">
                    ${s.ppt.round2.category ? `<span class="topic-cat-tag ${getCategoryTagClass(s.ppt.round2.category)}">${esc(s.ppt.round2.category)}</span><br/>` : ''}
                    <strong>${esc(s.ppt.round2.topic || '—')}</strong>
                    <div style="margin-top:6px;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                      ${renderPptToggleBtn(s.roll, 'round2', s.ppt.round2.status)}
                      <input type="date" class="input ppt-date-input" value="${esc(s.ppt.round2.presentedDate)}" data-ppt-date="${esc(s.roll)}" data-ppt-round="round2" aria-label="Round 2 presentation date for ${esc(s.roll)}" title="Enter presentation date" />
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    } else {
      tableHtml = `
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Roll No</th><th>Institute</th><th>Assigned ${summaryLabel} Topic</th><th>Presented Status (1-Click)</th><th>Date Presented</th><th></th></tr>
            </thead>
            <tbody>
              ${list.map((s) => {
                const r = s.ppt[activeTab];
                return `
                  <tr>
                    <td><button class="roll-link" data-open-roll="${esc(s.roll)}">${esc(s.roll)}</button></td>
                    <td><span class="badge ${s.institute === 'KOL' ? 'badge-kol' : 'badge-shl'}">${esc(getInstName(s.institute, true))}</span></td>
                    <td style="min-width:290px">
                      ${r.category ? `<span class="topic-cat-tag ${getCategoryTagClass(r.category)}">${esc(r.category)}</span><br/>` : ''}
                      <strong>${esc(r.topic || '—')}</strong>
                      ${r.remarks ? `<div class="field-hint">${esc(r.remarks)}</div>` : ''}
                    </td>
                    <td>${renderPptToggleBtn(s.roll, activeTab, r.status)}</td>
                    <td>
                      <input type="date" class="input ppt-date-input" value="${esc(r.presentedDate)}" data-ppt-date="${esc(s.roll)}" data-ppt-round="${activeTab}" aria-label="Presentation date for ${esc(s.roll)}" title="Enter presentation date" />
                    </td>
                    <td style="text-align:right"><button class="btn btn-xs btn-outline" data-edit-ppt="${esc(s.roll)}" data-edit-round="${activeTab}">Note</button></td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    return `
      ${renderSeparateSplitBar('Separate PPT Topics by Institute')}
      ${roundTabs}
      ${activeTab !== 'both' ? `
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">PPT ${summaryLabel} — ${ui.institute === 'ALL' ? 'Combined (98)' : getInstName(ui.institute)}</h2>
              <p class="card-subtitle tabular"><strong>${summaryStats.presented}</strong> Presented • <strong>${summaryStats.notPresented}</strong> Not Presented (${summaryStats.pct}% complete)</p>
            </div>
            <button class="btn btn-sm btn-outline" data-action="export-ppt-csv">Export PPT CSV</button>
          </div>
          ${renderStackedBar(summaryStats.counts, ['Presented', 'Not Presented'], PPT_STATUS_COLORS, stats.totalStudents)}
        </div>
      ` : ''}

      <div class="card">
        <div class="toolbar">
          <div class="toolbar-group">
            <input id="ppt-search-input" class="input" type="search" placeholder="Search roll no or topic..." value="${esc(ui.pptSearch)}" style="width:230px" />
            ${activeTab !== 'both' ? `
              <select id="ppt-status-filter" class="select">
                <option value="ALL">All (Presented &amp; Pending)</option>
                <option value="Presented" ${ui.pptStatusFilter === 'Presented' ? 'selected' : ''}>Presented Only</option>
                <option value="Not Presented" ${ui.pptStatusFilter === 'Not Presented' ? 'selected' : ''}>Not Presented Only</option>
              </select>
              <select id="ppt-cat-filter" class="select">
                <option value="ALL">All Categories / Modules</option>
                ${categories.map((c) => `<option value="${esc(c)}" ${ui.pptCategoryFilter === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
              </select>
            ` : ''}
            <span class="field-hint">${list.length} student(s)</span>
          </div>
          ${activeTab === 'both' ? `<button class="btn btn-sm btn-outline" data-action="export-ppt-csv">Export Both Rounds CSV</button>` : ''}
        </div>
        ${tableHtml}
      </div>
    `;
  }

  /* ---------------- View: GIS Student Map ---------------- */
  function renderGisMap() {
    const gm = window.AFIH_GIS_META || {
      file: 'AFIH_2027_GIS_Dashboard_With_Gender_Pictograms.html'
    };
    return `
      <div class="gis-frame-wrap" style="height:calc(100vh - 135px);min-height:620px">
        <iframe id="gis-iframe" src="${esc(gm.file)}?inst=${esc(ui.institute)}" title="AFIH 2027 GIS Student Distribution Map" loading="lazy"></iframe>
      </div>
    `;
  }

  /* ---------------- View: Project Work ---------------- */
  function renderProject() {
    const stats = calcCohortStats(ui.institute);
    const list = getFilteredStudents(ui.institute).filter((s) => {
      if (ui.projStatusFilter !== 'ALL' && s.project.status !== ui.projStatusFilter) return false;
      if (ui.projSearch) {
        const q = ui.projSearch.toLowerCase();
        return s.roll.toLowerCase().includes(q)
          || (s.project.title || '').toLowerCase().includes(q);
      }
      return true;
    });

    return `
      ${renderSeparateSplitBar('Separate Project Work by Institute')}
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Project Work Overview — ${ui.institute === 'ALL' ? 'Combined (98)' : getInstName(ui.institute)}</h2>
            <p class="card-subtitle tabular">${stats.projDone}/${stats.totalStudents} Completed (${stats.projPct}%)</p>
          </div>
          <div class="toolbar-group">
            <button class="btn btn-sm btn-outline" data-action="bulk-proj-due">Set Bulk Due Date</button>
            <button class="btn btn-sm btn-outline" data-action="export-project-csv">Export Project CSV</button>
          </div>
        </div>
        ${renderStackedBar(stats.projCounts, PROJECT_STATUSES, PROJECT_STATUS_COLORS, stats.totalStudents)}
      </div>

      <div class="card">
        <div class="toolbar">
          <div class="toolbar-group">
            <input id="proj-search-input" class="input" type="search" placeholder="Search roll no or project title..." value="${esc(ui.projSearch)}" style="width:240px" />
            <select id="proj-status-filter" class="select">
              <option value="ALL">All Stages</option>
              ${PROJECT_STATUSES.map((st) => `<option value="${esc(st)}" ${ui.projStatusFilter === st ? 'selected' : ''}>${esc(st)}</option>`).join('')}
            </select>
            <span class="field-hint">${list.length} student(s)</span>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Roll No</th><th>Institute</th><th>Project Title</th><th>Stage</th><th></th></tr>
            </thead>
            <tbody>
              ${list.map((s) => `
                  <tr>
                    <td><button class="roll-link" data-open-roll="${esc(s.roll)}">${esc(s.roll)}</button></td>
                    <td><span class="badge ${s.institute === 'KOL' ? 'badge-kol' : 'badge-shl'}">${esc(getInstName(s.institute, true))}</span></td>
                    <td>${s.project.title ? `<strong>${esc(s.project.title)}</strong>` : '<span class="field-hint">Not entered yet</span>'}</td>
                    <td>
                      <select class="select" style="padding:5px 8px;font-size:12px" data-quick-proj-status="${esc(s.roll)}">
                        ${PROJECT_STATUSES.map((st) => `<option value="${esc(st)}" ${s.project.status === st ? 'selected' : ''}>${esc(st)}</option>`).join('')}
                      </select>
                    </td>
                    <td style="text-align:right"><button class="btn btn-xs btn-outline" data-edit-proj="${esc(s.roll)}">Edit</button></td>
                  </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  /* ---------------- View: Student Roster ---------------- */
  function renderRoster() {
    const threshold = Number(state.settings.attendanceThreshold) || 75;
    let rows = getFilteredStudents(ui.institute).map((s) => ({
      s,
      att: calcAttendanceForStudent(s.roll, 'ALL', 'regular'),
      janReg: calcAttendanceForStudent(s.roll, '2027-01', 'regular'),
      jan: calcAttendanceForStudent(s.roll, '2027-01', 'random'),
      feb: calcAttendanceForStudent(s.roll, '2027-02', 'regular'),
      mar: calcAttendanceForStudent(s.roll, '2027-03', 'regular'),
      ms: getMilestoneCount(s.project)
    }));

    if (ui.rosterSearch) {
      const q = ui.rosterSearch.toLowerCase();
      rows = rows.filter((r) => r.s.roll.toLowerCase().includes(q)
        || (r.s.ppt.round1.topic || '').toLowerCase().includes(q)
        || (r.s.ppt.round2.topic || '').toLowerCase().includes(q)
        || (r.s.project.title || '').toLowerCase().includes(q));
    }

    if (ui.rosterFlagFilter === 'LOW_ATT') rows = rows.filter((r) => r.att.pct !== null && r.att.pct < threshold);
    else if (ui.rosterFlagFilter === 'UNCHECKED_JAN') rows = rows.filter((r) => r.jan.checked === 0);
    else if (ui.rosterFlagFilter === 'PPT_PENDING') rows = rows.filter((r) => r.s.ppt.round1.status !== 'Presented' || r.s.ppt.round2.status !== 'Presented');
    else if (ui.rosterFlagFilter === 'PROJ_PENDING') rows = rows.filter((r) => r.s.project.status !== 'Completed');

    const dir = ui.rosterSortDir === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      if (ui.rosterSort === 'att') return (((a.att.pct ?? -1) - (b.att.pct ?? -1)) * dir);
      if (ui.rosterSort === 'jan') return ((a.jan.checked - b.jan.checked) * dir);
      if (ui.rosterSort === 'ms') return ((a.ms - b.ms) * dir);
      return a.s.roll.localeCompare(b.s.roll) * dir;
    });

    return `
      ${renderSeparateSplitBar('Separate Roster by Institute')}
      <div class="card">
        <div class="toolbar">
          <div class="toolbar-group">
            <input id="roster-search-input" class="input" type="search" placeholder="Search roll no or topic..." value="${esc(ui.rosterSearch)}" style="width:200px" />
            <select id="roster-flag-filter" class="select">
              <option value="ALL" ${ui.rosterFlagFilter === 'ALL' ? 'selected' : ''}>All Students</option>
              <option value="LOW_ATT" ${ui.rosterFlagFilter === 'LOW_ATT' ? 'selected' : ''}>Low Attendance (&lt; ${threshold}%)</option>
              <option value="UNCHECKED_JAN" ${ui.rosterFlagFilter === 'UNCHECKED_JAN' ? 'selected' : ''}>0 Jan Random Checks</option>
              <option value="PPT_PENDING" ${ui.rosterFlagFilter === 'PPT_PENDING' ? 'selected' : ''}>PPT Not Presented</option>
              <option value="PROJ_PENDING" ${ui.rosterFlagFilter === 'PROJ_PENDING' ? 'selected' : ''}>Project Pending</option>
            </select>
            <select id="roster-sort" class="select">
              <option value="roll" ${ui.rosterSort === 'roll' ? 'selected' : ''}>Sort: Roll No</option>
              <option value="att" ${ui.rosterSort === 'att' ? 'selected' : ''}>Sort: Attendance %</option>
              <option value="jan" ${ui.rosterSort === 'jan' ? 'selected' : ''}>Sort: Jan Checks</option>
              <option value="ms" ${ui.rosterSort === 'ms' ? 'selected' : ''}>Sort: Project Milestones</option>
            </select>
            <button class="btn btn-sm btn-outline" data-action="toggle-sort-dir">${ui.rosterSortDir === 'asc' ? '↑ Asc' : '↓ Desc'}</button>
          </div>
          <div class="toolbar-group">
            <button class="btn btn-sm btn-outline" data-action="add-student">+ Add Roll No.</button>
            <button class="btn btn-sm btn-outline" data-action="export-master-csv">Export CSV</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Roll No</th><th>Institute</th><th>Overall (FN+AN)</th><th>Jan / Feb / Mar (FN+AN)</th><th>Jan (Random)</th><th>PPT R1</th><th>PPT R2</th><th>Project Work</th><th></th></tr>
            </thead>
            <tbody>
              ${rows.map(({ s, att, janReg, jan, feb, mar }) => `
                <tr>
                  <td><button class="roll-link" data-open-roll="${esc(s.roll)}">${esc(s.roll)}</button></td>
                  <td><span class="badge ${s.institute === 'KOL' ? 'badge-kol' : 'badge-shl'}">${esc(getInstName(s.institute, true))}</span></td>
                  <td class="tabular">${att.pct !== null ? `<span class="badge ${att.pct < threshold ? 'badge-danger' : 'badge-success'}">${att.pct}% (${att.P}P/${att.A}A)</span>` : '<span class="field-hint">—</span>'}</td>
                  <td class="tabular" style="font-size:11px;white-space:nowrap">J:${janReg.pct !== null ? janReg.pct + '%' : '—'} • F:${feb.pct !== null ? feb.pct + '%' : '—'} • M:${mar.pct !== null ? mar.pct + '%' : '—'}</td>
                  <td class="tabular" style="font-size:12px">${jan.checked > 0 ? `${jan.P}P/${jan.A}A (${jan.checked}×)` : '<span class="field-hint">0×</span>'}</td>
                  <td><span class="badge ${s.ppt.round1.status === 'Presented' ? 'badge-success' : 'badge-neutral'}">${s.ppt.round1.status === 'Presented' ? '✓ Presented' : 'Not Presented'}</span></td>
                  <td><span class="badge ${s.ppt.round2.status === 'Presented' ? 'badge-success' : 'badge-neutral'}">${s.ppt.round2.status === 'Presented' ? '✓ Presented' : 'Not Presented'}</span></td>
                  <td><span class="badge ${getBadgeClassForProject(s.project.status)}">${esc(s.project.status)}</span></td>
                  <td style="text-align:right"><button class="btn btn-xs btn-outline" data-open-roll="${esc(s.roll)}">Profile</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  /* ---------------- View: Reports & Backup ---------------- */
  function renderReports() {
    const scopeLabel = ui.institute === 'ALL' ? 'Both Institutes (KOL + SHL)' : getInstName(ui.institute) + ' Only';
    const syncLabel = ui.institute === 'ALL' ? 'Original Excel Topics' : `${getInstName(ui.institute)} Excel Topics`;
    return `
      ${renderSeparateSplitBar('Choose Export Scope')}
      <div class="grid-2">
        <div class="card" style="margin:0">
          <div class="card-header"><div><h2 class="card-title">Excel-Compatible CSV Exports</h2><p class="card-subtitle">Active scope: <strong>${esc(scopeLabel)}</strong></p></div></div>
          <div style="display:flex;flex-direction:column;gap:10px">
            <button class="btn btn-outline" style="justify-content:space-between" data-action="export-master-csv"><span><strong>Master Report</strong> (Att P/A + PPT R1/R2 + Project)</span><span>CSV ↓</span></button>
            <button class="btn btn-outline" style="justify-content:space-between" data-action="export-sessions-csv"><span><strong>Attendance Log</strong> (P / A)</span><span>CSV ↓</span></button>
            <button class="btn btn-outline" style="justify-content:space-between" data-action="export-matrix-csv"><span><strong>Attendance Matrix</strong> (P / A)</span><span>CSV ↓</span></button>
            <button class="btn btn-outline" style="justify-content:space-between" data-action="export-ppt-csv"><span><strong>PPT R1 &amp; R2 Presented Report</strong></span><span>CSV ↓</span></button>
            <button class="btn btn-outline" style="justify-content:space-between" data-action="export-project-csv"><span><strong>Project Work Report</strong></span><span>CSV ↓</span></button>
            <button class="btn btn-outline" style="justify-content:space-between" data-action="export-fnan-summary-csv"><span><strong>Daily FN &amp; AN Summary</strong> (Institute-wise)</span><span>CSV ↓</span></button>
            <button class="btn btn-primary" style="justify-content:space-between;margin-top:4px" data-action="download-att-pdf"><span><strong>Download FN &amp; AN Attendance PDF</strong> (Pct, Daily &amp; Absentees)</span><span>PDF ↓</span></button>
            <button class="btn btn-outline" style="justify-content:space-between" data-action="goto-att-summary"><span><strong>Open Daily FN &amp; AN Summary View</strong></span><span>View →</span></button>
            <button class="btn btn-outline" style="justify-content:space-between" data-action="print-page"><span><strong>Print Current Page</strong></span><span>Print ⎙</span></button>
          </div>
        </div>

        <div class="card" style="margin:0">
          <div class="card-header"><div><h2 class="card-title">Full Backup, Restore &amp; Excel Sync</h2><p class="card-subtitle">Save weekly JSON backups to keep data safe</p></div></div>
          <div style="padding:10px 12px;border-radius:8px;background:var(--surface-subtle);border:1px solid var(--border);font-size:12px;margin-bottom:14px">
            <div><strong>Last Updated:</strong> ${fmtTimestamp(state.lastUpdated)}</div>
            <div><strong>Last Backup Exported:</strong> ${fmtTimestamp(state.lastBackupAt)}</div>
            <div><strong>Records:</strong> ${getFilteredStudents(ui.institute).length} roll nos • ${state.attendanceSessions.filter((s) => ui.institute === 'ALL' || s.institute === ui.institute).length} sessions • ${getStorageKB()} KB</div>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px">
            <button class="btn btn-success" data-action="export-json">Export Full Backup (.json)</button>
            <label class="btn btn-outline" style="cursor:pointer">Restore Backup (.json)<input id="import-json-input" type="file" accept=".json,application/json" hidden /></label>
          </div>
          <button class="btn btn-sm btn-outline" data-action="resync-excel-topics">Re-sync ${esc(syncLabel)}</button>
        </div>
      </div>

      <div class="card" style="margin-top:16px">
        <div class="card-header"><div><h2 class="card-title">Import CSV Updates (Optional)</h2><p class="card-subtitle">Update Roll Numbers or Project Work</p></div></div>
        <div class="grid-2" style="margin-bottom:0">
          <div style="border:1px solid var(--border);border-radius:10px;padding:12px">
            <div style="font-weight:700;font-size:13px;margin-bottom:4px">Roll Numbers CSV</div>
            <p class="field-hint" style="margin:0 0 10px">Columns: <code>RollNo,Institute</code> (<code>KOL</code> or <code>SHL</code>).</p>
            <label class="btn btn-xs btn-outline" style="cursor:pointer">Import Roll Nos<input id="import-roll-csv" type="file" accept=".csv,text/csv" hidden /></label>
          </div>
          <div style="border:1px solid var(--border);border-radius:10px;padding:12px">
            <div style="font-weight:700;font-size:13px;margin-bottom:4px">Project Work CSV</div>
            <p class="field-hint" style="margin:0 0 10px">Columns: <code>RollNo,Title,Status,Remarks</code>.</p>
            <label class="btn btn-xs btn-outline" style="cursor:pointer">Import Project CSV<input id="import-proj-csv" type="file" accept=".csv,text/csv" hidden /></label>
          </div>
        </div>
      </div>
    `;
  }

  /* ---------------- View: Settings ---------------- */
  function renderSettings() {
    const cfg = state.settings;
    return `
      <div class="grid-2">
        <div class="card" style="margin:0">
          <div class="card-header"><h2 class="card-title">Course &amp; Class Timing Settings</h2></div>
          <form id="settings-form" class="form-grid">
            <div class="form-field full"><label for="cfg-batch">Batch Label</label><input id="cfg-batch" class="input" value="${esc(cfg.batchName)}" /></div>
            ${ui.institute !== 'SHL' ? `<div class="form-field ${ui.institute === 'KOL' ? 'full' : ''}"><label for="cfg-kol-name">RLI Kolkata Display Name</label><input id="cfg-kol-name" class="input" value="${esc(cfg.institutes.KOL.name)}" /></div>` : ''}
            ${ui.institute !== 'KOL' ? `<div class="form-field ${ui.institute === 'SHL' ? 'full' : ''}"><label for="cfg-shl-name">RLI Shillong Display Name</label><input id="cfg-shl-name" class="input" value="${esc(cfg.institutes.SHL.name)}" /></div>` : ''}
            <div class="form-field full"><label for="cfg-threshold">Attendance Alert Threshold (%)</label><input id="cfg-threshold" class="input" type="number" min="1" max="100" value="${esc(cfg.attendanceThreshold)}" /></div>
            <div class="form-field"><label for="cfg-fn-time">Default Morning (FN) Time</label><input id="cfg-fn-time" class="input" type="time" value="${esc(cfg.fnDefaultTime)}" /></div>
            <div class="form-field"><label for="cfg-an-time">Default Afternoon (AN) Time</label><input id="cfg-an-time" class="input" type="time" value="${esc(cfg.anDefaultTime)}" /></div>
            <div class="form-field"><label for="cfg-rand-start">Class Timing Start</label><input id="cfg-rand-start" class="input" type="time" value="${esc(cfg.randomWindowStart)}" /></div>
            <div class="form-field"><label for="cfg-rand-end">Class Timing End</label><input id="cfg-rand-end" class="input" type="time" value="${esc(cfg.randomWindowEnd)}" /></div>
            <div class="form-field full"><button type="submit" class="btn btn-primary">Save Settings</button></div>
          </form>
        </div>

        <div style="display:flex;flex-direction:column;gap:16px">
          <div class="card" style="margin:0">
            <div class="card-header"><h2 class="card-title">Optional Local Coordinator PIN</h2></div>
            <p style="font-size:12px;color:var(--text-secondary);margin-top:0">Status: <strong class="badge ${cfg.pinHash ? 'badge-success' : 'badge-neutral'}">${cfg.pinHash ? 'PIN Enabled' : 'Disabled'}</strong></p>
            <form id="pin-form" style="display:flex;gap:8px;flex-wrap:wrap">
              <input id="new-pin-input" class="input" type="password" inputmode="numeric" placeholder="Enter 4–8 digit PIN" style="flex:1;min-width:150px" />
              <button type="submit" class="btn btn-outline">${cfg.pinHash ? 'Update PIN' : 'Enable PIN'}</button>
              ${cfg.pinHash ? '<button type="button" class="btn btn-outline" data-action="remove-pin">Disable</button>' : ''}
            </form>
          </div>

          <div class="card" style="margin:0;border-color:var(--danger-border)">
            <div class="card-header"><h2 class="card-title" style="color:var(--danger)">Demo, Topic Sync &amp; Data Reset</h2></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn btn-outline" data-action="resync-excel-topics">Re-sync Excel Topics</button>
              <button class="btn btn-outline" data-action="load-demo">Load Sample Demo Data</button>
              <button class="btn btn-danger" data-action="factory-reset">Reset All Data to Fresh</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  /* ---------------- Slide-Over Student Drawer ---------------- */
  function openDrawer(roll) {
    const stu = getStudent(roll);
    if (!stu || (ui.institute !== 'ALL' && stu.institute !== ui.institute)) {
      toast(`Roll number "${roll}" is not in the active institute view.`, 'warning');
      return;
    }
    ui.drawerRoll = roll;
    document.getElementById('drawer-backdrop').classList.remove('hidden');
    document.getElementById('student-drawer').classList.remove('hidden');
    renderDrawerContent(roll);
  }
  function closeDrawer() {
    ui.drawerRoll = null;
    document.getElementById('drawer-backdrop').classList.add('hidden');
    document.getElementById('student-drawer').classList.add('hidden');
  }

  function renderDrawerPptBlock(s, roundKey, label) {
    const r = s.ppt[roundKey];
    return `
      <div class="drawer-section">
        <h3>
          <span>PPT ${label}</span>
          <button class="btn btn-xs btn-outline no-print" data-edit-ppt="${esc(s.roll)}" data-edit-round="${roundKey}">Note</button>
        </h3>
        <div style="margin-bottom:8px">
          ${r.category ? `<span class="topic-cat-tag ${getCategoryTagClass(r.category)}">${esc(r.category)}</span><br/>` : ''}
          <div class="kv-val">${esc(r.topic || '—')}</div>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
          ${renderPptToggleBtn(s.roll, roundKey, r.status)}
          <input type="date" class="input ppt-date-input" value="${esc(r.presentedDate)}" data-ppt-date="${esc(s.roll)}" data-ppt-round="${roundKey}" aria-label="${esc(label)} presentation date for ${esc(s.roll)}" title="Enter presentation date" />
        </div>
        ${r.remarks ? `<div class="field-hint" style="margin-top:6px">Note: ${esc(r.remarks)}</div>` : ''}
      </div>
    `;
  }

  function renderDrawerContent(roll) {
    const s = getStudent(roll);
    if (!s) return;
    document.getElementById('drawer-roll').textContent = s.roll;
    const badge = document.getElementById('drawer-inst-badge');
    badge.textContent = getInstName(s.institute);
    badge.className = `badge ${s.institute === 'KOL' ? 'badge-kol' : 'badge-shl'}`;

    const overall = calcAttendanceForStudent(roll, 'ALL', 'regular');
    const allEntries = calcAttendanceForStudent(roll, 'ALL').entries;
    const janReg = calcAttendanceForStudent(roll, '2027-01', 'regular');
    const jan = calcAttendanceForStudent(roll, '2027-01', 'random');
    const feb = calcAttendanceForStudent(roll, '2027-02', 'regular');
    const mar = calcAttendanceForStudent(roll, '2027-03', 'regular');
    const msCount = getMilestoneCount(s.project);
    const projLink = safeUrl(s.project.link);

    document.getElementById('drawer-body').innerHTML = `
      <div class="drawer-section">
        <h3>Attendance Summary (FN+AN Mandatory • P / A)</h3>
        <div class="grid-3" style="margin-bottom:10px;gap:8px">
          <div style="background:var(--surface-subtle);border:1px solid var(--border);border-radius:8px;padding:8px 10px">
            <div class="kv-label">Overall (FN+AN)</div>
            <div style="font-size:18px;font-weight:800" class="tabular">${overall.pct !== null ? overall.pct + '%' : '—'}</div>
            <div class="field-hint tabular">${overall.P} P / ${overall.A} A</div>
          </div>
          <div style="background:var(--surface-subtle);border:1px solid var(--border);border-radius:8px;padding:8px 10px">
            <div class="kv-label">Jan / Feb / Mar</div>
            <div style="font-size:12px;font-weight:700;margin-top:3px" class="tabular">J: ${janReg.pct !== null ? janReg.pct + '%' : '—'}</div>
            <div class="field-hint tabular">F: ${feb.pct !== null ? feb.pct + '%' : '—'} • M: ${mar.pct !== null ? mar.pct + '%' : '—'}</div>
          </div>
          <div style="background:var(--surface-subtle);border:1px solid var(--border);border-radius:8px;padding:8px 10px">
            <div class="kv-label">Jan Random Checks</div>
            <div style="font-size:18px;font-weight:800" class="tabular">${jan.checked}×</div>
            <div class="field-hint tabular">${jan.pct !== null ? jan.pct + '% (' + jan.P + 'P/' + jan.A + 'A)' : 'Unchecked'}</div>
          </div>
        </div>
        ${allEntries.length === 0
          ? `<div class="field-hint">No attendance checks recorded for ${esc(s.roll)} yet.</div>`
          : `<div class="table-wrap" style="max-height:175px"><table><thead><tr><th>Date &amp; Time</th><th>Session</th><th>Status</th></tr></thead><tbody>
              ${[...allEntries].reverse().map((e) => `<tr><td class="tabular" style="font-size:11px">${fmtDate(e.date)} • ${fmtTime12(e.time)}</td><td style="font-size:11px">${esc(e.label)}</td><td><span class="badge ${e.status === 'P' ? 'badge-success' : 'badge-danger'}">${e.status === 'P' ? 'Present' : 'Absent'}</span></td></tr>`).join('')}
            </tbody></table></div>`
        }
      </div>

      ${renderDrawerPptBlock(s, 'round1', 'Round 1')}
      ${renderDrawerPptBlock(s, 'round2', 'Round 2')}

      <div class="drawer-section">
        <h3><span>Project Work</span><button class="btn btn-xs btn-outline no-print" data-edit-proj="${esc(s.roll)}">Edit</button></h3>
        <div class="kv-grid" style="margin-bottom:10px">
          <div style="grid-column:1 / -1"><div class="kv-label">Title</div><div class="kv-val">${esc(s.project.title || 'Not entered')}</div></div>
          <div style="grid-column:1 / -1"><div class="kv-label">Stage</div><div class="kv-val"><span class="badge ${getBadgeClassForProject(s.project.status)}">${esc(s.project.status)}</span></div></div>
          ${projLink ? `<div style="grid-column:1 / -1"><div class="kv-label">Report Link</div><div class="kv-val"><a href="${esc(projLink)}" target="_blank" rel="noopener noreferrer">${esc(projLink)}</a></div></div>` : ''}
          ${s.project.remarks ? `<div style="grid-column:1 / -1"><div class="kv-label">Remarks</div><div class="kv-val">${esc(s.project.remarks)}</div></div>` : ''}
        </div>
      </div>

      <div class="drawer-section">
        <h3>Coordinator Notes</h3>
        <textarea id="drawer-notes-input" class="textarea" placeholder="Add generic academic remarks (no PII)...">${esc(s.notes || '')}</textarea>
        <div style="margin-top:8px;display:flex;justify-content:flex-end" class="no-print">
          <button class="btn btn-sm btn-primary" data-action="save-drawer-notes" data-roll="${esc(s.roll)}">Save Note</button>
        </div>
      </div>
    `;
  }

  /* ---------------- Modals ---------------- */
  function openModal(title, html) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = html;
    document.getElementById('modal-backdrop').classList.remove('hidden');
  }
  function closeModal() {
    document.getElementById('modal-backdrop').classList.add('hidden');
    document.getElementById('modal-body').innerHTML = '';
  }

  function openNewRandomCheckModal(defaultInst = ui.attInstitute) {
    const existingCount = state.attendanceSessions.filter((s) => s.institute === defaultInst && s.date === ui.attDate && s.type === 'random').length;
    const maxN = state.students.filter((s) => s.institute === defaultInst).length;
    const winStart = state.settings.randomWindowStart || '10:00';
    const winEnd = state.settings.randomWindowEnd || '18:00';

    openModal(`New Random Spot Check — ${getInstName(defaultInst)}`, `
      <form id="new-random-form" class="form-grid">
        <div class="form-field">
          <label for="nr-inst">Institute</label>
          <select id="nr-inst" class="select">
            ${ui.institute !== 'SHL' ? `<option value="KOL" ${defaultInst === 'KOL' ? 'selected' : ''}>${esc(getInstName('KOL'))} (48)</option>` : ''}
            ${ui.institute !== 'KOL' ? `<option value="SHL" ${defaultInst === 'SHL' ? 'selected' : ''}>${esc(getInstName('SHL'))} (50)</option>` : ''}
          </select>
        </div>
        <div class="form-field">
          <label for="nr-date">Date</label>
          <input id="nr-date" class="input" type="date" value="${esc(ui.attDate)}" min="2027-01-01" max="2027-03-31" required />
        </div>
        <div class="form-field">
          <label for="nr-time">Check Time (${fmtTime12(winStart)}–${fmtTime12(winEnd)})</label>
          <div style="display:flex;gap:6px">
            <input id="nr-time" class="input" type="time" min="${winStart}" max="${winEnd}" value="${getClampedClassTime()}" style="flex:1" required />
            <button type="button" class="btn btn-sm btn-outline" id="nr-pick-rand-time">🎲 Random</button>
          </div>
        </div>
        <div class="form-field">
          <label for="nr-count">Number of Random Students</label>
          <input id="nr-count" class="input" type="number" min="1" max="${maxN}" value="10" required />
          <div style="display:flex;gap:4px;margin-top:4px;flex-wrap:wrap">
            ${[5, 8, 10, 12, 15, 20].map((k) => `<button type="button" class="btn btn-xs btn-outline nr-size-btn" data-size="${k}">${k}</button>`).join('')}
          </div>
        </div>
        <div class="form-field">
          <label for="nr-mode">Selection Method</label>
          <select id="nr-mode" class="select">
            <option value="fair-random">Smart Fair Random (prefer least-checked)</option>
            <option value="pure-random">Pure Uniform Random</option>
          </select>
        </div>
        <div class="form-field">
          <label for="nr-label">Session Label</label>
          <input id="nr-label" class="input" value="Spot Check #${existingCount + 1}" required />
        </div>
        <div class="form-field full">
          <label for="nr-topic">Lecture Note (Optional)</label>
          <input id="nr-topic" class="input" placeholder="e.g., Industrial Hygiene Lecture" />
        </div>
        <div class="form-field full">
          <div class="modal-footer" style="margin-top:6px;padding-top:12px">
            <button type="button" class="btn btn-outline" data-action="close-modal">Cancel</button>
            <button type="submit" class="btn btn-primary">Generate Random Check</button>
          </div>
        </div>
      </form>
    `);

    document.getElementById('nr-pick-rand-time').addEventListener('click', () => {
      document.getElementById('nr-time').value = pickRandomTimeInWindow();
    });
    document.querySelectorAll('.nr-size-btn').forEach((btn) => {
      btn.addEventListener('click', () => { document.getElementById('nr-count').value = btn.dataset.size; });
    });
    document.getElementById('new-random-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const inst = document.getElementById('nr-inst').value;
      const date = document.getElementById('nr-date').value;
      const time = document.getElementById('nr-time').value;
      const count = Number(document.getElementById('nr-count').value);
      const mode = document.getElementById('nr-mode').value;
      const label = document.getElementById('nr-label').value.trim() || 'Spot Check';
      const topic = document.getElementById('nr-topic').value.trim();

      const selected = pickRandomStudents(inst, count, mode);
      const records = {};
      selected.forEach((r) => (records[r] = 'P'));
      const sess = { id: uid('rnd'), institute: inst, date, time, type: 'random', label, selectionMode: mode, topic, records };
      state.attendanceSessions.push(sess);
      saveState();

      ui.view = 'attendance'; ui.attSubtab = 'mark'; ui.attInstitute = inst; ui.attDate = date; ui.attSessionId = sess.id;
      closeModal(); render();
      toast(`Created "${label}" for ${getInstName(inst)} at ${fmtTime12(time)} (${selected.length} random students).`, 'success');
    });
  }

  function openOrCreateTwiceSession(type, inst = ui.attInstitute, date = ui.attDate) {
    let sess = state.attendanceSessions.find((s) => s.institute === inst && s.date === date && s.type === type);
    if (!sess) {
      const records = {};
      state.students.filter((s) => s.institute === inst).forEach((s) => (records[s.roll] = 'P'));
      sess = {
        id: uid(type.toLowerCase()), institute: inst, date,
        time: type === 'FN' ? (state.settings.fnDefaultTime || '10:00') : (state.settings.anDefaultTime || '14:30'),
        type, label: type === 'FN' ? 'Morning Session (FN)' : 'Afternoon Session (AN)',
        selectionMode: 'full', topic: '', records
      };
      state.attendanceSessions.push(sess);
      saveState();
      toast(`Started ${sess.label} for ${getInstName(inst)}.`, 'success');
    }
    ui.attTwiceType = type; ui.attSessionId = sess.id; ui.attSubtab = 'mark'; render();
  }

  function createFullCheckForDate() {
    const inst = ui.attInstitute, date = ui.attDate;
    const existing = state.attendanceSessions.filter((s) => s.institute === inst && s.date === date).length;
    const records = {};
    state.students.filter((s) => s.institute === inst).forEach((s) => (records[s.roll] = 'P'));
    const sess = {
      id: uid('full'), institute: inst, date, time: getClampedClassTime(),
      type: 'random', label: `Full Roll Call #${existing + 1}`, selectionMode: 'full', topic: '', records
    };
    state.attendanceSessions.push(sess);
    saveState(); ui.attSessionId = sess.id; render();
    toast(`Created Full Roll Call for ${getInstName(inst)}.`, 'success');
  }

  function openEditSessionMetaModal(sessionId) {
    const sess = state.attendanceSessions.find((s) => s.id === sessionId);
    if (!sess) return;
    openModal('Edit Session Details', `
      <form id="edit-session-form" class="form-grid">
        <div class="form-field"><label for="es-label">Label</label><input id="es-label" class="input" value="${esc(sess.label)}" required /></div>
        <div class="form-field"><label for="es-time">Time</label><input id="es-time" class="input" type="time" value="${esc(sess.time)}" required /></div>
        <div class="form-field full"><label for="es-topic">Topic / Note</label><input id="es-topic" class="input" value="${esc(sess.topic || '')}" /></div>
        <div class="form-field full"><div class="modal-footer" style="margin-top:6px;padding-top:12px"><button type="button" class="btn btn-outline" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Save</button></div></div>
      </form>
    `);
    document.getElementById('edit-session-form').addEventListener('submit', (e) => {
      e.preventDefault();
      sess.label = document.getElementById('es-label').value.trim() || sess.label;
      sess.time = document.getElementById('es-time').value;
      sess.topic = document.getElementById('es-topic').value.trim();
      saveState(); closeModal(); render();
      toast('Session details updated.', 'success');
    });
  }

  function openEditPptModal(roll, roundKey = 'round1') {
    const s = getStudent(roll);
    if (!s) return;
    const r = s.ppt[roundKey];
    const rLabel = roundKey === 'round2' ? 'Round 2' : 'Round 1';
    openModal(`PPT ${rLabel} — ${s.roll} (${getInstName(s.institute)})`, `
      <form id="edit-ppt-form" class="form-grid">
        <div class="form-field full">
          <label>Assigned Topic</label>
          <div style="padding:8px 10px;border-radius:6px;background:var(--surface-subtle);border:1px solid var(--border);font-size:13px">
            ${r.category ? `<span class="topic-cat-tag ${getCategoryTagClass(r.category)}">${esc(r.category)}</span><br/>` : ''}
            <strong>${esc(r.topic || '—')}</strong>
          </div>
        </div>
        <div class="form-field">
          <label for="ep-status">Presentation Status</label>
          <select id="ep-status" class="select">
            <option value="Not Presented" ${r.status !== 'Presented' ? 'selected' : ''}>Not Presented</option>
            <option value="Presented" ${r.status === 'Presented' ? 'selected' : ''}>Presented</option>
          </select>
        </div>
        <div class="form-field">
          <label for="ep-pres">Date Presented</label>
          <input id="ep-pres" class="input" type="date" value="${esc(r.presentedDate)}" />
        </div>
        <div class="form-field full">
          <label for="ep-remarks">Optional Note</label>
          <textarea id="ep-remarks" class="textarea" placeholder="Add brief note if needed...">${esc(r.remarks)}</textarea>
        </div>
        <div class="form-field full">
          <div class="modal-footer" style="margin-top:6px;padding-top:12px">
            <button type="button" class="btn btn-outline" data-action="close-modal">Cancel</button>
            <button type="submit" class="btn btn-primary">Save</button>
          </div>
        </div>
      </form>
    `);
    document.getElementById('edit-ppt-form').addEventListener('submit', (e) => {
      e.preventDefault();
      r.status = document.getElementById('ep-status').value;
      r.presentedDate = document.getElementById('ep-pres').value || '';
      r.remarks = document.getElementById('ep-remarks').value.trim();
      saveState(); closeModal(); render();
      toast(`${s.roll} PPT ${rLabel}: ${r.status}`, 'success');
    });
  }

  function openEditProjectModal(roll) {
    const s = getStudent(roll);
    if (!s) return;
    openModal(`Edit Project Work — ${s.roll} (${getInstName(s.institute)})`, `
      <form id="edit-proj-form" class="form-grid">
        <div class="form-field full"><label for="epr-title">Project Title</label><input id="epr-title" class="input" value="${esc(s.project.title)}" /></div>
        <div class="form-field full"><label for="epr-status">Stage</label><select id="epr-status" class="select">${PROJECT_STATUSES.map((st) => `<option value="${esc(st)}" ${s.project.status === st ? 'selected' : ''}>${esc(st)}</option>`).join('')}</select></div>
        <div class="form-field"><label for="epr-due">Target Due Date</label><input id="epr-due" class="input" type="date" value="${esc(s.project.dueDate)}" /></div>
        <div class="form-field"><label for="epr-sub">Submitted Date</label><input id="epr-sub" class="input" type="date" value="${esc(s.project.submittedDate)}" /></div>
        <div class="form-field full"><label for="epr-link">Report Link (URL)</label><input id="epr-link" class="input" type="url" value="${esc(s.project.link)}" placeholder="https://..." /></div>
        <div class="form-field full"><label for="epr-remarks">Remarks</label><textarea id="epr-remarks" class="textarea">${esc(s.project.remarks)}</textarea></div>
        <div class="form-field full"><div class="modal-footer" style="margin-top:6px;padding-top:12px"><button type="button" class="btn btn-outline" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Save Project</button></div></div>
      </form>
    `);
    document.getElementById('edit-proj-form').addEventListener('submit', (e) => {
      e.preventDefault();
      s.project.title = document.getElementById('epr-title').value.trim();
      s.project.status = document.getElementById('epr-status').value;
      s.project.dueDate = document.getElementById('epr-due').value;
      s.project.submittedDate = document.getElementById('epr-sub').value;
      s.project.link = document.getElementById('epr-link').value.trim();
      s.project.remarks = document.getElementById('epr-remarks').value.trim();
      saveState(); closeModal(); render();
      toast(`Project saved for ${s.roll}.`, 'success');
    });
  }

  function openBulkProjDueModal() {
    openModal('Set Bulk Due Date — Project Work', `
      <form id="bulk-due-form" class="form-grid">
        <div class="form-field"><label for="bd-inst">Apply To</label><select id="bd-inst" class="select">
          ${ui.institute !== 'SHL' ? `<option value="KOL" ${ui.institute === 'KOL' ? 'selected' : ''}>${esc(getInstName('KOL'))} Only</option>` : ''}
          ${ui.institute !== 'KOL' ? `<option value="SHL" ${ui.institute === 'SHL' ? 'selected' : ''}>${esc(getInstName('SHL'))} Only</option>` : ''}
          ${ui.institute === 'ALL' ? '<option value="ALL">Both Institutes</option>' : ''}
        </select></div>
        <div class="form-field"><label for="bd-date">Due Date</label><input id="bd-date" class="input" type="date" value="2027-03-25" required /></div>
        <div class="form-field full"><div class="modal-footer" style="margin-top:6px;padding-top:12px"><button type="button" class="btn btn-outline" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Apply</button></div></div>
      </form>
    `);
    document.getElementById('bulk-due-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const inst = document.getElementById('bd-inst').value;
      const dt = document.getElementById('bd-date').value;
      getFilteredStudents(inst).forEach((s) => { s.project.dueDate = dt; });
      saveState(); closeModal(); render();
      toast(`Project due date updated to ${fmtDate(dt)}.`, 'success');
    });
  }

  function openAddStudentModal() {
    openModal('Add Roll Number', `
      <form id="add-stu-form" class="form-grid">
        <div class="form-field"><label for="as-roll">Roll Number (No Name/PII)</label><input id="as-roll" class="input" placeholder="e.g., KOL-49" required /></div>
        <div class="form-field"><label for="as-inst">Institute</label><select id="as-inst" class="select">
          ${ui.institute !== 'SHL' ? `<option value="KOL" ${ui.institute === 'KOL' ? 'selected' : ''}>${esc(getInstName('KOL'))}</option>` : ''}
          ${ui.institute !== 'KOL' ? `<option value="SHL" ${ui.institute === 'SHL' ? 'selected' : ''}>${esc(getInstName('SHL'))}</option>` : ''}
        </select></div>
        <div class="form-field full"><div class="modal-footer" style="margin-top:6px;padding-top:12px"><button type="button" class="btn btn-outline" data-action="close-modal">Cancel</button><button type="submit" class="btn btn-primary">Add Student</button></div></div>
      </form>
    `);
    document.getElementById('add-stu-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const roll = document.getElementById('as-roll').value.trim().toUpperCase();
      const inst = document.getElementById('as-inst').value;
      if (!roll) return;
      if (getStudent(roll)) { toast(`Roll number ${roll} already exists.`, 'error'); return; }
      state.students.push(createEmptyStudent(roll, inst));
      state.students.sort((a, b) => a.roll.localeCompare(b.roll));
      saveState(); closeModal(); render();
      toast(`Added ${roll} to ${getInstName(inst)}.`, 'success');
    });
  }

  /* ---------------- CSV & JSON Export / Import ---------------- */
  function csvCell(v) {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  function downloadFile(filename, content, mime = 'text/csv;charset=utf-8;') {
    const bom = mime.startsWith('text/csv') ? '\uFEFF' : '';
    const blob = new Blob([bom + content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  }
  function parseCsv(text) {
    const rows = []; let row = [], field = '', inQuotes = false;
    const clean = text.replace(/^\uFEFF/, '');
    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i], next = clean[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') { field += '"'; i++; }
        else if (ch === '"') inQuotes = false;
        else field += ch;
      } else {
        if (ch === '"') inQuotes = true;
        else if (ch === ',') { row.push(field.trim()); field = ''; }
        else if (ch === '\n' || (ch === '\r' && next === '\n')) {
          row.push(field.trim()); if (row.some((c) => c !== '')) rows.push(row);
          row = []; field = ''; if (ch === '\r') i++;
        } else if (ch !== '\r') field += ch;
      }
    }
    row.push(field.trim()); if (row.some((c) => c !== '')) rows.push(row);
    return rows;
  }
  function scopeTag() { return ui.institute === 'ALL' ? 'Combined' : ui.institute; }
  function dateStamp() { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }

  function exportMasterCsv() {
    const header = [
      'RollNo', 'Institute', 'Overall_FN_AN_Present', 'Overall_FN_AN_Absent', 'Overall_FN_AN_Pct',
      'Jan_FN_AN_Pct', 'Feb_FN_AN_Pct', 'Mar_FN_AN_Pct', 'Jan_Random_Checks', 'Jan_Random_Pct',
      'PPT_R1_Category', 'PPT_R1_Topic', 'PPT_R1_Status', 'PPT_R1_PresentedDate',
      'PPT_R2_Module', 'PPT_R2_Topic', 'PPT_R2_Status', 'PPT_R2_PresentedDate',
      'Project_Title', 'Project_Status'
    ];
    const lines = [header.map(csvCell).join(',')];
    getFilteredStudents(ui.institute).forEach((s) => {
      const all = calcAttendanceForStudent(s.roll, 'ALL', 'regular');
      const janReg = calcAttendanceForStudent(s.roll, '2027-01', 'regular');
      const janRnd = calcAttendanceForStudent(s.roll, '2027-01', 'random');
      const feb = calcAttendanceForStudent(s.roll, '2027-02', 'regular');
      const mar = calcAttendanceForStudent(s.roll, '2027-03', 'regular');
      lines.push([
        s.roll, getInstName(s.institute), all.P, all.A, all.pct ?? '',
        janReg.pct ?? '', feb.pct ?? '', mar.pct ?? '', janRnd.checked, janRnd.pct ?? '',
        s.ppt.round1.category, s.ppt.round1.topic, s.ppt.round1.status, s.ppt.round1.presentedDate,
        s.ppt.round2.category, s.ppt.round2.topic, s.ppt.round2.status, s.ppt.round2.presentedDate,
        s.project.title, s.project.status
      ].map(csvCell).join(','));
    });
    downloadFile(`AFIH_Master_${scopeTag()}_${dateStamp()}.csv`, lines.join('\n'));
    toast(`Master CSV downloaded (${scopeTag()}).`, 'success');
  }

  function exportSessionsCsv() {
    const header = ['SessionID', 'Date', 'Time', 'Institute', 'Type', 'Label', 'Topic', 'RollNo', 'Status'];
    const lines = [header.map(csvCell).join(',')];
    state.attendanceSessions
      .filter((s) => ui.institute === 'ALL' || s.institute === ui.institute)
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
      .forEach((s) => {
        Object.entries(s.records || {}).sort().forEach(([roll, st]) => {
          lines.push([s.id, s.date, s.time, getInstName(s.institute), s.type, s.label, s.topic || '', roll, st === 'P' ? 'Present' : 'Absent'].map(csvCell).join(','));
        });
      });
    downloadFile(`AFIH_Attendance_PA_${scopeTag()}_${dateStamp()}.csv`, lines.join('\n'));
    toast(`Attendance Log CSV downloaded (${scopeTag()}).`, 'success');
  }

  function exportMatrixCsv() {
    const inst = ui.institute === 'ALL' ? ui.attInstitute : ui.institute;
    const students = state.students.filter((s) => s.institute === inst);
    const sessions = state.attendanceSessions
      .filter((s) => s.institute === inst && (ui.attMatrixMonth === 'ALL' || s.date.startsWith(ui.attMatrixMonth)))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const header = ['RollNo', 'Present', 'Absent', 'Pct', ...sessions.map((s) => `${s.date} ${s.time} ${s.type}`)];
    const lines = [header.map(csvCell).join(',')];
    students.forEach((stu) => {
      const att = calcAttendanceForStudent(stu.roll, ui.attMatrixMonth);
      lines.push([stu.roll, att.P, att.A, att.pct ?? '', ...sessions.map((s) => { const v = s.records && s.records[stu.roll]; return v ? (v === 'P' ? 'P' : 'A') : ''; })].map(csvCell).join(','));
    });
    downloadFile(`AFIH_Matrix_${inst}_${dateStamp()}.csv`, lines.join('\n'));
    toast(`Matrix CSV downloaded (${inst}).`, 'success');
  }

  function exportPptCsv() {
    const header = [
      'RollNo', 'Institute',
      'R1_Category', 'R1_Topic', 'R1_Status', 'R1_PresentedDate', 'R1_Remarks',
      'R2_Module', 'R2_Topic', 'R2_Status', 'R2_PresentedDate', 'R2_Remarks'
    ];
    const lines = [header.map(csvCell).join(',')];
    getFilteredStudents(ui.institute).forEach((s) => {
      const r1 = s.ppt.round1, r2 = s.ppt.round2;
      lines.push([
        s.roll, getInstName(s.institute),
        r1.category, r1.topic, r1.status, r1.presentedDate, r1.remarks,
        r2.category, r2.topic, r2.status, r2.presentedDate, r2.remarks
      ].map(csvCell).join(','));
    });
    downloadFile(`AFIH_PPT_Status_${scopeTag()}_${dateStamp()}.csv`, lines.join('\n'));
    toast(`PPT CSV downloaded (${scopeTag()}).`, 'success');
  }

  function exportProjectCsv() {
    const header = ['RollNo', 'Institute', 'Title', 'DueDate', 'SubmittedDate', 'Status', 'Link', 'Remarks'];
    const lines = [header.map(csvCell).join(',')];
    getFilteredStudents(ui.institute).forEach((s) => {
      lines.push([s.roll, getInstName(s.institute), s.project.title, s.project.dueDate, s.project.submittedDate, s.project.status, s.project.link, s.project.remarks].map(csvCell).join(','));
    });
    downloadFile(`AFIH_Project_Work_${scopeTag()}_${dateStamp()}.csv`, lines.join('\n'));
    toast(`Project Work CSV downloaded (${scopeTag()}).`, 'success');
  }

  function exportJsonBackup() {
    state.lastBackupAt = new Date().toISOString();
    saveState();
    downloadFile(`AFIH_Portal_Backup_${dateStamp()}.json`, JSON.stringify(state, null, 2), 'application/json');
    render();
    toast('Full JSON backup exported.', 'success');
  }

  function handleJsonImport(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || !Array.isArray(parsed.students) || !Array.isArray(parsed.attendanceSessions)) throw new Error();
        if (!confirm(`Restore backup with ${parsed.students.length} roll nos and ${parsed.attendanceSessions.length} sessions?`)) return;
        // Normalize imported records to P/A and Presented/Not Presented
        parsed.students.forEach((s) => {
          if (s.ppt && s.ppt.round1) s.ppt.round1.status = normalizePptStatus(s.ppt.round1.status);
          if (s.ppt && s.ppt.round2) s.ppt.round2.status = normalizePptStatus(s.ppt.round2.status);
          if (s.project) s.project.status = normalizeProjectStatus(s.project.status);
        });
        parsed.attendanceSessions.forEach((sess) => {
          Object.keys(sess.records || {}).forEach((r) => { sess.records[r] = sess.records[r] === 'P' ? 'P' : 'A'; });
        });
        state = parsed;
        saveState(); ui.unlocked = !state.settings.pinHash; applyLockScreen(); render();
        toast('Backup restored.', 'success');
      } catch {
        toast('Invalid JSON backup file.', 'error');
      }
    };
    reader.readAsText(file);
  }

  function handleCsvImport(file, kind) {
    const reader = new FileReader();
    reader.onload = () => {
      const rows = parseCsv(String(reader.result));
      if (rows.length < 2) { toast('CSV file is empty.', 'warning'); return; }
      const headers = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
      const col = (name) => headers.indexOf(name);
      let updated = 0;
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        const roll = (r[col('rollno')] || r[0] || '').trim().toUpperCase();
        if (!roll) continue;
        if (kind === 'roll') {
          const instRaw = (r[col('institute')] || r[1] || '').toUpperCase();
          const inst = instRaw.includes('SHL') || instRaw.includes('SHILLONG') ? 'SHL' : 'KOL';
          if (!getStudent(roll)) { state.students.push(createEmptyStudent(roll, inst)); updated++; }
        } else if (kind === 'proj') {
          const s = getStudent(roll); if (!s) continue;
          if (col('title') >= 0 && r[col('title')]) s.project.title = r[col('title')];
          if (col('status') >= 0 && r[col('status')]) s.project.status = normalizeProjectStatus(r[col('status')]);
          if (col('remarks') >= 0 && r[col('remarks')]) s.project.remarks = r[col('remarks')];
          updated++;
        }
      }
      if (kind === 'roll') state.students.sort((a, b) => a.roll.localeCompare(b.roll));
      saveState(); render();
      toast(`Imported ${updated} record(s).`, 'success');
    };
    reader.readAsText(file);
  }

  /* ---------------- Lock Screen ---------------- */
  function applyLockScreen() {
    const locked = !ui.unlocked;
    const screen = document.getElementById('lock-screen');
    screen.classList.toggle('hidden', !locked);
    screen.setAttribute('aria-hidden', String(!locked));
    if (locked) {
      const u = document.getElementById('unlock-userid');
      if (u) setTimeout(() => u.focus(), 60);
    }
  }

  /* ---------------- Events ---------------- */
  function bindEvents() {
    // Unlock Web Audio on first user interaction so hourly chimes play reliably
    document.addEventListener('pointerdown', unlockAudioCtx, { once: true });
    document.addEventListener('keydown', unlockAudioCtx, { once: true });

    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => setView(btn.dataset.view));
    });
    document.getElementById('sidebar-open').addEventListener('click', () => {
      if (window.innerWidth > 820) {
        document.body.classList.toggle('sidebar-collapsed');
      } else {
        document.getElementById('sidebar').classList.add('open');
        document.getElementById('sidebar-backdrop').classList.remove('hidden');
      }
    });
    const closeSb = () => {
      if (window.innerWidth > 820) {
        document.body.classList.add('sidebar-collapsed');
      }
      document.getElementById('sidebar').classList.remove('open');
      document.getElementById('sidebar-backdrop').classList.add('hidden');
    };
    document.getElementById('sidebar-close').addEventListener('click', closeSb);
    document.getElementById('sidebar-backdrop').addEventListener('click', closeSb);

    document.querySelectorAll('.ws-btn').forEach((btn) => {
      btn.addEventListener('click', () => setInstituteWorkspace(btn.dataset.institute));
    });

    // Bidirectional sync when clicking Both / Kolkata / Shillong inside GIS map iframe
    window.addEventListener('message', (e) => {
      if (!e.data || e.data.type !== 'AFIH_MAP_INST_CHANGED') return;
      const next = e.data.inst;
      if (['ALL', 'KOL', 'SHL'].includes(next) && next !== ui.institute) {
        setInstituteWorkspace(next, false);
      }
    });

    const quickInput = document.getElementById('quick-roll-search');
    quickInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const val = quickInput.value.trim().toUpperCase();
        if (val) { openDrawer(val); quickInput.value = ''; }
      }
    });
    quickInput.addEventListener('change', () => {
      const val = quickInput.value.trim().toUpperCase();
      if (getStudent(val)) { openDrawer(val); quickInput.value = ''; }
    });

    document.getElementById('clear-demo-btn').addEventListener('click', () => {
      if (!confirm('Clear demo preview and keep real Excel PPT Round 1 & Round 2 topics?')) return;
      state = createDefaultState(); saveState(); ui.attSessionId = null; render();
      toast('Demo cleared. Real Excel topics kept & ready!', 'success');
    });

    document.getElementById('drawer-close').addEventListener('click', closeDrawer);
    document.getElementById('drawer-backdrop').addEventListener('click', closeDrawer);
    document.getElementById('drawer-print-btn').addEventListener('click', () => {
      document.body.classList.add('printing-drawer'); window.print();
      setTimeout(() => document.body.classList.remove('printing-drawer'), 400);
    });

    document.getElementById('modal-close').addEventListener('click', closeModal);
    document.getElementById('modal-backdrop').addEventListener('click', (e) => { if (e.target.id === 'modal-backdrop') closeModal(); });

    const togglePwdBtn = document.getElementById('toggle-pwd-btn');
    if (togglePwdBtn) {
      togglePwdBtn.addEventListener('click', () => {
        const inp = document.getElementById('unlock-pin');
        const showing = inp.type === 'text';
        inp.type = showing ? 'password' : 'text';
        togglePwdBtn.textContent = showing ? 'Show' : 'Hide';
      });
    }

    document.getElementById('unlock-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const userVal = document.getElementById('unlock-userid').value.trim();
      const passVal = document.getElementById('unlock-pin').value;
      const errEl = document.getElementById('unlock-error');
      const userHash = await hashAuth(userVal);
      const passHash = await hashAuth(passVal);
      const userOk = AUTH_USER_HASHES.includes(userHash);
      const passOk = AUTH_PASS_HASHES.includes(passHash);
      if (userOk && passOk) {
        ui.unlocked = true;
        sessionStorage.setItem('afih_session_auth_2027', '1');
        errEl.classList.add('hidden');
        document.getElementById('unlock-pin').value = '';
        applyLockScreen();
      } else {
        errEl.textContent = 'Invalid User ID or Password. Please try again.';
        errEl.classList.remove('hidden');
      }
    });
    document.getElementById('lock-now-btn').addEventListener('click', () => {
      ui.unlocked = false;
      sessionStorage.removeItem('afih_session_auth_2027');
      document.getElementById('unlock-userid').value = '';
      document.getElementById('unlock-pin').value = '';
      document.getElementById('unlock-error').classList.add('hidden');
      applyLockScreen();
    });

    document.body.addEventListener('click', (e) => {
      const target = e.target.closest('button, a');
      if (!target) return;

      // One-click PPT Presented / Not Presented toggle (date is strictly user input!)
      if (target.dataset.togglePpt) {
        const s = getStudent(target.dataset.togglePpt);
        const rk = target.dataset.toggleRound || 'round1';
        if (s) {
          const r = s.ppt[rk];
          r.status = r.status === 'Presented' ? 'Not Presented' : 'Presented';
          saveState();
          render();
          toast(`${s.roll} ${rk === 'round2' ? 'Round 2' : 'Round 1'} → ${r.status}`, r.status === 'Presented' ? 'success' : 'info');
        }
        return;
      }

      if (target.dataset.switchInst) { setInstituteWorkspace(target.dataset.switchInst); return; }
      if (target.dataset.openRoll) { openDrawer(target.dataset.openRoll); return; }
      if (target.dataset.openSession) {
        const sess = state.attendanceSessions.find((s) => s.id === target.dataset.openSession);
        if (sess) { ui.attInstitute = sess.institute; ui.attDate = sess.date; ui.attSessionId = sess.id; ui.attSubtab = 'mark'; setView('attendance'); }
        return;
      }
      if (target.dataset.selectPhase) { ui.attDate = `${target.dataset.selectPhase}-01`; ui.attCalMonth = target.dataset.selectPhase; ui.attSessionId = null; render(); return; }
      if (target.dataset.attSubtab) { ui.attSubtab = target.dataset.attSubtab; render(); return; }
      if (target.dataset.pptTab) { ui.pptRoundTab = target.dataset.pptTab; ui.pptCategoryFilter = 'ALL'; ui.pptStatusFilter = 'ALL'; render(); return; }
      if (target.dataset.calMonth) { ui.attCalMonth = target.dataset.calMonth; render(); return; }
      if (target.dataset.calDate) { ui.attDate = target.dataset.calDate; ui.attSessionId = null; ui.attSubtab = 'mark'; render(); return; }
      if (target.dataset.selectSession) { ui.attSessionId = target.dataset.selectSession; render(); return; }
      if (target.dataset.markRoll && target.dataset.session) {
        const sess = state.attendanceSessions.find((s) => s.id === target.dataset.session);
        if (sess) { sess.records[target.dataset.markRoll] = target.dataset.markVal === 'P' ? 'P' : 'A'; saveState(); render(); }
        return;
      }
      if (target.dataset.removeFromSession && target.dataset.session) {
        const sess = state.attendanceSessions.find((s) => s.id === target.dataset.session);
        if (sess) { delete sess.records[target.dataset.removeFromSession]; saveState(); render(); }
        return;
      }
      if (target.dataset.editPpt) { openEditPptModal(target.dataset.editPpt, target.dataset.editRound || ui.pptRoundTab); return; }
      if (target.dataset.editProj) { openEditProjectModal(target.dataset.editProj); return; }

      const act = target.dataset.action;
      if (!act) return;
      switch (act) {
        case 'close-modal': closeModal(); break;
        case 'test-reminder': showHourlyReminderPopup(true); break;
        case 'toggle-reminder': {
          state.settings.hourlyRandomReminder = !state.settings.hourlyRandomReminder;
          if (state.settings.hourlyRandomReminder) {
            nextReminderTarget = pickNextHourlyReminder();
            if ('Notification' in window && Notification.permission === 'default') {
              try { Notification.requestPermission(); } catch {}
            }
            toast(`Hourly random reminder ON (${fmtNextReminderLabel()}).`, 'success');
          } else {
            toast('Hourly random reminder paused.', 'info');
          }
          saveState();
          render();
          break;
        }
        case 'reminder-start-check': {
          const inst = target.dataset.inst || 'KOL';
          closeModal();
          ui.attSubtab = 'mark';
          setView('attendance');
          setInstituteWorkspace(inst);
          openNewRandomCheckModal(inst);
          break;
        }
        case 'reminder-snooze': {
          const snz = new Date(Date.now() + 10 * 60 * 1000);
          snz.datasetSnooze = true;
          nextReminderTarget = snz;
          closeModal();
          if (ui.view === 'attendance') {
            const lbl = document.getElementById('next-reminder-label');
            if (lbl) lbl.textContent = fmtNextReminderLabel();
          }
          toast('Reminder snoozed for 10 minutes.', 'info');
          break;
        }
        case 'goto-attendance': setView('attendance'); break;
        case 'goto-coverage': ui.attSubtab = 'coverage'; setView('attendance'); break;
        case 'goto-gis': setView('gis'); break;
        case 'reload-gis': { const f = document.getElementById('gis-iframe'); if (f) f.src = f.src; break; }
        case 'goto-ppt-r1-pending': ui.pptRoundTab = 'round1'; ui.pptStatusFilter = 'Not Presented'; setView('ppt'); break;
        case 'goto-ppt-r2-pending': ui.pptRoundTab = 'round2'; ui.pptStatusFilter = 'Not Presented'; setView('ppt'); break;
        case 'goto-inst-ppt': setInstituteWorkspace(target.dataset.inst); setView('ppt'); break;
        case 'goto-inst-proj': setInstituteWorkspace(target.dataset.inst); setView('project'); break;
        case 'goto-inst-roster': setInstituteWorkspace(target.dataset.inst); setView('roster'); break;
        case 'quick-check': {
          const inst = target.dataset.inst || ui.attInstitute;
          setInstituteWorkspace(inst);
          if (getPhaseForDate(ui.attDate).mode === 'random') openNewRandomCheckModal(inst);
          else { ui.attSubtab = 'mark'; setView('attendance'); }
          break;
        }
        case 'new-random-check': openNewRandomCheckModal(ui.attInstitute); break;
        case 'new-full-check': createFullCheckForDate(); break;
        case 'open-twice-session': openOrCreateTwiceSession(target.dataset.type); break;
        case 'edit-session-meta': openEditSessionMetaModal(target.dataset.session); break;
        case 'mark-all-P': {
          const sess = state.attendanceSessions.find((s) => s.id === target.dataset.session);
          if (sess) { Object.keys(sess.records).forEach((r) => (sess.records[r] = 'P')); saveState(); render(); toast('All marked Present.', 'success'); }
          break;
        }
        case 'reroll-session': {
          const sess = state.attendanceSessions.find((s) => s.id === target.dataset.session);
          if (sess && confirm('Re-roll a fresh random draw of students?')) {
            const fresh = pickRandomStudents(sess.institute, Object.keys(sess.records).length || 10, sess.selectionMode || 'fair-random');
            const rec = {}; fresh.forEach((r) => (rec[r] = 'P')); sess.records = rec; saveState(); render();
          }
          break;
        }
        case 'copy-fn-to-an': {
          const anSess = state.attendanceSessions.find((s) => s.id === target.dataset.session);
          const fnSess = state.attendanceSessions.find((s) => s.institute === anSess.institute && s.date === anSess.date && s.type === 'FN');
          if (!fnSess) toast('No Morning (FN) session found for this date.', 'warning');
          else { anSess.records = { ...fnSess.records }; saveState(); render(); toast('Copied FN → AN.', 'success'); }
          break;
        }
        case 'add-roll-to-session': {
          const sel = document.getElementById('add-roll-select');
          const sess = state.attendanceSessions.find((s) => s.id === target.dataset.session);
          if (sel && sel.value && sess) { sess.records[sel.value] = 'P'; saveState(); render(); }
          break;
        }
        case 'delete-session': {
          if (confirm('Delete this attendance session?')) {
            state.attendanceSessions = state.attendanceSessions.filter((s) => s.id !== target.dataset.session);
            ui.attSessionId = null; saveState(); render(); toast('Session deleted.', 'info');
          }
          break;
        }
        case 'save-drawer-notes': {
          const s = getStudent(target.dataset.roll);
          const ta = document.getElementById('drawer-notes-input');
          if (s && ta) { s.notes = ta.value.trim(); saveState(); toast(`Note saved for ${s.roll}.`, 'success'); }
          break;
        }
        case 'bulk-proj-due': openBulkProjDueModal(); break;
        case 'add-student': openAddStudentModal(); break;
        case 'toggle-sort-dir': ui.rosterSortDir = ui.rosterSortDir === 'asc' ? 'desc' : 'asc'; render(); break;
        case 'export-master-csv': exportMasterCsv(); break;
        case 'export-sessions-csv': exportSessionsCsv(); break;
        case 'export-matrix-csv': exportMatrixCsv(); break;
        case 'export-ppt-csv': exportPptCsv(); break;
        case 'export-project-csv': exportProjectCsv(); break;
        case 'export-fnan-summary-csv': exportFnAnSummaryCsv(); break;
        case 'download-att-pdf': downloadAttendanceSummaryPdf(ui.institute); break;
        case 'download-inst-pdf': downloadAttendanceSummaryPdf(target.dataset.inst || ui.institute); break;
        case 'goto-att-summary': ui.attSubtab = 'summary'; setView('attendance'); break;
        case 'export-json': exportJsonBackup(); break;
        case 'print-page': window.print(); break;
        case 'resync-excel-topics': {
          if (confirm('Overwrite Round 1 & Round 2 topic text/modules from the uploaded Excel files? (Presented status & attendance are kept.)')) {
            const cnt = applyExcelTopicsToState(state, true);
            saveState(); render();
            toast(`Synced ${cnt} topic entries from Excel.`, 'success');
          }
          break;
        }
        case 'load-demo': {
          if (state.attendanceSessions.length > 0 && !state.isDemo && !confirm('Replace records with demo preview? Export a JSON backup first.')) break;
          state = createDemoState(); saveState(); ui.attDate = '2027-01-08'; ui.attSessionId = null; render();
          toast('Demo preview loaded!', 'success');
          break;
        }
        case 'factory-reset': {
          if (confirm('Reset ALL records back to fresh KOL-01–48 & SHL-01–50?')) {
            state = createDefaultState(); saveState(); ui.attSessionId = null; ui.unlocked = true; applyLockScreen(); render();
            toast('Reset complete.', 'success');
          }
          break;
        }
        case 'remove-pin': state.settings.pinHash = null; ui.unlocked = true; saveState(); applyLockScreen(); render(); toast('PIN disabled.', 'info'); break;
      }
    });

    document.body.addEventListener('change', (e) => {
      const el = e.target;
      if (el.id === 'att-date-input') { ui.attDate = el.value || '2027-01-01'; ui.attCalMonth = ui.attDate.slice(0, 7); ui.attSessionId = null; render(); }
      else if (el.id === 'matrix-inst-select') { ui.attInstitute = el.value; render(); }
      else if (el.id === 'matrix-month-select') { ui.attMatrixMonth = el.value; render(); }
      else if (el.id === 'att-sum-month') { ui.attSumMonth = el.value; render(); }
      else if (el.id === 'att-sum-from') { ui.attSumFrom = el.value || '2027-01-01'; render(); }
      else if (el.id === 'att-sum-to') { ui.attSumTo = el.value || '2027-03-31'; render(); }
      else if (el.id === 'att-sum-student-filter') { ui.attSumStudentFilter = el.value; render(); }
      else if (el.id === 'ppt-status-filter') { ui.pptStatusFilter = el.value; render(); }
      else if (el.id === 'ppt-cat-filter') { ui.pptCategoryFilter = el.value; render(); }
      else if (el.id === 'proj-status-filter') { ui.projStatusFilter = el.value; render(); }
      else if (el.id === 'roster-flag-filter') { ui.rosterFlagFilter = el.value; render(); }
      else if (el.id === 'roster-sort') { ui.rosterSort = el.value; render(); }
      else if (el.dataset.pptDate) {
        const s = getStudent(el.dataset.pptDate);
        const rk = el.dataset.pptRound || 'round1';
        if (s) {
          s.ppt[rk].presentedDate = el.value || '';
          if (el.value && s.ppt[rk].status !== 'Presented') {
            s.ppt[rk].status = 'Presented';
          }
          saveState();
          render();
          toast(
            el.value
              ? `${s.roll} ${rk === 'round2' ? 'R2' : 'R1'} date saved: ${fmtDate(el.value)}`
              : `${s.roll} ${rk === 'round2' ? 'R2' : 'R1'} date cleared`,
            'success'
          );
        }
      }
      else if (el.dataset.quickProjStatus) {
        const s = getStudent(el.dataset.quickProjStatus);
        if (s) { s.project.status = el.value; saveState(); render(); toast(`${s.roll} Project → ${el.value}`, 'success'); }
      }
      else if (el.id === 'import-json-input' && el.files[0]) { handleJsonImport(el.files[0]); el.value = ''; }
      else if (el.id === 'import-roll-csv' && el.files[0]) { handleCsvImport(el.files[0], 'roll'); el.value = ''; }
      else if (el.id === 'import-proj-csv' && el.files[0]) { handleCsvImport(el.files[0], 'proj'); el.value = ''; }
    });

    document.body.addEventListener('input', (e) => {
      const el = e.target;
      if (['att-search-input', 'ppt-search-input', 'proj-search-input', 'roster-search-input'].includes(el.id)) {
        const pos = el.selectionStart;
        if (el.id === 'att-search-input') ui.attSearch = el.value;
        if (el.id === 'ppt-search-input') ui.pptSearch = el.value;
        if (el.id === 'proj-search-input') ui.projSearch = el.value;
        if (el.id === 'roster-search-input') ui.rosterSearch = el.value;
        render();
        const next = document.getElementById(el.id);
        if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch {} }
      }
    });

    document.body.addEventListener('submit', async (e) => {
      if (e.target.id === 'settings-form') {
        e.preventDefault();
        state.settings.batchName = document.getElementById('cfg-batch').value.trim() || 'January–March 2027';
        const kolNameEl = document.getElementById('cfg-kol-name');
        const shlNameEl = document.getElementById('cfg-shl-name');
        if (kolNameEl) state.settings.institutes.KOL.name = kolNameEl.value.trim() || 'RLI Kolkata';
        if (shlNameEl) state.settings.institutes.SHL.name = shlNameEl.value.trim() || 'RLI Shillong';
        state.settings.attendanceThreshold = Math.max(1, Math.min(100, Number(document.getElementById('cfg-threshold').value) || 75));
        state.settings.fnDefaultTime = document.getElementById('cfg-fn-time').value || '10:00';
        state.settings.anDefaultTime = document.getElementById('cfg-an-time').value || '14:30';
        state.settings.randomWindowStart = document.getElementById('cfg-rand-start').value || '10:00';
        state.settings.randomWindowEnd = document.getElementById('cfg-rand-end').value || '18:00';
        saveState(); render();
        toast('Settings saved.', 'success');
      } else if (e.target.id === 'pin-form') {
        e.preventDefault();
        const pin = document.getElementById('new-pin-input').value.trim();
        if (pin.length < 4) { toast('PIN must be at least 4 characters.', 'warning'); return; }
        state.settings.pinHash = await hashPin(pin); ui.unlocked = true; saveState(); render();
        toast('Local PIN enabled.', 'success');
      }
    });
  }

  /* ---------------- Boot ---------------- */
  applyLockScreen();
  bindEvents();
  startReminderScheduler();
  render();
})();
