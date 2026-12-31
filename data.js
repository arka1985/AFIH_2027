/* =========================================================
   AFIH Course Coordinator Portal — Data Layer & Seed Engine
   Privacy-First: Roll Numbers Only (No PII)
   Class Timings: 10:00 AM – 6:00 PM
   Attendance: Present / Absent only
   PPT Rounds 1 & 2: Presented / Not Presented only
   ========================================================= */

const STORAGE_KEY = 'afih_portal_2027_v3';

const PPT_STATUSES = [
  'Not Presented',
  'Presented'
];

const PPT_STATUS_COLORS = {
  'Not Presented': '#94a3b8',
  'Presented': '#059669'
};

const PROJECT_STATUSES = [
  'Proposed Topic',
  'Final Topic Allotted',
  'Draft Submitted',
  'Completed'
];

const PROJECT_STATUS_COLORS = {
  'Proposed Topic': '#94a3b8',
  'Final Topic Allotted': '#0284c7',
  'Draft Submitted': '#7c3aed',
  'Completed': '#059669'
};

function normalizeProjectStatus(status) {
  if (status === 'Completed' || status === 'Viva Completed' || status === 'Final Submitted') return 'Completed';
  if (status === 'Draft Submitted') return 'Draft Submitted';
  if (status === 'Final Topic Allotted' || status === 'Topic Approved' || status === 'In Progress') return 'Final Topic Allotted';
  return 'Proposed Topic';
}

const PROJECT_MILESTONES = [
  { key: 'topicApproved', label: 'Proposed Topic' },
  { key: 'proposalSubmitted', label: 'Final Topic Allotted' },
  { key: 'draftSubmitted', label: 'Draft Submitted' },
  { key: 'finalSubmitted', label: 'Completed' }
];

const PHASE_MAP = {
  '2027-01': {
    monthKey: '2027-01',
    monthLabel: 'January 2027',
    shortLabel: 'Month 1',
    mode: 'both',
    title: 'FN + AN + Random',
    description: 'Mandatory FN (10 AM) + AN (2:30 PM), plus extra random spot checks (10 AM–6 PM).'
  },
  '2027-02': {
    monthKey: '2027-02',
    monthLabel: 'February 2027',
    shortLabel: 'Month 2',
    mode: 'twice',
    title: 'Twice Daily (FN + AN)',
    description: 'Mandatory Morning (FN: 10 AM) and Afternoon (AN: 2:30 PM) attendance.'
  },
  '2027-03': {
    monthKey: '2027-03',
    monthLabel: 'March 2027',
    shortLabel: 'Month 3',
    mode: 'twice',
    title: 'Twice Daily (FN + AN)',
    description: 'Mandatory Morning (FN: 10 AM) and Afternoon (AN: 2:30 PM) attendance.'
  }
};

function getPhaseForDate(dateStr) {
  const ym = (dateStr || '2027-01-01').slice(0, 7);
  return PHASE_MAP[ym] || PHASE_MAP['2027-01'];
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function normalizePptStatus(status) {
  return (status === 'Presented' || status === 'Evaluated') ? 'Presented' : 'Not Presented';
}

function createEmptyPptRound(category = '', topic = '') {
  return {
    category,
    topic,
    presentedDate: '',
    status: 'Not Presented',
    remarks: ''
  };
}

function createEmptyStudent(roll, institute) {
  const excel = (window.AFIH_TOPICS && window.AFIH_TOPICS[roll]) || null;
  return {
    roll,
    institute, // 'KOL' or 'SHL'
    notes: '',
    ppt: {
      round1: createEmptyPptRound(
        excel ? excel.round1.category : '',
        excel ? excel.round1.topic : ''
      ),
      round2: createEmptyPptRound(
        excel ? excel.round2.module : '',
        excel ? excel.round2.topic : ''
      )
    },
    project: {
      title: '',
      dueDate: '',
      submittedDate: '',
      status: 'Proposed Topic',
      link: '',
      remarks: '',
      milestones: {
        topicApproved: false,
        proposalSubmitted: false,
        draftSubmitted: false,
        finalSubmitted: false
      }
    }
  };
}

function applyExcelTopicsToState(state, overwriteTopics = false) {
  if (!window.AFIH_TOPICS || !state || !Array.isArray(state.students)) return 0;
  let updated = 0;
  state.students.forEach((s) => {
    const excel = window.AFIH_TOPICS[s.roll];
    if (!excel) return;
    if (!s.ppt || !s.ppt.round1 || !s.ppt.round2) {
      s.ppt = {
        round1: createEmptyPptRound(),
        round2: createEmptyPptRound()
      };
    }
    if (overwriteTopics || !s.ppt.round1.topic) {
      s.ppt.round1.topic = excel.round1.topic;
      s.ppt.round1.category = excel.round1.category;
      updated++;
    } else if (!s.ppt.round1.category) {
      s.ppt.round1.category = excel.round1.category;
    }
    s.ppt.round1.status = normalizePptStatus(s.ppt.round1.status);

    if (overwriteTopics || !s.ppt.round2.topic) {
      s.ppt.round2.topic = excel.round2.topic;
      s.ppt.round2.category = excel.round2.module;
      updated++;
    } else if (!s.ppt.round2.category) {
      s.ppt.round2.category = excel.round2.module;
    }
    s.ppt.round2.status = normalizePptStatus(s.ppt.round2.status);
  });
  return updated;
}

function createDefaultState() {
  const students = [];
  for (let i = 1; i <= 48; i++) students.push(createEmptyStudent(`KOL-${pad2(i)}`, 'KOL'));
  for (let i = 1; i <= 50; i++) students.push(createEmptyStudent(`SHL-${pad2(i)}`, 'SHL'));

  return {
    version: 3,
    isDemo: false,
    topicsSourceLoaded: Boolean(window.AFIH_TOPICS),
    lastUpdated: new Date().toISOString(),
    lastBackupAt: null,
    settings: {
      batchName: 'January–March 2027',
      institutes: {
        KOL: { name: 'RLI Kolkata', shortName: 'Kolkata', prefix: 'KOL' },
        SHL: { name: 'RLI Shillong', shortName: 'Shillong', prefix: 'SHL' }
      },
      attendanceThreshold: 75,
      fnDefaultTime: '10:00',
      anDefaultTime: '14:30',
      randomWindowStart: '10:00',
      randomWindowEnd: '18:00',
      hourlyRandomReminder: true,
      pinHash: null
    },
    students,
    attendanceSessions: []
  };
}

function createDemoState() {
  const state = createDefaultState();
  state.isDemo = true;

  const sampleProjectTitles = [
    'Pulmonary Function Assessment in Textile Workers',
    'Ergonomic Risk Evaluation in Assembly Lines',
    'Noise Dosimetry & Audiometry Correlation Study',
    'Heat Strain Index Assessment in Boiler Units',
    'Prevalence of MSDs Among Computer Operators',
    'Airborne Particulate Monitoring in Foundry Shop',
    'Lead Exposure Screening in Battery Units',
    'Occupational Stress Survey Among Shift Workers',
    'Effectiveness of Hearing Conservation Programs',
    'Vision Screening & Lighting Adequacy Audit'
  ];

  const sampleSectors = [
    'Manufacturing',
    'Steel & Foundry',
    'Textile & Jute',
    'Chemical & Pharma',
    'Mining / Cement',
    'Power & Utilities',
    'Healthcare',
    'IT / Operations'
  ];

  let seed = 202701;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const pickStatus = () => (rand() < 0.84 ? 'P' : 'A'); // ONLY Present / Absent

  const janDates = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-11'];
  const janTimes = [
    ['10:22', '13:45', '16:52'],
    ['10:48', '12:55', '17:15'],
    ['11:15', '15:10'],
    ['10:05', '12:30', '16:18'],
    ['11:08', '15:40'],
    ['11:35', '17:05']
  ];

  ['KOL', 'SHL'].forEach((inst) => {
    const pool = state.students.filter((s) => s.institute === inst).map((s) => s.roll);
    const seen = {};
    pool.forEach((r) => (seen[r] = 0));

    janDates.forEach((date, dIdx) => {
      // Mandatory FN (10:00 AM) + AN (2:30 PM) for January too!
      ['FN', 'AN'].forEach((type) => {
        const regRec = {};
        pool.forEach((roll) => { regRec[roll] = pickStatus(); });
        state.attendanceSessions.push({
          id: `demo-jan-${inst}-${date}-${type}`,
          institute: inst,
          date,
          time: type === 'FN' ? '10:00' : '14:30',
          type,
          label: type === 'FN' ? 'Morning Session (FN)' : 'Afternoon Session (AN)',
          selectionMode: 'full',
          topic: type === 'FN' ? 'Regular Morning Class' : 'Regular Afternoon Class',
          records: regRec
        });
      });

      // Plus extra random spot checks in January
      janTimes[dIdx].forEach((time, tIdx) => {
        const sampleSize = 8 + Math.floor(rand() * 5);
        const weighted = [...pool].sort((a, b) => (seen[a] - seen[b]) + (rand() - 0.5) * 1.6);
        const chosen = weighted.slice(0, sampleSize).sort();
        const records = {};
        chosen.forEach((roll) => {
          seen[roll]++;
          records[roll] = pickStatus();
        });
        state.attendanceSessions.push({
          id: `demo-jan-${inst}-${date}-${tIdx}`,
          institute: inst,
          date,
          time,
          type: 'random',
          label: `Spot Check #${tIdx + 1}`,
          selectionMode: 'fair-random',
          topic: pick(['Induction Lecture', 'Industrial Hygiene', 'Occupational Toxicology', 'Biostatistics', 'Ergonomics Session', 'Case Discussion']),
          records
        });
      });
    });

    ['2027-02-01', '2027-02-02', '2027-02-03'].forEach((date) => {
      ['FN', 'AN'].forEach((type) => {
        const records = {};
        pool.forEach((roll) => { records[roll] = pickStatus(); });
        state.attendanceSessions.push({
          id: `demo-feb-${inst}-${date}-${type}`,
          institute: inst,
          date,
          time: type === 'FN' ? '10:00' : '14:30',
          type,
          label: type === 'FN' ? 'Morning Session (FN)' : 'Afternoon Session (AN)',
          selectionMode: 'full',
          topic: type === 'FN' ? 'Core Theory Session' : 'Practical / Seminar',
          records
        });
      });
    });
  });

  // Preserve REAL Excel Round 1 & Round 2 topics; simulate binary Presented / Not Presented
  state.students.forEach((s, idx) => {
    if (rand() < 0.55) {
      s.ppt.round1.status = 'Presented';
      s.ppt.round1.presentedDate = '2027-02-03';
    } else {
      s.ppt.round1.status = 'Not Presented';
    }
    if (rand() < 0.25) {
      s.ppt.round2.status = 'Presented';
      s.ppt.round2.presentedDate = '2027-03-04';
    } else {
      s.ppt.round2.status = 'Not Presented';
    }

    const pr = rand();
    s.project.title = sampleProjectTitles[idx % sampleProjectTitles.length];
    s.project.dueDate = '2027-03-25';
    if (pr < 0.22) {
      s.project.status = 'Completed';
      s.project.submittedDate = '2027-03-14';
      s.project.milestones = { topicApproved: true, proposalSubmitted: true, draftSubmitted: true, finalSubmitted: true };
    } else if (pr < 0.48) {
      s.project.status = 'Draft Submitted';
      s.project.milestones = { topicApproved: true, proposalSubmitted: true, draftSubmitted: true, finalSubmitted: false };
    } else if (pr < 0.78) {
      s.project.status = 'Final Topic Allotted';
      s.project.milestones = { topicApproved: true, proposalSubmitted: true, draftSubmitted: false, finalSubmitted: false };
    } else {
      s.project.status = 'Proposed Topic';
      s.project.milestones = { topicApproved: true, proposalSubmitted: false, draftSubmitted: false, finalSubmitted: false };
    }
  });

  state.lastUpdated = new Date().toISOString();
  return state;
}

window.AFIH_DATA = {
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
};
