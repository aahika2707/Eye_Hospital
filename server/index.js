const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const store = require('./db');
const ai = require('./ai');
const auth = require('./auth');
const resultsSchema = require('./results');

const app = express();
app.use(cors());
app.use(express.json({ limit: '8mb' })); // machine report attachments (PDF / image) travel as base64
app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use(auth.middleware);
auth.routes(app);

const D = () => store.get();
const today = () => new Date().toLocaleDateString('en-CA');
const dayKey = (iso) => new Date(iso).toLocaleDateString('en-CA');
const nowIso = () => new Date().toISOString();
const STAGES = ['registration', 'screening', 'refraction', 'consultation', 'diagnostics', 'pharmacy', 'billing', 'completed'];
const COLLECTIONS = ['patients', 'visits', 'screenings', 'refractions', 'consultations', 'diagnostics', 'prescriptions', 'appointments', 'surgeries', 'beds', 'admissions', 'nursingTasks', 'inventory', 'purchaseOrders', 'vendors', 'invoices', 'claims', 'opticalOrders', 'activity', 'doctors', 'messages'];

// ---------- realtime (Server-Sent Events) ----------
const clients = new Set();
app.get('/api/events', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.flushHeaders();
  res.write('retry: 2000\n\n');
  clients.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => { clearInterval(ping); clients.delete(res); });
});
function changed(...cols) {
  store.save();
  const msg = `data: ${JSON.stringify({ cols, at: Date.now() })}\n\n`;
  clients.forEach((c) => c.write(msg));
}
function log(agent, message, patientId) {
  const db = D();
  const u = auth.currentUser();
  db.activity.push({ id: store.nextId('act', 'ACT'), agent, message, at: nowIso(), patientId, by: u ? `${u.name} (${auth.ROLES[u.role]})` : undefined });
  if (db.activity.length > 3000) db.activity.splice(0, db.activity.length - 3000);
}
const find = (col, id) => D()[col].find((x) => x.id === id);
const pname = (id) => find('patients', id)?.name || id;
const paid = (inv) => inv.payments.reduce((s, p) => s + p.amount, 0);
function err(res, code, message) { return res.status(code).json({ error: message }); }
function priceOf(drug) { return D().inventory.find((i) => i.name === drug)?.price || 100; }

function addCharge(patientId, visitId, type, items) {
  const db = D();
  let inv = visitId && db.invoices.find((i) => i.visitId === visitId && i.type === type && i.status !== 'settled');
  if (!inv) {
    inv = { id: store.nextId('inv', 'BIL-'), patientId, visitId: visitId || null, type, items: [], total: 0, payments: [], createdAt: nowIso(), status: 'pending' };
    db.invoices.push(inv);
  }
  inv.items.push(...items);
  inv.total = inv.items.reduce((s, i) => s + i.amount, 0);
  inv.status = paid(inv) >= inv.total ? 'settled' : paid(inv) > 0 ? 'partial' : 'pending';
  return inv;
}
function advanceVisit(v, to) {
  const idx = STAGES.indexOf(v.stage);
  const target = to || STAGES[Math.min(idx + 1, STAGES.length - 1)];
  if (STAGES.indexOf(target) < 0) return v;
  v.stage = target;
  if (v.call && v.call.stage !== target) v.call.done = true;
  if (v.skip && v.skip.stage !== target) delete v.skip;
  v.stageTimes[target] = nowIso();
  if (target === 'completed') log('Patient Journey Agent', `Visit completed – ${v.token} ${pname(v.patientId)}`, v.patientId);
  return v;
}
const activeVisitOf = (patientId) => D().visits.find((v) => v.patientId === patientId && v.date === today() && v.stage !== 'completed');

// ---------- bootstrap / generic ----------
app.get('/api/bootstrap', (req, res) => { const db = D(); res.json({ settings: db.settings, doctors: db.doctors, prices: db.prices, today: today() }); });

app.post('/api/reset', (req, res) => { store.reset(); changed('*'); res.json({ ok: true }); });

app.get('/api/patients/search', (req, res) => {
  const q = String(req.query.q || '').toLowerCase().trim();
  if (!q) return res.json([]);
  res.json(D().patients.filter((p) => p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q) || p.phone.replace(/\s/g, '').includes(q.replace(/\s/g, ''))).slice(0, 10));
});

app.get('/api/patients/:id/full', (req, res) => {
  const db = D(); const id = req.params.id; const p = find('patients', id);
  if (!p) return err(res, 404, 'Patient not found');
  const of = (c) => db[c].filter((x) => x.patientId === id).sort((a, b) => new Date(b.createdAt || b.date) - new Date(a.createdAt || a.date));
  res.json({
    patient: p, visits: of('visits'), screenings: of('screenings'), refractions: of('refractions'), consultations: of('consultations'),
    diagnostics: of('diagnostics'), prescriptions: of('prescriptions'), appointments: of('appointments'), surgeries: of('surgeries'),
    admissions: of('admissions'), invoices: of('invoices'), claims: of('claims'), opticalOrders: of('opticalOrders'),
    activeVisit: activeVisitOf(id) || null, summary: ai.patientSummary(db, id),
  });
});

app.get('/api/:col', (req, res, next) => {
  const col = req.params.col; if (!COLLECTIONS.includes(col)) return next();
  let rows = D()[col];
  const { limit, sort, ...filters } = req.query;
  for (const [k, v] of Object.entries(filters)) rows = rows.filter((r) => String(r[k]) === v || (v === 'today' && (r[k] === today() || (r[k] && dayKey(r[k]) === today()))));
  if (sort === 'desc') rows = [...rows].reverse();
  if (limit) rows = rows.slice(0, +limit);
  res.json(rows);
});
app.get('/api/:col/:id', (req, res, next) => {
  if (!COLLECTIONS.includes(req.params.col)) return next();
  const r = find(req.params.col, req.params.id); r ? res.json(r) : err(res, 404, 'Not found');
});
app.patch('/api/:col/:id', (req, res, next) => {
  if (!COLLECTIONS.includes(req.params.col)) return next();
  const r = find(req.params.col, req.params.id); if (!r) return err(res, 404, 'Not found');
  const { id, ...rest } = req.body;
  for (const [k, v] of Object.entries(rest)) r[k] = v && typeof v === 'object' && !Array.isArray(v) && r[k] && typeof r[k] === 'object' ? { ...r[k], ...v } : v;
  if (req.params.col === 'nursingTasks' && rest.status === 'completed') { r.completedAt = nowIso(); log('Nursing Agent', `Task completed – ${r.title} (${r.bedId})`, r.patientId); }
  changed(req.params.col, 'activity'); res.json(r);
});
app.delete('/api/:col/:id', (req, res, next) => {
  if (!COLLECTIONS.includes(req.params.col)) return next();
  const arr = D()[req.params.col]; const i = arr.findIndex((x) => x.id === req.params.id);
  if (i < 0) return err(res, 404, 'Not found'); arr.splice(i, 1); changed(req.params.col); res.json({ ok: true });
});

// ---------- patients ----------
app.post('/api/patients', (req, res) => {
  const b = req.body; const db = D();
  if (!b.name || !b.phone || !b.gender || !b.dob) return err(res, 400, 'Name, gender, date of birth and mobile number are required');
  const dup = db.patients.find((p) => p.phone.replace(/\s/g, '') === b.phone.replace(/\s/g, '') && p.name.toLowerCase() === b.name.toLowerCase());
  if (dup) return err(res, 409, `Duplicate patient found: ${dup.id} (${dup.name})`);
  const p = { comorbidities: [], conditions: [], allergies: 'Nil', medications: '', emergencyContact: {}, ...b, id: store.nextId('patient', 'EC-25-', 6), dept: b.dept || 'General', createdAt: nowIso() };
  db.patients.push(p);
  log('Patient Registration Agent', `New patient registered – ${p.id} (${p.name})`, p.id);
  if (b.checkIn) createVisit({ patientId: p.id, dept: p.dept, doctorId: b.doctorId, type: 'New' });
  changed('patients', 'visits', 'invoices', 'activity');
  res.status(201).json(p);
});
app.patch('/api/patients/:id', (req, res) => {
  const p = find('patients', req.params.id); if (!p) return err(res, 404, 'Not found');
  Object.assign(p, req.body, { id: p.id }); changed('patients'); res.json(p);
});

// ---------- visits / queue ----------
function createVisit({ patientId, dept, doctorId, type = 'Follow-up', priority = 'Normal' }) {
  const db = D(); const p = find('patients', patientId);
  const existing = activeVisitOf(patientId); if (existing) return existing;
  const docId = doctorId || db.doctors.find((d) => d.dept === (dept || p.dept))?.id || 'D5';
  const todays = db.visits.filter((v) => v.date === today());
  const maxTok = todays.reduce((m, v) => Math.max(m, +v.token.slice(2)), 60);
  const v = { id: store.nextId('visit', 'V'), token: `A-${String(maxTok + 1).padStart(3, '0')}`, patientId, doctorId: docId, dept: dept || p.dept, type, priority, stage: 'screening', stageTimes: { registration: nowIso(), screening: nowIso() }, createdAt: nowIso(), date: today() };
  db.visits.push(v);
  addCharge(patientId, v.id, 'OP', [{ desc: 'Consultation', amount: db.prices.consultation }]);
  const appt = db.appointments.find((a) => a.patientId === patientId && a.date === today() && ['booked', 'confirmed'].includes(a.status));
  if (appt) appt.status = 'checked_in';
  log('Queue Agent', `Token ${v.token} issued – ${p.name} → ${v.dept}`, patientId);
  return v;
}
app.post('/api/visits', (req, res) => {
  if (!find('patients', req.body.patientId)) return err(res, 404, 'Patient not found');
  const v = createVisit(req.body); changed('visits', 'invoices', 'appointments', 'activity'); res.status(201).json(v);
});
app.post('/api/visits/:id/advance', (req, res) => {
  const v = find('visits', req.params.id); if (!v) return err(res, 404, 'Not found');
  advanceVisit(v, req.body.to);
  log('Queue Agent', `${v.token} moved to ${v.stage}`, v.patientId);
  changed('visits', 'activity'); res.json(v);
});
app.post('/api/visits/:id/reassign', (req, res) => {
  const v = find('visits', req.params.id); if (!v) return err(res, 404, 'Not found');
  v.doctorId = req.body.doctorId; v.dept = find('doctors', req.body.doctorId)?.dept || v.dept;
  log('Queue Agent', `${v.token} re-assigned to ${find('doctors', v.doctorId)?.name}`, v.patientId); changed('visits', 'activity'); res.json(v);
});

// ---------- token counter · call queue · TV display ----------
// A "station" is a place a patient is called to. Each one serves one visit stage; doctors serve the consultation stage for their own patients.
function stations() {
  const db = D();
  return [
    { id: 'SCR', name: 'Vision Screening', room: 'Screening Room', stage: 'screening' },
    { id: 'REF', name: 'Refraction', room: 'Refraction Room', stage: 'refraction' },
    ...db.doctors.map((d) => ({ id: d.id, name: d.name, room: d.room, stage: 'consultation', doctorId: d.id, dept: d.dept })),
    { id: 'DIA', name: 'Diagnostics', room: 'Diagnostics Lab', stage: 'diagnostics' },
    { id: 'PHA', name: 'Pharmacy', room: 'Pharmacy Counter', stage: 'pharmacy' },
    { id: 'BIL', name: 'Billing', room: 'Billing Counter', stage: 'billing' },
  ];
}
const tokNum = (v) => +String(v.token).slice(2) || 0;
const atStation = (st, v) => v.date === today() && v.stage === st.stage && (!st.doctorId || v.doctorId === st.doctorId);
const isServing = (v) => v.call && v.call.stage === v.stage && !v.call.done;
const isSkipped = (v) => v.skip && v.skip.stage === v.stage;
const queueOrder = (a, b) => (b.priority === 'VIP') - (a.priority === 'VIP') || new Date(a.stageTimes[a.stage] || a.createdAt) - new Date(b.stageTimes[b.stage] || b.createdAt) || tokNum(a) - tokNum(b);
function stationBoard(st) {
  const vs = D().visits.filter((v) => atStation(st, v));
  const row = (v) => ({ id: v.id, token: v.token, patientId: v.patientId, name: pname(v.patientId), priority: v.priority, type: v.type, since: v.stageTimes[v.stage] || v.createdAt, call: v.call || null });
  return {
    ...st,
    serving: vs.filter(isServing).sort((a, b) => new Date(b.call.at) - new Date(a.call.at)).map(row),
    waiting: vs.filter((v) => !isServing(v) && !isSkipped(v)).sort(queueOrder).map(row),
    skipped: vs.filter((v) => !isServing(v) && isSkipped(v)).map(row),
  };
}
function callVisit(v, st) {
  const db = D(); const recall = !!(v.call && !v.call.done && v.call.stage === v.stage && v.call.station === st.id);
  if (!recall) db.visits.forEach((o) => { if (o !== v && o.call && !o.call.done && o.call.station === st.id && atStation(st, o)) o.call.done = true; }); // one patient per room at a time
  v.call = { station: st.id, stage: v.stage, room: st.room, at: nowIso(), count: recall ? v.call.count + 1 : 1 };
  delete v.skip;
  db.calls = db.calls || [];
  db.calls.unshift({ visitId: v.id, token: v.token, station: st.id, room: st.room, at: v.call.at, recall });
  db.calls.length = Math.min(db.calls.length, 60);
  log('Queue Agent', `${recall ? 'Re-called' : 'Called'} ${v.token} – ${pname(v.patientId)} → ${st.room}`, v.patientId);
}
const stationOf = (id) => stations().find((s) => s.id === id);

app.get('/api/queue/stations', (req, res) => res.json(stations().map(stationBoard)));
app.get('/api/queue/stations/:id', (req, res) => { const st = stationOf(req.params.id); st ? res.json(stationBoard(st)) : err(res, 404, 'Unknown station'); });
app.post('/api/queue/next', (req, res) => {
  const st = stationOf(req.body.station); if (!st) return err(res, 400, 'Choose a room / station');
  const b = stationBoard(st); const next = b.waiting[0];
  if (!next) return err(res, 404, `No one is waiting for ${st.name}`);
  const v = find('visits', next.id);
  callVisit(v, st); changed('visits', 'activity', 'calls'); res.json(v);
});
app.post('/api/queue/:id/:action', (req, res) => {
  const v = find('visits', req.params.id); if (!v) return err(res, 404, 'Token not found');
  const st = stationOf(req.body.station || v.call?.station) || stations().find((s) => atStation(s, v));
  const a = req.params.action;
  if (a === 'call' || a === 'recall') { if (!st) return err(res, 400, 'Choose a room / station'); callVisit(v, st); }
  else if (a === 'skip') { v.skip = { stage: v.stage, at: nowIso() }; if (v.call) v.call.done = true; log('Queue Agent', `${v.token} skipped (not present) at ${st?.room || v.stage}`, v.patientId); }
  else if (a === 'restore') { delete v.skip; log('Queue Agent', `${v.token} back in queue`, v.patientId); }
  else if (a === 'done') { if (v.call) v.call.done = true; const from = v.stage; advanceVisit(v, req.body.to); log('Queue Agent', `${v.token} finished ${STAGE_TEXT[from] || from} → ${STAGE_TEXT[v.stage] || v.stage}`, v.patientId); }
  else if (a === 'priority') { v.priority = v.priority === 'VIP' ? 'Normal' : 'VIP'; log('Queue Agent', `${v.token} priority → ${v.priority}`, v.patientId); }
  else return err(res, 400, 'Unknown action');
  changed('visits', 'activity', 'calls'); res.json(v);
});
const STAGE_TEXT = { registration: 'Registration', screening: 'Screening', refraction: 'Refraction', consultation: 'Consultation', diagnostics: 'Diagnostics', pharmacy: 'Pharmacy', billing: 'Billing', completed: 'Completed' };

// Public TV screen: tokens and rooms only – no names or medical details.
app.get('/api/display', (req, res) => {
  const db = D(); const boards = stations().map(stationBoard);
  const calls = (db.calls || []).filter((c) => dayKey(c.at) === today()).slice(0, 8).map((c) => ({ token: c.token, room: c.room, at: c.at, recall: c.recall }));
  res.json({
    hospital: db.settings.hospital, at: nowIso(), calls,
    rooms: boards.map((b) => ({ id: b.id, room: b.room, name: b.name, now: b.serving[0]?.token || null, waiting: b.waiting.length })),
    next: boards.flatMap((b) => b.waiting.slice(0, 3).map((w) => ({ token: w.token, room: b.room, priority: w.priority === 'VIP' }))).slice(0, 14),
  });
});

// Front-desk token counter: find or quick-register the patient, pick the doctor, take the fee, issue the token.
app.get('/api/frontdesk/doctors', (req, res) => {
  const db = D();
  res.json(db.doctors.map((d) => {
    const todays = db.visits.filter((v) => v.date === today() && v.doctorId === d.id);
    return { ...d, waiting: todays.filter((v) => v.stage !== 'completed' && STAGES.indexOf(v.stage) <= STAGES.indexOf('consultation')).length, seen: todays.filter((v) => STAGES.indexOf(v.stage) > STAGES.indexOf('consultation')).length, fee: db.prices.consultation };
  }));
});
app.post('/api/frontdesk/token', (req, res) => {
  const db = D(); const b = req.body || {};
  let p = b.patientId && find('patients', b.patientId); let created = false;
  if (!p) {
    const n = b.patient || {}; const phone = String(n.phone || '').trim(); const name = String(n.name || '').trim();
    if (!name || !n.gender || !(n.dob || n.age) || phone.replace(/\D/g, '').length < 10) return err(res, 400, 'Name, gender, age and a 10-digit mobile number are needed');
    p = db.patients.find((x) => x.phone.replace(/\D/g, '').slice(-10) === phone.replace(/\D/g, '').slice(-10) && x.name.toLowerCase() === name.toLowerCase());
    if (!p) {
      const dob = n.dob || `${new Date().getFullYear() - (+n.age || 0)}-01-01`;
      p = { comorbidities: [], conditions: [], allergies: 'Nil', medications: '', emergencyContact: {}, name, phone, gender: n.gender, dob, address: n.address || '', regType: 'OP (Walk-in)', id: store.nextId('patient', 'EC-25-', 6), dept: find('doctors', b.doctorId)?.dept || 'General', createdAt: nowIso() };
      db.patients.push(p); created = true;
      log('Patient Registration Agent', `New patient registered at token counter – ${p.id} (${p.name})`, p.id);
    }
  }
  const doc = find('doctors', b.doctorId); if (!doc) return err(res, 400, 'Choose a doctor');
  const before = activeVisitOf(p.id);
  if (before) return res.json({ existing: true, visit: before, patient: p, doctor: find('doctors', before.doctorId), ahead: null });
  const v = createVisit({ patientId: p.id, dept: doc.dept, doctorId: doc.id, type: b.type || (created ? 'New' : 'Follow-up'), priority: b.priority ? 'VIP' : 'Normal' });
  v.channel = 'Token Counter';
  const inv = db.invoices.find((i) => i.visitId === v.id && i.type === 'OP');
  const fee = Math.max(0, Math.round(+b.fee >= 0 && b.fee !== '' && b.fee != null ? +b.fee : db.prices.consultation));
  if (inv && inv.items[0]) { inv.items[0].amount = fee; inv.total = inv.items.reduce((s, i) => s + i.amount, 0); inv.status = inv.total === 0 ? 'settled' : 'pending'; }
  if (inv && b.payMode && b.payMode !== 'Later' && fee > 0) {
    inv.payments.push({ amount: fee, mode: b.payMode, at: nowIso() }); inv.status = paid(inv) >= inv.total ? 'settled' : 'partial';
    log('Revenue Agent', `Consultation fee ₹${fee.toLocaleString('en-IN')} (${b.payMode}) – ${inv.id}`, p.id);
  }
  const ahead = db.visits.filter((x) => x.id !== v.id && x.date === today() && x.doctorId === doc.id && x.stage !== 'completed' && STAGES.indexOf(x.stage) <= STAGES.indexOf('consultation')).length;
  changed('patients', 'visits', 'invoices', 'activity');
  res.status(201).json({ existing: false, created, visit: v, patient: p, doctor: doc, invoice: inv, ahead, fee, paid: inv ? paid(inv) >= inv.total : false });
});

// ---------- screening / refraction ----------
app.post('/api/screenings', (req, res) => {
  const b = req.body; if (!find('patients', b.patientId)) return err(res, 404, 'Patient not found');
  const v = b.visitId ? find('visits', b.visitId) : activeVisitOf(b.patientId);
  const s = { ...b, id: store.nextId('screening', 'SCR'), visitId: v?.id || null, createdAt: nowIso() };
  s.analysis = ai.screeningAnalysis(s);
  D().screenings.push(s);
  if (v && STAGES.indexOf(v.stage) <= 1 && b.complete) advanceVisit(v, ['Refraction', 'Cataract', 'General', 'Cornea'].includes(v.dept) ? 'refraction' : 'consultation');
  log('Screening Agent', `Screening analysed – ${b.patientId}: ${s.analysis.risk} risk${s.analysis.referrals.length ? ' → ' + s.analysis.referrals.join(', ') : ''}`, b.patientId);
  changed('screenings', 'visits', 'activity'); res.status(201).json(s);
});
// ---------- digital eye tests (on-screen charts) ----------
// Results from the on-screen charts are merged into today's screening, so the Screening page and its AI see them.
const VA_OK = ['6/5', '6/6', '6/9', '6/12', '6/18', '6/24', '6/36', '6/60', 'CF', 'HM', 'PL', 'NPL'];
// Patient chart screen on another device: the control page posts what to show; the chart polls it (letters only, no patient data).
const chartRooms = new Map();
app.post('/api/chart-state', (req, res) => {
  const room = String(req.body.room || '').toUpperCase(); if (!/^[A-Z0-9]{4,12}$/.test(room)) return err(res, 400, 'Bad room');
  const st = req.body.state || {}; const c = st.cal || {}; const safe = { test: String(st.test || 'idle').slice(0, 20), cal: { pxPerMm: Math.min(20, Math.max(1, +c.pxPerMm || 3.78)), distM: Math.min(8, Math.max(1, +c.distM || 3)), mirror: !!c.mirror }, type: ['letters', 'E', 'numbers'].includes(st.type) ? st.type : 'letters', line: /^6\/\d+$/.test(st.line) ? st.line : '6/60', chars: Array.isArray(st.chars) ? st.chars.slice(0, 8).map((c) => String(c).slice(0, 1)) : undefined, lang: st.lang === 'ta' ? 'ta' : 'en', plate: Math.min(20, Math.max(0, +st.plate || 0)) };
  chartRooms.set(room, { state: safe, at: nowIso() });
  if (chartRooms.size > 300) chartRooms.delete(chartRooms.keys().next().value);
  res.json({ ok: true });
});
app.get('/api/chart-state', (req, res) => { const r = chartRooms.get(String(req.query.room || '').toUpperCase()); r ? res.json(r) : err(res, 404, 'No chart yet'); });
app.post('/api/vision-tests', (req, res) => {
  const db = D(); const b = req.body || {}; const p = find('patients', b.patientId);
  if (!p) return err(res, 404, 'Patient not found');
  const v = b.visitId ? find('visits', b.visitId) : activeVisitOf(p.id);
  let s = [...db.screenings].reverse().find((x) => x.patientId === p.id && ((v && x.visitId === v.id) || dayKey(x.createdAt) === today()));
  if (!s) {
    s = { patientId: p.id, visitId: v?.id || null, va: { unaided: { od: '', os: '' }, pinhole: { od: '', os: '' }, glasses: { od: '', os: '' } }, iop: { od: null, os: null }, autoRef: { od: { sph: null, cyl: null, axis: null }, os: { sph: null, cyl: null, axis: null } }, pachy: { od: null, os: null }, anterior: { cornea: 'Clear', lens: 'Clear' }, colorVision: '', pupil: '', notes: '', nextAction: 'consult', id: store.nextId('screening', 'SCR'), createdAt: nowIso(), draft: true };
    db.screenings.push(s);
  }
  for (const k of ['unaided', 'pinhole', 'glasses']) for (const e of ['od', 'os']) {
    const val = b.va?.[k]?.[e]; if (val == null || val === '') continue;
    if (!VA_OK.includes(val)) return err(res, 400, `Unknown visual acuity "${val}"`);
    s.va[k] = s.va[k] || {}; s.va[k][e] = val;
  }
  if (b.colorVision) s.colorVision = String(b.colorVision).slice(0, 60);
  s.digital = { ...(s.digital || {}), ...(b.digital || {}), at: nowIso(), by: auth.currentUser()?.name || null };
  s.analysis = ai.screeningAnalysis(s);
  const done = Object.keys(b.digital || {}).concat(b.va ? ['visual acuity'] : []);
  log('Screening Agent', `Digital eye tests saved (${done.join(', ') || 'none'}) – ${p.id}: ${s.analysis.risk} risk`, p.id);
  changed('screenings', 'activity'); res.json(s);
});
app.post('/api/refractions', (req, res) => {
  const b = req.body; const v = b.visitId ? find('visits', b.visitId) : activeVisitOf(b.patientId);
  const r = { ...b, id: store.nextId('refr', 'RF'), visitId: v?.id || null, createdAt: nowIso() };
  D().refractions.push(r);
  if (v && STAGES.indexOf(v.stage) <= 2 && b.complete) advanceVisit(v, 'consultation');
  log('Refraction Agent', `Final Rx recorded – ${b.patientId}`, b.patientId);
  changed('refractions', 'visits', 'activity'); res.status(201).json(r);
});

// ---------- consultation ----------
app.post('/api/consultations', (req, res) => {
  const b = req.body; const db = D(); const p = find('patients', b.patientId); if (!p) return err(res, 404, 'Patient not found');
  const v = b.visitId ? find('visits', b.visitId) : activeVisitOf(b.patientId);
  const c = { ...b, id: store.nextId('consult', 'CN'), visitId: v?.id || null, doctorId: b.doctorId || v?.doctorId || 'D1', createdAt: nowIso() };
  db.consultations.push(c);
  if (b.diagnoses?.length) {
    const map = { Glaucoma: 'POAG', Cataract: 'Cataract', Retinopathy: 'Diabetic Retinopathy', Refractive: 'Refractive Error', 'Dry Eye': 'Dry Eye' };
    b.diagnoses.forEach((d) => Object.entries(map).forEach(([k, val]) => { if (d.includes(k) && !p.conditions.includes(val)) p.conditions.push(val); }));
  }
  const orders = (b.orders || []).map((test) => ({ id: store.nextId('diag', 'DX'), patientId: p.id, visitId: c.visitId, test, status: 'ordered', createdAt: nowIso(), completedAt: null, results: null, orderedBy: c.doctorId }));
  db.diagnostics.push(...orders);
  if (orders.length) addCharge(p.id, c.visitId, 'OP', orders.map((o) => ({ desc: o.test, amount: db.prices.tests[o.test] || 1000 })));
  let rx = null;
  if (b.prescription?.length) {
    rx = { id: store.nextId('rx', 'RX-25-00'), patientId: p.id, visitId: c.visitId, doctorId: c.doctorId, items: b.prescription, createdAt: nowIso(), status: 'pending', type: 'OP', safety: ai.prescriptionSafety(db, p.id, b.prescription) };
    db.prescriptions.push(rx);
  }
  if (b.followUp) db.appointments.push({ id: store.nextId('appt', 'AP'), patientId: p.id, doctorId: c.doctorId, date: b.followUp, time: '10:00', type: 'Follow-up', status: 'booked', createdAt: nowIso() });
  if (b.surgery) db.surgeries.push({ id: store.nextId('surgery', 'S', 3), patientId: p.id, procedure: b.surgery.procedure, eye: b.surgery.eye, surgeonId: c.doctorId, date: null, time: null, ot: null, status: 'planned', anesthesia: 'Topical', iol: null, checklist: { consent: false, biometry: false, iol: false, investigations: false, fitness: false }, intraOp: {}, createdAt: nowIso() });
  if (v && b.complete) advanceVisit(v, orders.length ? 'diagnostics' : rx ? 'pharmacy' : 'billing');
  log('Consultation Agent', `Consultation completed – ${p.name}: ${(b.diagnoses || []).join(', ') || 'no diagnosis'}${orders.length ? `; ${orders.length} tests ordered` : ''}`, p.id);
  changed('consultations', 'diagnostics', 'prescriptions', 'visits', 'invoices', 'appointments', 'surgeries', 'patients', 'activity');
  res.status(201).json({ consultation: c, orders, prescription: rx });
});

// ---------- diagnostics ----------
app.post('/api/diagnostics', (req, res) => {
  const b = req.body; const db = D(); if (!find('patients', b.patientId)) return err(res, 404, 'Patient not found');
  const v = activeVisitOf(b.patientId);
  const tests = Array.isArray(b.tests) ? b.tests : [b.test];
  const created = tests.map((test) => ({ id: store.nextId('diag', 'DX'), patientId: b.patientId, visitId: v?.id || null, test, status: 'ordered', createdAt: nowIso(), completedAt: null, results: null }));
  db.diagnostics.push(...created);
  addCharge(b.patientId, v?.id, 'OP', created.map((o) => ({ desc: o.test, amount: db.prices.tests[o.test] || 1000 })));
  log('Diagnostics Agent', `${created.length} investigation(s) ordered – ${pname(b.patientId)}`, b.patientId);
  changed('diagnostics', 'invoices', 'activity'); res.status(201).json(created);
});
app.get('/api/diagnostic-schema', (req, res) => res.json(resultsSchema.SCHEMA));
app.get('/api/diagnostics/:id/report', (req, res) => {
  const r = (D().reports || []).find((x) => x.diagId === req.params.id); if (!r) return err(res, 404, 'No report attached');
  const buf = Buffer.from(r.data.split(',')[1], 'base64');
  res.set({ 'Content-Type': r.type, 'Content-Disposition': `inline; filename="${r.name.replace(/[^\w. -]/g, '_')}"` }); res.send(buf);
});
app.post('/api/diagnostics/:id/status', (req, res) => {
  const db = D(); const d = find('diagnostics', req.params.id); if (!d) return err(res, 404, 'Not found');
  const b = req.body || {};
  if (!['ordered', 'in_progress', 'completed'].includes(b.status)) return err(res, 400, 'Unknown status');
  let results = null;
  if (b.status === 'completed') {
    // Results must come from the machine report. Demo values are allowed only when asked for explicitly and are marked as such.
    if (b.demo === true) results = ai.simulateResults(db, d.test, d.patientId);
    else { const c = resultsSchema.clean(d.test, b.results); if (c.errors) return res.status(400).json({ error: c.errors[0], errors: c.errors }); results = c.results; }
    if (b.report) {
      const r = b.report; const m = /^data:([\w/+.-]+);base64,/.exec(r.data || '');
      if (!m || !/^(application\/pdf|image\/(png|jpe?g|webp))$/.test(m[1])) return err(res, 400, 'Report must be a PDF or an image (PNG / JPG)');
      if (r.data.length > 7.5 * 1024 * 1024) return err(res, 400, 'Report file is too large (max 5 MB)');
      db.reports = db.reports || [];
      db.reports = db.reports.filter((x) => x.diagId !== d.id);
      db.reports.push({ id: store.nextId('report', 'RPT'), diagId: d.id, patientId: d.patientId, name: String(r.name || 'report').slice(0, 120), type: m[1], data: r.data, at: nowIso() });
      d.report = { name: String(r.name || 'report').slice(0, 120), type: m[1] };
    }
  }
  d.status = b.status;
  if (d.status === 'in_progress') d.startedAt = nowIso();
  if (d.status === 'completed') {
    d.results = results;
    d.source = b.demo === true ? 'demo' : 'manual';
    d.enteredBy = auth.currentUser()?.name || null;
    d.remarks = String(b.remarks || '').slice(0, 1000);
    d.completedAt = nowIso();
    const ins = ai.diagnosticInsights(db, d.patientId);
    log('Diagnostics Agent', `${d.test} ${d.source === 'demo' ? 'completed with DEMO values' : 'results entered'} & AI-analysed – ${pname(d.patientId)}`, d.patientId);
    if (/RNFL|Visual Field/.test(d.test)) { const g = ai.glaucomaAnalysis(db, d.patientId); if (g) log('Glaucoma Agent', `Glaucoma risk ${g.score}% (${g.label}) – ${d.patientId}`, d.patientId); }
    if (/Macula|Fundus/.test(d.test)) { const r = ai.retinaAnalysis(db, d.patientId); if (r) log('Retina Agent', `${r.headline} – ${d.patientId}`, d.patientId); }
    const v = d.visitId && find('visits', d.visitId);
    if (v && v.stage === 'diagnostics' && db.diagnostics.filter((x) => x.visitId === v.id).every((x) => x.status === 'completed')) {
      const rx = db.prescriptions.find((r) => r.visitId === v.id && r.status === 'pending');
      advanceVisit(v, rx ? 'pharmacy' : 'billing');
    }
    d.insights = ins;
  }
  changed('diagnostics', 'visits', 'activity'); res.json(d);
});

// ---------- prescriptions / pharmacy ----------
app.post('/api/prescriptions', (req, res) => {
  const b = req.body; const db = D(); if (!find('patients', b.patientId)) return err(res, 404, 'Patient not found');
  const v = activeVisitOf(b.patientId);
  const rx = { id: store.nextId('rx', 'RX-25-00'), patientId: b.patientId, visitId: v?.id || null, doctorId: b.doctorId || 'D1', items: b.items, createdAt: nowIso(), status: 'pending', type: b.type || 'OP', safety: ai.prescriptionSafety(db, b.patientId, b.items) };
  db.prescriptions.push(rx);
  log('Pharmacy Agent', `Prescription ${rx.id} received – ${rx.safety.verdict}`, b.patientId);
  changed('prescriptions', 'activity'); res.status(201).json(rx);
});
app.post('/api/ai/prescription-check', (req, res) => res.json(ai.prescriptionSafety(D(), req.body.patientId, req.body.items || [])));
app.post('/api/prescriptions/:id/dispense', (req, res) => {
  const db = D(); const rx = find('prescriptions', req.params.id); if (!rx) return err(res, 404, 'Not found');
  if (rx.status === 'dispensed') return err(res, 400, 'Already dispensed');
  const safety = ai.prescriptionSafety(db, rx.patientId, rx.items);
  if (!safety.safe && !req.body.override) return err(res, 422, 'Safety check failed: ' + safety.issues.filter((i) => i.level === 'high').map((i) => i.text).join('; '));
  for (const it of rx.items) {
    const inv = db.inventory.find((i) => i.name === it.drug);
    if (inv && inv.stock < (it.qty || 1)) return err(res, 422, `Insufficient stock for ${it.drug}`);
  }
  rx.items.forEach((it) => { const inv = db.inventory.find((i) => i.name === it.drug); if (inv) inv.stock -= it.qty || 1; });
  rx.status = 'dispensed'; rx.dispensedAt = nowIso();
  addCharge(rx.patientId, rx.visitId, 'Pharmacy', rx.items.map((it) => ({ desc: it.drug, amount: priceOf(it.drug) * (it.qty || 1) })));
  const v = rx.visitId && find('visits', rx.visitId); if (v && v.stage === 'pharmacy') advanceVisit(v, 'billing');
  log('Pharmacy Agent', `Dispensed ${rx.id} – ${pname(rx.patientId)}`, rx.patientId);
  db.inventory.filter((i) => rx.items.some((it) => it.drug === i.name) && i.stock < i.minLevel).forEach((i) => log('Inventory Agent', `Low stock alert – ${i.name} (${i.stock} left)`));
  changed('prescriptions', 'inventory', 'invoices', 'visits', 'activity'); res.json(rx);
});

// ---------- billing ----------
app.post('/api/invoices', (req, res) => {
  const b = req.body; if (!find('patients', b.patientId)) return err(res, 404, 'Patient not found');
  const inv = addCharge(b.patientId, null, b.type || 'OP', b.items || []); changed('invoices'); res.status(201).json(inv);
});
app.post('/api/invoices/:id/pay', (req, res) => {
  const db = D(); const inv = find('invoices', req.params.id); if (!inv) return err(res, 404, 'Not found');
  const due = inv.total - paid(inv); const amount = Math.min(+req.body.amount || due, due);
  if (amount <= 0) return err(res, 400, 'Nothing due');
  inv.payments.push({ amount, mode: req.body.mode || 'Cash', at: nowIso() });
  inv.status = paid(inv) >= inv.total ? 'settled' : 'partial';
  if (inv.visitId) {
    const v = find('visits', inv.visitId);
    if (v && v.stage === 'billing' && db.invoices.filter((i) => i.visitId === v.id).every((i) => i.status === 'settled')) advanceVisit(v, 'completed');
  }
  log('Revenue Agent', `Payment ₹${amount.toLocaleString('en-IN')} (${req.body.mode || 'Cash'}) – ${inv.id}`, inv.patientId);
  changed('invoices', 'visits', 'activity'); res.json(inv);
});
app.post('/api/invoices/:id/discount', (req, res) => {
  const inv = find('invoices', req.params.id); if (!inv) return err(res, 404, 'Not found');
  inv.items.push({ desc: req.body.reason || 'Discount', amount: -Math.abs(+req.body.amount || 0) });
  inv.total = inv.items.reduce((s, i) => s + i.amount, 0); inv.status = paid(inv) >= inv.total ? 'settled' : paid(inv) > 0 ? 'partial' : 'pending';
  changed('invoices'); res.json(inv);
});
const CLAIM_FLOW = ['initiated', 'documents', 'review', 'approved', 'settled'];
app.post('/api/claims', (req, res) => {
  const b = req.body; const c = { id: store.nextId('claim', 'SH-CLM-'), status: 'initiated', createdAt: nowIso(), ...b };
  D().claims.push(c); log('Insurance & Claims Agent', `Claim ${c.id} initiated – ${b.insurer}`, b.patientId); changed('claims', 'activity'); res.status(201).json(c);
});
app.post('/api/claims/:id/advance', (req, res) => {
  const db = D(); const c = find('claims', req.params.id); if (!c) return err(res, 404, 'Not found');
  const i = CLAIM_FLOW.indexOf(c.status); c.status = CLAIM_FLOW[Math.min(i + 1, CLAIM_FLOW.length - 1)]; c[`${c.status}At`] = nowIso();
  if (c.status === 'settled') {
    const inv = db.invoices.find((x) => x.patientId === c.patientId && x.status !== 'settled' && (x.admissionId === c.admissionId || x.type === 'IP'));
    if (inv) { const due = inv.total - paid(inv); inv.payments.push({ amount: Math.min(due, c.amount), mode: 'Insurance', at: nowIso() }); inv.status = paid(inv) >= inv.total ? 'settled' : 'partial'; }
  }
  log('Insurance & Claims Agent', `Claim ${c.id} → ${c.status}`, c.patientId); changed('claims', 'invoices', 'activity'); res.json(c);
});

// ---------- surgeries / OT ----------
app.post('/api/surgeries', (req, res) => {
  const b = req.body; if (!find('patients', b.patientId)) return err(res, 404, 'Patient not found');
  const s = { checklist: { consent: false, biometry: false, iol: false, investigations: false, fitness: false }, intraOp: {}, anesthesia: 'Topical', ...b, id: store.nextId('surgery', 'S', 3), status: b.date ? 'scheduled' : 'planned', startTime: b.date && b.time ? new Date(`${b.date}T${b.time}`).toISOString() : null, createdAt: nowIso() };
  D().surgeries.push(s); log('Surgery Coordinator', `${s.procedure} (${s.eye}) ${s.status} – ${pname(s.patientId)}`, s.patientId);
  changed('surgeries', 'activity'); res.status(201).json(s);
});
app.post('/api/surgeries/:id/intraop', (req, res) => {
  const s = find('surgeries', req.params.id); if (!s) return err(res, 404, 'Not found');
  s.intraOp[req.body.step] = nowIso(); changed('surgeries'); res.json(s);
});
app.post('/api/surgeries/:id/advance', (req, res) => {
  const db = D(); const s = find('surgeries', req.params.id); if (!s) return err(res, 404, 'Not found');
  if (s.status === 'planned') {
    if (!req.body.date) return err(res, 400, 'Date and time required to schedule');
    Object.assign(s, { status: 'scheduled', date: req.body.date, time: req.body.time || '09:00', ot: req.body.ot || 'OT-1', startTime: new Date(`${req.body.date}T${req.body.time || '09:00'}`).toISOString() });
  } else if (s.status === 'scheduled') {
    const missing = Object.entries(s.checklist).filter(([, v]) => !v).map(([k]) => k);
    if (missing.length && !req.body.override) return err(res, 422, `Pre-op checklist incomplete: ${missing.join(', ')}`);
    const busy = db.surgeries.find((x) => x.status === 'in_progress' && x.ot === s.ot);
    if (busy) return err(res, 409, `${s.ot} is busy with ${busy.procedure} (${pname(busy.patientId)})`);
    s.status = 'in_progress'; s.intraOp = { timeIn: nowIso() }; s.startTime = nowIso();
  } else if (s.status === 'in_progress') {
    s.status = 'completed'; s.intraOp.completed = nowIso(); s.durationMin = Math.max(1, Math.round((Date.now() - new Date(s.intraOp.timeIn)) / 60000));
    addCharge(s.patientId, null, 'OT', [{ desc: `${s.procedure} – Surgery`, amount: db.prices.surgeries[s.procedure] || 30000 }]);
    if (s.iol) { const it = db.inventory.find((i) => i.category === 'IOL & Implants' && s.iol.type.includes(i.name.split(' ')[1])) || db.inventory.find((i) => i.id === 'IT019'); if (it) it.stock -= 1; }
    ['Viscoelastic (OVD)', 'Surgical Blade (15 No.)', 'Eye Pad (Sterile)'].forEach((n) => { const it = db.inventory.find((i) => i.name === n); if (it) it.stock = Math.max(0, it.stock - 1); });
  }
  log('Surgery Coordinator', `${s.procedure} – ${s.status.replace('_', ' ')} (${pname(s.patientId)})`, s.patientId);
  changed('surgeries', 'invoices', 'inventory', 'activity'); res.json(s);
});

// ---------- IP / beds / nursing ----------
const CARE_TEMPLATE = [['Eye drops – Moxifloxacin', 'Medication', 30], ['Vitals monitoring (BP, Pulse, SpO2)', 'Monitoring', 60], ['Post-op eye check & dressing', 'Care', 120], ['Eye drops – Prednisolone', 'Medication', 240], ['Pain assessment (VAS)', 'Monitoring', 180], ['Patient counselling – eye care', 'Care', 300], ['Discharge education', 'Other', 600]];
app.post('/api/admissions', (req, res) => {
  const db = D(); const b = req.body; const bed = find('beds', b.bedId);
  if (!find('patients', b.patientId)) return err(res, 404, 'Patient not found');
  if (!bed || bed.status !== 'available') return err(res, 409, 'Bed not available');
  if (db.admissions.find((a) => a.patientId === b.patientId && a.status === 'admitted')) return err(res, 409, 'Patient already admitted');
  const tomorrow = new Date(Date.now() + 86400000).toLocaleDateString('en-CA');
  const adm = { id: store.nextId('ip', 'IP-25-0'), patientId: b.patientId, bedId: bed.id, surgeryId: b.surgeryId || null, procedure: b.procedure || 'Observation', admittedAt: nowIso(), expectedDischarge: b.expectedDischarge || tomorrow, status: 'admitted', vitals: [], postOp: { va: '-', dressing: 'Clean & Dry', redness: 'Nil', pain: 0, discharge: 'Nil' }, notes: '', dischargeChecklist: { clinical: false, nursing: false, billing: false, documents: false, instructions: false }, priority: b.priority || 'Normal' };
  db.admissions.push(adm); Object.assign(bed, { status: 'occupied', patientId: b.patientId, admissionId: adm.id });
  CARE_TEMPLATE.forEach(([title, category, off]) => db.nursingTasks.push({ id: store.nextId('task', 'T'), admissionId: adm.id, patientId: b.patientId, bedId: bed.id, title, category, due: new Date(Date.now() + off * 60000).toISOString(), status: 'pending' }));
  log('Nursing Agent', `Admitted ${pname(b.patientId)} to ${bed.id}; ${CARE_TEMPLATE.length} care tasks generated`, b.patientId);
  changed('admissions', 'beds', 'nursingTasks', 'activity'); res.status(201).json(adm);
});
app.post('/api/admissions/:id/vitals', (req, res) => {
  const a = find('admissions', req.params.id); if (!a) return err(res, 404, 'Not found');
  const v = { at: nowIso(), bpSys: +req.body.bpSys, bpDia: +req.body.bpDia, hr: +req.body.hr, spo2: +req.body.spo2, temp: +req.body.temp };
  v.flags = ai.vitalsCheck(v); a.vitals.push(v);
  log('Nursing Agent', `Vitals recorded – ${a.bedId}${v.flags.length ? ' ⚠ ' + v.flags.join(', ') : ' (stable)'}`, a.patientId);
  changed('admissions', 'activity'); res.json(a);
});
app.post('/api/admissions/:id/discharge', (req, res) => {
  const db = D(); const a = find('admissions', req.params.id); if (!a) return err(res, 404, 'Not found');
  if (a.status === 'discharged') return err(res, 400, 'Already discharged');
  const missing = Object.entries(a.dischargeChecklist).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length && !req.body.override) return err(res, 422, `Discharge checklist incomplete: ${missing.join(', ')}`);
  const days = Math.max(1, Math.ceil((Date.now() - new Date(a.admittedAt)) / 86400000));
  if (!db.invoices.some((i) => i.admissionId === a.id)) { const inv = addCharge(a.patientId, null, 'IP', [{ desc: `Room Charges – ${days} Day(s)`, amount: db.prices.room * days }]); inv.admissionId = a.id; }
  a.status = 'discharged'; a.dischargedAt = nowIso();
  const bed = find('beds', a.bedId); Object.assign(bed, { status: 'cleaning', patientId: null, admissionId: null });
  db.nursingTasks.filter((t) => t.admissionId === a.id && t.status === 'pending').forEach((t) => (t.status = 'cancelled'));
  const fu = new Date(Date.now() + 7 * 86400000).toLocaleDateString('en-CA');
  db.appointments.push({ id: store.nextId('appt', 'AP'), patientId: a.patientId, doctorId: 'D1', date: fu, time: '10:00', type: 'Post-op Review (Cataract)', status: 'confirmed', createdAt: nowIso() });
  log('Discharge Agent', `${pname(a.patientId)} discharged from ${a.bedId}; follow-up booked ${fu}`, a.patientId);
  changed('admissions', 'beds', 'nursingTasks', 'invoices', 'appointments', 'activity'); res.json(a);
});
app.post('/api/beds/:id/status', (req, res) => {
  const b = find('beds', req.params.id); if (!b) return err(res, 404, 'Not found');
  if (b.status === 'occupied') return err(res, 409, 'Bed is occupied'); b.status = req.body.status; changed('beds'); res.json(b);
});
app.post('/api/nursingTasks', (req, res) => {
  const t = { ...req.body, id: store.nextId('task', 'T'), status: 'pending' }; D().nursingTasks.push(t); changed('nursingTasks'); res.status(201).json(t);
});

// ---------- inventory / purchase ----------
app.post('/api/inventory', (req, res) => {
  const db = D(); const it = { stock: 0, minLevel: 10, price: 0, unit: 'pcs', ...req.body, id: `IT${String(db.inventory.length + 1).padStart(3, '0')}` };
  db.inventory.push(it); changed('inventory'); res.status(201).json(it);
});
app.post('/api/inventory/:id/adjust', (req, res) => {
  const it = find('inventory', req.params.id); if (!it) return err(res, 404, 'Not found');
  it.stock = Math.max(0, it.stock + (+req.body.delta || 0)); log('Inventory Agent', `Stock adjusted – ${it.name} (${req.body.delta > 0 ? '+' : ''}${req.body.delta})`); changed('inventory', 'activity'); res.json(it);
});
app.post('/api/purchaseOrders', (req, res) => {
  const db = D(); const b = req.body;
  const items = (b.items || []).map((i) => { const it = find('inventory', i.itemId); return { itemId: i.itemId, name: it?.name, qty: +i.qty, price: it?.price || 0 }; });
  if (!items.length) return err(res, 400, 'No items');
  const po = { id: store.nextId('po', 'PO-2025-0'), vendorId: b.vendorId, items, amount: items.reduce((s, i) => s + i.qty * i.price, 0), status: 'approved', createdAt: nowIso() };
  db.purchaseOrders.push(po); log('Inventory Agent', `Purchase order ${po.id} raised – ₹${po.amount.toLocaleString('en-IN')}`); changed('purchaseOrders', 'activity'); res.status(201).json(po);
});
app.post('/api/purchaseOrders/auto', (req, res) => {
  const db = D(); const low = db.inventory.filter((i) => i.stock < i.minLevel);
  if (!low.length) return err(res, 400, 'No items below reorder level');
  const vendorFor = (it) => (it.category === 'Medicines' ? 'VN5' : it.category === 'IOL & Implants' ? 'VN1' : it.category === 'Optical' || it.category.startsWith('Diag') ? 'VN3' : 'VN4');
  const groups = {}; low.forEach((it) => (groups[vendorFor(it)] ||= []).push(it));
  const pos = Object.entries(groups).map(([vendorId, its]) => {
    const items = its.map((it) => ({ itemId: it.id, name: it.name, qty: it.minLevel * 2 - it.stock, price: it.price }));
    const po = { id: store.nextId('po', 'PO-2025-0'), vendorId, items, amount: items.reduce((s, i) => s + i.qty * i.price, 0), status: 'approved', createdAt: nowIso(), auto: true };
    db.purchaseOrders.push(po); return po;
  });
  log('Inventory Agent', `Auto-generated ${pos.length} purchase orders for ${low.length} low-stock items`); changed('purchaseOrders', 'activity'); res.status(201).json(pos);
});
app.post('/api/purchaseOrders/:id/receive', (req, res) => {
  const db = D(); const po = find('purchaseOrders', req.params.id); if (!po) return err(res, 404, 'Not found');
  if (po.status === 'received') return err(res, 400, 'Already received');
  po.items.forEach((i) => { const it = find('inventory', i.itemId); if (it) it.stock += i.qty; });
  po.status = 'received'; po.receivedAt = nowIso(); log('Inventory Agent', `GRN posted for ${po.id} – stock updated`); changed('purchaseOrders', 'inventory', 'activity'); res.json(po);
});

// ---------- optical ----------
const OPT_FLOW = ['ordered', 'lab', 'qc', 'ready', 'delivered'];
app.post('/api/opticalOrders', (req, res) => {
  const b = req.body; if (!find('patients', b.patientId)) return err(res, 404, 'Patient not found');
  const total = (b.price?.frame || 0) + (b.price?.lens || 0) + (b.price?.coating || 0);
  const o = { ...b, id: store.nextId('optical', 'RX-OP-00'), total, status: 'ordered', createdAt: nowIso(), expected: new Date(Date.now() + 3 * 86400000).toLocaleDateString('en-CA') };
  D().opticalOrders.push(o); addCharge(b.patientId, null, 'Optical', [{ desc: `${b.frame} + ${b.lens} lens`, amount: total }]);
  log('Optical Agent', `Optical order ${o.id} – ${b.lens} (₹${total.toLocaleString('en-IN')})`, b.patientId);
  changed('opticalOrders', 'invoices', 'activity'); res.status(201).json(o);
});
app.post('/api/opticalOrders/:id/advance', (req, res) => {
  const o = find('opticalOrders', req.params.id); if (!o) return err(res, 404, 'Not found');
  o.status = OPT_FLOW[Math.min(OPT_FLOW.indexOf(o.status) + 1, OPT_FLOW.length - 1)]; o[`${o.status}At`] = nowIso();
  if (o.status === 'ready') log('Patient Engagement Agent', `WhatsApp sent: spectacles ready for pickup – ${o.id}`, o.patientId);
  changed('opticalOrders', 'activity'); res.json(o);
});

// ---------- AI ----------
app.get('/api/ai/patient/:id', (req, res) => {
  const db = D(); const id = req.params.id; if (!find('patients', id)) return err(res, 404, 'Not found');
  const s = db.screenings.filter((x) => x.patientId === id).at(-1);
  res.json({ screening: ai.screeningAnalysis(s), glaucoma: ai.glaucomaAnalysis(db, id), retina: ai.retinaAnalysis(db, id), cataract: ai.cataractAnalysis(db, id), diagnostics: ai.diagnosticInsights(db, id), consult: ai.consultSuggestions(db, id), summary: ai.patientSummary(db, id) });
});
app.post('/api/ai/screening', (req, res) => res.json(ai.screeningAnalysis(req.body)));
app.post('/api/ai/prescription-safety', (req, res) => res.json(ai.prescriptionSafety(D(), req.body.patientId, req.body.items || [])));
app.post('/api/ai/iol', (req, res) => { const { al, k1, k2, aConst, target } = req.body; res.json(ai.iolPower(+al, +k1, +k2, +aConst || 118.7, +target || 0)); });
app.get('/api/ai/insights', (req, res) => res.json(ai.hospitalInsights(D(), today())));

// ---------- dashboard ----------
app.get('/api/dashboard', (req, res) => {
  const db = D(); const t = today();
  const lastWeek = new Date(Date.now() - 7 * 86400000).toLocaleDateString('en-CA');
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const sameTime = (iso) => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes() <= nowMin; };
  const visits = db.visits.filter((v) => v.date === t);
  const visitsLW = db.visits.filter((v) => v.date === lastWeek && sameTime(v.createdAt));
  const appts = db.appointments.filter((a) => a.date === t && a.status !== 'cancelled');
  const apptsLW = db.appointments.filter((a) => a.date === lastWeek && a.status !== 'cancelled');
  const payToday = db.invoices.flatMap((i) => i.payments.map((p) => ({ ...p, type: i.type, inv: i }))).filter((p) => dayKey(p.at) === t);
  const payLW = db.invoices.flatMap((i) => i.payments).filter((p) => dayKey(p.at) === lastWeek && sameTime(p.at));
  const revenue = payToday.reduce((s, p) => s + p.amount, 0);
  const revenueLW = payLW.reduce((s, p) => s + p.amount, 0);
  const waiting = visits.filter((v) => !['completed'].includes(v.stage));
  const surg = db.surgeries.filter((s) => s.date === t);
  const surgLW = db.surgeries.filter((s) => s.date === lastWeek);
  const beds = db.beds; const occ = beds.filter((b) => b.status === 'occupied').length;
  const wait = (v) => Math.round((Date.now() - new Date(v.stageTimes[v.stage] || v.createdAt)) / 60000);
  const flow = ['registration', 'screening', 'consultation', 'diagnostics', 'pharmacy', 'billing', 'completed'].map((s) => ({ stage: s, count: visits.filter((v) => v.stageTimes[s]).length, current: visits.filter((v) => v.stage === s).length }));
  const hours = []; for (let h = 8; h <= 20; h++) { const cum = payToday.filter((p) => new Date(p.at).getHours() < h + 1).reduce((s, p) => s + p.amount, 0); if (h <= new Date().getHours() + 1) hours.push({ label: `${h > 12 ? h - 12 : h}${h >= 12 ? 'PM' : 'AM'}`, value: cum }); }
  const docs = db.doctors.map((d) => { const inConsult = visits.find((v) => v.doctorId === d.id && v.stage === 'consultation'); return { ...d, status: !d.available ? 'Off' : inConsult ? 'Consulting' : 'Available', current: inConsult ? pname(inConsult.patientId) : null, queue: visits.filter((v) => v.doctorId === d.id && ['screening', 'refraction', 'consultation'].includes(v.stage)).length, seen: visits.filter((v) => v.doctorId === d.id && v.stageTimes.diagnostics || (v.doctorId === d.id && ['pharmacy', 'billing', 'completed'].includes(v.stage))).length }; });
  const acts = db.activity.filter((a) => dayKey(a.at) === t);
  const agentCounts = {}; acts.forEach((a) => (agentCounts[a.agent] = (agentCounts[a.agent] || 0) + 1));
  const depts = ['Cataract', 'Retina', 'Glaucoma', 'Cornea', 'Refraction', 'General'].map((d) => ({ dept: d, op: visits.filter((v) => v.dept === d).length, surgeries: surg.filter((s) => (db.doctors.find((x) => x.id === s.surgeonId)?.dept || 'Cataract') === d).length, revenue: payToday.filter((p) => p.inv.visitId && find('visits', p.inv.visitId)?.dept === d).reduce((s, p) => s + p.amount, 0) + (d === 'Cataract' ? payToday.filter((p) => p.type === 'OT').reduce((s, p) => s + p.amount, 0) : 0) }));
  const wards = [...new Set(beds.map((b) => b.ward))].map((w) => ({ ward: w, total: beds.filter((b) => b.ward === w).length, occupied: beds.filter((b) => b.ward === w && b.status === 'occupied').length }));
  const alerts = [];
  const ot = db.surgeries.filter((s) => s.date === t && s.status === 'in_progress');
  ot.forEach((s) => alerts.push({ level: 'info', icon: 'ot', text: `${s.ot} in surgery – ${s.procedure} (${Math.round((Date.now() - new Date(s.intraOp.timeIn)) / 60000)} min)` }));
  const pendDx = db.diagnostics.filter((d) => d.status !== 'completed').length; if (pendDx) alerts.push({ level: 'warn', icon: 'file', text: `${pendDx} pending diagnostic approvals` });
  const low = db.inventory.filter((i) => i.stock < i.minLevel).length; if (low) alerts.push({ level: 'warn', icon: 'box', text: `Items below reorder level (${low})` });
  const longW = waiting.filter((v) => wait(v) > 30).length; if (longW) alerts.push({ level: 'high', icon: 'users', text: `${longW} patients exceeding waiting time (>30 min)` });
  const vitalsFlag = db.admissions.filter((a) => a.status === 'admitted' && a.vitals.at(-1)?.flags?.length).length; if (vitalsFlag) alerts.push({ level: 'high', icon: 'heart', text: `${vitalsFlag} inpatients with abnormal vitals` });
  const fuDue = db.appointments.filter((a) => a.date > t && a.date <= new Date(Date.now() + 7 * 86400000).toLocaleDateString('en-CA') && a.status !== 'cancelled').length;
  res.json({
    kpis: { op: visits.length, opLW: visitsLW.length, appointments: appts.length, appointmentsLW: apptsLW.length, waiting: waiting.length, doctorsAvailable: docs.filter((d) => d.status !== 'Off').length, doctorsTotal: docs.length, surgeries: surg.length, surgeriesLW: surgLW.length, bedsOccupied: occ, bedsTotal: beds.length, revenue, revenueLW, pendingReports: pendDx, ipPatients: db.admissions.filter((a) => a.status === 'admitted').length, followUpsDue: fuDue },
    flow, queue: waiting.sort((a, b) => wait(b) - wait(a)).slice(0, 8).map((v) => ({ ...v, patientName: pname(v.patientId), wait: wait(v) })),
    ot: surg.sort((a, b) => (a.time || '').localeCompare(b.time || '')).map((s) => ({ ...s, patientName: pname(s.patientId), surgeon: find('doctors', s.surgeonId)?.name })),
    doctors: docs, revenueTrend: hours, agentActivity: Object.entries(agentCounts).map(([agent, count]) => ({ agent, count, last: acts.filter((a) => a.agent === agent).at(-1)?.message })).sort((a, b) => b.count - a.count),
    departments: depts, wards, alerts, insights: ai.hospitalInsights(db, t), revenueByType: ['OP', 'IP', 'OT', 'Pharmacy', 'Optical'].map((ty) => ({ type: ty, value: payToday.filter((p) => p.type === ty).reduce((s, p) => s + p.amount, 0) })),
    recentActivity: acts.slice(-12).reverse(),
  });
});

// ---------- analytics ----------
app.get('/api/analytics', (req, res) => {
  const db = D(); const days = Math.min(90, +req.query.days || 30);
  const day = (off) => new Date(Date.now() - off * 86400000).toLocaleDateString('en-CA');
  const cur = new Set(Array.from({ length: days }, (_, i) => day(i)));
  const prev = new Set(Array.from({ length: days }, (_, i) => day(i + days)));
  const inSet = (set, iso) => set.has(iso.length === 10 ? iso : dayKey(iso));
  const vC = db.visits.filter((v) => cur.has(v.date)), vP = db.visits.filter((v) => prev.has(v.date));
  const aC = db.appointments.filter((a) => cur.has(a.date)), sC = db.surgeries.filter((s) => s.date && cur.has(s.date) && s.status === 'completed'), sP = db.surgeries.filter((s) => s.date && prev.has(s.date) && s.status === 'completed');
  const ipC = db.admissions.filter((a) => inSet(cur, a.admittedAt)), ipP = db.admissions.filter((a) => inSet(prev, a.admittedAt));
  const pays = db.invoices.flatMap((i) => i.payments.map((p) => ({ ...p, inv: i })));
  const revC = pays.filter((p) => inSet(cur, p.at)).reduce((s, p) => s + p.amount, 0), revP = pays.filter((p) => inSet(prev, p.at)).reduce((s, p) => s + p.amount, 0);
  const billedC = db.invoices.filter((i) => inSet(cur, i.createdAt)).reduce((s, i) => s + i.total, 0);
  const waitOf = (vs) => { const w = vs.filter((v) => v.stageTimes.consultation).map((v) => (new Date(v.stageTimes.consultation) - new Date(v.createdAt)) / 60000); return w.length ? Math.round(w.reduce((a, b) => a + b, 0) / w.length) : 0; };
  const labels = Array.from({ length: days }, (_, i) => day(days - 1 - i));
  const procs = [...new Set(db.surgeries.map((s) => s.procedure))];
  const deptOf = (v) => v.dept;
  const depts = ['Cataract', 'Retina', 'Glaucoma', 'Cornea', 'Refraction', 'General'];
  const docRows = db.doctors.map((d) => ({ name: d.name, dept: d.speciality, op: vC.filter((v) => v.doctorId === d.id).length, surgeries: sC.filter((s) => s.surgeonId === d.id).length, revenue: pays.filter((p) => inSet(cur, p.at) && (p.inv.visitId ? find('visits', p.inv.visitId)?.doctorId === d.id : p.inv.surgeryId && find('surgeries', p.inv.surgeryId)?.surgeonId === d.id)).reduce((s, p) => s + p.amount, 0) })).sort((a, b) => b.op - a.op);
  const diag = {}; vC.forEach((v) => { const c = find('patients', v.patientId)?.conditions?.[0] || 'Other'; diag[c] = (diag[c] || 0) + 1; });
  const followDue = db.appointments.filter((a) => cur.has(a.date) && a.type.includes('Follow') || (cur.has(a.date) && /Review|Check/.test(a.type)));
  const followDone = followDue.filter((a) => ['completed', 'checked_in'].includes(a.status));
  const otMin = sC.reduce((s, x) => s + (x.durationMin || 0), 0);
  res.json({
    kpis: { op: vC.length, opP: vP.length, appointments: aC.length, appointmentsP: db.appointments.filter((a) => prev.has(a.date)).length, surgeries: sC.length, surgeriesP: sP.length, ip: ipC.length, ipP: ipP.length, revenue: revC, revenueP: revP, collection: billedC ? Math.round((revC / billedC) * 1000) / 10 : 100, wait: waitOf(vC), waitP: waitOf(vP) },
    patientTrend: labels.map((d) => ({ label: d, op: db.visits.filter((v) => v.date === d).length, ip: db.admissions.filter((a) => dayKey(a.admittedAt) === d).length })),
    surgeryTrend: labels.map((d) => ({ label: d, ...Object.fromEntries(procs.map((p) => [p, db.surgeries.filter((s) => s.date === d && s.procedure === p && s.status === 'completed').length])) })), procedures: procs,
    revenueTrend: labels.map((d) => ({ label: d, value: pays.filter((p) => dayKey(p.at) === d).reduce((s, p) => s + p.amount, 0) })),
    departments: depts.map((d) => ({ dept: d, op: vC.filter((v) => deptOf(v) === d).length, opP: vP.filter((v) => deptOf(v) === d).length, surgeries: sC.filter((s) => (find('doctors', s.surgeonId)?.dept) === d).length, revenue: pays.filter((p) => inSet(cur, p.at) && p.inv.visitId && find('visits', p.inv.visitId)?.dept === d).reduce((s, p) => s + p.amount, 0) })),
    surgeryMix: procs.map((p) => ({ label: p, value: sC.filter((s) => s.procedure === p).length })).filter((x) => x.value).sort((a, b) => b.value - a.value),
    diagnosis: Object.entries(diag).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value),
    doctors: docRows,
    ops: { bedOccupancy: Math.round((db.beds.filter((b) => b.status === 'occupied').length / db.beds.length) * 100), avgOtMin: sC.length ? Math.round(otMin / sC.length) : 0, otUtilization: Math.min(100, Math.round((otMin / (days * 0.86 * 8 * 60 * 2)) * 1000)), followUp: followDue.length ? Math.round((followDone.length / followDue.length) * 100) : 0 },
    insights: ai.hospitalInsights(db, today()),
  });
});

// ---------- appointments ----------
app.post('/api/appointments', (req, res) => {
  const b = req.body; const db = D();
  if (!find('patients', b.patientId)) return err(res, 404, 'Patient not found');
  if (!b.date || !b.time) return err(res, 400, 'Date and time are required');
  const clash = db.appointments.find((a) => a.doctorId === b.doctorId && a.date === b.date && a.time === b.time && a.status !== 'cancelled');
  if (clash) return err(res, 409, `Slot ${b.time} already booked for ${pname(clash.patientId)}`);
  const a = { id: store.nextId('appt', 'AP'), patientId: b.patientId, doctorId: b.doctorId || 'D1', date: b.date, time: b.time, type: b.type || 'OP - Review', status: 'booked', createdAt: nowIso() };
  db.appointments.push(a);
  log('Appointment Agent', `Appointment booked – ${pname(a.patientId)} with ${find('doctors', a.doctorId)?.name} on ${a.date} ${a.time}`, a.patientId);
  changed('appointments', 'activity'); res.status(201).json(a);
});
app.post('/api/appointments/:id/checkin', (req, res) => {
  const a = find('appointments', req.params.id); if (!a) return err(res, 404, 'Not found');
  if (a.date !== today()) return err(res, 400, 'Only today\'s appointments can be checked in');
  const v = createVisit({ patientId: a.patientId, doctorId: a.doctorId, dept: find('doctors', a.doctorId)?.dept, type: /Review|Follow/.test(a.type) ? 'Follow-up' : 'New' });
  a.status = 'checked_in';
  changed('appointments', 'visits', 'invoices', 'activity'); res.json({ appointment: a, visit: v });
});
app.post('/api/appointments/remind', (req, res) => {
  const db = D(); const limit = new Date(Date.now() + 7 * 86400000).toLocaleDateString('en-CA');
  const due = db.appointments.filter((a) => a.date > today() && a.date <= limit && a.status === 'booked');
  due.forEach((a) => { a.status = 'confirmed'; a.reminded = nowIso(); db.messages.push({ id: store.nextId('msg', 'MSG'), patientId: a.patientId, channel: 'WhatsApp', text: `Reminder: appointment on ${a.date} at ${a.time}`, at: nowIso(), status: 'delivered', agent: 'Follow-up & Recall Agent' }); });
  log('Follow-up & Recall Agent', `${due.length} appointment reminders sent & auto-confirmed`);
  changed('appointments', 'messages', 'activity'); res.json({ count: due.length });
});

// ---------- doctors / staff / settings ----------
app.post('/api/doctors', (req, res) => {
  const b = req.body; if (!b.name) return err(res, 400, 'Name required');
  const d = { available: true, dept: 'General', speciality: 'General Ophthalmology', room: 'Consultation - 0' + (D().doctors.length + 1), ...b, id: 'D' + (D().doctors.length + 1) };
  D().doctors.push(d); changed('doctors'); res.status(201).json(d);
});
app.patch('/api/settings', (req, res) => { const db = D(); db.settings = { ...db.settings, ...req.body, user: { ...db.settings.user, ...(req.body.user || {}) } }; changed('settings'); res.json(db.settings); });

// ---------- messages (voice & communication) ----------
app.post('/api/messages', (req, res) => {
  const b = req.body; const db = D(); const ids = b.patientIds || [b.patientId];
  if (!ids.length || !b.text) return err(res, 400, 'Recipient and message required');
  const out = ids.filter((id) => find('patients', id)).map((pid) => { const m = { id: store.nextId('msg', 'MSG'), patientId: pid, channel: b.channel || 'WhatsApp', text: b.text, at: nowIso(), status: 'delivered', agent: b.agent || 'Patient Engagement Agent' }; db.messages.push(m); return m; });
  log(b.agent || 'Patient Engagement Agent', `${out.length} ${b.channel || 'WhatsApp'} message(s) sent${out.length === 1 ? ' – ' + pname(out[0].patientId) : ''}`, out.length === 1 ? out[0].patientId : undefined);
  changed('messages', 'activity'); res.status(201).json(out);
});

// ---------- AI agents registry (stats computed from the activity log) ----------
const AGENTS = [
  { key: 'screening', name: 'Screening Agent', group: 'Clinical', match: /Screening Agent/, desc: 'Vision screening analysis, VA/IOP/refraction validation and risk flags.' },
  { key: 'consultation', name: 'Consultation Agent', group: 'Clinical', match: /Consultation Agent/, desc: 'Clinical notes, history summary, differential insights and treatment plan support.' },
  { key: 'retina', name: 'Retina Agent', group: 'Clinical', match: /Retina Agent/, desc: 'Fundus / OCT analysis, DR screening, retinal risk and progression tracking.' },
  { key: 'glaucoma', name: 'Glaucoma Agent', group: 'Clinical', match: /Glaucoma Agent/, desc: 'IOP trend monitoring, RNFL/GCC analysis, visual field comparison and risk stratification.' },
  { key: 'cataract', name: 'Cataract Agent', group: 'Clinical', match: /Cataract Agent|Surgery Coordinator/, desc: 'Cataract grading, biometry & IOL planning, surgery readiness and post-op tracking.' },
  { key: 'diagnostics', name: 'Diagnostics Agent', group: 'Clinical', match: /Diagnostics Agent/, desc: 'Diagnostic test coordination, report analysis and previous vs. current comparison.' },
  { key: 'pharmacy', name: 'Pharmacy Agent', group: 'Clinical', match: /Pharmacy Agent/, desc: 'Prescription verification, drug interaction alerts, stock & expiry monitoring.' },
  { key: 'nursing', name: 'Nursing Agent', group: 'Clinical', match: /Nursing Agent/, desc: 'Nursing task allocation, medication & vitals reminders and post-operative care.' },
  { key: 'discharge', name: 'Discharge Agent', group: 'Clinical', match: /Discharge Agent/, desc: 'Discharge readiness, billing & pharmacy clearance, summary and follow-up booking.' },
  { key: 'call', name: 'Patient Call Agent', group: 'Patient Engagement', match: /Patient Call Agent|Queue Agent/, desc: 'Handles appointment calls, follow-ups and patient enquiries.' },
  { key: 'appointment', name: 'Appointment Agent', group: 'Operations', match: /Appointment Agent/, desc: 'Books, reschedules and sends reminders.' },
  { key: 'surgery', name: 'Surgery Coordinator', group: 'Operations', match: /Surgery Coordinator/, desc: 'OT scheduling, case readiness and surgical pathway.' },
  { key: 'inventory', name: 'Inventory Agent', group: 'Operations', match: /Inventory Agent/, desc: 'Stock monitoring, demand prediction and purchase suggestions.' },
  { key: 'revenue', name: 'Revenue Agent', group: 'Revenue & Admin', match: /Revenue Agent/, desc: 'Revenue tracking, missed billing detection and performance insights.' },
  { key: 'engagement', name: 'Patient Engagement Agent', group: 'Patient Engagement', match: /Patient Engagement Agent|Follow-up/, desc: 'WhatsApp / SMS updates, education and post-op care follow-up.' },
  { key: 'claims', name: 'Insurance & Claims Agent', group: 'Operations', match: /Insurance/, desc: 'Eligibility check, document validation and claim tracking.' },
];
app.get('/api/agents', (req, res) => {
  const db = D(); const t = today();
  const enabled = db.settings.agents || {};
  const rows = AGENTS.map((a) => {
    const all = db.activity.filter((x) => a.match.test(x.agent));
    const td = all.filter((x) => dayKey(x.at) === t);
    const week = all.filter((x) => Date.now() - new Date(x.at) < 7 * 86400000);
    const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(Date.now() - (6 - i) * 86400000).toLocaleDateString('en-CA'); return { label: d, value: all.filter((x) => dayKey(x.at) === d).length }; });
    const warn = td.filter((x) => /⚠|fail|Review Required|abnormal/i.test(x.message)).length;
    return { key: a.key, name: a.name, group: a.group, desc: a.desc, active: enabled[a.key] !== false, lastRun: db.settings.agentRuns?.[a.key] || null, today: td.length, week: week.length, total: all.length, accuracy: td.length ? Math.round(1000 - (warn / td.length) * 100) / 10 : 100, last: all.at(-1) || null, trend: days };
  });
  const tasks = rows.reduce((s, r) => s + r.today, 0);
  res.json({ agents: rows, totals: { agents: rows.length, active: rows.filter((r) => r.active).length, tasksToday: tasks, minutesSaved: tasks * 3, patientsAssisted: new Set(db.activity.filter((x) => dayKey(x.at) === t && x.patientId).map((x) => x.patientId)).size }, recent: db.activity.slice(-15).reverse() });
});
app.post('/api/agents/:key/toggle', (req, res) => {
  const db = D(); db.settings.agents ||= {}; db.settings.agents[req.params.key] = db.settings.agents[req.params.key] === false;
  log('AI Orchestrator', `${AGENTS.find((a) => a.key === req.params.key)?.name} ${db.settings.agents[req.params.key] ? 'activated' : 'paused'}`);
  changed('settings', 'activity'); res.json({ active: db.settings.agents[req.params.key] });
});

// ---------- agent scans: each agent checks the live record → { checked, findings: [{ level, text, patientId, link }] } ----------
const agentOn = (k) => (D().settings.agents || {})[k] !== false;
const minsAgo = (iso) => Math.round((Date.now() - new Date(iso)) / 60000);
const hm = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
const recentPatients = (tests, days) => [...new Set(D().diagnostics.filter((d) => tests.some((t) => d.test.startsWith(t)) && d.results && Date.now() - new Date(d.completedAt || d.createdAt) < days * 86400000).map((d) => d.patientId))];
const stageWait = (stage, lim, link) => (v) => { const since = v.stageTimes?.[stage] || v.createdAt; const w = minsAgo(since); return w > lim ? { level: w > lim * 2 ? 'high' : 'warn', text: `${pname(v.patientId)} (${v.token}) waiting ${w} min for ${stage}`, patientId: v.patientId, link } : null; };
const todays = (stage) => D().visits.filter((v) => v.date === today() && v.stage === stage);
const EYE_SCANS = {
  screening: () => {
    const db = D(); const q = todays('screening'); const f = q.map(stageWait('screening', 20, '/agents/screening')).filter(Boolean);
    db.screenings.filter((s) => dayKey(s.createdAt) === today()).forEach((s) => { const a = ai.screeningAnalysis(s); const v = find('visits', s.visitId); if (a?.urgent && v && STAGES.indexOf(v.stage) <= STAGES.indexOf('consultation')) f.push({ level: 'high', text: `${pname(s.patientId)} – urgent screening (${a.findings.filter((x) => x.level === 'high').map((x) => x.text).join('; ')}) – ${a.triage}`, patientId: s.patientId, link: '/agents/screening' }); });
    return { checked: `${q.length} waiting for screening, ${db.screenings.filter((s) => dayKey(s.createdAt) === today()).length} screened today`, findings: f };
  },
  consultation: () => { const q = todays('consultation'); return { checked: `${q.length} patient(s) in consultation queue`, findings: q.map(stageWait('consultation', 30, '/agents/consultation')).filter(Boolean) }; },
  retina: () => {
    const ids = recentPatients(['OCT - Macula', 'Fundus', 'OCTA'], 120); const f = [];
    ids.forEach((pid) => { const r = ai.retinaAnalysis(D(), pid); if (r && r.severity !== 'ok') f.push({ level: r.severity, text: `${pname(pid)} – ${r.headline}${r.dme && r.dme !== 'Absent' ? `, DME ${r.dme}` : ''} (progression risk ${r.progressionRisk})`, patientId: pid, link: "/agents/retina" }); });
    return { checked: `${ids.length} patient(s) with retinal imaging (120 days)`, findings: f.sort((a, b) => (a.level === 'high' ? -1 : 1) - (b.level === 'high' ? -1 : 1)) };
  },
  glaucoma: () => {
    const db = D(); const ids = [...new Set([...recentPatients(['OCT - RNFL', 'Visual Field'], 365), ...db.patients.filter((p) => (p.conditions || []).some((c) => /glaucoma|POAG|PACG/i.test(c))).map((p) => p.id)])]; const f = [];
    ids.forEach((pid) => { const g = ai.glaucomaAnalysis(db, pid); if (!g) return; const tgt = g.target || db.settings.targetIop || 18; const cur = g.current || {}; const over = (cur.od > tgt || cur.os > tgt);
      if (g.score >= 45 || over) f.push({ level: g.score >= 45 ? 'high' : 'warn', text: `${pname(pid)} – ${g.headline}${over ? ` (IOP ${cur.od}/${cur.os} > target ${tgt})` : ''}`, patientId: pid, link: "/agents/glaucoma" });
      else if (!g.rnflSeries?.length) f.push({ level: 'info', text: `${pname(pid)} – no OCT RNFL on record, baseline scan due`, patientId: pid, link: "/agents/glaucoma" }); });
    return { checked: `${ids.length} glaucoma / suspect patient(s)`, findings: f };
  },
  cataract: () => {
    const list = D().surgeries.filter((s) => ['planned', 'scheduled'].includes(s.status) && /phaco|cataract|sics|iol/i.test(s.procedure)); const f = [];
    list.forEach((s) => { const pend = Object.entries(s.checklist || {}).filter(([, v]) => !v).map(([k]) => k); if (pend.length) f.push({ level: s.status === 'scheduled' ? 'high' : 'warn', text: `${pname(s.patientId)} – ${s.procedure} (${s.eye}) ${s.status === 'scheduled' ? `on ${s.date} ${s.time}` : 'not yet scheduled'}: pending ${pend.join(', ')}`, patientId: s.patientId, link: "/agents/cataract" }); else if (!s.iol) f.push({ level: 'warn', text: `${pname(s.patientId)} – IOL not selected`, patientId: s.patientId, link: "/agents/cataract" }); });
    return { checked: `${list.length} cataract case(s) planned / scheduled`, findings: f };
  },
  diagnostics: () => {
    const open = D().diagnostics.filter((d) => d.status !== 'completed'); const f = [];
    open.forEach((d) => { const h = minsAgo(d.createdAt) / 60; if (h > 1) f.push({ level: h > 4 ? 'high' : 'warn', text: `${d.test} for ${pname(d.patientId)} – ${d.status.replace('_', ' ')} for ${h >= 24 ? Math.round(h / 24) + ' day(s)' : Math.round(h) + ' h'}`, patientId: d.patientId, link: '/agents/diagnostics' }); });
    return { checked: `${open.length} open investigation(s)`, findings: f };
  },
  pharmacy: () => {
    const db = D(); const q = db.prescriptions.filter((r) => r.status === 'pending'); const f = [];
    q.forEach((r) => { const s = ai.prescriptionSafety(db, r.patientId, r.items); if (!s.safe || s.issues.length) f.push({ level: s.safe ? 'warn' : 'high', text: `${r.id} – ${pname(r.patientId)}: ${s.verdict} (${s.issues.map((x) => x.text || x).join('; ')})`, patientId: r.patientId, link: '/agents/pharmacy' }); if (minsAgo(r.createdAt) > 30) f.push({ level: 'warn', text: `${r.id} – ${pname(r.patientId)} waiting ${minsAgo(r.createdAt) >= 120 ? Math.round(minsAgo(r.createdAt) / 60) + ' h' : minsAgo(r.createdAt) + ' min'} to be dispensed`, patientId: r.patientId, link: '/agents/pharmacy' }); });
    return { checked: `${q.length} prescription(s) pending`, findings: f };
  },
  nursing: () => {
    const db = D(); const adm = db.admissions.filter((a) => a.status === 'admitted'); const f = [];
    adm.forEach((a) => { const v = (a.vitals || []).at(-1); const fl = v ? ai.vitalsCheck(v) : []; if (fl.length) f.push({ level: 'high', text: `${pname(a.patientId)} (${a.bedId}) – ${fl.join(', ')} at ${hm(v.at)}`, patientId: a.patientId, link: '/agents/nursing' }); if (!v || minsAgo(v.at) > 360) f.push({ level: 'warn', text: `${pname(a.patientId)} (${a.bedId}) – no vitals for ${v ? Math.round(minsAgo(v.at) / 60) + ' h' : 'this admission'}`, patientId: a.patientId, link: '/agents/nursing' }); });
    db.nursingTasks.filter((t) => t.status === 'pending' && new Date(t.due) < Date.now() - 30 * 60000).forEach((t) => f.push({ level: 'warn', text: `Overdue task: ${t.title} – ${pname(t.patientId)} (${t.bedId}), due ${hm(t.due)}`, patientId: t.patientId, link: '/agents/nursing' }));
    return { checked: `${adm.length} inpatient(s)`, findings: f };
  },
  discharge: () => {
    const db = D(); const adm = db.admissions.filter((a) => a.status === 'admitted'); const f = [];
    adm.forEach((a) => { const cl = a.dischargeChecklist || {}; const pend = Object.entries(cl).filter(([, v]) => !v).map(([k]) => k); const bill = db.invoices.find((i) => i.patientId === a.patientId && i.status === 'pending' && i.type === 'IP');
      if (a.expectedDischarge && a.expectedDischarge <= today()) f.push({ level: pend.length ? 'warn' : 'info', text: `${pname(a.patientId)} (${a.bedId}) – discharge due ${a.expectedDischarge === today() ? 'today' : a.expectedDischarge}${pend.length ? `, pending: ${pend.join(', ')}` : ', checklist complete'}${bill ? `, bill ${inrTxt(bill.total)} unpaid` : ''}`, patientId: a.patientId, link: '/agents/discharge' }); });
    return { checked: `${adm.length} inpatient(s)`, findings: f };
  },
  call: () => {
    const db = D(); const ns = db.appointments.filter((a) => a.status === 'no_show' && a.date >= addDaysStr(-7) && !db.appointments.some((b) => b.patientId === a.patientId && b.date > a.date && ['booked', 'confirmed', 'checked_in', 'completed'].includes(b.status)));
    return { checked: `${ns.length} no-show(s) in the last 7 days without a new booking`, findings: ns.slice(0, 25).map((a) => ({ level: 'warn', text: `Call ${pname(a.patientId)} – missed ${a.type} on ${a.date} ${a.time}, not rebooked`, patientId: a.patientId, link: '/appointments' })) };
  },
  appointment: () => {
    const db = D(); const tm = db.appointments.filter((a) => a.date === addDaysStr(1) && a.status === 'booked'); const late = db.appointments.filter((a) => a.date === today() && ['booked', 'confirmed'].includes(a.status) && a.time && new Date(`${a.date}T${a.time}`) < Date.now() - 30 * 60000);
    const f = late.map((a) => ({ level: 'warn', text: `${pname(a.patientId)} – ${a.time} ${a.type} today, not checked in`, patientId: a.patientId, link: '/appointments' }));
    if (tm.length) f.push({ level: 'info', text: `${tm.length} appointment(s) tomorrow still unconfirmed – send reminders`, link: '/appointments' });
    return { checked: `${tm.length} unconfirmed for tomorrow, ${late.length} late today`, findings: f };
  },
  surgery: () => {
    const list = D().surgeries.filter((s) => s.status === 'scheduled' && s.date && s.date <= addDaysStr(1)); const f = [];
    list.forEach((s) => { const pend = Object.entries(s.checklist || {}).filter(([, v]) => !v).map(([k]) => k); const at = new Date(`${s.date}T${s.time || '09:00'}`); if (pend.length) f.push({ level: at - Date.now() < 3 * 3600e3 ? 'high' : 'warn', text: `${s.procedure} (${s.eye}) – ${pname(s.patientId)} ${s.date} ${s.time}: ${pend.length} checklist item(s) pending`, patientId: s.patientId, link: '/surgery' }); if (at < Date.now() - 30 * 60000) f.push({ level: 'high', text: `${s.procedure} – ${pname(s.patientId)} is ${Math.round((Date.now() - at) / 60000)} min past its slot (${s.ot || 'no OT'})`, patientId: s.patientId, link: '/surgery' }); });
    const planned = D().surgeries.filter((s) => s.status === 'planned' && !s.date).length; if (planned) f.push({ level: 'info', text: `${planned} planned surgery(ies) not yet given an OT date`, link: '/surgery' });
    return { checked: `${list.length} case(s) today / tomorrow`, findings: f };
  },
  inventory: () => {
    const inv = D().inventory; const f = [];
    inv.filter((i) => i.stock <= i.minLevel).forEach((i) => f.push({ level: i.stock <= i.minLevel / 2 ? 'high' : 'warn', text: `Low stock: ${i.name} – ${i.stock} ${i.unit} (min ${i.minLevel})`, link: '/inventory' }));
    inv.filter((i) => i.expiry && new Date(i.expiry) - Date.now() < 60 * 86400000).forEach((i) => { const d = Math.round((new Date(i.expiry) - Date.now()) / 86400000); f.push({ level: d < 0 ? 'high' : 'info', text: `${i.name} (batch ${i.batch}) – ${d < 0 ? 'expired' : `expires in ${d} day(s)`}`, link: '/inventory' }); });
    return { checked: `${inv.length} stock item(s)`, findings: f };
  },
  revenue: () => {
    const db = D(); const pend = db.invoices.filter((i) => i.status === 'pending'); const f = [];
    const due = (i) => i.total - (i.payments || []).reduce((s, p) => s + p.amount, 0);
    pend.filter((i) => minsAgo(i.createdAt) > 120).sort((a, b) => due(b) - due(a)).slice(0, 10).forEach((i) => f.push({ level: due(i) > 20000 ? 'high' : 'warn', text: `${i.id} – ${pname(i.patientId)}: ${inrTxt(due(i))} unpaid for ${minsAgo(i.createdAt) >= 2880 ? Math.round(minsAgo(i.createdAt) / 1440) + ' day(s)' : Math.round(minsAgo(i.createdAt) / 60) + ' h'}`, patientId: i.patientId, link: '/billing' }));
    db.visits.filter((v) => v.date === today() && v.stage === 'completed' && !db.invoices.some((i) => i.visitId === v.id)).forEach((v) => f.push({ level: 'warn', text: `Missed billing: ${pname(v.patientId)} (${v.token}) visit completed without an invoice`, patientId: v.patientId, link: '/billing' }));
    return { checked: `${pend.length} pending invoice(s) – ${inrTxt(pend.reduce((s, i) => s + due(i), 0))} outstanding`, findings: f };
  },
  engagement: () => {
    const db = D(); const post = db.surgeries.filter((s) => s.status === 'completed' && Date.now() - new Date(s.endTime || s.startTime || s.date) < 14 * 86400000);
    const f = post.filter((s) => !db.appointments.some((a) => a.patientId === s.patientId && a.date >= today() && ['booked', 'confirmed'].includes(a.status))).map((s) => ({ level: 'warn', text: `${pname(s.patientId)} – post-op ${s.procedure} (${s.eye}), no follow-up booked`, patientId: s.patientId, link: '/appointments' }));
    return { checked: `${post.length} post-op patient(s) in the last 14 days`, findings: f };
  },
  claims: () => {
    const db = D(); const open = db.claims.filter((c) => !['settled', 'rejected', 'approved'].includes(c.status)); const f = open.filter((c) => minsAgo(c.createdAt) > 24 * 60).map((c) => ({ level: 'warn', text: `${c.id} – ${pname(c.patientId)} (${c.insurer}) ${c.status} for ${Math.round(minsAgo(c.createdAt) / 1440)} day(s)`, patientId: c.patientId, link: '/billing' }));
    open.filter((c) => minsAgo(c.createdAt) <= 24 * 60).forEach((c) => f.push({ level: 'info', text: `${c.id} – ${pname(c.patientId)} (${c.insurer}) ${c.status}: ${inrTxt(c.amount)} – documents to validate`, patientId: c.patientId, link: '/billing' }));
    return { checked: `${open.length} open claim(s)`, findings: f };
  },
};
function inrTxt(n) { return '₹' + Math.round(n || 0).toLocaleString('en-IN'); }
function addDaysStr(n) { return new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA'); }
function runEyeAgent(key) {
  const a = AGENTS.find((x) => x.key === key); const r = EYE_SCANS[key](); const high = r.findings.filter((x) => x.level === 'high').length;
  log(a.name, r.findings.length ? `Scan: ${r.checked} – ${r.findings.length} finding(s)${high ? `, ${high} urgent` : ''}. ${r.findings[0].text}` : `Scan: ${r.checked} – all clear`, r.findings.length === 1 ? r.findings[0].patientId : undefined);
  const db = D(); db.settings.agentRuns ||= {}; db.settings.agentRuns[key] = { at: nowIso(), findings: r.findings.length, high };
  return { key, name: a.name, ...r, at: nowIso() };
}
app.get('/api/agents/:key/scan', (req, res) => { const a = AGENTS.find((x) => x.key === req.params.key); if (!a || !EYE_SCANS[a.key]) return res.status(404).json({ error: 'Unknown agent' }); res.json({ key: a.key, name: a.name, enabled: agentOn(a.key), ...EYE_SCANS[a.key](), last: D().settings.agentRuns?.[a.key] || null }); });
app.post('/api/agents/run', (req, res) => {
  const runs = AGENTS.filter((a) => agentOn(a.key)).map((a) => runEyeAgent(a.key));
  const all = runs.flatMap((r) => r.findings.map((x) => ({ ...x, agent: r.name, key: r.key })));
  log('AI Orchestrator', `Agent swarm run – ${runs.length} agent(s), ${all.length} finding(s)`);
  changed('activity', 'settings'); res.json({ runs: runs.map((r) => ({ key: r.key, name: r.name, checked: r.checked, count: r.findings.length })), findings: all });
});
app.post('/api/agents/:key/run', (req, res) => {
  const a = AGENTS.find((x) => x.key === req.params.key); if (!a || !EYE_SCANS[a.key]) return res.status(404).json({ error: 'Unknown agent' });
  if (!agentOn(a.key)) return res.status(409).json({ error: `${a.name} is paused – activate it first` });
  const r = runEyeAgent(a.key); changed('activity', 'settings'); res.json(r);
});
// Paused clinical agents stop giving advice on their workspaces (drug-safety checks always stay on).
const EYE_AGENT_FN = { screeningAnalysis: 'screening', glaucomaAnalysis: 'glaucoma', retinaAnalysis: 'retina', cataractAnalysis: 'cataract', diagnosticInsights: 'diagnostics', consultSuggestions: 'consultation' };
Object.entries(EYE_AGENT_FN).forEach(([fn, key]) => {
  const orig = ai[fn]; if (typeof orig !== 'function') return;
  ai[fn] = (...args) => {
    const out = orig(...args); if (!out || agentOn(key)) return out;
    const msg = `${AGENTS.find((a) => a.key === key).name} is paused – activate it in AI Agents Management`;
    return { ...out, paused: true, findings: [{ level: 'info', text: msg }], ...(out.recommendations ? { recommendations: [] } : {}), ...(out.analysis ? { analysis: [msg], diagnoses: [], orders: [] } : {}) };
  };
});

// ---------- AI hospital assistant (answers computed from live data) ----------
app.post('/api/ai/ask', (req, res) => {
  const db = D(); const q = String(req.body.q || '').toLowerCase(); const t = today();
  const visits = db.visits.filter((v) => v.date === t);
  const rev = db.invoices.flatMap((i) => i.payments).filter((p) => dayKey(p.at) === t).reduce((s, p) => s + p.amount, 0);
  const lines = [];
  if (/perform|today|summary|how.*(doing|day)/.test(q)) {
    lines.push(`OP visits today: ${visits.length} (${visits.filter((v) => v.stage === 'completed').length} completed, ${visits.filter((v) => v.stage !== 'completed').length} in progress).`);
    lines.push(`Revenue collected: ₹${rev.toLocaleString('en-IN')}.`);
    lines.push(`Surgeries: ${db.surgeries.filter((s) => s.date === t && s.status === 'completed').length} completed, ${db.surgeries.filter((s) => s.date === t && s.status === 'in_progress').length} in progress, ${db.surgeries.filter((s) => s.date === t && s.status === 'scheduled').length} scheduled.`);
    lines.push(`Beds occupied: ${db.beds.filter((b) => b.status === 'occupied').length}/${db.beds.length}.`);
  } else if (/high|priority|risk|critical/.test(q)) {
    const hi = db.patients.map((p) => ({ p, g: ai.glaucomaAnalysis(db, p.id) })).filter((x) => x.g && x.g.score >= 45).sort((a, b) => b.g.score - a.g.score).slice(0, 5);
    lines.push('Highest-risk glaucoma patients:'); hi.forEach((x) => lines.push(`• ${x.p.name} (${x.p.id}) – ${x.g.label} ${x.g.score}%, IOP ${x.g.current?.od}/${x.g.current?.os}`));
    const vit = db.admissions.filter((a) => a.status === 'admitted' && a.vitals.at(-1)?.flags?.length);
    vit.forEach((a) => lines.push(`• Inpatient ${pname(a.patientId)} (${a.bedId}) – ${a.vitals.at(-1).flags.join(', ')}`));
  } else if (/predict|tomorrow|forecast/.test(q)) {
    const days = Array.from({ length: 28 }, (_, i) => new Date(Date.now() - (i + 1) * 86400000).toLocaleDateString('en-CA'));
    const tw = new Date(Date.now() + 86400000).getDay();
    const same = days.filter((d) => new Date(d + 'T00:00').getDay() === tw).map((d) => db.visits.filter((v) => v.date === d).length);
    const avg = Math.round(same.reduce((a, b) => a + b, 0) / (same.length || 1));
    const booked = db.appointments.filter((a) => a.date === new Date(Date.now() + 86400000).toLocaleDateString('en-CA') && a.status !== 'cancelled').length;
    lines.push(`Predicted OP volume tomorrow: ~${Math.round(avg * 0.6 + booked * 0.6)} patients.`);
    lines.push(`Basis: ${booked} appointments already booked; same-weekday average over last 4 weeks = ${avg}.`);
  } else if (/purchase|order|stock|inventory/.test(q)) {
    const low = db.inventory.filter((i) => i.stock < i.minLevel);
    lines.push(`${low.length} items below reorder level. Suggested purchase order:`);
    low.forEach((i) => lines.push(`• ${i.name}: order ${i.minLevel * 2 - i.stock} ${i.unit} (stock ${i.stock}/${i.minLevel}) ≈ ₹${((i.minLevel * 2 - i.stock) * i.price).toLocaleString('en-IN')}`));
    lines.push('Use Inventory → Create Purchase Order → Auto-generate to raise these POs.');
  } else if (/report|management/.test(q)) {
    const month = db.visits.filter((v) => Date.now() - new Date(v.createdAt) < 30 * 86400000).length;
    const mrev = db.invoices.flatMap((i) => i.payments).filter((p) => Date.now() - new Date(p.at) < 30 * 86400000).reduce((s, p) => s + p.amount, 0);
    lines.push('Management report – last 30 days'); lines.push(`• OP visits: ${month}`); lines.push(`• Revenue: ₹${mrev.toLocaleString('en-IN')}`);
    lines.push(`• Surgeries completed: ${db.surgeries.filter((s) => s.status === 'completed' && Date.now() - new Date(s.startTime) < 30 * 86400000).length}`);
    ai.hospitalInsights(db, t).forEach((i) => lines.push(`• ${i.title}`));
  } else {
    const p = db.patients.find((x) => q.includes(x.id.toLowerCase()) || q.includes(x.name.toLowerCase().replace(/^(mr|mrs|ms)\.\s*/, '')));
    if (p) { lines.push(`${p.name} (${p.id}), ${p.gender}, conditions: ${p.conditions.join(', ')}`); ai.patientSummary(db, p.id).forEach((s) => lines.push('• ' + s)); }
    else lines.push('I can answer: "today\'s performance", "high-priority patients", "predict tomorrow\'s OP volume", "suggest purchase order", "management report", or ask about a patient by name/UHID.');
  }
  res.json({ answer: lines });
});

// ---------- static client (production build) ----------
const dist = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use((e, req, res, next) => { console.error(e); res.status(500).json({ error: e.message }); });

const _db = store.load();
_db.messages ||= []; _db.counters.msg ||= 0;
const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`JESA EyeCare API running on http://localhost:${PORT}`));
