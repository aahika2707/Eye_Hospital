import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import * as I from 'lucide-react';
import { api, useApi, useApp, inr, fmtTime, fmtDate, fmtDay, todayStr, addDays } from '../api';
import { PageHead, Card, Kpi, Badge, Btn, Avatar, Finding, Loading, Empty, Seg, Input, Select, CheckItem, Modal, Tabs } from '../components/ui';
import { LineChart, Donut, PALETTE, HBars } from '../components/charts';
import { Toggle } from './Patients';

const dk = (iso) => new Date(iso).toLocaleDateString('en-CA');

/* ---------------------------------------------------------------- Voice & Communication */
const TEMPLATES = {
  'Appointment Reminder': 'Dear patient, this is a reminder of your appointment at {hospital} tomorrow. Reply 1 to confirm.',
  'Post-op Care': 'Please continue your eye drops as prescribed and avoid rubbing the eye. Call us if you notice pain or redness.',
  'Glaucoma Drop Adherence': 'Reminder: use your glaucoma eye drops daily at the same time. Regular use protects your vision.',
  'Report Ready': 'Your diagnostic reports are ready. Please visit the consultation desk or view them on WhatsApp.',
  'Diabetic Eye Screening Camp': 'Free diabetic eye screening at {hospital} this Saturday 9 AM – 1 PM. Book on this number.',
};
export function Voice() {
  const [msgs] = useApi('/messages');
  const [patients] = useApi('/patients');
  const { run, boot } = useApp();
  const [aud, setAud] = useState('Single'); const [pid, setPid] = useState(''); const [cond, setCond] = useState('POAG'); const [ch, setCh] = useState('WhatsApp');
  const [tpl, setTpl] = useState('Appointment Reminder'); const [text, setText] = useState(''); const [q, setQ] = useState('');
  if (!msgs || !patients) return <Loading />;
  const pm = Object.fromEntries(patients.map((p) => [p.id, p]));
  const conds = [...new Set(patients.flatMap((p) => p.conditions))];
  const body = (text || TEMPLATES[tpl]).replaceAll('{hospital}', boot?.settings.hospital || 'our hospital');
  const ids = aud === 'Single' ? (pid ? [pid] : []) : patients.filter((p) => p.conditions.includes(cond)).map((p) => p.id);
  const today = msgs.filter((m) => dk(m.at) === todayStr());
  const byCh = ['WhatsApp', 'SMS', 'Voice Call'].map((c, i) => ({ label: c, value: msgs.filter((m) => m.channel === c).length, color: PALETTE[i] }));
  const days = Array.from({ length: 7 }, (_, i) => addDays(i - 6));
  const shown = [...msgs].reverse().filter((m) => !q || pm[m.patientId]?.name.toLowerCase().includes(q.toLowerCase()) || m.text.toLowerCase().includes(q.toLowerCase())).slice(0, 60);
  return (
    <>
      <PageHead icon={I.MessageSquare} title="Voice & Communication" sub="WhatsApp, SMS and voice-call outreach – reminders, education and recall campaigns" />
      <div className="grid g4 mb"><Kpi icon={I.Send} label="Messages Today" value={today.length} /><Kpi icon={I.MessageCircle} label="Total Sent" value={msgs.length} /><Kpi icon={I.CheckCheck || I.Check} label="Delivered" value={`${msgs.length ? Math.round((msgs.filter((m) => m.status === 'delivered').length / msgs.length) * 100) : 100}%`} /><Kpi icon={I.Users} label="Patients Reached" value={new Set(msgs.map((m) => m.patientId)).size} /></div>
      <div className="grid mb" style={{ gridTemplateColumns: '1.2fr 1fr' }}>
        <Card title="Compose / Campaign" icon={I.Megaphone || I.Send}>
          <div className="grid g3"><Select label="Audience" value={aud} onChange={setAud} options={['Single', 'Condition Group']} />{aud === 'Single' ? <Select label="Patient" value={pid} onChange={setPid} options={[{ value: '', label: 'Select patient…' }, ...patients.map((p) => ({ value: p.id, label: `${p.name} (${p.id})` }))]} /> : <Select label="Condition" value={cond} onChange={setCond} options={conds} />}<Select label="Channel" value={ch} onChange={setCh} options={['WhatsApp', 'SMS', 'Voice Call']} /></div>
          <Select label="Template" value={tpl} onChange={(v) => { setTpl(v); setText(''); }} options={Object.keys(TEMPLATES)} style={{ marginTop: 10 }} />
          <textarea className="inp mt" rows={4} value={body} onChange={(e) => setText(e.target.value)} />
          <div className="row between mt"><span className="small muted">{ids.length} recipient(s)</span><Btn primary icon={I.Send} disabled={!ids.length || !body} onClick={async () => { const r = await run(() => api.post('/messages', { patientIds: ids, channel: ch, text: body }), (x) => `${x.length} message(s) sent via ${ch}`); if (r) setText(''); }}>Send</Btn></div>
        </Card>
        <Card title="Channel Mix & Volume" icon={I.BarChart3}><div className="row"><Donut data={byCh} center={msgs.length} sub="Messages" size={140} /><div style={{ flex: 1 }}><LineChart series={[{ name: 'Messages', color: '#22d3ee', values: days.map((d) => msgs.filter((m) => dk(m.at) === d).length) }]} labels={days.map(fmtDay)} height={150} area /></div></div><div className="row small" style={{ gap: 14 }}>{byCh.map((c) => <span key={c.label} className="row" style={{ gap: 6 }}><span className="sw" style={{ background: c.color }} />{c.label} <b>{c.value}</b></span>)}</div></Card>
      </div>
      <Card title="Message Log" icon={I.List} right={<input className="inp" style={{ width: 220 }} placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />}>{shown.length ? <div className="chat">{shown.map((m) => <div key={m.id} className="bubble"><div className="row between small"><b>{pm[m.patientId]?.name || m.patientId}</b><span className="muted">{m.channel} · {fmtDate(m.at)} {fmtTime(m.at)} · {m.agent}</span></div><div className="pre">{m.text}</div></div>)}</div> : <Empty>No messages yet – send a reminder or campaign above.</Empty>}</Card>
    </>
  );
}

/* ---------------------------------------------------------------- Clinical Knowledge */
const PROTOCOLS = [
  { t: 'Primary Open Angle Glaucoma', cat: 'Glaucoma', pts: ['Target IOP: 20–30% reduction from baseline (typically ≤ 18 mmHg early, ≤ 15 mmHg advanced).', 'First line: Prostaglandin analogue (Latanoprost 0.005% HS).', 'Add beta-blocker (Timolol 0.5% BD) if target not met – avoid in asthma/COPD/bradycardia.', 'Monitor: IOP every 3–4 months, OCT RNFL + VF 24-2 every 6–12 months.', 'Consider SLT or trabeculectomy for progression despite maximal therapy.'] },
  { t: 'Diabetic Retinopathy Screening', cat: 'Retina', pts: ['Annual dilated fundus exam for all diabetics; more frequent with retinopathy.', 'Mild NPDR: review 9–12 months. Moderate NPDR: 3–6 months.', 'Severe NPDR / PDR: PRP laser; refer to retina specialist.', 'Centre-involving DME with CMT > 300 µm: anti-VEGF loading (3 monthly injections).', 'Optimise HbA1c, BP and lipids.'] },
  { t: 'Cataract Surgery Pathway', cat: 'Cataract', pts: ['Indication: visually significant cataract affecting daily activity (BCVA ≤ 6/12 or symptomatic glare).', 'Pre-op: biometry (AL, K), A-scan/IOLMaster, specular microscopy if guttata, BP & blood sugar.', 'IOL: monofocal default; toric if corneal astigmatism ≥ 1.5 D.', 'Post-op: topical antibiotic QID × 1 week, steroid taper over 4–6 weeks.', 'Review: Day 1, Week 1, Week 4 (refraction).'] },
  { t: 'Post-operative Endophthalmitis', cat: 'Emergency', pts: ['Red flags: pain, decreasing vision, hypopyon within 1–2 weeks of surgery.', 'Immediate vitreous tap and intravitreal antibiotics (Vancomycin 1 mg + Ceftazidime 2.25 mg).', 'Consider vitrectomy if VA is perception of light only.', 'Notify infection control; review OT sterility logs.'] },
  { t: 'Prescription Safety Rules', cat: 'Pharmacy', pts: ['Beta-blockers contraindicated in asthma / bradycardia.', 'Acetazolamide – check sulfa allergy and renal function.', 'Avoid duplicate drug classes (e.g. two fluoroquinolones).', 'Steroid suspensions: shake well; monitor IOP in steroid responders.', 'Space different eye drops at least 5 minutes apart.'] },
  { t: 'Red-eye Triage', cat: 'Emergency', pts: ['Same-day referral: reduced vision, severe pain, photophobia, corneal opacity, fixed mid-dilated pupil.', 'Suspected acute angle closure: IOP > 40 mmHg with halos – urgent IOP lowering + laser PI.', 'Chemical injury: irrigate immediately for at least 30 minutes before examination.'] },
];
export function Knowledge() {
  const [q, setQ] = useState(''); const [cat, setCat] = useState('All'); const [open, setOpen] = useState(PROTOCOLS[0].t);
  const [ans, setAns] = useState(null);
  const cats = ['All', ...new Set(PROTOCOLS.map((p) => p.cat))];
  const list = PROTOCOLS.filter((p) => (cat === 'All' || p.cat === cat) && (!q || (p.t + p.pts.join(' ')).toLowerCase().includes(q.toLowerCase())));
  const ask = async () => { if (!q) return; setAns(await api.post('/ai/ask', { q })); };
  return (
    <>
      <PageHead icon={I.BookOpen} title="Clinical Knowledge" sub="Protocols, guidelines and safety rules used by the AI agents" />
      <div className="row mb"><input className="inp" style={{ flex: 1 }} placeholder="Search protocols or ask the assistant (e.g. high-priority patients)…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ask()} /><Btn primary icon={I.Sparkles} onClick={ask}>Ask AI</Btn></div>
      {ans && <Card title="AI Answer" icon="ai" glow className="mb">{ans.answer.map((l, i) => <div key={i} className="small">{l}</div>)}</Card>}
      <Tabs tabs={cats} value={cat} onChange={setCat} />
      <div className="col mt" style={{ gap: 10 }}>{list.map((p) => <Card key={p.t} title={p.t} icon={I.FileText} right={<span className="row"><Badge color="blue">{p.cat}</Badge><button className="icon-btn" onClick={() => setOpen(open === p.t ? null : p.t)}>{open === p.t ? <I.ChevronUp size={16} /> : <I.ChevronDown size={16} />}</button></span>}>{open === p.t ? <ul className="instr">{p.pts.map((x) => <li key={x}>{x}</li>)}</ul> : <div className="small muted">{p.pts[0]}</div>}</Card>)}{!list.length && <Empty>No matching protocol</Empty>}</div>
    </>
  );
}

/* ---------------------------------------------------------------- Staff */
const ROLES = { admin: 'Administrator', doctor: 'Doctor', nurse: 'Nurse', optometrist: 'Optometrist', lab: 'Lab / Diagnostics', cashier: 'Cashier / Billing', pharmacist: 'Pharmacist', frontdesk: 'Front Office' };
function UserAccounts({ docs }) {
  const [users] = useApi('/users');
  const { run, user: me } = useApp();
  const [add, setAdd] = useState(false); const [reset, setReset] = useState(null); const [pw, setPw] = useState('');
  const [f, setF] = useState({ name: '', username: '', password: '', role: 'nurse', doctorId: '' });
  if (!users) return <Loading />;
  const save = async () => { const r = await run(() => api.post('/users', { ...f, doctorId: f.role === 'doctor' ? f.doctorId || null : null }), `Account created for ${f.name}`); if (r) { setAdd(false); setF({ name: '', username: '', password: '', role: 'nurse', doctorId: '' }); } };
  return (
    <Card title={`User Accounts (${users.length})`} icon={I.KeyRound} right={<Btn sm primary icon={I.UserPlus} onClick={() => setAdd(true)}>Add User</Btn>} className="mb">
      {add && <Modal title="Add User Account" icon={I.UserPlus} onClose={() => setAdd(false)}><div className="grid g2"><Input label="Full Name" value={f.name} onChange={(v) => setF({ ...f, name: v })} /><Input label="Username" value={f.username} onChange={(v) => setF({ ...f, username: v.replace(/\s/g, '') })} /><Input label="Password (min 6)" type="text" value={f.password} onChange={(v) => setF({ ...f, password: v })} /><Select label="Role" value={f.role} onChange={(v) => setF({ ...f, role: v })} options={Object.entries(ROLES).map(([value, label]) => ({ value, label }))} />{f.role === 'doctor' && <Select label="Linked Doctor Profile" value={f.doctorId} onChange={(v) => setF({ ...f, doctorId: v })} options={[{ value: '', label: '—' }, ...docs.map((d) => ({ value: d.id, label: d.name }))]} />}</div><div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary disabled={!f.name || !f.username || f.password.length < 6} onClick={save}>Create Account</Btn></div></Modal>}
      {reset && <Modal title={`Reset password – ${reset.name}`} icon={I.KeyRound} onClose={() => setReset(null)}><Input label="New password (min 6)" type="text" value={pw} onChange={setPw} /><div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary disabled={pw.length < 6} onClick={async () => { const r = await run(() => api.patch(`/users/${reset.id}`, { password: pw }), 'Password reset'); if (r) { setReset(null); setPw(''); } }}>Save Password</Btn></div></Modal>}
      <table className="t"><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Last Login</th><th>Active</th><th></th></tr></thead><tbody>{users.map((u) => <tr key={u.id}><td><div className="row"><Avatar name={u.name} size={30} /><b>{u.name}</b>{u.id === me.id && <Badge color="cyan">You</Badge>}</div></td><td className="small">{u.username}</td><td><select className="inp sm-inp" style={{ width: 170 }} value={u.role} disabled={u.id === me.id} onChange={(e) => run(() => api.patch(`/users/${u.id}`, { role: e.target.value }), `${u.name} is now ${ROLES[e.target.value]}`)}>{Object.entries(ROLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td><td className="small">{u.lastLogin ? `${fmtDate(u.lastLogin)} ${fmtTime(u.lastLogin)}` : 'Never'}</td><td>{u.id !== me.id && <Toggle on={u.active} onClick={() => run(() => api.patch(`/users/${u.id}`, { active: !u.active }), `${u.name} ${u.active ? 'disabled' : 'enabled'}`)} />}</td><td><Btn sm icon={I.KeyRound} onClick={() => setReset(u)}>Reset Password</Btn></td></tr>)}</tbody></table>
    </Card>
  );
}

export function Staff() {
  const { user } = useApp();
  const [docs] = useApi('/doctors');
  const [visits] = useApi('/visits?date=today');
  const [surg] = useApi('/surgeries');
  const { run } = useApp();
  const [add, setAdd] = useState(false); const [f, setF] = useState({ name: 'Dr. ', dept: 'General', speciality: 'General Ophthalmology' });
  if (!docs || !visits || !surg) return <Loading />;
  const t = todayStr();
  return (
    <>
      <PageHead icon={I.Users} title="Staff Management" sub="User accounts & roles, doctors, availability and workload"><Btn icon={I.UserPlus} onClick={() => setAdd(true)}>Add Doctor</Btn></PageHead>
      {add && <Modal title="Add Doctor" icon={I.UserPlus} onClose={() => setAdd(false)}><div className="grid g3"><Input label="Name" value={f.name} onChange={(v) => setF({ ...f, name: v })} /><Select label="Department" value={f.dept} onChange={(v) => setF({ ...f, dept: v })} options={['General', 'Cataract', 'Retina', 'Glaucoma', 'Cornea', 'Paediatric', 'Oculoplasty']} /><Input label="Speciality" value={f.speciality} onChange={(v) => setF({ ...f, speciality: v })} /></div><div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary disabled={f.name.length < 5} onClick={async () => { const r = await run(() => api.post('/doctors', f), 'Doctor added'); if (r) setAdd(false); }}>Save</Btn></div></Modal>}
      <div className="grid g4 mb"><Kpi icon={I.Users} label="Doctors" value={docs.length} /><Kpi icon={I.UserCheck} label="Available" value={docs.filter((d) => d.available !== false).length} color="var(--green)" /><Kpi icon={I.Stethoscope} label="OP Today" value={visits.length} /><Kpi icon={I.Scissors} label="Surgeries Today" value={surg.filter((s) => s.date === t).length} /></div>
      {user?.role === 'admin' && <UserAccounts docs={docs} />}
      <h3 style={{ margin: '18px 0 10px' }}>Doctors</h3>
      <div className="grid g3">{docs.map((d) => { const v = visits.filter((x) => x.doctorId === d.id); const s = surg.filter((x) => x.surgeonId === d.id && x.date === t); const on = d.available !== false; return (
        <Card key={d.id}><div className="row"><Avatar name={d.name} size={52} /><div style={{ flex: 1 }}><b>{d.name}</b><div className="small muted">{d.speciality}</div><div className="small">{d.room}</div></div><div className="col" style={{ alignItems: 'center' }}><Toggle on={on} onClick={() => run(() => api.patch(`/doctors/${d.id}`, { available: !on, status: on ? 'Off' : 'Available' }), `${d.name} marked ${on ? 'unavailable' : 'available'}`)} /><span className={`small ${on ? 'green' : 'muted'}`}>{on ? 'Available' : 'Off'}</span></div></div>
          <div className="grid g3 mt">{[['OP Today', v.length], ['Waiting', v.filter((x) => x.stage === 'consultation').length], ['Surgeries', s.length]].map(([l, n]) => <div key={l} className="statbox"><div className="l">{l}</div><div className="v">{n}</div></div>)}</div></Card>); })}</div>
    </>
  );
}

/* ---------------------------------------------------------------- Reports */
const REPORTS = [
  ['OP Visits Register', '/visits', ['id', 'token', 'patientId', 'date', 'dept', 'doctorId', 'stage', 'priority'], I.Stethoscope],
  ['Patient Master', '/patients', ['id', 'name', 'gender', 'dob', 'phone', 'city', 'conditions'], I.Users],
  ['Revenue / Invoices', '/invoices', ['id', 'patientId', 'type', 'total', 'status', 'createdAt'], I.IndianRupee],
  ['Surgery Register', '/surgeries', ['id', 'patientId', 'procedure', 'eye', 'surgeonId', 'date', 'ot', 'status'], I.Scissors],
  ['Diagnostics Log', '/diagnostics', ['id', 'patientId', 'test', 'status', 'createdAt', 'completedAt'], I.FlaskConical],
  ['Pharmacy Dispensing', '/prescriptions', ['id', 'patientId', 'type', 'status', 'createdAt', 'dispensedAt'], I.Pill],
  ['Inventory Stock', '/inventory', ['id', 'name', 'category', 'stock', 'minLevel', 'unit', 'price', 'batch', 'expiry'], I.Boxes],
  ['Insurance Claims', '/claims', ['id', 'patientId', 'insurer', 'policyNo', 'amount', 'status'], I.Shield],
  ['Admissions (IP)', '/admissions', ['id', 'patientId', 'bedId', 'procedure', 'admittedAt', 'dischargedAt', 'status'], I.Bed],
];
function toCsv(rows, cols) { const esc = (v) => { const s = Array.isArray(v) ? v.join('; ') : v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; }; return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n'); }
export function Reports() {
  const { run } = useApp();
  const [from, setFrom] = useState(addDays(-30)); const [to, setTo] = useState(todayStr()); const [prev, setPrev] = useState(null);
  const inRange = (r) => { const d = r.date || r.createdAt || r.admittedAt; return !d || (d.slice(0, 10) >= from && d.slice(0, 10) <= to); };
  const load = async ([name, path, cols]) => { const rows = (await api.get(path)).filter(inRange); return { name, cols, rows }; };
  const download = (rep) => run(async () => { const { name, cols, rows } = await load(rep); const blob = new Blob([toCsv(rows, cols)], { type: 'text/csv' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name.replace(/\W+/g, '_')}_${from}_${to}.csv`; a.click(); return rows; }, (rows) => `${rows.length} rows exported`);
  return (
    <>
      <PageHead icon={I.FileText} title="Reports" sub="Export live hospital data as CSV for any date range"><Input label="From" type="date" value={from} onChange={setFrom} /><Input label="To" type="date" value={to} onChange={setTo} /></PageHead>
      <div className="grid g3 mb">{REPORTS.map((r) => { const Ic = r[3]; return <Card key={r[0]}><div className="row"><span className="ic-dot big"><Ic size={20} /></span><div style={{ flex: 1 }}><b>{r[0]}</b><div className="small muted">{r[2].length} columns</div></div></div><div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn sm icon={I.Eye} onClick={async () => setPrev(await load(r))}>Preview</Btn><Btn sm primary icon={I.Download} onClick={() => download(r)}>CSV</Btn></div></Card>; })}</div>
      {prev && <Card title={`${prev.name} – ${prev.rows.length} rows`} icon={I.Table || I.List} right={<button className="icon-btn" onClick={() => setPrev(null)}><I.X size={16} /></button>}><div style={{ overflowX: 'auto', maxHeight: 420 }}><table className="t"><thead><tr>{prev.cols.map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>{prev.rows.slice(0, 100).map((r, i) => <tr key={i}>{prev.cols.map((c) => <td key={c} className="small">{Array.isArray(r[c]) ? r[c].join(', ') : typeof r[c] === 'number' && c.match(/total|amount|price/) ? inr(r[c]) : String(r[c] ?? '')}</td>)}</tr>)}</tbody></table></div></Card>}
    </>
  );
}

/* ---------------------------------------------------------------- Devices */
const DEVICES = [['Zeiss Cirrus 6000', 'OCT', ['OCT - RNFL', 'OCT - Macula', 'OCTA - Macula'], 'Diagnostics Room 1'], ['Humphrey HFA3', 'Perimeter', ['Visual Field (24-2)'], 'Diagnostics Room 2'], ['Topcon TRC-NW8', 'Fundus Camera', ['Fundus Photography'], 'Diagnostics Room 1'], ['IOLMaster 700', 'Biometer', ['Biometry (IOL)'], 'Pre-op Room'], ['Pentacam AXL', 'Topographer', ['Corneal Topography'], 'Cornea Clinic'], ['Tomey SP-100', 'Pachymeter', ['Pachymetry'], 'Screening'], ['Sonomed VuMAX', 'UBM / B-Scan', ['UBM', 'B-Scan'], 'Diagnostics Room 3']];
export function Devices() {
  const [dx] = useApi('/diagnostics', { interval: 30000 });
  const { run } = useApp();
  const [off, setOff] = useState(() => JSON.parse(localStorage.getItem('devOff') || '[]'));
  if (!dx) return <Loading />;
  const t = todayStr();
  const rows = DEVICES.map(([name, type, tests, loc]) => { const mine = dx.filter((x) => tests.includes(x.test)); const last = mine.filter((x) => x.completedAt).sort((a, b) => b.completedAt.localeCompare(a.completedAt))[0]; return { name, type, tests, loc, today: mine.filter((x) => x.completedAt?.slice(0, 10) === t).length, queue: mine.filter((x) => x.status !== 'completed').length, busy: mine.some((x) => x.status === 'in_progress'), last, online: !off.includes(name) }; });
  const flip = (n) => { const v = off.includes(n) ? off.filter((x) => x !== n) : [...off, n]; setOff(v); localStorage.setItem('devOff', JSON.stringify(v)); };
  return (
    <>
      <PageHead icon={I.Cpu} title="Device Integration" sub="Connected diagnostic devices – status, queue and last synced results (DICOM / HL7)" />
      <div className="grid g4 mb"><Kpi icon={I.Cpu} label="Devices" value={rows.length} /><Kpi icon={I.Wifi} label="Online" value={rows.filter((r) => r.online).length} color="var(--green)" /><Kpi icon={I.Activity} label="Scans Today" value={rows.reduce((s, r) => s + r.today, 0)} /><Kpi icon={I.ListOrdered} label="Queued" value={rows.reduce((s, r) => s + r.queue, 0)} color="var(--yellow)" /></div>
      <Card title="Device Registry" icon={I.Server || I.Cpu}><table className="t"><thead><tr><th>Device</th><th>Type</th><th>Location</th><th>Status</th><th>Today</th><th>Queue</th><th>Last Sync</th><th>Online</th><th></th></tr></thead><tbody>{rows.map((r) => <tr key={r.name}><td><b>{r.name}</b><div className="small muted">{r.tests.join(', ')}</div></td><td>{r.type}</td><td className="small">{r.loc}</td><td><Badge color={!r.online ? 'gray' : r.busy ? 'yellow' : 'green'}>{!r.online ? 'Offline' : r.busy ? 'Scanning' : 'Idle'}</Badge></td><td>{r.today}</td><td>{r.queue}</td><td className="small">{r.last ? `${fmtDay(r.last.completedAt)} ${fmtTime(r.last.completedAt)}` : '–'}</td><td><Toggle on={r.online} onClick={() => flip(r.name)} /></td><td><Btn sm icon={I.RefreshCw} disabled={!r.online} onClick={() => run(async () => r, `${r.name} synced – ${r.today} result(s) today`)}>Sync</Btn></td></tr>)}</tbody></table></Card>
    </>
  );
}

/* ---------------------------------------------------------------- Settings */
export function SettingsPage() {
  const { boot, run, user } = useApp();
  const [f, setF] = useState(null);
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  if (!boot) return <Loading />;
  const admin = user.role === 'admin';
  const v = f || { hospital: boot.settings.hospital, targetIop: boot.settings.targetIop };
  const set = (k) => (x) => setF({ ...v, [k]: x });
  const changePw = async () => { const r = await run(() => api.post('/auth/password', { current: pw.current, next: pw.next }), 'Password changed'); if (r) setPw({ current: '', next: '', confirm: '' }); };
  return (
    <>
      <PageHead icon={I.Settings} title="Settings" sub="Your account, hospital profile and clinical thresholds" />
      <div className="grid g2">
        <Card title="My Account" icon={I.User}>
          <div className="row mb"><Avatar name={user.name} size={54} /><div><b style={{ fontSize: 18 }}>{user.name}</b><div className="small muted">{user.username} · <Badge color="cyan">{user.roleLabel}</Badge></div></div></div>
          <h4 style={{ margin: '6px 0' }}>Change Password</h4>
          <div className="grid g3"><Input label="Current" type="password" value={pw.current} onChange={(x) => setPw({ ...pw, current: x })} /><Input label="New (min 6)" type="password" value={pw.next} onChange={(x) => setPw({ ...pw, next: x })} /><Input label="Confirm New" type="password" value={pw.confirm} onChange={(x) => setPw({ ...pw, confirm: x })} /></div>
          {pw.confirm && pw.next !== pw.confirm && <div className="small red mt">Passwords do not match</div>}
          <div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary icon={I.KeyRound} disabled={!pw.current || pw.next.length < 6 || pw.next !== pw.confirm} onClick={changePw}>Update Password</Btn></div>
        </Card>
        <Card title="Hospital Profile" icon={I.Building2 || I.Home} right={!admin && <Badge color="gray">Admin only</Badge>}><div className="grid g2"><Input label="Hospital Name" value={v.hospital} onChange={set('hospital')} disabled={!admin} /><Input label="Target IOP (mmHg)" type="number" value={v.targetIop} onChange={set('targetIop')} disabled={!admin} /></div>{admin && <div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary disabled={!f} onClick={async () => { const r = await run(() => api.patch('/settings', { hospital: v.hospital, targetIop: +v.targetIop }), 'Settings saved'); if (r) setF(null); }}>Save Changes</Btn></div>}</Card>
        {admin && <Card title="Data" icon={I.Database}><p className="small muted">Regenerate the demo dataset relative to today's date. All patient/billing changes will be lost (user accounts are kept).</p><Btn danger icon={I.RotateCcw} onClick={() => window.confirm('Reset all hospital data to a fresh demo dataset?') && run(() => api.post('/reset'), 'Data reset').then((r) => r && setTimeout(() => location.reload(), 600))}>Reset Demo Data</Btn></Card>}
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- Audit */
export function Audit() {
  const [act] = useApi('/activity');
  const [patients] = useApi('/patients');
  const [q, setQ] = useState(''); const [agent, setAgent] = useState('All'); const [day, setDay] = useState('');
  const pm = useMemo(() => Object.fromEntries((patients || []).map((p) => [p.id, p])), [patients]);
  if (!act || !patients) return <Loading />;
  const agents = ['All', ...new Set(act.map((a) => a.agent).filter(Boolean))].sort();
  const list = [...act].reverse().filter((a) => (agent === 'All' || a.agent === agent) && (!day || dk(a.at) === day) && (!q || `${a.message} ${a.by || ''} ${pm[a.patientId]?.name || ''}`.toLowerCase().includes(q.toLowerCase())));
  const top = agents.slice(1).map((a) => ({ label: a, value: act.filter((x) => x.agent === a).length })).sort((a, b) => b.value - a.value).slice(0, 8);
  return (
    <>
      <PageHead icon={I.ShieldCheck} title="Audit Center" sub="Complete, searchable trail of every system and AI-agent action" />
      <div className="grid g4 mb"><Kpi icon={I.List} label="Total Events" value={act.length} /><Kpi icon={I.CalendarDays} label="Today" value={act.filter((a) => dk(a.at) === todayStr()).length} /><Kpi icon={I.Bot} label="Actors" value={agents.length - 1} /><Kpi icon={I.AlertTriangle} label="Warnings" value={act.filter((a) => /⚠|override|fail/i.test(a.message)).length} color="var(--yellow)" /></div>
      <div className="grid" style={{ gridTemplateColumns: '2fr 1fr' }}>
        <Card title={`Events (${list.length})`} icon={I.List} right={<div className="row"><input className="inp" style={{ width: 200 }} placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} /><select className="inp" style={{ width: 200 }} value={agent} onChange={(e) => setAgent(e.target.value)}>{agents.map((a) => <option key={a}>{a}</option>)}</select><input className="inp" type="date" value={day} onChange={(e) => setDay(e.target.value)} /></div>}><div style={{ maxHeight: 620, overflowY: 'auto' }}><table className="t"><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>By (User)</th><th>Patient</th></tr></thead><tbody>{list.slice(0, 300).map((a, i) => <tr key={i}><td className="small">{fmtDate(a.at)} {fmtTime(a.at)}</td><td className="small"><Badge color={/Agent|AI/.test(a.agent) ? 'blue' : 'gray'}>{a.agent}</Badge></td><td className={/⚠|override/i.test(a.message) ? 'yellow' : ''}>{a.message}</td><td className="small">{a.by || <span className="muted">System</span>}</td><td className="small">{pm[a.patientId]?.name || ''}</td></tr>)}</tbody></table>{!list.length && <Empty>No matching events</Empty>}</div></Card>
        <Card title="Events by Actor" icon={I.BarChart3}><HBars rows={top} /></Card>
      </div>
    </>
  );
}
