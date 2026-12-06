// Generates a realistic, internally consistent dataset relative to "now".
// Every number the UI shows is computed from these records — nothing in the UI is hard-coded.

function rng(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PRICES = {
  consultation: 500,
  tests: { 'OCT - RNFL': 2500, 'OCT - Macula': 2500, 'Fundus Photography': 800, 'Visual Field (24-2)': 1500,
    'Corneal Topography': 1200, Pachymetry: 500, 'UBM': 2000, 'B-Scan': 1500, 'OCTA - Macula': 3000, 'Biometry (IOL)': 1000 },
  surgeries: { 'Phaco + IOL': 45000, 'Pterygium Excision': 15000, 'DCR': 22000, 'Trabeculectomy': 35000,
    'Vitrectomy': 65000, 'Anti-VEGF Injection': 12000, 'LASIK': 60000 },
  room: 4000,
};

const DOCTORS = [
  { id: 'D1', name: 'Dr. Arjun Kumar', dept: 'Cataract', speciality: 'Cataract & Anterior Segment', room: 'Consultation - 01' },
  { id: 'D2', name: 'Dr. Meera Vishwanath', dept: 'Retina', speciality: 'Retina & Uvea', room: 'Consultation - 02' },
  { id: 'D3', name: 'Dr. Karthik Raja', dept: 'Glaucoma', speciality: 'Glaucoma', room: 'Consultation - 03' },
  { id: 'D4', name: 'Dr. Sneha Iyer', dept: 'Cornea', speciality: 'Cornea & Refractive', room: 'Consultation - 04' },
  { id: 'D5', name: 'Dr. Praveen John', dept: 'General', speciality: 'General Ophthalmology', room: 'Consultation - 05' },
];

const FIRST_M = ['Ramesh', 'Mohan', 'Prakash', 'Suresh', 'Anand', 'Joseph', 'David', 'George', 'Mani', 'Rajesh', 'Vijay', 'Senthil', 'Karthik', 'Murugan', 'Ganesh', 'Arun', 'Bala', 'Dinesh', 'Kumar', 'Selvam', 'Ravi', 'Hari', 'Siva', 'Naveen', 'Ashok'];
const FIRST_F = ['Latha', 'Revathi', 'Lalitha', 'Jaya', 'Divya', 'Leela', 'Anitha', 'Nithya', 'Meena', 'Priya', 'Kavitha', 'Lakshmi', 'Saranya', 'Deepa', 'Geetha', 'Radha', 'Uma', 'Vani', 'Malathi', 'Shanthi', 'Padma', 'Sudha', 'Banu', 'Indira', 'Kamala'];
const LAST = ['Kumar', 'S.', 'R.', 'P.', 'K.', 'M.', 'Nair', 'Raj', 'V.', 'D.', 'N.', 'Iyer', 'Pillai', 'Das', 'Babu'];
const CITIES = [['Nagercoil', '629001'], ['Kanyakumari', '629702'], ['Tirunelveli', '627001'], ['Marthandam', '629165'], ['Thuckalay', '629175']];

const CONDITION_DEPT = { Cataract: 'Cataract', POAG: 'Glaucoma', 'Diabetic Retinopathy': 'Retina', 'Refractive Error': 'Refraction', 'Dry Eye': 'General', Keratoconus: 'Cornea', Pterygium: 'Cornea' };
const DEPT_DOCTOR = { Cataract: 'D1', Retina: 'D2', Glaucoma: 'D3', Cornea: 'D4', Refraction: 'D4', General: 'D5' };

const INVENTORY = [
  ['Moxifloxacin 0.5% Eye Drop', 'Medicines', 48, 50, 180], ['Prednisolone Acetate 1% Eye Drop', 'Medicines', 36, 20, 210],
  ['Nepafenac 0.1% Eye Drop', 'Medicines', 12, 20, 320], ['Carboxymethylcellulose 0.5% Eye Drop', 'Medicines', 120, 50, 140],
  ['Latanoprost 0.005% Eye Drop', 'Medicines', 8, 25, 450], ['Timolol 0.5% Eye Drop', 'Medicines', 44, 20, 95],
  ['Brimonidine 0.2% Eye Drop', 'Medicines', 10, 20, 260], ['Ketorolac 0.4% Eye Drop', 'Medicines', 28, 15, 150],
  ['Tobramycin + Dexamethasone Eye Drop', 'Medicines', 30, 15, 175], ['Bromfenac 0.09% Eye Drop', 'Medicines', 22, 15, 290],
  ['Atropine 1% Eye Drop', 'Medicines', 18, 10, 90], ['Dorzolamide 2% Eye Drop', 'Medicines', 26, 15, 310],
  ['Acetazolamide 250 mg (Tab)', 'Medicines', 140, 50, 6], ['Pantoprazole 40 mg (Tab)', 'Medicines', 200, 60, 8],
  ['Paracetamol 650 mg (Tab)', 'Medicines', 320, 100, 3], ['Ciprofloxacin 500 mg (Tab)', 'Medicines', 160, 60, 7],
  ['Antibiotic Ointment', 'Medicines', 9, 15, 85], ['Eye Shield (Plastic)', 'General', 75, 30, 60],
  ['IOL Monofocal (Hydrophobic Acrylic)', 'IOL & Implants', 42, 30, 7500], ['IOL Multifocal', 'IOL & Implants', 9, 8, 28000],
  ['IOL Toric', 'IOL & Implants', 7, 6, 18000], ['Viscoelastic (OVD)', 'Surgical Consumables', 12, 30, 800],
  ['Surgical Blade (15 No.)', 'Surgical Consumables', 8, 25, 120], ['Surgical Gloves (7.5)', 'Surgical Consumables', 220, 100, 60],
  ['Eye Pad (Sterile)', 'Surgical Consumables', 120, 300, 25], ['Povidone Iodine 5%', 'Surgical Consumables', 10, 40, 150],
  ['Gauze Swab (Sterile)', 'Surgical Consumables', 520, 200, 15], ['Fluorescein Strips', 'Diagnostic Consumables', 50, 40, 12],
  ['Tropicamide 1% (Dilating)', 'Diagnostic Consumables', 34, 20, 70], ['Proparacaine 0.5%', 'Diagnostic Consumables', 16, 15, 110],
  ['Single Vision Lens', 'Optical', 128, 40, 1200], ['Progressive Lens', 'Optical', 64, 20, 4500],
  ['Blue Cut Lens', 'Optical', 96, 30, 2200], ['Photochromic Lens', 'Optical', 28, 30, 3200], ['Frames (Assorted)', 'Optical', 210, 60, 1800],
];

module.exports = function seed() {
  const R = rng(20251202);
  const pick = (a) => a[Math.floor(R() * a.length)];
  const rint = (a, b) => a + Math.floor(R() * (b - a + 1));
  const rf = (a, b, d = 1) => +(a + R() * (b - a)).toFixed(d);
  const now = new Date();
  const at = (dayOff, h = 9, m = 0) => { const d = new Date(now); d.setDate(d.getDate() + dayOff); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const minsAgo = (m) => new Date(now.getTime() - m * 60000).toISOString();
  const dateStr = (dayOff) => at(dayOff).slice(0, 10);
  const localDate = (dayOff) => { const d = new Date(now); d.setDate(d.getDate() + dayOff); return d.toLocaleDateString('en-CA'); };

  const db = {
    counters: { patient: 500, visit: 0, rx: 8900, inv: 1800, po: 138, ip: 1400, surgery: 0, diag: 0, appt: 0, claim: 782900, optical: 8900, task: 0, act: 0, screening: 0, consult: 0, refr: 0, adm: 0 },
    settings: { hospital: 'Jesa Eye Hospital', user: { name: 'Dr. Arjun Kumar', role: 'Medical Director' }, targetIop: 18 },
    prices: PRICES,
    doctors: DOCTORS.map((d) => ({ ...d, available: true })),
    patients: [], visits: [], screenings: [], refractions: [], consultations: [], diagnostics: [], prescriptions: [],
    appointments: [], surgeries: [], beds: [], admissions: [], nursingTasks: [], inventory: [], purchaseOrders: [],
    vendors: [], invoices: [], claims: [], opticalOrders: [], activity: [], messages: [],
  };
  const id = (c, p, pad = 0) => { db.counters[c]++; return p + String(db.counters[c]).padStart(pad, '0'); };
  const act = (agent, message, at_, patientId) => db.activity.push({ id: id('act', 'ACT'), agent, message, at: at_, patientId });

  // ---------- Patients ----------
  const conditionsPool = [
    ...Array(30).fill(['Cataract']), ...Array(16).fill(['POAG']), ...Array(10).fill(['Diabetic Retinopathy']),
    ...Array(6).fill(['POAG', 'Cataract']), ...Array(4).fill(['Diabetic Retinopathy', 'Cataract']),
    ...Array(16).fill(['Refractive Error']), ...Array(10).fill(['Dry Eye']), ...Array(4).fill(['Keratoconus']), ...Array(4).fill(['Pterygium']),
  ];
  for (let i = 0; i < 150; i++) {
    const female = R() < 0.5;
    const conditions = [...conditionsPool[i % conditionsPool.length]];
    let age = conditions.includes('Cataract') ? rint(55, 80) : conditions.includes('POAG') ? rint(45, 75)
      : conditions.includes('Diabetic Retinopathy') ? rint(45, 70) : rint(18, 60);
    const dob = new Date(now); dob.setFullYear(dob.getFullYear() - age); dob.setMonth(rint(0, 11)); dob.setDate(rint(1, 28));
    const [city, pin] = pick(CITIES);
    const first = female ? FIRST_F[i % FIRST_F.length] : FIRST_M[i % FIRST_M.length];
    const name = `${female ? 'Mrs.' : 'Mr.'} ${first} ${pick(LAST)}`.replace('Mrs.', age < 30 ? 'Ms.' : 'Mrs.');
    const comorb = [];
    if (conditions.includes('Diabetic Retinopathy') || R() < 0.25) comorb.push('Diabetes');
    if (R() < 0.3) comorb.push('Hypertension');
    if (R() < 0.05) comorb.push('Asthma');
    const created = at(-rint(30, 700));
    db.patients.push({
      id: id('patient', 'EC-25-', 6), name, gender: female ? 'Female' : 'Male', dob: dob.toISOString().slice(0, 10),
      phone: `+91 9${rint(1000, 9999)} ${rint(10000, 99999)}`, altPhone: '', email: `${first.toLowerCase()}${rint(10, 99)}@mail.com`,
      address: `${rint(1, 120)}, ${pick(['West Car Street', 'Court Road', 'Beach Road', 'KP Road', 'Market Road'])}`, address2: '', city, state: 'Tamil Nadu', pin,
      bloodGroup: pick(['O+', 'B+', 'A+', 'AB+', 'O-']), allergies: R() < 0.12 ? pick(['Penicillin', 'Sulfa', 'Fluoroquinolones']) : 'Nil',
      comorbidities: comorb, medications: comorb.map((c) => (c === 'Diabetes' ? 'Metformin' : c === 'Hypertension' ? 'Amlodipine' : 'Salbutamol inhaler')).join(', '),
      occupation: pick(['Business', 'Teacher', 'Farmer', 'Retired', 'Homemaker', 'IT Professional', 'Driver']), maritalStatus: 'Married',
      referredBy: pick(['Self', 'Self', 'Camp', 'Referral']), emergencyContact: { name: `${pick(FIRST_F)} ${pick(LAST)}`, relationship: pick(['Spouse', 'Son', 'Daughter']), phone: `+91 9${rint(1000, 9999)} ${rint(10000, 99999)}` },
      conditions, dept: CONDITION_DEPT[conditions[0]], createdAt: created,
    });
  }
  const P = db.patients;

  // ---------- Clinical history ----------
  for (const p of P) {
    const g = p.conditions.includes('POAG'), dr = p.conditions.includes('Diabetic Retinopathy'), cat = p.conditions.includes('Cataract');
    const months = [-330, -240, -150, -60];
    const baseIop = g ? rint(17, 19) : rint(12, 17);
    const baseRnfl = g ? rint(80, 88) : rint(92, 104);
    months.forEach((off, k) => {
      if (!(g || dr || cat) && k < 2) return;
      const iopOd = baseIop + (g ? Math.round(k * 1.5 + rf(-1, 1, 0)) : rint(-1, 1));
      const iopOs = iopOd - rint(0, 2);
      db.screenings.push({
        id: id('screening', 'SCR'), patientId: p.id, visitId: null, createdAt: at(off, 9, 10),
        va: { unaided: { od: g || cat ? pick(['6/18', '6/24', '6/36']) : '6/12', os: pick(['6/12', '6/18', '6/24']) }, pinhole: { od: '6/9', os: '6/12' }, glasses: { od: '6/6', os: '6/9' } },
        iop: { od: iopOd, os: iopOs }, autoRef: { od: { sph: -1.25, cyl: -0.5, axis: 90 }, os: { sph: -1.0, cyl: -0.5, axis: 85 } },
        pachy: { od: rint(520, 560), os: rint(520, 560) }, anterior: { cornea: 'Clear', lens: cat ? `NS Grade ${Math.min(3, 1 + Math.floor(k / 2))}` : 'Clear' },
        colorVision: 'Normal', pupil: 'Reactive, Round, Equal', notes: '',
      });
      if (g || p.conditions.includes('POAG')) {
        const r = baseRnfl - k * 2 - rint(0, 1);
        const mk = (avg) => ({ avg, sup: avg + rint(6, 12), inf: avg + rint(2, 8), nas: avg - rint(6, 10), temp: avg - rint(9, 13) });
        db.diagnostics.push({ id: id('diag', 'DX'), patientId: p.id, visitId: null, test: 'OCT - RNFL', status: 'completed', createdAt: at(off, 10), completedAt: at(off, 10, 20), results: { od: mk(r), os: mk(r - rint(2, 4)) } });
        db.diagnostics.push({ id: id('diag', 'DX'), patientId: p.id, visitId: null, test: 'Visual Field (24-2)', status: 'completed', createdAt: at(off, 10, 30), completedAt: at(off, 10, 50), results: { od: { md: -(2.5 + k * 0.6), psd: +(3 + k * 0.5).toFixed(1), vfi: 96 - k * 2 }, os: { md: -(2.2 + k * 0.4), psd: +(2.6 + k * 0.4).toFixed(1), vfi: 97 - k * 2 } } });
        db.diagnostics.push({ id: id('diag', 'DX'), patientId: p.id, visitId: null, test: 'Fundus Photography', status: 'completed', createdAt: at(off, 11), completedAt: at(off, 11, 10), results: { od: { dr: 'none', cdr: +(0.6 + k * 0.03).toFixed(2) }, os: { dr: 'none', cdr: +(0.58 + k * 0.03).toFixed(2) } } });
      }
      if (dr) {
        const c = 270 + k * 35 + rint(-5, 5);
        db.diagnostics.push({ id: id('diag', 'DX'), patientId: p.id, visitId: null, test: 'OCT - Macula', status: 'completed', createdAt: at(off, 10), completedAt: at(off, 10, 15), results: { od: { cmt: c }, os: { cmt: c - rint(40, 90) } } });
        db.diagnostics.push({ id: id('diag', 'DX'), patientId: p.id, visitId: null, test: 'Fundus Photography', status: 'completed', createdAt: at(off, 11), completedAt: at(off, 11, 10), results: { od: { dr: k >= 2 ? 'moderate' : 'mild', cdr: 0.4 }, os: { dr: k >= 3 ? 'moderate' : 'mild', cdr: 0.4 } } });
      }
      if (cat && k === 3) {
        const al = rf(22.6, 24.4, 2), k1 = rf(42.5, 44.5, 2);
        const bio = () => ({ al: +(al + rf(-0.1, 0.1, 2)).toFixed(2), k1: +(k1 + rf(-0.2, 0.2, 2)).toFixed(2), k2: +(k1 + rf(0.4, 1, 2)).toFixed(2), acd: rf(2.9, 3.3, 2), lt: rf(4.3, 4.8, 2) });
        db.diagnostics.push({ id: id('diag', 'DX'), patientId: p.id, visitId: null, test: 'Biometry (IOL)', status: 'completed', createdAt: at(off, 10), completedAt: at(off, 10, 15), results: { od: bio(), os: bio() } });
      }
    });
  }

  // ---------- Visits + invoices (60 days history + today) ----------
  const STAGES = ['registration', 'screening', 'refraction', 'consultation', 'diagnostics', 'pharmacy', 'billing', 'completed'];
  const mkInvoice = (p, type, items, created, paid, visitId, extra = {}) => {
    const total = items.reduce((s, i) => s + i.amount, 0);
    const inv = { id: id('inv', 'BIL-'), patientId: p.id, visitId, type, items, total, payments: [], createdAt: created, status: 'pending', ...extra };
    if (paid) {
      const mode = pick(['Cash', 'Card', 'UPI', 'UPI', 'Card']);
      inv.payments.push({ amount: total, mode, at: created });
      inv.status = 'settled';
    }
    db.invoices.push(inv);
    return inv;
  };
  let tokenNo = 0;
  for (let d = -60; d <= 0; d++) {
    const date = new Date(now); date.setDate(date.getDate() + d);
    const count = d === 0 ? 34 : rint(14, 24) + Math.floor((60 + d) / 12);
    const used = new Set();
    for (let i = 0; i < count; i++) {
      let p; do { p = pick(P); } while (used.has(p.id)); used.add(p.id);
      const dept = p.dept;
      const doctorId = DEPT_DOCTOR[dept];
      let stageIdx, created;
      if (d === 0) {
        const ago = Math.round((count - i) * 7 + rint(0, 5));
        created = minsAgo(ago);
        stageIdx = ago > 150 ? 7 : ago > 110 ? pick([6, 7, 5]) : ago > 70 ? pick([3, 4, 5]) : ago > 35 ? pick([2, 3, 4]) : ago > 12 ? 1 : pick([1, 0]);
      } else {
        created = at(d, rint(8, 15), rint(0, 59));
        stageIdx = 7;
      }
      const t0 = new Date(created).getTime();
      const stageTimes = {};
      const skipRefraction = !['Refraction', 'Cataract', 'General'].includes(dept) && R() < 0.5;
      let tt = t0;
      for (let s = 0; s <= stageIdx; s++) {
        if (STAGES[s] === 'refraction' && skipRefraction && s !== stageIdx) continue;
        stageTimes[STAGES[s]] = new Date(tt).toISOString();
        tt += rint(6, 20) * 60000;
      }
      tokenNo = d === 0 ? tokenNo + 1 : 0;
      const v = {
        id: id('visit', 'V'), token: d === 0 ? `A-${String(60 + tokenNo).padStart(3, '0')}` : `A-${String(60 + i).padStart(3, '0')}`, patientId: p.id, doctorId, dept,
        type: R() < 0.3 ? 'New' : 'Follow-up', stage: STAGES[stageIdx], stageTimes, createdAt: created, date: d === 0 ? localDate(0) : localDate(d), priority: R() < 0.06 ? 'VIP' : 'Normal',
      };
      db.visits.push(v);
      const items = [{ desc: 'Consultation', amount: PRICES.consultation }];
      if (stageIdx >= 4 || d < 0) {
        const tests = dept === 'Glaucoma' ? ['OCT - RNFL', 'Visual Field (24-2)'] : dept === 'Retina' ? ['OCT - Macula', 'Fundus Photography'] : dept === 'Cataract' ? ['Biometry (IOL)'] : R() < 0.3 ? ['Corneal Topography'] : [];
        tests.forEach((t) => items.push({ desc: t, amount: PRICES.tests[t] }));
        if (d === 0) {
          tests.forEach((t, ti) => {
            const status = stageIdx > 4 ? 'completed' : ti === 0 ? 'in_progress' : 'ordered';
            db.diagnostics.push({ id: id('diag', 'DX'), patientId: p.id, visitId: v.id, test: t, status, createdAt: v.stageTimes.consultation || created, completedAt: status === 'completed' ? v.stageTimes.pharmacy || created : null, results: status === 'completed' ? genResults(t, p) : null });
          });
        }
      }
      const inv = mkInvoice(p, 'OP', items, created, d < 0 || stageIdx === 7, v.id);
      if (d < 0 && R() < 0.15) { inv.status = 'settled'; }
      // pharmacy
      if (d < 0 ? R() < 0.55 : stageIdx >= 5) {
        const drugs = dept === 'Glaucoma' ? [['Timolol 0.5% Eye Drop', '1 drop', 'BD', '30 Days'], ['Latanoprost 0.005% Eye Drop', '1 drop', 'HS', '30 Days']]
          : dept === 'Retina' ? [['Carboxymethylcellulose 0.5% Eye Drop', '1 drop', 'QID', '30 Days']]
            : [['Carboxymethylcellulose 0.5% Eye Drop', '1 drop', 'TID', '30 Days']];
        const rx = { id: id('rx', 'RX-25-00'), patientId: p.id, visitId: v.id, doctorId, items: drugs.map(([drug, dose, freq, duration]) => ({ drug, dose, freq, duration, qty: 1 })), createdAt: v.stageTimes.consultation || created, status: d < 0 || stageIdx > 5 ? 'dispensed' : 'pending', type: 'OP' };
        db.prescriptions.push(rx);
        if (rx.status === 'dispensed') {
          const amt = rx.items.reduce((s, it) => s + (INVENTORY.find((x) => x[0] === it.drug)?.[4] || 100), 0);
          mkInvoice(p, 'Pharmacy', rx.items.map((it) => ({ desc: it.drug, amount: INVENTORY.find((x) => x[0] === it.drug)?.[4] || 100 })), v.stageTimes.pharmacy || created, true, v.id);
          rx.dispensedAt = v.stageTimes.pharmacy || created;
          if (d === 0) act('Pharmacy Agent', `Verified & dispensed ${rx.id} – ${p.id}`, rx.dispensedAt, p.id);
        }
      }
      if (d === 0) {
        if (stageIdx >= 2) act('Screening Agent', `Screening analysed – ${p.id} (${p.name})`, v.stageTimes.screening, p.id);
        if (stageIdx >= 4) act('Consultation Agent', `Consult note drafted – ${p.id}`, v.stageTimes.consultation, p.id);
        if (stageIdx >= 5 && dept === 'Glaucoma') act('Glaucoma Agent', `Glaucoma risk computed – ${p.id}`, v.stageTimes.diagnostics || created, p.id);
        if (stageIdx >= 5 && dept === 'Retina') act('Retina Agent', `Retina OCT analysed – ${p.id}`, v.stageTimes.diagnostics || created, p.id);
      }
    }
  }
  // Today's screenings for visits already past screening
  db.visits.filter((v) => v.date === localDate(0) && v.stageTimes.refraction || (v.date === localDate(0) && ['consultation', 'diagnostics', 'pharmacy', 'billing', 'completed'].includes(v.stage))).forEach((v) => {
    const p = P.find((x) => x.id === v.patientId);
    const last = [...db.screenings].reverse().find((s) => s.patientId === p.id);
    const g = p.conditions.includes('POAG');
    db.screenings.push({
      id: id('screening', 'SCR'), patientId: p.id, visitId: v.id, createdAt: v.stageTimes.screening,
      va: { unaided: { od: pick(['6/12', '6/18', '6/24', '6/36']), os: pick(['6/9', '6/12', '6/18', '6/24']) }, pinhole: { od: '6/9', os: '6/9' }, glasses: { od: '6/6', os: '6/9' } },
      iop: { od: (last?.iop.od || 15) + (g ? rint(1, 3) : rint(-1, 1)), os: (last?.iop.os || 14) + (g ? rint(1, 2) : rint(-1, 1)) },
      autoRef: { od: { sph: Math.round(rf(-2, 0.5, 2) * 4) / 4, cyl: -0.75, axis: 180 }, os: { sph: Math.round(rf(-2, 0.5, 2) * 4) / 4, cyl: -1.0, axis: 175 } },
      pachy: last?.pachy || { od: 542, os: 538 }, anterior: last?.anterior || { cornea: 'Clear', lens: 'Clear' }, colorVision: 'Normal', pupil: 'Reactive, Round, Equal', notes: '',
    });
  });

  function genResults(test, p) {
    const lastOf = (t) => [...db.diagnostics].reverse().find((x) => x.patientId === p.id && x.test === t && x.results);
    const prev = lastOf(test);
    if (prev) {
      const r = JSON.parse(JSON.stringify(prev.results));
      if (test === 'OCT - RNFL') ['od', 'os'].forEach((e) => Object.keys(r[e]).forEach((k) => (r[e][k] -= rint(0, 2))));
      if (test === 'OCT - Macula') ['od', 'os'].forEach((e) => (r[e].cmt += rint(-10, 25)));
      return r;
    }
    if (test === 'OCT - RNFL') { const m = (a) => ({ avg: a, sup: a + 10, inf: a + 5, nas: a - 8, temp: a - 11 }); return { od: m(rint(88, 102)), os: m(rint(88, 102)) }; }
    if (test === 'OCT - Macula') return { od: { cmt: rint(240, 280) }, os: { cmt: rint(240, 280) } };
    if (test === 'Visual Field (24-2)') return { od: { md: -rf(0.5, 2), psd: rf(1.2, 2.2), vfi: rint(96, 99) }, os: { md: -rf(0.5, 2), psd: rf(1.2, 2.2), vfi: rint(96, 99) } };
    if (test === 'Fundus Photography') return { od: { dr: 'none', cdr: rf(0.3, 0.5, 2) }, os: { dr: 'none', cdr: rf(0.3, 0.5, 2) } };
    if (test === 'Biometry (IOL)') { const b = () => ({ al: rf(22.8, 24.2, 2), k1: rf(42.8, 44, 2), k2: rf(43.4, 44.8, 2), acd: rf(2.9, 3.3, 2), lt: rf(4.3, 4.8, 2) }); return { od: b(), os: b() }; }
    if (test === 'Corneal Topography') return { k1: rf(42, 44, 2), k2: rf(43, 45, 2), cyl: -rf(0.25, 1.5, 2), axis: rint(0, 180) };
    if (test === 'Pachymetry') return { od: rint(510, 560), os: rint(510, 560) };
    return { summary: 'Within normal limits' };
  }
  db._genResults = undefined;

  // ---------- Appointments (today + next 7 days) ----------
  const slots = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30'];
  const apptTypes = { D1: ['Cataract Evaluation', 'Post-op Review (Cataract)', 'Cataract - Pre-op', 'OP - Review'], D2: ['Retina Review (OCT)', 'Diabetic Eye Check', 'Anti-VEGF Review'], D3: ['Glaucoma Follow-up', 'IOP Check', 'Glaucoma Evaluation'], D4: ['Refraction', 'Dry Eye / General', 'LASIK Evaluation'], D5: ['General Checkup', 'Second Opinion', 'Eye Strain'] };
  for (let d = -14; d <= 7; d++) {
    for (const doc of DOCTORS) {
      for (const s of slots) {
        if (R() > (d <= 0 ? 0.8 : 0.55 - d * 0.04)) continue;
        const [h, m] = s.split(':').map(Number);
        const p = pick(P.filter((x) => DEPT_DOCTOR[x.dept] === doc.id)) || pick(P);
        const when = new Date(at(d, h, m));
        let status = d < 0 ? pick(['completed', 'completed', 'completed', 'completed', 'no_show']) : d === 0 ? (when < now ? pick(['completed', 'completed', 'completed', 'no_show', 'checked_in']) : pick(['confirmed', 'confirmed', 'booked'])) : pick(['confirmed', 'booked', 'booked']);
        if (R() < 0.03) status = 'cancelled';
        db.appointments.push({ id: id('appt', 'AP'), patientId: p.id, doctorId: doc.id, date: localDate(d), time: s, type: pick(apptTypes[doc.id]), status, createdAt: at(-rint(1, 10)) });
      }
    }
  }

  // ---------- Surgeries ----------
  const surgPatients = P.filter((p) => p.conditions.includes('Cataract') || p.conditions.includes('Pterygium') || p.conditions.includes('POAG'));
  const surgFor = (p) => (p.conditions.includes('Pterygium') ? 'Pterygium Excision' : p.conditions.includes('Cataract') ? 'Phaco + IOL' : R() < 0.5 ? 'Trabeculectomy' : 'Phaco + IOL');
  for (let d = -60; d < 0; d++) {
    const n = rint(0, 4);
    for (let i = 0; i < n; i++) {
      const p = pick(surgPatients); const proc = R() < 0.1 ? pick(['DCR', 'Vitrectomy', 'Anti-VEGF Injection']) : surgFor(p);
      const start = at(d, 9 + i, rint(0, 30));
      const dur = rint(16, 32);
      const s = { id: id('surgery', 'S', 3), patientId: p.id, procedure: proc, eye: pick(['OD', 'OS']), surgeonId: proc === 'Vitrectomy' || proc === 'Anti-VEGF Injection' ? 'D2' : proc === 'Trabeculectomy' ? 'D3' : 'D1', date: localDate(d), time: start.slice(11, 16), startTime: start, ot: proc === 'Vitrectomy' ? 'OT-2' : 'OT-1', status: 'completed', anesthesia: 'Topical', iol: proc === 'Phaco + IOL' ? { type: 'Monofocal (Hydrophobic Acrylic)', power: rf(19, 23, 1) } : null, checklist: { consent: true, biometry: true, iol: true, investigations: true, fitness: true }, intraOp: { timeIn: start, incision: start, phaco: start, iol: start, completed: new Date(new Date(start).getTime() + dur * 60000).toISOString() }, durationMin: dur, complication: R() < 0.01, postOpVaGain: rint(2, 6), createdAt: at(d - 10) };
      db.surgeries.push(s);
      mkInvoice(p, 'OT', [{ desc: `${proc} – Surgery`, amount: PRICES.surgeries[proc] }], s.intraOp.completed, true, null, { surgeryId: s.id });
    }
  }
  // today OT schedule
  const todaySurg = [[9, 0, 'OT-1'], [9, 45, 'OT-1'], [10, 30, 'OT-1'], [11, 30, 'OT-2'], [12, 15, 'OT-1'], [14, 0, 'OT-1'], [15, 0, 'OT-2'], [15, 45, 'OT-1']];
  todaySurg.forEach(([h, m, ot], i) => {
    const p = surgPatients[(i * 7) % surgPatients.length]; const proc = ot === 'OT-2' && i === 3 ? 'Pterygium Excision' : surgFor(p);
    const start = at(0, h, m); const st = new Date(start);
    const elapsed = (now - st) / 60000;
    const status = elapsed > 40 ? 'completed' : elapsed > 0 ? 'in_progress' : 'scheduled';
    const iso = (min) => new Date(st.getTime() + min * 60000).toISOString();
    db.surgeries.push({ id: id('surgery', 'S', 3), patientId: p.id, procedure: proc, eye: i % 2 ? 'OS' : 'OD', surgeonId: proc === 'Trabeculectomy' ? 'D3' : 'D1', date: localDate(0), time: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`, startTime: start, ot, status, anesthesia: 'Topical + Sedation', iol: proc === 'Phaco + IOL' ? { type: 'Monofocal (Hydrophobic Acrylic)', power: rf(19.5, 22.5, 1) } : null, checklist: { consent: true, biometry: true, iol: true, investigations: true, fitness: status !== 'scheduled' || R() < 0.7 }, intraOp: status === 'scheduled' ? {} : status === 'completed' ? { timeIn: start, incision: iso(6), phaco: iso(18), iol: iso(22), completed: iso(28) } : { timeIn: start, incision: elapsed > 6 ? iso(6) : null }, durationMin: status === 'completed' ? 28 : null, createdAt: at(-9) });
    if (status === 'completed') mkInvoice(p, 'OT', [{ desc: `${proc} – Surgery`, amount: PRICES.surgeries[proc] }], iso(28), R() < 0.6, null, { surgeryId: db.surgeries.at(-1).id });
    if (status !== 'scheduled') act('Surgery Coordinator', `${status === 'completed' ? 'Surgery completed' : 'Surgery started'} – ${proc} (${p.id})`, start, p.id);
  });
  for (let d = 1; d <= 14; d++) {
    const n = rint(1, 4);
    for (let i = 0; i < n; i++) {
      const p = pick(surgPatients); const proc = surgFor(p);
      db.surgeries.push({ id: id('surgery', 'S', 3), patientId: p.id, procedure: proc, eye: pick(['OD', 'OS']), surgeonId: proc === 'Trabeculectomy' ? 'D3' : 'D1', date: localDate(d), time: `${9 + i}:00`.padStart(5, '0'), startTime: at(d, 9 + i), ot: 'OT-1', status: 'scheduled', anesthesia: 'Topical', iol: proc === 'Phaco + IOL' ? { type: 'Monofocal (Hydrophobic Acrylic)', power: rf(19.5, 22.5, 1) } : null, checklist: { consent: R() < 0.8, biometry: true, iol: R() < 0.7, investigations: R() < 0.6, fitness: R() < 0.5 }, intraOp: {}, createdAt: at(-rint(1, 10)) });
    }
  }
  for (let i = 0; i < 14; i++) {
    const p = pick(surgPatients);
    db.surgeries.push({ id: id('surgery', 'S', 3), patientId: p.id, procedure: surgFor(p), eye: pick(['OD', 'OS']), surgeonId: 'D1', date: null, time: null, ot: null, status: 'planned', anesthesia: 'Topical', iol: null, checklist: { consent: false, biometry: R() < 0.5, iol: false, investigations: false, fitness: false }, intraOp: {}, createdAt: at(-rint(1, 20)) });
  }

  // ---------- Beds, admissions, nursing ----------
  const wards = [['Ward A (Post-op)', 'A-1', 10], ['Ward B (General)', 'B-2', 8], ['Day Care', 'D-0', 5], ['Private Room', 'P-0', 2]];
  wards.forEach(([ward, pre, n]) => { for (let i = 1; i <= n; i++) db.beds.push({ id: `${pre}${String(i).padStart(2, '0')}`.replace('A-10', 'A-1').replace(/^(A-1)(\d\d)$/, (_, a, b) => `A-1${b}`), ward, status: 'available', patientId: null, admissionId: null }); });
  db.beds.forEach((b, i) => { b.id = b.id.replace(/^A-1(\d\d)$/, (_, x) => `A-1${x}`); });
  // normalise bed ids: A-101..A-110, B-201..B-208, D-01..D-05, P-01..P-02
  let a = 0, bb = 0, dc = 0, pr = 0;
  db.beds.forEach((b) => {
    if (b.ward.startsWith('Ward A')) b.id = `A-${101 + a++}`;
    else if (b.ward.startsWith('Ward B')) b.id = `B-${201 + bb++}`;
    else if (b.ward === 'Day Care') b.id = `D-0${1 + dc++}`;
    else b.id = `P-0${1 + pr++}`;
  });
  const completedToday = db.surgeries.filter((s) => s.date === localDate(0) && s.status !== 'scheduled');
  const recentSurg = db.surgeries.filter((s) => s.status === 'completed' && s.date === localDate(-1));
  const admitList = [...completedToday, ...recentSurg].slice(0, 12);
  const freeBeds = () => db.beds.filter((b) => b.status === 'available');
  admitList.forEach((s, i) => {
    const bed = freeBeds()[i % 3 === 2 ? 10 % freeBeds().length : 0] || freeBeds()[0];
    if (!bed) return;
    const admittedAt = new Date(new Date(s.startTime).getTime() - 30 * 60000).toISOString();
    const adm = { id: id('ip', 'IP-25-0'), patientId: s.patientId, bedId: bed.id, surgeryId: s.id, procedure: `${s.procedure} (${s.eye})`, admittedAt, expectedDischarge: localDate(s.date === localDate(0) ? 1 : 0), status: 'admitted', vitals: [], postOp: { va: '6/12', dressing: 'Clean & Dry', redness: 'Mild', pain: rint(1, 3), discharge: 'Nil' }, notes: 'Post-op: Patient comfortable, dressing clean and dry. Vitals stable.', dischargeChecklist: { clinical: s.date !== localDate(0), nursing: s.date !== localDate(0), billing: false, documents: false, instructions: false }, priority: i === 2 ? 'High' : 'Normal' };
    const hrs = Math.max(2, Math.min(24, Math.round((now - new Date(admittedAt)) / 3600000)));
    for (let k = hrs; k >= 0; k -= 2) adm.vitals.push({ at: new Date(now.getTime() - k * 3600000).toISOString(), bpSys: rint(118, 134), bpDia: rint(74, 84), hr: rint(68, 82), spo2: rint(97, 99), temp: rf(36.4, 37.0) });
    db.admissions.push(adm);
    bed.status = 'occupied'; bed.patientId = s.patientId; bed.admissionId = adm.id;
    const tasks = [['Eye drops – Moxifloxacin', 'Medication', -30], ['Vitals monitoring (BP, Pulse, SpO2)', 'Monitoring', 40], ['Post-op eye check & dressing', 'Care', 90], ['Eye drops – Prednisolone', 'Medication', -120], ['Patient counselling – eye care', 'Care', 210], ['Pain assessment (VAS)', 'Monitoring', 150]];
    tasks.forEach(([title, category, off]) => {
      const due = new Date(now.getTime() + off * 60000).toISOString();
      db.nursingTasks.push({ id: id('task', 'T'), admissionId: adm.id, patientId: s.patientId, bedId: bed.id, title, category, due, status: off < -60 ? 'completed' : 'pending', completedAt: off < -60 ? due : null });
    });
  });
  db.beds.filter((b) => b.status === 'available').slice(0, 2).forEach((b) => (b.status = 'cleaning'));
  db.admissions.forEach((adm) => { const p = P.find((x) => x.id === adm.patientId); if (R() < 0.5) db.claims.push({ id: id('claim', 'SH-CLM-'), patientId: p.id, admissionId: adm.id, insurer: pick(['Star Health', 'HDFC Ergo', 'ICICI Lombard', 'CMCHIS']), policyNo: `SH/HLT/${rint(1000000, 9999999)}`, coverage: adm.procedure, amount: 110000, status: pick(['initiated', 'documents', 'review', 'approved']), createdAt: adm.admittedAt }); });

  // ---------- Inventory / vendors / POs ----------
  INVENTORY.forEach(([name, category, stock, minLevel, price], i) => {
    const exp = new Date(now); exp.setDate(exp.getDate() + (i % 6 === 0 ? rint(20, 85) : rint(120, 600)));
    db.inventory.push({ id: `IT${String(i + 1).padStart(3, '0')}`, name, category, stock, minLevel, price, unit: category === 'Medicines' ? 'units' : 'pcs', batch: `${name.slice(0, 2).toUpperCase()}${rint(2300, 2499)}`, expiry: exp.toISOString().slice(0, 10) });
  });
  db.vendors = [
    { id: 'VN1', name: 'Alcon Supplies India', onTime: 96, fillRate: 98, quality: 4.9, category: 'IOL & Surgical' },
    { id: 'VN2', name: 'Appasamy Associates', onTime: 92, fillRate: 95, quality: 4.7, category: 'Surgical' },
    { id: 'VN3', name: 'Zeiss Medical', onTime: 94, fillRate: 97, quality: 4.8, category: 'Diagnostics & Optical' },
    { id: 'VN4', name: 'Sudeep Surgical', onTime: 90, fillRate: 93, quality: 4.6, category: 'Consumables' },
    { id: 'VN5', name: 'Sun Pharma Ophthalmics', onTime: 95, fillRate: 96, quality: 4.7, category: 'Medicines' },
  ];
  [['VN1', 'IT019', 20, 'approved'], ['VN2', 'IT022', 50, 'in_process'], ['VN3', 'IT032', 20, 'partially_received'], ['VN4', 'IT023', 100, 'received'], ['VN5', 'IT005', 40, 'approved'], ['VN5', 'IT007', 30, 'in_process']].forEach(([vendorId, itemId, qty, status], i) => {
    const it = db.inventory.find((x) => x.id === itemId);
    db.purchaseOrders.push({ id: id('po', 'PO-2025-0'), vendorId, items: [{ itemId, name: it.name, qty, price: it.price }], amount: qty * it.price, status, createdAt: at(-rint(1, 12)) });
  });

  // ---------- Optical ----------
  for (let i = 0; i < 26; i++) {
    const p = pick(P); const d = -rint(0, 25);
    const lens = pick([['Single Vision', 1200], ['Progressive', 4500], ['Bifocal', 2600], ['Blue Cut', 2200]]);
    const frame = pick([['Titan Flex TR-902', 2900], ['Ray Classic RC-11', 3400], ['Lenskart Air LA-07', 1800], ['Fastrack FT-220', 2100]]);
    const coating = pick([['Anti-Glare + UV420', 1200], ['Anti-Glare', 600], ['None', 0]]);
    const status = d < -5 ? 'delivered' : pick(['ordered', 'lab', 'lab', 'qc', 'ready']);
    const createdAt = at(d, rint(9, 17));
    const o = { id: id('optical', 'RX-OP-00'), patientId: p.id, rx: { od: { sph: -2.5, cyl: -0.75, axis: 180, add: lens[0] === 'Progressive' ? 1 : 0 }, os: { sph: -2.25, cyl: -0.5, axis: 170, add: lens[0] === 'Progressive' ? 1 : 0 }, pd: 64 }, frame: frame[0], lens: lens[0], coating: coating[0], price: { frame: frame[1], lens: lens[1] * 2, coating: coating[1] }, total: frame[1] + lens[1] * 2 + coating[1], status, createdAt, expected: at(d + 3).slice(0, 10) };
    db.opticalOrders.push(o);
    mkInvoice(p, 'Optical', [{ desc: `${frame[0]} + ${lens[0]} lens`, amount: o.total }], createdAt, true, null);
  }

  // A few pending IP bills
  db.admissions.slice(0, 4).forEach((adm) => {
    const p = P.find((x) => x.id === adm.patientId);
    mkInvoice(p, 'IP', [{ desc: 'Room Charges (A/C) – 1 Day', amount: PRICES.room }, { desc: `${adm.procedure} – Surgery`, amount: 110000 }, { desc: 'Investigations (Lab + OCT)', amount: 8500 }, { desc: 'Medicines & Consumables', amount: 18000 }, { desc: 'IOL (Monofocal)', amount: 7500 }], adm.admittedAt, false, null, { admissionId: adm.id });
  });

  db.activity.sort((x, y) => new Date(x.at) - new Date(y.at));
  return db;
};
