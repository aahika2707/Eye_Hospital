import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import * as I from 'lucide-react';
import { api, useApi, useApp, inr, fmtTime, fmtDate, fmtDay, minsSince, ageOf, todayStr, addDays, useNow } from '../api';
import { PageHead, Card, Kpi, Badge, Btn, Avatar, Finding, Loading, Empty, Seg, Tabs, Input, Select, Field, CheckItem, Modal, PatientPicker, Progress } from '../components/ui';
import { LineChart, Donut, Legend } from '../components/charts';
import { Fundus, OctScan } from '../components/imaging';

const DEPTS = ['General', 'Cataract', 'Retina', 'Glaucoma', 'Cornea', 'Refraction'];
const STAGES = ['registration', 'screening', 'refraction', 'consultation', 'diagnostics', 'pharmacy', 'billing', 'completed'];
const STAGE_LABEL = { registration: 'Registration', screening: 'Screening', refraction: 'Refraction', consultation: 'Consultation', diagnostics: 'Diagnostics', pharmacy: 'Prescription', billing: 'Billing', completed: 'Completed' };
const STAGE_ICON = { registration: I.User, screening: I.Eye, refraction: I.Glasses, consultation: I.Stethoscope, diagnostics: I.FileImage, pharmacy: I.Pill, billing: I.Receipt, completed: I.CheckCircle2 };
const STAGE_ROUTE = { screening: '/screening', refraction: '/refraction', consultation: '/consultation', diagnostics: '/diagnostics', pharmacy: '/pharmacy', billing: '/billing' };
export { STAGES, STAGE_LABEL, STAGE_ROUTE };

/* ------------------------------------------------------------------ Registration */
const EMPTY = { name: '', gender: 'Male', dob: '', phone: '+91 ', altPhone: '', email: '', occupation: 'Business', maritalStatus: 'Married', bloodGroup: 'O+', referredBy: 'Self', address: '', address2: '', city: 'Nagercoil', state: 'Tamil Nadu', pin: '629001', emergencyContact: { name: '', relationship: 'Spouse', phone: '+91 ' }, comorbidities: [], conditions: [], allergies: 'Nil', medications: '', eyeHistory: '', consent: { treatment: false, data: false, whatsapp: true }, insurance: { provider: 'None', policy: '' }, regType: 'OP (Outpatient)', dept: 'General', doctorId: 'D5', checkIn: true, photo: null, smartCard: true };
const PINS = { Nagercoil: '629001', Kanyakumari: '629702', Tirunelveli: '627001', Marthandam: '629165', Thuckalay: '629175', Chennai: '600001', Madurai: '625001' };

export function Registration() {
  const { boot, run, setPatientId } = useApp();
  const nav = useNavigate();
  const [mode, setMode] = useState('new');
  const [step, setStep] = useState(0);
  const [f, setF] = useState(() => JSON.parse(localStorage.getItem('regDraft') || 'null') || EMPTY);
  const [dups, setDups] = useState([]);
  const [patients] = useApi('/patients');
  const [picker, setPicker] = useState(false);
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v }));
  const setEc = (k) => (v) => setF((o) => ({ ...o, emergencyContact: { ...o.emergencyContact, [k]: v } }));
  const toggleArr = (k, v) => setF((o) => ({ ...o, [k]: o[k].includes(v) ? o[k].filter((x) => x !== v) : [...o[k], v] }));
  const nextUhid = patients ? `EC-25-${String(Math.max(...patients.map((p) => +p.id.slice(6))) + 1).padStart(6, '0')}` : '…';
  useEffect(() => { const digits = f.phone.replace(/\D/g, ''); if (digits.length < 8) return setDups([]); const t = setTimeout(() => api.get('/patients/search?q=' + digits.slice(-10)).then(setDups), 250); return () => clearTimeout(t); }, [f.phone]);
  const phoneOk = /^\+91\s?[6-9]\d{4}\s?\d{5}$/.test(f.phone.trim());
  const errors = [!f.name.trim() && 'Full name', !f.dob && 'Date of birth', !phoneOk && 'Valid mobile number', !f.address.trim() && 'Address line 1', !f.pin && 'Pin code', !f.emergencyContact.name && 'Emergency contact name'].filter(Boolean);
  const stepErr = step === 0 ? errors : step === 2 ? [!f.consent.treatment && 'Treatment consent', !f.consent.data && 'Data consent'].filter(Boolean) : [];
  const submit = async () => {
    const p = await run(() => api.post('/patients', { ...f, doctorId: f.doctorId }), (r) => `Patient registered – ${r.id}${f.checkIn ? ' (token issued)' : ''}`);
    if (p) { localStorage.removeItem('regDraft'); setPatientId(p.id); setF(EMPTY); setStep(0); nav('/patient360'); }
  };
  const photo = (e) => { const file = e.target.files[0]; if (!file) return; const r = new FileReader(); r.onload = () => set('photo')(r.result); r.readAsDataURL(file); };
  const steps = [['Patient Details', 'Basic information'], ['Medical & Eye History', 'Clinical background'], ['Documents & Consent', 'ID, insurance & consent'], ['Review & Register', 'Confirm and create UHID']];
  return (
    <>
      <PageHead icon={I.UserPlus} title="Patient Registration" sub="Register new patient or find existing patient">
        <Btn icon={I.Search} onClick={() => setPicker(true)}>Find Existing Patient</Btn>
        <Btn icon={I.Zap} onClick={() => { setF({ ...EMPTY, regType: 'OP (Walk-in)' }); setStep(0); setMode('new'); }}>Walk-in Registration</Btn>
      </PageHead>
      {picker && <PatientPicker onClose={() => setPicker(false)} onPick={(id) => { setPatientId(id); nav('/patient360'); }} />}
      <div className="grid" style={{ gridTemplateColumns: '250px 1fr 380px' }}>
        <div className="col" style={{ gap: 14 }}>
          <Card>{steps.map(([t, s], i) => <div key={t} className={`wiz-step ${i === step ? 'on' : ''} ${i < step ? 'done' : ''}`} onClick={() => i <= step && setStep(i)}><span className="num">{i < step ? <I.Check size={16} /> : i + 1}</span><div><b>{t}</b><div className="small muted">{s}</div></div></div>)}</Card>
          <Card glow>
            <div className="row" style={{ alignItems: 'flex-start' }}><I.Bot size={40} className="purple" /><div><b className="cyan" style={{ fontSize: 17 }}>AI Assistant</b><div className="small">Auto-checks duplicates, validates fields and completes the profile faster.</div></div></div>
            <div className="col mt" style={{ gap: 4 }}>
              <Finding level={dups.length ? 'warn' : 'ok'}>{dups.length ? `Possible duplicate: ${dups[0].name} (${dups[0].id})` : 'Duplicate patient check – no match'}</Finding>
              <Finding level={phoneOk ? 'ok' : 'info'}>{phoneOk ? 'Mobile number format valid' : 'Enter mobile as +91 9XXXX XXXXX'}</Finding>
              <Finding level={f.dob ? 'ok' : 'info'}>{f.dob ? `Age auto-calculated: ${ageOf(f.dob)} yrs` : 'Smart field suggestions (age, pin code)'}</Finding>
              {dups.length > 0 && <Btn sm onClick={() => { setPatientId(dups[0].id); nav('/patient360'); }}>Open existing record</Btn>}
            </div>
          </Card>
        </div>
        <Card>
          <div className="row between mb"><div><h3 style={{ margin: 0, fontSize: 24 }}>{steps[step][0]}</h3><div className="muted">{step === 0 ? 'Enter patient demographic and contact information' : steps[step][1]}</div></div><Seg options={[{ key: 'new', label: 'New Patient' }, { key: 'return', label: 'Return Patient' }]} value={mode} onChange={(m) => { setMode(m); if (m === 'return') setPicker(true); }} /></div>
          {step === 0 && <>
            <Card title="Personal Information" icon={I.User} className="mb">
              <div className="grid g4">
                <Input label="Full Name" req value={f.name} onChange={set('name')} placeholder="e.g. Mr. Ramesh Kumar" />
                <Select label="Gender" req value={f.gender} onChange={set('gender')} options={['Male', 'Female', 'Other']} />
                <Input label="Date of Birth" req type="date" value={f.dob} onChange={set('dob')} max={todayStr()} />
                <Field label="Age"><input value={f.dob ? `${ageOf(f.dob)} yrs` : ''} readOnly /></Field>
                <Input label="Mobile Number" req value={f.phone} onChange={set('phone')} />
                <Input label="Alternate Number" value={f.altPhone} onChange={set('altPhone')} />
                <Input label="Email" type="email" value={f.email} onChange={set('email')} style={{ gridColumn: 'span 2' }} />
                <Select label="Occupation" value={f.occupation} onChange={set('occupation')} options={['Business', 'Teacher', 'Farmer', 'Retired', 'Homemaker', 'IT Professional', 'Driver', 'Student', 'Other']} />
                <Select label="Marital Status" value={f.maritalStatus} onChange={set('maritalStatus')} options={['Married', 'Single', 'Widowed']} />
                <Select label="Blood Group" value={f.bloodGroup} onChange={set('bloodGroup')} options={['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-']} />
                <Select label="Referred By" value={f.referredBy} onChange={set('referredBy')} options={['Self', 'Camp', 'Referral', 'Doctor', 'Online']} />
              </div>
            </Card>
            <Card title="Address Information" icon={I.MapPin} className="mb">
              <div className="grid g2"><Input label="Address Line 1" req value={f.address} onChange={set('address')} /><Input label="Address Line 2" value={f.address2} onChange={set('address2')} /></div>
              <div className="grid g3 mt"><Select label="City / Town" req value={f.city} onChange={(v) => setF((o) => ({ ...o, city: v, pin: PINS[v] || o.pin }))} options={Object.keys(PINS)} /><Select label="State" req value={f.state} onChange={set('state')} options={['Tamil Nadu', 'Kerala', 'Karnataka', 'Andhra Pradesh']} /><Input label="Pin Code" req value={f.pin} onChange={set('pin')} /></div>
            </Card>
            <Card title="Emergency Contact" icon={I.Phone}>
              <div className="grid g3"><Input label="Contact Person Name" req value={f.emergencyContact.name} onChange={setEc('name')} /><Select label="Relationship" req value={f.emergencyContact.relationship} onChange={setEc('relationship')} options={['Spouse', 'Son', 'Daughter', 'Parent', 'Sibling', 'Friend']} /><Input label="Contact Number" req value={f.emergencyContact.phone} onChange={setEc('phone')} /></div>
            </Card>
          </>}
          {step === 1 && <div className="grid g2">
            <Card title="Systemic History" icon={I.HeartPulse}>{['Diabetes', 'Hypertension', 'Asthma', 'Heart Disease', 'Thyroid'].map((c) => <CheckItem key={c} square on={f.comorbidities.includes(c)} onClick={() => toggleArr('comorbidities', c)}>{c}</CheckItem>)}
              <div className="mt"><Input label="Current Medications" value={f.medications} onChange={set('medications')} placeholder="e.g. Metformin, Amlodipine" /></div>
              <div className="mt"><Select label="Allergies" value={f.allergies} onChange={set('allergies')} options={['Nil', 'Penicillin', 'Sulfa', 'Fluoroquinolones', 'Other']} /></div></Card>
            <Card title="Eye History / Presenting Complaint" icon={I.Eye}>{['Cataract', 'POAG', 'Diabetic Retinopathy', 'Refractive Error', 'Dry Eye', 'Keratoconus', 'Pterygium'].map((c) => <CheckItem key={c} square on={f.conditions.includes(c)} onClick={() => { toggleArr('conditions', c); const map = { Cataract: 'Cataract', POAG: 'Glaucoma', 'Diabetic Retinopathy': 'Retina', 'Refractive Error': 'Refraction', Keratoconus: 'Cornea', Pterygium: 'Cornea' }; if (map[c]) setF((o) => ({ ...o, dept: map[c], doctorId: boot?.doctors.find((d) => d.dept === map[c])?.id || o.doctorId })); }}>{c === 'POAG' ? 'Glaucoma (POAG)' : c}</CheckItem>)}
              <div className="mt"><Field label="Previous eye surgery / notes"><textarea rows={3} value={f.eyeHistory} onChange={(e) => set('eyeHistory')(e.target.value)} /></Field></div></Card>
          </div>}
          {step === 2 && <div className="grid g2">
            <Card title="Insurance" icon={I.Shield}><Select label="Insurance Provider" value={f.insurance.provider} onChange={(v) => set('insurance')({ ...f.insurance, provider: v })} options={['None', 'Star Health', 'HDFC Ergo', 'ICICI Lombard', 'CMCHIS', 'New India Assurance']} />{f.insurance.provider !== 'None' && <div className="mt"><Input label="Policy Number" value={f.insurance.policy} onChange={(v) => set('insurance')({ ...f.insurance, policy: v })} /></div>}
              <div className="mt"><Field label="ID Proof (photo / scan)"><input type="file" accept="image/*,application/pdf" onChange={(e) => set('idProof')(e.target.files[0]?.name)} /></Field>{f.idProof && <div className="small green mt">Attached: {f.idProof}</div>}</div></Card>
            <Card title="Consent" icon={I.FileCheck2}>
              <CheckItem square on={f.consent.treatment} onClick={() => set('consent')({ ...f.consent, treatment: !f.consent.treatment })}>I consent to examination and treatment <span className="red">*</span></CheckItem>
              <CheckItem square on={f.consent.data} onClick={() => set('consent')({ ...f.consent, data: !f.consent.data })}>I consent to storage of my health data <span className="red">*</span></CheckItem>
              <CheckItem square on={f.consent.whatsapp} onClick={() => set('consent')({ ...f.consent, whatsapp: !f.consent.whatsapp })}>Send reminders & reports via WhatsApp / SMS</CheckItem>
            </Card>
          </div>}
          {step === 3 && <div className="grid g2">
            <Card title="Summary" icon={I.User}><div className="kv-list">{[['Name', f.name], ['Gender / Age', `${f.gender} / ${f.dob ? ageOf(f.dob) : '–'} yrs`], ['Mobile', f.phone], ['Address', `${f.address}, ${f.city} ${f.pin}`], ['Emergency', `${f.emergencyContact.name} (${f.emergencyContact.relationship}) ${f.emergencyContact.phone}`], ['Systemic', f.comorbidities.join(', ') || 'Nil'], ['Eye', f.conditions.join(', ') || '–'], ['Allergies', f.allergies], ['Insurance', f.insurance.provider]].map(([k, v]) => [<span key={k}>{k}</span>, <b key={k + 'v'}>{v}</b>])}</div></Card>
            <Card title="Validation" icon={I.ShieldCheck}>{errors.length ? errors.map((e) => <Finding key={e} level="high">{e} is required</Finding>) : <Finding>All mandatory fields complete</Finding>}{dups.length > 0 && <Finding level="warn">Possible duplicate: {dups[0].name} ({dups[0].id})</Finding>}<Finding level={f.consent.treatment && f.consent.data ? 'ok' : 'high'}>Consent {f.consent.treatment && f.consent.data ? 'captured' : 'missing'}</Finding></Card>
          </div>}
          {stepErr.length > 0 && <div className="small red mt">Required: {stepErr.join(', ')}</div>}
        </Card>
        <div className="col" style={{ gap: 14 }}>
          <Card>
            <div className="row" style={{ alignItems: 'stretch' }}>
              <div className="photo-box">{f.photo ? <img src={f.photo} alt="" /> : <Avatar name={f.name || '?'} size={130} />}<label className="small row" style={{ gap: 4, cursor: 'pointer', justifyContent: 'center', marginTop: 6 }}><I.Camera size={14} />Change Photo<input type="file" accept="image/*" capture="user" hidden onChange={photo} /></label></div>
              <div className="col" style={{ flex: 1 }}>
                <label className="btn"><I.QrCode />Scan ID (Aadhaar/PAN)<input type="file" accept="image/*" hidden onChange={(e) => set('idProof')(e.target.files[0]?.name)} /></label>
                <Btn icon={I.CreditCard} onClick={() => setPicker(true)}>Scan Hospital Card</Btn>
                <label className="btn"><I.Camera />Capture Photo<input type="file" accept="image/*" capture="user" hidden onChange={photo} /></label>
              </div>
            </div>
            <div className="statbox row mt" style={{ textAlign: 'left' }}><I.Eye className="cyan" size={30} /><div style={{ flex: 1 }}><div className="small muted">Provisional UHID</div><div className="v">{nextUhid}</div></div><Badge color="green">{mode === 'new' ? 'New Patient' : 'Return'}</Badge></div>
          </Card>
          <Card title="Quick Info" icon={I.Lightbulb}>
            <div className="col">
              <Select label="Registration Type" value={f.regType} onChange={set('regType')} options={['OP (Outpatient)', 'OP (Walk-in)', 'IP (Inpatient)', 'Emergency', 'Camp']} />
              <Select label="Department (First Visit)" value={f.dept} onChange={(v) => setF((o) => ({ ...o, dept: v, doctorId: boot?.doctors.find((d) => d.dept === v)?.id || 'D5' }))} options={DEPTS} />
              <Select label="Doctor" value={f.doctorId} onChange={set('doctorId')} options={(boot?.doctors || []).map((d) => ({ value: d.id, label: `${d.name} – ${d.speciality}` }))} />
              <div className="row between"><span>Check-in now & issue OP token</span><Toggle on={f.checkIn} onClick={() => set('checkIn')(!f.checkIn)} /></div>
              <div className="row between"><span>Create Patient Card (Smart Card / QR)</span><Toggle on={f.smartCard} onClick={() => set('smartCard')(!f.smartCard)} /></div>
            </div>
          </Card>
        </div>
      </div>
      <div className="row between mt">
        <Btn icon={I.ArrowLeft || I.ChevronRight} onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}>Back</Btn>
        <div className="row">
          <Btn onClick={() => { localStorage.setItem('regDraft', JSON.stringify(f)); }}>Save as Draft</Btn>
          {step < 3 ? <Btn primary disabled={stepErr.length > 0} onClick={() => setStep(step + 1)}>Next: {steps[step + 1][0]} →</Btn> : <Btn primary disabled={errors.length > 0 || !f.consent.treatment || !f.consent.data} onClick={submit}>Register & Create UHID →</Btn>}
        </div>
      </div>
    </>
  );
}
export function Toggle({ on, onClick }) { return <button className={`toggle ${on ? 'on' : ''}`} onClick={onClick}><span /></button>; }

/* ------------------------------------------------------------------ Patient 360 */
export function usePatient() {
  const { patientId, setPatientId } = useApp();
  const [patients] = useApi(patientId ? null : '/patients?limit=1');
  useEffect(() => { if (!patientId && patients?.[0]) setPatientId(patients[0].id); }, [patientId, patients, setPatientId]);
  const [full] = useApi(patientId ? `/patients/${patientId}/full` : null);
  return [full, patientId, setPatientId];
}

export function ScheduleModal({ patientId, onClose, defaultType = 'Follow-up' }) {
  const { boot, run } = useApp();
  const [f, setF] = useState({ doctorId: 'D1', date: addDays(7), time: '10:00', type: defaultType });
  const [appts] = useApi(`/appointments?date=${f.date}&doctorId=${f.doctorId}`);
  const taken = new Set((appts || []).filter((a) => a.status !== 'cancelled').map((a) => a.time));
  const slots = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30'];
  return (
    <Modal title="Schedule Appointment" icon={I.CalendarDays} onClose={onClose}>
      <div className="grid g3"><Select label="Doctor" value={f.doctorId} onChange={(v) => setF({ ...f, doctorId: v })} options={(boot?.doctors || []).map((d) => ({ value: d.id, label: d.name }))} /><Input label="Date" type="date" value={f.date} min={todayStr()} onChange={(v) => setF({ ...f, date: v })} /><Input label="Visit Type" value={f.type} onChange={(v) => setF({ ...f, type: v })} /></div>
      <div className="small muted mt">Available slots</div>
      <div className="row wrap mt" style={{ gap: 6 }}>{slots.map((s) => <button key={s} disabled={taken.has(s)} className={`chip ${f.time === s ? 'on' : ''}`} style={taken.has(s) ? { opacity: 0.35, textDecoration: 'line-through' } : null} onClick={() => setF({ ...f, time: s })}>{s}</button>)}</div>
      <div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary disabled={taken.has(f.time)} onClick={async () => { const r = await run(() => api.post('/appointments', { ...f, patientId }), 'Appointment booked'); if (r) onClose(); }}>Book Appointment</Btn></div>
    </Modal>
  );
}

export function Patient360() {
  const [d, id, setId] = usePatient();
  const { run } = useApp();
  const nav = useNavigate();
  const [tab, setTab] = useState('overview');
  const [trend, setTrend] = useState('va');
  const [sched, setSched] = useState(false);
  const [picker, setPicker] = useState(false);
  const [ai] = useApi(id ? `/ai/patient/${id}` : null);
  if (!d) return <Loading />;
  const p = d.patient;
  const vaNum = (v) => ({ '6/6': 6, '6/9': 5, '6/12': 4, '6/18': 3, '6/24': 2, '6/36': 1, '6/60': 0 }[v] ?? null);
  const scr = [...d.screenings].reverse();
  const rn = [...d.diagnostics].filter((x) => x.test === 'OCT - RNFL' && x.results).reverse();
  const series = trend === 'va' ? [{ name: 'OD', color: '#22d3ee', values: scr.map((s) => vaNum(s.va?.unaided?.od)) }, { name: 'OS', color: '#e879f9', values: scr.map((s) => vaNum(s.va?.unaided?.os)) }]
    : trend === 'iop' ? [{ name: 'OD', color: '#22d3ee', values: scr.map((s) => s.iop?.od) }, { name: 'OS', color: '#e879f9', values: scr.map((s) => s.iop?.os) }]
      : [{ name: 'OD', color: '#22d3ee', values: rn.map((s) => s.results.od.avg) }, { name: 'OS', color: '#e879f9', values: rn.map((s) => s.results.os.avg) }];
  const labels = (trend === 'rnfl' ? rn : scr).map((s) => fmtDay(s.createdAt));
  const events = [
    ...d.consultations.map((c) => ({ at: c.createdAt, icon: I.Stethoscope, title: `Consultation – ${(c.diagnoses || []).join(', ') || 'Review'}`, sub: c.plan || '' })),
    ...d.surgeries.map((s) => ({ at: s.startTime || s.createdAt, icon: I.Scissors, title: `${s.procedure} (${s.eye}) – ${s.status.replace('_', ' ')}`, sub: s.date ? `Date ${fmtDate(s.date)}` : 'Planned' })),
    ...Object.values(d.diagnostics.filter((x) => x.status === 'completed').reduce((m, x) => { const k = x.createdAt.slice(0, 10); (m[k] ||= { at: x.createdAt, tests: [] }).tests.push(x.test); return m; }, {})).map((g) => ({ at: g.at, icon: I.FileImage, title: `Diagnostics – ${g.tests.join(', ')}`, sub: '' })),
    ...d.screenings.map((s) => ({ at: s.createdAt, icon: I.Eye, title: 'Vision Screening', sub: `VA: OD ${s.va?.unaided?.od}, OS ${s.va?.unaided?.os} | IOP: OD ${s.iop?.od}, OS ${s.iop?.os} mmHg` })),
    ...d.refractions.map((r) => ({ at: r.createdAt, icon: I.Glasses, title: 'Refraction & Vision Test', sub: `OD: ${r.final?.od?.sph} DS | OS: ${r.final?.os?.sph} DS` })),
  ].sort((a, b) => new Date(b.at) - new Date(a.at));
  const lastScr = d.screenings[0];
  const risks = [lastScr?.iop && (lastScr.iop.od > 21 || lastScr.iop.os > 21) && `IOP OD: ${lastScr.iop.od} mmHg (High)`, ...d.surgeries.filter((s) => ['scheduled', 'planned'].includes(s.status)).map((s) => `${s.procedure} ${s.date ? 'planned – ' + fmtDate(s.date) : 'planned'}`), p.allergies !== 'Nil' && `Allergy: ${p.allergies}`, ai?.glaucoma?.score >= 45 && `Glaucoma risk ${ai.glaucoma.score}%`].filter(Boolean);
  const imgs = d.diagnostics.filter((x) => x.results && ['Fundus Photography', 'OCT - Macula', 'OCT - RNFL'].includes(x.test)).slice(0, 4);
  const upcoming = d.appointments.filter((a) => a.date >= todayStr() && a.status !== 'cancelled').sort((a, b) => a.date.localeCompare(b.date));
  const dx = p.conditions.join(', ') || 'No diagnosis recorded';
  const share = () => run(() => api.post('/messages', { patientId: id, channel: 'WhatsApp', text: `Your latest eye reports from Jesa Eye Hospital are ready. ${d.diagnostics.filter((x) => x.status === 'completed').length} reports available.` }), 'Reports shared on WhatsApp');
  const TABS = ['overview', 'Eye History', 'Consultations', 'Vision Records', 'Diagnostics', 'Prescriptions', 'Surgery History', 'Billing', 'Follow-ups'];
  return (
    <>
      <PageHead icon={I.User} title="Patient 360°" sub="Complete Clinical, Diagnostic and Treatment Journey">
        <Btn icon={I.Plus} onClick={() => run(() => api.post('/visits', { patientId: id, dept: p.dept }), (v) => `Visit created – token ${v.token}`)} disabled={!!d.activeVisit}>{d.activeVisit ? `In visit (${d.activeVisit.token})` : 'New Visit'}</Btn>
        <Btn icon={I.CalendarDays} onClick={() => setSched(true)}>Schedule Follow-up</Btn>
        <Btn icon={I.Printer} onClick={() => window.print()}>Print Summary</Btn>
        <Btn icon={I.Send} onClick={share}>Share Reports</Btn>
        <Btn icon={I.Search} onClick={() => setPicker(true)}>Change Patient</Btn>
      </PageHead>
      {sched && <ScheduleModal patientId={id} onClose={() => setSched(false)} />}
      {picker && <PatientPicker onClose={() => setPicker(false)} onPick={setId} />}
      <Card className="mb">
        <div className="grid" style={{ gridTemplateColumns: '1.3fr 1fr 1fr', alignItems: 'center' }}>
          <div className="pt-head"><Avatar name={p.name} src={p.photo} size={96} /><div><div className="row"><h3 style={{ fontSize: 28 }}>{p.name}</h3><Badge color="green">{d.activeVisit ? 'In Visit' : 'Active'}</Badge></div><div className="row small muted mt" style={{ gap: 12, marginTop: 6 }}><span className="badge b-gray">UHID {p.id}</span><span>{ageOf(p.dob)} Years ({fmtDate(p.dob)})</span><span>{p.gender}</span></div><div className="row small muted" style={{ gap: 12, marginTop: 6 }}><span><I.Phone size={13} /> {p.phone}</span><span><I.MapPin size={13} /> {p.city}, {p.state}</span></div></div></div>
          <div><div className="row muted"><I.CalendarDays size={16} />Primary Diagnosis</div><div style={{ fontSize: 22, fontWeight: 700 }}>{dx}</div><div className="muted">{p.comorbidities.length ? 'Systemic: ' + p.comorbidities.join(', ') : 'No systemic comorbidities'}</div></div>
          <div className="alert-box red"><h4><I.AlertTriangle size={18} />Risk & Alerts <Badge color="red">{risks.length}</Badge></h4>{risks.length ? risks.map((r) => <div key={r} className="row small" style={{ gap: 6 }}><span className="live-dot off" />{r}</div>) : <div className="small">No active alerts</div>}</div>
        </div>
      </Card>
      <Tabs tabs={TABS.map((t) => ({ key: t, label: t === 'overview' ? 'Overview' : t }))} value={tab} onChange={setTab} />
      {tab === 'overview' && <>
        <div className="grid mb" style={{ gridTemplateColumns: '1fr 1.6fr 1.6fr' }}>
          <Card title="Patient Summary" icon={I.User}><div className="kv-list">{[['Blood Group', p.bloodGroup], ['Allergies', p.allergies], ['Comorbidities', p.comorbidities.join(', ') || 'Nil'], ['Current Medications', p.medications || 'Nil'], ['Occupation', p.occupation], ['Last Visit', d.visits[0] ? fmtDate(d.visits[0].date) : '–'], ['Next Follow-up', upcoming[0] ? `${fmtDate(upcoming[0].date)} (${upcoming[0].type})` : '–']].map(([k, v]) => [<span key={k}>{k}</span>, <b key={k + 'v'}>{v}</b>])}</div></Card>
          <Card title="Clinical Timeline" icon={I.Activity}><div className="col" style={{ gap: 6, maxHeight: 300, overflowY: 'auto' }}>{events.slice(0, 12).map((e, i) => <div key={i} className="row" style={{ alignItems: 'flex-start', borderBottom: '1px solid var(--line)', paddingBottom: 6 }}><e.icon size={18} className="cyan" style={{ marginTop: 2 }} /><span className="small" style={{ width: 82, flex: 'none' }}>{fmtDate(e.at)}</span><div><div style={{ fontWeight: 600, fontSize: 14 }}>{e.title}</div><div className="small muted">{e.sub}</div></div></div>)}{!events.length && <Empty />}</div></Card>
          <Card title="Vision & IOP Trend" icon={I.BarChart3} right={<Seg options={[{ key: 'va', label: 'Visual Acuity' }, { key: 'iop', label: 'IOP' }, { key: 'rnfl', label: 'RNFL' }]} value={trend} onChange={setTrend} />}>
            <LineChart series={series} labels={labels} height={200} min={trend === 'va' ? 0 : undefined} max={trend === 'va' ? 6 : undefined} fmt={trend === 'va' ? (v) => ['6/60', '6/36', '6/24', '6/18', '6/12', '6/9', '6/6'][Math.round(v)] || '' : (v) => v} yTicks={trend === 'va' ? 6 : 4} />
            <Legend items={[{ name: 'OD (Right Eye)', color: '#22d3ee' }, { name: 'OS (Left Eye)', color: '#e879f9' }]} />
          </Card>
        </div>
        <div className="grid mb" style={{ gridTemplateColumns: '1fr 1.6fr' }}>
          <Card title="AI Clinical Summary" icon="ai" glow>{(ai?.summary || d.summary).map((s) => <Finding key={s} level="info">{s}</Finding>)}<Btn icon={I.Sparkles} onClick={() => nav('/consultation')} style={{ marginTop: 10 }}>Open in Consultation</Btn></Card>
          <Card title="Latest Diagnostic Images" icon={I.FileImage} right={<a style={{ cursor: 'pointer' }} onClick={() => setTab('Diagnostics')}>View All →</a>}>
            <div className="grid g4">{imgs.map((x) => <div key={x.id} className="img-tile">{x.test === 'Fundus Photography' ? <Fundus size={150} cdr={x.results.od.cdr} dr={x.results.od.dr} seed={x.id} style={{ width: '100%', height: 'auto' }} /> : <OctScan cmt={x.results.od.cmt || 250 + (100 - (x.results.od.avg || 95))} seed={x.id} height={130} />}<div className="small" style={{ padding: 6 }}>{x.test} (OD)<br /><span className="muted">{fmtDate(x.createdAt)}</span></div></div>)}{!imgs.length && <Empty>No images</Empty>}</div>
          </Card>
        </div>
        <div className="grid g3">
          <Card title="Recent Prescriptions" icon={I.Pill} right={<a style={{ cursor: 'pointer' }} onClick={() => setTab('Prescriptions')}>View All →</a>}><table className="t"><thead><tr><th>Date</th><th>Prescription</th><th>Duration</th></tr></thead><tbody>{d.prescriptions.slice(0, 3).map((r) => <tr key={r.id}><td className="small">{fmtDate(r.createdAt)}</td><td className="small">{r.items.map((i) => `${i.drug} – ${i.freq}`).join(' · ')}</td><td className="small">{r.items[0]?.duration}</td></tr>)}</tbody></table>{!d.prescriptions.length && <Empty />}</Card>
          <Card title="Treatment Plan" icon={I.Target}>
            {(ai?.glaucoma || ai?.retina || ai?.cataract) ? <>
              {ai.glaucoma && <CheckItem square on={ai.glaucoma.current?.od <= ai.glaucoma.target}>Control IOP (Medical Management)</CheckItem>}
              {ai.retina && ai.retina.severity !== 'ok' && <CheckItem square on={false}>{ai.retina.recommendations[0]}</CheckItem>}
              {d.surgeries.filter((s) => s.status !== 'completed').map((s) => <CheckItem key={s.id} square on={Object.values(s.checklist).every(Boolean)}>{s.procedure} – {s.eye} {s.date ? `(${fmtDate(s.date)})` : '(to schedule)'}</CheckItem>)}
              <CheckItem square on={upcoming.length > 0}>Follow-up scheduled</CheckItem>
            </> : <Empty>No active treatment plan</Empty>}
          </Card>
          <Card title="Upcoming Appointments" icon={I.CalendarDays}><div className="col" style={{ gap: 6 }}>{upcoming.slice(0, 4).map((a) => <div key={a.id} className="row between"><span>{fmtDate(a.date)} · {a.time}</span><span className="small">{a.type}</span><Badge s={a.status}>{a.status}</Badge></div>)}{d.surgeries.filter((s) => s.status === 'scheduled' && s.date >= todayStr()).map((s) => <div key={s.id} className="row between"><span>{fmtDate(s.date)}</span><span className="small row" style={{ gap: 4 }}><I.Scissors size={13} />{s.procedure} ({s.eye})</span><Badge color="purple">Surgery</Badge></div>)}{!upcoming.length && <Empty>No upcoming appointments</Empty>}</div></Card>
        </div>
      </>}
      {tab === 'Eye History' && <Card><div className="kv-list">{[['Conditions', dx], ['Eye history notes', p.eyeHistory || '–'], ['Systemic', p.comorbidities.join(', ') || 'Nil'], ['Allergies', p.allergies], ['Referred by', p.referredBy], ['Registered', fmtDate(p.createdAt)]].map(([k, v]) => [<span key={k}>{k}</span>, <b key={k + 'v'}>{v}</b>])}</div></Card>}
      {tab === 'Consultations' && <Card><table className="t"><thead><tr><th>Date</th><th>Diagnosis</th><th>Notes</th><th>Plan</th></tr></thead><tbody>{d.consultations.map((c) => <tr key={c.id}><td>{fmtDate(c.createdAt)}</td><td>{(c.diagnoses || []).join(', ')}</td><td className="small">{c.subjective}</td><td className="small">{c.plan}</td></tr>)}</tbody></table>{!d.consultations.length && <Empty>No consultations recorded</Empty>}</Card>}
      {tab === 'Vision Records' && <Card><table className="t"><thead><tr><th>Date</th><th>VA OD</th><th>VA OS</th><th>IOP OD</th><th>IOP OS</th><th>Lens</th><th>CCT</th></tr></thead><tbody>{d.screenings.map((s) => <tr key={s.id}><td>{fmtDate(s.createdAt)}</td><td>{s.va?.unaided?.od}</td><td>{s.va?.unaided?.os}</td><td className={s.iop?.od > 21 ? 'red' : ''}>{s.iop?.od}</td><td className={s.iop?.os > 21 ? 'red' : ''}>{s.iop?.os}</td><td>{s.anterior?.lens}</td><td>{s.pachy?.od}/{s.pachy?.os}</td></tr>)}</tbody></table></Card>}
      {tab === 'Diagnostics' && <Card><table className="t"><thead><tr><th>Date</th><th>Test</th><th>Status</th><th>Result</th></tr></thead><tbody>{d.diagnostics.map((x) => <tr key={x.id}><td>{fmtDate(x.createdAt)}</td><td>{x.test}</td><td><Badge s={x.status}>{x.status}</Badge></td><td className="small">{resultText(x)}</td></tr>)}</tbody></table></Card>}
      {tab === 'Prescriptions' && <Card><table className="t"><thead><tr><th>Rx No</th><th>Date</th><th>Items</th><th>Status</th></tr></thead><tbody>{d.prescriptions.map((r) => <tr key={r.id}><td>{r.id}</td><td>{fmtDate(r.createdAt)}</td><td className="small">{r.items.map((i) => `${i.drug} (${i.dose} ${i.freq} × ${i.duration})`).join('; ')}</td><td><Badge s={r.status}>{r.status}</Badge></td></tr>)}</tbody></table></Card>}
      {tab === 'Surgery History' && <Card><table className="t"><thead><tr><th>ID</th><th>Procedure</th><th>Eye</th><th>Date</th><th>IOL</th><th>Status</th></tr></thead><tbody>{d.surgeries.map((s) => <tr key={s.id}><td>{s.id}</td><td>{s.procedure}</td><td>{s.eye}</td><td>{s.date ? fmtDate(s.date) : '–'}</td><td>{s.iol ? `${s.iol.type} ${s.iol.power} D` : '–'}</td><td><Badge s={s.status}>{s.status}</Badge></td></tr>)}</tbody></table>{!d.surgeries.length && <Empty>No surgeries</Empty>}</Card>}
      {tab === 'Billing' && <Card><table className="t"><thead><tr><th>Invoice</th><th>Date</th><th>Type</th><th>Total</th><th>Paid</th><th>Status</th></tr></thead><tbody>{d.invoices.map((i) => <tr key={i.id} className="click" onClick={() => nav('/billing')}><td>{i.id}</td><td>{fmtDate(i.createdAt)}</td><td>{i.type}</td><td>{inr(i.total)}</td><td>{inr(i.payments.reduce((s, x) => s + x.amount, 0))}</td><td><Badge s={i.status}>{i.status}</Badge></td></tr>)}</tbody></table></Card>}
      {tab === 'Follow-ups' && <Card right={<Btn sm icon={I.Plus} onClick={() => setSched(true)}>Schedule</Btn>} title="Appointments" icon={I.CalendarDays}><table className="t"><thead><tr><th>Date</th><th>Time</th><th>Type</th><th>Status</th></tr></thead><tbody>{d.appointments.map((a) => <tr key={a.id}><td>{fmtDate(a.date)}</td><td>{a.time}</td><td>{a.type}</td><td><Badge s={a.status}>{a.status}</Badge></td></tr>)}</tbody></table></Card>}
    </>
  );
}
export function resultText(x) {
  const r = x.results; if (!r) return '–';
  if (x.test === 'OCT - RNFL') return `Avg RNFL OD ${r.od.avg} µm, OS ${r.os.avg} µm`;
  if (x.test.startsWith('OCT')) return `CMT OD ${r.od.cmt} µm, OS ${r.os.cmt} µm`;
  if (x.test.startsWith('Visual')) return `MD OD ${r.od.md} dB, OS ${r.os.md} dB; VFI ${r.od.vfi}/${r.os.vfi}%`;
  if (x.test.startsWith('Fundus')) return `C/D OD ${r.od.cdr}, OS ${r.os.cdr}; DR: ${r.od.dr}/${r.os.dr}`;
  if (x.test.startsWith('Biometry')) return `AL ${r.od.al}/${r.os.al} mm; K ${r.od.k1}/${r.od.k2}`;
  if (x.test === 'Corneal Topography') return `K1 ${r.k1} K2 ${r.k2} Cyl ${r.cyl} @ ${r.axis}°`;
  if (x.test === 'Pachymetry') return `CCT OD ${r.od} µm, OS ${r.os} µm`;
  return r.summary || 'Within normal limits';
}

/* ------------------------------------------------------------------ Appointments */
const SLOTS = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', 'LUNCH', '13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30'];
export function Appointments() {
  const { boot, run, setPatientId } = useApp();
  const nav = useNavigate();
  const [date, setDate] = useState(todayStr());
  const [doc, setDoc] = useState('D1');
  const [view, setView] = useState('Day');
  const [sel, setSel] = useState(null);
  const [book, setBook] = useState(null);
  const [q, setQ] = useState('');
  const [appts] = useApi('/appointments');
  const [patients] = useApi('/patients');
  const [visits] = useApi('/visits?date=today');
  const [qf, setQf] = useState('all');
  if (!appts || !patients || !boot) return <Loading />;
  const pmap = Object.fromEntries(patients.map((p) => [p.id, p]));
  const day = appts.filter((a) => a.date === date);
  const mine = day.filter((a) => a.doctorId === doc && a.status !== 'cancelled');
  const cnt = (s) => day.filter((a) => a.status === s).length;
  const shift = (n) => { const d = new Date(date + 'T00:00'); d.setDate(d.getDate() + n); setDate(d.toLocaleDateString('en-CA')); };
  const selA = sel && appts.find((a) => a.id === sel);
  const noShowRisk = (pid) => appts.filter((a) => a.patientId === pid && a.status === 'no_show').length;
  const docQueue = (visits || []).filter((v) => v.doctorId === doc).map((v) => ({ ...v, wait: minsSince(v.stageTimes[v.stage] || v.createdAt) }));
  const qList = docQueue.filter((v) => qf === 'all' || (qf === 'waiting' && ['screening', 'refraction'].includes(v.stage)) || (qf === 'visit' && v.stage === 'consultation') || (qf === 'done' && ['diagnostics', 'pharmacy', 'billing', 'completed'].includes(v.stage)));
  const followDue = appts.filter((a) => a.date > todayStr() && a.date <= addDays(7) && a.status === 'booked').length;
  const doctors = boot.doctors.filter((d) => d.name.toLowerCase().includes(q.toLowerCase()));
  const weekDays = Array.from({ length: 7 }, (_, i) => { const d = new Date(date + 'T00:00'); d.setDate(d.getDate() + i); return d.toLocaleDateString('en-CA'); });
  const act = (url, msg) => run(() => (url.startsWith('PATCH') ? api.patch(url.slice(6), JSON.parse(msg.body)) : api.post(url)), msg.ok || msg);
  return (
    <>
      <PageHead icon={I.CalendarDays} title="Appointments" sub="Schedule, manage and optimize eye care appointments with AI">
        <Btn primary icon={I.Plus} onClick={() => setBook({ time: SLOTS.find((s) => s !== 'LUNCH' && !mine.some((a) => a.time === s)) || '09:00' })}>New Appointment</Btn>
        <Btn icon={I.User} onClick={() => nav('/queue')}>Walk-in</Btn>
        <Btn icon={I.Send} onClick={() => run(() => api.post('/appointments/remind'), (r) => `${r.count} reminders sent`)}>Send Reminders</Btn>
        <Btn icon={I.Sparkles} onClick={() => { const free = SLOTS.filter((s) => s !== 'LUNCH' && !mine.some((a) => a.time === s)); run(async () => free.length ? `Next best slot for ${boot.doctors.find((d) => d.id === doc).name}: ${free[0]} (${free.length} free today)` : 'Fully booked – suggest next day', (m) => m); }}>AI Optimize</Btn>
      </PageHead>
      <div className="grid g7 mb">
        <Kpi icon={I.CalendarDays} label="Total Appointments" value={day.filter((a) => a.status !== 'cancelled').length} sub={fmtDate(date)} />
        <Kpi icon={I.User} label="Confirmed" value={cnt('confirmed') + cnt('checked_in') + cnt('completed')} />
        <Kpi icon={I.Clock} label="Pending Confirmation" value={cnt('booked')} />
        <Kpi icon={I.XCircle} label="Cancelled" value={cnt('cancelled')} color="var(--red)" />
        <Kpi icon={I.CalendarDays} label="No-show" value={cnt('no_show')} />
        <Kpi icon={I.FileText} label="Follow-ups Due" value={followDue} sub="next 7 days" />
        <Kpi icon={I.Scissors} label="Surgery Consults" value={day.filter((a) => /Pre-op|Cataract|LASIK/.test(a.type)).length} />
      </div>
      <div className="grid" style={{ gridTemplateColumns: '1.9fr 1.1fr' }}>
        <Card>
          <div className="row between mb wrap">
            <Seg options={['Day', 'Week']} value={view} onChange={setView} />
            <div className="row"><Btn sm icon={I.ChevronRight} onClick={() => shift(-1)} style={{ transform: 'scaleX(-1)' }} /><input type="date" className="inp" style={{ width: 160 }} value={date} onChange={(e) => setDate(e.target.value)} /><Btn sm icon={I.ChevronRight} onClick={() => shift(1)} /><Btn sm onClick={() => setDate(todayStr())}>Today</Btn></div>
          </div>
          {view === 'Day' ? <div className="grid" style={{ gridTemplateColumns: '230px 1fr' }}>
            <div className="col"><div className="row between"><b style={{ fontSize: 18 }}>Doctors</b></div><input className="inp" placeholder="Search doctor…" value={q} onChange={(e) => setQ(e.target.value)} />
              {doctors.map((d) => <div key={d.id} className={`agent-card row ${doc === d.id ? 'on' : ''}`} onClick={() => setDoc(d.id)}><Avatar name={d.name} size={36} /><div><div style={{ fontWeight: 600 }}>{d.name}</div><div className="small muted">{d.speciality}</div><div className="small">{day.filter((a) => a.doctorId === d.id && a.status !== 'cancelled').length} booked</div></div></div>)}</div>
            <div>
              <div className="row between mb"><b style={{ fontSize: 18 }}>{boot.doctors.find((d) => d.id === doc)?.name} – Schedule ({fmtDay(date)})</b><span className="small">Total: {SLOTS.length - 1} &nbsp; Booked: {mine.length} &nbsp; <span className="green">Available: {SLOTS.length - 1 - mine.length}</span></span></div>
              <div className="col" style={{ gap: 5 }}>{SLOTS.map((s) => {
                if (s === 'LUNCH') return <div key={s} className="slot lunch">Lunch Break (12:30 PM – 01:30 PM)</div>;
                const a = mine.find((x) => x.time === s);
                return <div key={s} className="row" style={{ gap: 10 }}><span className="small" style={{ width: 60 }}>{s}</span>
                  {a ? <div className={`slot ${sel === a.id ? 'sel' : ''}`} onClick={() => setSel(a.id)}><I.User size={15} /><span className="small muted">{a.patientId}</span><b>{pmap[a.patientId]?.name}</b><span style={{ flex: 1 }} className="small">{a.type}</span><Badge s={a.status}>{a.status === 'checked_in' ? 'In Visit' : a.status}</Badge></div>
                    : <div className="slot free" onClick={() => setBook({ time: s })}><span>Available Slot</span><span className="green">+ Book</span></div>}</div>;
              })}</div>
            </div>
          </div> : <table className="t"><thead><tr><th>Doctor</th>{weekDays.map((d) => <th key={d}>{fmtDay(d)}</th>)}</tr></thead><tbody>{boot.doctors.map((d) => <tr key={d.id}><td>{d.name}</td>{weekDays.map((w) => { const n = appts.filter((a) => a.doctorId === d.id && a.date === w && a.status !== 'cancelled').length; return <td key={w} className="click" onClick={() => { setDoc(d.id); setDate(w); setView('Day'); }}><div className="progress" style={{ height: 6, marginBottom: 3 }}><div style={{ width: `${(n / 14) * 100}%`, background: n > 11 ? 'var(--red)' : 'var(--cyan)' }} /></div>{n}/14</td>; })}</tr>)}</tbody></table>}
        </Card>
        <div className="col" style={{ gap: 14 }}>
          <Card title={`Today's Queue – ${boot.doctors.find((d) => d.id === doc)?.name}`} icon={I.Users} right={<span className="small">{docQueue.length} Patients</span>}>
            <div className="row mb" style={{ gap: 6 }}>{[['all', `All (${docQueue.length})`], ['waiting', 'Waiting'], ['visit', 'In Visit'], ['done', 'Completed']].map(([k, l]) => <button key={k} className={`chip ${qf === k ? 'on' : ''}`} onClick={() => setQf(k)}>{l}</button>)}</div>
            <table className="t"><thead><tr><th>Token</th><th>Patient</th><th>Wait</th><th>Status</th></tr></thead><tbody>{qList.slice(0, 6).map((v) => <tr key={v.id} className="click" onClick={() => { setPatientId(v.patientId); nav('/journey'); }}><td><Badge color="cyan">{v.token}</Badge></td><td>{pmap[v.patientId]?.name}</td><td>{v.stage === 'completed' ? '–' : `${v.wait} min`}</td><td><Badge s={v.stage}>{v.stage}</Badge></td></tr>)}</tbody></table>{!qList.length && <Empty>No patients</Empty>}
          </Card>
          <Card title="Appointment Details" icon={I.CalendarDays}>
            {selA ? <>
              <div className="row"><Avatar name={pmap[selA.patientId]?.name} size={60} /><div style={{ flex: 1 }}><b style={{ fontSize: 18 }}>{pmap[selA.patientId]?.name}</b><div className="small muted">{selA.patientId} · {ageOf(pmap[selA.patientId]?.dob)} yrs · {pmap[selA.patientId]?.gender}</div><div className="small">{pmap[selA.patientId]?.phone}</div></div><div style={{ textAlign: 'right' }}><Badge s={selA.status}>{selA.status}</Badge><div className="small mt">{fmtDate(selA.date)} {selA.time}</div><div className="small">{selA.type}</div></div></div>
              <div className="row wrap mt" style={{ gap: 6 }}>{pmap[selA.patientId]?.conditions.map((c) => <Badge key={c} color="purple">{c}</Badge>)}{noShowRisk(selA.patientId) > 0 && <Badge color="red">No-show history: {noShowRisk(selA.patientId)}</Badge>}</div>
              <div className="row wrap mt" style={{ gap: 6 }}>
                {selA.date === todayStr() && ['booked', 'confirmed'].includes(selA.status) && <Btn sm primary icon={I.LogIn} onClick={() => run(() => api.post(`/appointments/${selA.id}/checkin`), (r) => `Checked in – token ${r.visit.token}`)}>Check-in</Btn>}
                {selA.status === 'booked' && <Btn sm icon={I.Check} onClick={() => run(() => api.patch(`/appointments/${selA.id}`, { status: 'confirmed' }), 'Confirmed')}>Confirm</Btn>}
                {['booked', 'confirmed'].includes(selA.status) && <Btn sm danger icon={I.X} onClick={() => run(() => api.patch(`/appointments/${selA.id}`, { status: 'cancelled' }), 'Appointment cancelled')}>Cancel</Btn>}
                {['booked', 'confirmed'].includes(selA.status) && selA.date <= todayStr() && <Btn sm onClick={() => run(() => api.patch(`/appointments/${selA.id}`, { status: 'no_show' }), 'Marked no-show')}>No-show</Btn>}
                <Btn sm icon={I.User} onClick={() => { setPatientId(selA.patientId); nav('/patient360'); }}>Open Patient 360</Btn>
                <Btn sm icon={I.FileImage} onClick={() => { setPatientId(selA.patientId); nav('/diagnostics'); }}>Order Diagnostics</Btn>
              </div>
            </> : <Empty>Select an appointment to see details</Empty>}
          </Card>
          <Card title="AI Appointment Insights" icon="ai" glow>
            <Finding level="info">{followDue} follow-up patients due this week awaiting confirmation – <a style={{ cursor: 'pointer' }} onClick={() => run(() => api.post('/appointments/remind'), (r) => `${r.count} reminders sent`)}>send reminders?</a></Finding>
            {(() => { const risky = mine.filter((a) => noShowRisk(a.patientId) > 0 && ['booked', 'confirmed'].includes(a.status)); return <Finding level={risky.length ? 'warn' : 'ok'}>{risky.length ? `No-show risk: ${risky.length} patients (${risky.slice(0, 3).map((a) => pmap[a.patientId]?.name.split(' ')[1]).join(', ')}) – auto-confirm call?` : 'No high no-show risk patients on this schedule'}</Finding>; })()}
            <Finding level="ok">Doctor utilization: {Math.round((mine.length / (SLOTS.length - 1)) * 100)}% ({mine.length}/{SLOTS.length - 1} slots)</Finding>
          </Card>
        </div>
      </div>
      {book && <BookModal date={date} doctorId={doc} time={book.time} onClose={() => setBook(null)} taken={mine.map((a) => a.time)} />}
    </>
  );
}
function BookModal({ date, doctorId, time, onClose, taken }) {
  const { boot, run } = useApp();
  const [f, setF] = useState({ date, doctorId, time, type: 'OP - Review', patientId: null });
  const [pick, setPick] = useState(false);
  const [pt] = useApi(f.patientId ? `/patients/${f.patientId}` : null);
  return (
    <Modal title="Book Appointment" icon={I.CalendarDays} onClose={onClose}>
      <div className="row mb"><b>Patient:</b>{pt ? <span>{pt.name} ({pt.id})</span> : <span className="muted">none selected</span>}<Btn sm icon={I.Search} onClick={() => setPick(true)}>Select Patient</Btn></div>
      <div className="grid g2"><Select label="Doctor" value={f.doctorId} onChange={(v) => setF({ ...f, doctorId: v })} options={boot.doctors.map((d) => ({ value: d.id, label: d.name }))} /><Input label="Date" type="date" value={f.date} onChange={(v) => setF({ ...f, date: v })} /><Select label="Time" value={f.time} onChange={(v) => setF({ ...f, time: v })} options={SLOTS.filter((s) => s !== 'LUNCH').map((s) => ({ value: s, label: s + (taken.includes(s) && f.date === date && f.doctorId === doctorId ? ' (booked)' : '') }))} /><Select label="Visit Type" value={f.type} onChange={(v) => setF({ ...f, type: v })} options={['OP - Review', 'Cataract Evaluation', 'Glaucoma Follow-up', 'IOP Check', 'Retina Review (OCT)', 'Diabetic Eye Check', 'Post-op Review (Cataract)', 'Cataract - Pre-op', 'Refraction', 'Second Opinion', 'General Checkup']} /></div>
      <div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary disabled={!f.patientId} onClick={async () => { const r = await run(() => api.post('/appointments', f), 'Appointment booked'); if (r) onClose(); }}>Book</Btn></div>
      {pick && <PatientPicker onClose={() => setPick(false)} onPick={(id) => setF((o) => ({ ...o, patientId: id }))} />}
    </Modal>
  );
}

/* ------------------------------------------------------------------ OP Queue */
export function OPQueue() {
  const { boot, run, setPatientId } = useApp();
  const nav = useNavigate();
  const now = useNow(15000);
  const [visits] = useApi('/visits?date=today', { interval: 15000 });
  const [patients] = useApi('/patients');
  const [tab, setTab] = useState('live');
  const [dept, setDept] = useState('All');
  const [auto, setAuto] = useState(true);
  const [walk, setWalk] = useState(false);
  const [menu, setMenu] = useState(null);
  const [held, setHeld] = useState(() => localStorage.getItem('queueHeld') === '1');
  if (!visits || !patients || !boot) return <Loading />;
  const pmap = Object.fromEntries(patients.map((p) => [p.id, p]));
  const wait = (v) => minsSince(v.stageTimes[v.stage] || v.createdAt, now);
  const active = visits.filter((v) => v.stage !== 'completed');
  const by = (s) => visits.filter((v) => v.stage === s).length;
  const waits = active.map(wait); const avgWait = waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : 0;
  let rows = active.filter((v) => dept === 'All' || v.dept === dept).sort((a, b) => (b.priority === 'VIP') - (a.priority === 'VIP') || wait(b) - wait(a));
  if (tab === 'dept') rows = [...rows].sort((a, b) => a.dept.localeCompare(b.dept));
  if (tab === 'doctor') rows = [...rows].sort((a, b) => a.doctorId.localeCompare(b.doctorId));
  const NEXT = { registration: 'Screening', screening: 'Refraction', refraction: 'Consultation', consultation: 'Diagnostics', diagnostics: 'Prescription', pharmacy: 'Billing', billing: 'Completed' };
  const calling = [...visits].filter((v) => v.stage === 'consultation').sort((a, b) => new Date(b.stageTimes.consultation) - new Date(a.stageTimes.consultation))[0];
  const deptRows = DEPTS.map((d) => { const vs = active.filter((v) => v.dept === d); return { d, n: vs.length, avg: vs.length ? Math.round(vs.map(wait).reduce((a, b) => a + b, 0) / vs.length) : 0 }; });
  const worst = [...deptRows].sort((a, b) => b.avg - a.avg)[0];
  const flow = ['registration', 'screening', 'consultation', 'diagnostics', 'pharmacy', 'completed'].map((s) => ({ s, n: visits.filter((v) => v.stageTimes[s]).length }));
  const stageIcon = { screening: I.Eye, refraction: I.Glasses, consultation: I.Stethoscope, diagnostics: I.FileImage, pharmacy: I.Pill, billing: I.Receipt };
  return (
    <>
      <PageHead icon={I.ListOrdered} title="OP Queue Management" sub="Real-time patient flow, token management and consultation queue for outpatient services">
        <Btn primary icon={I.UserPlus} onClick={() => setWalk(true)}>New Token (Walk-in)</Btn>
        <Btn icon={I.ArrowLeftRight} onClick={() => setMenu(rows[0] ? { v: rows[0], reassign: true } : null)}>Re-assign</Btn>
        <Btn icon={held ? I.Play : I.Pause} onClick={() => { setHeld(!held); localStorage.setItem('queueHeld', held ? '0' : '1'); }}>{held ? 'Resume Queue' : 'Hold Queue'}</Btn>
      </PageHead>
      {held && <div className="alert-box mb"><b>Queue on hold</b> – token calling is paused. Patients can still be registered.</div>}
      <div className="grid g7 mb">
        <Kpi icon={I.Users} label="Total OP Patients" value={visits.length} />
        <Kpi icon={I.Clock} label="In Queue" value={active.length} />
        <Kpi icon={I.Eye} label="In Screening" value={by('screening') + by('refraction')} />
        <Kpi icon={I.Stethoscope} label="In Consultation" value={by('consultation')} />
        <Kpi icon={I.FileImage} label="In Diagnostics" value={by('diagnostics')} />
        <Kpi icon={I.CheckCircle2} label="Completed" value={by('completed')} />
        <Kpi icon={I.Timer} label="Avg. Wait Time" value={`${avgWait} min`} color={avgWait > 20 ? 'var(--orange)' : undefined} />
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '2.6fr 1fr' }}>
        <Card>
          <div className="row between mb wrap"><Seg options={[{ key: 'live', label: 'Live Queue' }, { key: 'dept', label: 'By Department' }, { key: 'doctor', label: 'By Doctor' }]} value={tab} onChange={setTab} />
            <div className="row"><select className="inp" style={{ width: 170 }} value={dept} onChange={(e) => setDept(e.target.value)}><option>All</option>{DEPTS.map((d) => <option key={d}>{d}</option>)}</select><span className="small row" style={{ gap: 6 }}><I.RefreshCw size={14} />Auto Refresh (15s)</span><Toggle on={auto} onClick={() => setAuto(!auto)} /></div></div>
          <table className="t"><thead><tr><th>Token</th><th>Patient</th><th>UHID</th><th>Age / Gender</th><th>Department</th><th>Doctor</th><th>Current Stage</th><th>Wait Time</th><th>Next</th><th>Actions</th></tr></thead><tbody>
            {rows.map((v) => { const p = pmap[v.patientId]; const Ic = stageIcon[v.stage] || I.Clock; return <tr key={v.id}>
              <td><Badge color="cyan">{v.token}</Badge>{v.priority === 'VIP' && <Badge color="yellow">VIP</Badge>}</td>
              <td className="click" onClick={() => { setPatientId(v.patientId); nav('/journey'); }}><div className="row"><Avatar name={p?.name} size={30} />{p?.name}</div></td>
              <td className="small">{v.patientId}</td><td>{ageOf(p?.dob)} / {p?.gender?.[0]}</td><td>{v.dept}</td><td className="small">{boot.doctors.find((d) => d.id === v.doctorId)?.name}</td>
              <td><Badge s={v.stage}><span className="row" style={{ gap: 4 }}><Ic size={13} />{STAGE_LABEL[v.stage]}</span></Badge></td>
              <td className={wait(v) > 30 ? 'red' : ''}>{wait(v)} min</td><td>{NEXT[v.stage]}</td>
              <td><div className="row" style={{ gap: 4 }}><button className="play-btn" title={`Move to ${NEXT[v.stage]}`} disabled={held} onClick={() => run(() => api.post(`/visits/${v.id}/advance`), `${v.token} → ${NEXT[v.stage]}`)}><I.Play size={14} /></button><button className="icon-btn" onClick={() => setMenu({ v })}><I.LayoutGrid size={16} /></button></div></td>
            </tr>; })}
          </tbody></table>
          {!rows.length && <Empty>No patients waiting</Empty>}
        </Card>
        <div className="col" style={{ gap: 14 }}>
          <Card title="Queue Overview" icon={I.LayoutGrid}>
            <div className="row" style={{ gap: 12 }}><Donut size={130} data={[['Waiting', active.filter((v) => v.stage === 'registration' || v.stage === 'billing' || v.stage === 'pharmacy').length, '#22d3ee'], ['Screening', by('screening') + by('refraction'), '#3b82f6'], ['Consultation', by('consultation'), '#a78bfa'], ['Diagnostics', by('diagnostics'), '#22c55e'], ['Completed', by('completed'), '#94a3b8']].map(([label, value, color]) => ({ label, value, color }))} center={visits.length} sub="Patients" />
              <div className="col small" style={{ gap: 4 }}>{[['Pharmacy/Billing', by('pharmacy') + by('billing'), '#22d3ee'], ['Screening', by('screening') + by('refraction'), '#3b82f6'], ['Consultation', by('consultation'), '#a78bfa'], ['Diagnostics', by('diagnostics'), '#22c55e'], ['Completed', by('completed'), '#94a3b8']].map(([l, n, c]) => <span key={l} className="row" style={{ gap: 6 }}><span className="sw" style={{ background: c }} />{l} <b style={{ marginLeft: 'auto' }}>{n} ({Math.round((n / Math.max(1, visits.length)) * 100)}%)</b></span>)}</div></div>
          </Card>
          <Card title="Department Queue" icon={I.Building2}><table className="t"><thead><tr><th>Department</th><th>In Queue</th><th>Avg. Wait</th></tr></thead><tbody>{deptRows.map((r) => <tr key={r.d} className="click" onClick={() => setDept(r.d)}><td>{r.d}</td><td>{r.n}</td><td className={r.avg > 20 ? 'orange' : ''}>{r.avg} min</td></tr>)}</tbody></table></Card>
        </div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: '1.6fr 1fr 1fr 1.3fr' }}>
        <Card title="Patient Flow (Today)" icon={I.Workflow}><div className="row" style={{ gap: 6 }}>{flow.map((f, i) => { const Ic = STAGE_ICON[f.s]; return <div key={f.s} className="row" style={{ flex: 1, gap: 4 }}><div className="statbox" style={{ flex: 1 }}><Ic className="cyan" /><div className="l">{STAGE_LABEL[f.s]}</div><div className="v">{f.n}</div></div>{i < flow.length - 1 && <I.ChevronRight size={14} className="muted" />}</div>; })}</div></Card>
        <Card title="Live Token Display (OP)" icon={I.Volume2}><div className="token-display">{calling ? <><div className="tok">{calling.token}</div><div>{boot.doctors.find((d) => d.id === calling.doctorId)?.room}</div><div className="small muted">{pmap[calling.patientId]?.name}</div></> : <div className="muted">No token called</div>}</div>
          <Btn sm icon={I.Volume2} disabled={held} style={{ marginTop: 8 }} onClick={() => { const next = rows.find((v) => ['screening', 'refraction'].includes(v.stage)); if (next) run(() => api.post(`/visits/${next.id}/advance`, { to: 'consultation' }), `Calling ${next.token} to consultation`); }}>Call Next</Btn></Card>
        <Card title="Room Status" icon={I.DoorOpen}><div className="col" style={{ gap: 6 }}>{boot.doctors.map((d) => { const inUse = visits.some((v) => v.doctorId === d.id && v.stage === 'consultation'); return <div key={d.id} className="row between"><span className="small">{d.room}</span><Badge color={inUse ? 'green' : 'cyan'}>{inUse ? 'In Use' : 'Available'}</Badge></div>; })}</div></Card>
        <Card title="AI Queue Insights" icon="ai" glow>
          {worst && worst.avg > 0 && <Finding level={worst.avg > 15 ? 'warn' : 'ok'}>Highest wait in {worst.d} ({worst.avg} min){worst.avg > 15 ? ' – consider opening one more screening slot.' : '.'}</Finding>}
          <Finding level="info">{active.length} patients currently in the hospital; {by('completed')} visits completed.</Finding>
          <Finding level={active.filter((v) => v.priority === 'VIP').length ? 'warn' : 'ok'}>{active.filter((v) => v.priority === 'VIP').length} VIP / priority patients in queue.</Finding>
          <Finding level={active.filter((v) => wait(v) > 30).length ? 'high' : 'ok'}>{active.filter((v) => wait(v) > 30).length} patients waiting more than 30 min.</Finding>
        </Card>
      </div>
      {walk && <WalkInModal onClose={() => setWalk(false)} />}
      {menu && <Modal title={`${menu.v.token} – ${pmap[menu.v.patientId]?.name}`} icon={I.Settings} onClose={() => setMenu(null)}>
        <div className="small muted mb">Re-assign doctor</div>
        <div className="grid g2">{boot.doctors.map((d) => <button key={d.id} className={`chip ${menu.v.doctorId === d.id ? 'on' : ''}`} onClick={async () => { await run(() => api.post(`/visits/${menu.v.id}/reassign`, { doctorId: d.id }), `Re-assigned to ${d.name}`); setMenu(null); }}>{d.name} · {d.dept}</button>)}</div>
        <div className="small muted mt mb">Move to stage</div>
        <div className="row wrap" style={{ gap: 6 }}>{STAGES.slice(1).map((s) => <button key={s} className={`chip ${menu.v.stage === s ? 'on' : ''}`} onClick={async () => { await run(() => api.post(`/visits/${menu.v.id}/advance`, { to: s }), `${menu.v.token} → ${STAGE_LABEL[s]}`); setMenu(null); }}>{STAGE_LABEL[s]}</button>)}</div>
        <div className="row mt"><Btn onClick={async () => { await run(() => api.patch(`/visits/${menu.v.id}`, { priority: menu.v.priority === 'VIP' ? 'Normal' : 'VIP' }), 'Priority updated'); setMenu(null); }}>{menu.v.priority === 'VIP' ? 'Remove priority' : 'Mark as Priority / VIP'}</Btn>{STAGE_ROUTE[menu.v.stage] && <Btn primary onClick={() => { setPatientId(menu.v.patientId); nav(STAGE_ROUTE[menu.v.stage]); }}>Open {STAGE_LABEL[menu.v.stage]}</Btn>}</div>
      </Modal>}
    </>
  );
}
function WalkInModal({ onClose }) {
  const { boot, run } = useApp();
  const nav = useNavigate();
  const [pid, setPid] = useState(null); const [pick, setPick] = useState(true);
  const [dept, setDept] = useState('General'); const [priority, setPriority] = useState('Normal');
  const [pt] = useApi(pid ? `/patients/${pid}` : null);
  useEffect(() => { if (pt) setDept(pt.dept); }, [pt]);
  return (
    <Modal title="New Token (Walk-in)" icon={I.UserPlus} onClose={onClose}>
      <div className="row mb"><b>Patient:</b>{pt ? `${pt.name} (${pt.id})` : <span className="muted">Select an existing patient</span>}<Btn sm icon={I.Search} onClick={() => setPick(true)}>Select</Btn><Btn sm icon={I.UserPlus} onClick={() => nav('/registration')}>Register New</Btn></div>
      <div className="grid g2"><Select label="Department" value={dept} onChange={setDept} options={DEPTS} /><Select label="Priority" value={priority} onChange={setPriority} options={['Normal', 'VIP']} /></div>
      <div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary disabled={!pid} onClick={async () => { const v = await run(() => api.post('/visits', { patientId: pid, dept, priority, doctorId: boot.doctors.find((d) => d.dept === dept)?.id }), (v) => `Token ${v.token} issued`); if (v) onClose(); }}>Issue Token</Btn></div>
      {pick && <PatientPicker onClose={() => setPick(false)} onPick={setPid} />}
    </Modal>
  );
}

/* ------------------------------------------------------------------ Patient Journey */
export function Journey() {
  const { boot, run, setPatientId, patientId } = useApp();
  const nav = useNavigate();
  const now = useNow(15000);
  const [visits] = useApi('/visits?date=today');
  const [patients] = useApi('/patients');
  const [dx] = useApi('/diagnostics?status=in_progress');
  const [picker, setPicker] = useState(false);
  if (!visits || !patients || !boot) return <Loading />;
  const pmap = Object.fromEntries(patients.map((p) => [p.id, p]));
  const v = visits.find((x) => x.patientId === patientId) || visits.filter((x) => x.stage !== 'completed').sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))[0];
  if (!v) return <Empty>No visits today</Empty>;
  const p = pmap[v.patientId]; const doc = boot.doctors.find((d) => d.id === v.doctorId);
  const avgDur = {}; STAGES.forEach((s, i) => { const n = STAGES[i + 1]; const ds = visits.filter((x) => x.stageTimes[s] && x.stageTimes[n]).map((x) => (new Date(x.stageTimes[n]) - new Date(x.stageTimes[s])) / 60000); avgDur[s] = ds.length ? Math.round(ds.reduce((a, b) => a + b, 0) / ds.length) : 10; });
  const curIdx = STAGES.indexOf(v.stage);
  const remaining = STAGES.slice(curIdx, 7).reduce((s, st) => s + avgDur[st], 0) - (v.stage !== 'completed' ? Math.min(avgDur[v.stage], minsSince(v.stageTimes[v.stage], now)) : 0);
  const total = minsSince(v.createdAt, now);
  const doneAt = v.stageTimes.completed ? Math.round((new Date(v.stageTimes.completed) - new Date(v.createdAt)) / 60000) : null;
  const fmtM = (m) => (m >= 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m} min`);
  const inStage = v.stage === 'completed' ? 100 : Math.min(95, Math.round((minsSince(v.stageTimes[v.stage], now) / Math.max(1, avgDur[v.stage])) * 100));
  const dxRun = (dx || []).find((x) => x.patientId === v.patientId);
  const sla = 120; const onTrack = (doneAt ?? total + remaining) <= sla;
  const others = visits.filter((x) => x.id !== v.id && x.stage !== 'completed').slice(0, 6);
  return (
    <>
      <PageHead icon={I.Route} title="Patient Journey" sub="Real-time tracking of patient flow from registration to completion">
        <Btn primary icon={I.Plus} onClick={() => setPicker(true)}>Live View – Select Patient</Btn>
        <Btn icon={I.CalendarDays} onClick={() => nav('/queue')}>All Patients</Btn>
        <Btn icon={I.BarChart3} onClick={() => nav('/analytics')}>Journey Analytics</Btn>
        {v.stage !== 'completed' && <Btn icon={I.ChevronRight} onClick={() => run(() => api.post(`/visits/${v.id}/advance`), (r) => `Moved to ${STAGE_LABEL[r.stage]}`)}>Advance Stage</Btn>}
      </PageHead>
      {picker && <PatientPicker onClose={() => setPicker(false)} onPick={setPatientId} candidates={visits.map((x) => ({ ...pmap[x.patientId], sub: `${x.token} · ${STAGE_LABEL[x.stage]}` }))} />}
      <Card className="mb">
        <div className="row wrap" style={{ gap: 28 }}>
          <div className="pt-head"><Avatar name={p.name} src={p.photo} size={64} /><div><div className="row"><h3>{p.name}</h3><Badge color={v.stage === 'completed' ? 'gray' : 'green'}>{v.stage === 'completed' ? 'Completed' : 'In Progress'}</Badge></div><div className="row small muted" style={{ gap: 10, marginTop: 4 }}><span className="badge b-gray">UHID {p.id}</span><span>{ageOf(p.dob)} yrs / {p.gender}</span><span>{p.phone}</span></div></div></div>
          {[['Visit Type', `OP – ${v.type}`], ['Department', v.dept], ['Doctor', doc?.name], ['Token', v.token], ['Start Time', fmtTime(v.createdAt)], ['Total Time', fmtM(doneAt ?? total)]].map(([k, val]) => <div key={k}><div className="small muted">{k}</div><b>{val}</b></div>)}
        </div>
      </Card>
      <div className="row mb jstages" style={{ gap: 6 }}>{STAGES.map((s, i) => { const Ic = STAGE_ICON[s]; const done = i < curIdx || (s === 'completed' && v.stage === 'completed'); const cur = i === curIdx && s !== 'completed'; const skipped = i < curIdx && !v.stageTimes[s]; return <div key={s} className="row" style={{ flex: 1, gap: 6 }}><div className={`jstage ${done ? 'done' : ''} ${cur ? 'cur' : ''}`} onClick={() => STAGE_ROUTE[s] && (setPatientId(v.patientId), nav(STAGE_ROUTE[s]))}>{done && !skipped && <I.CheckCircle2 className="jcheck" />}<Ic size={28} className={cur ? 'cyan' : ''} /><div style={{ fontWeight: 600 }}>{STAGE_LABEL[s]}</div><div className="small">{cur ? <span className="cyan">In Progress<br />Since {fmtTime(v.stageTimes[s])}</span> : skipped ? 'Skipped' : v.stageTimes[s] ? fmtTime(v.stageTimes[s]) : 'Pending'}</div></div>{i < 7 && <I.ChevronRight className="cyan" size={18} />}</div>; })}</div>
      <div className="grid mb" style={{ gridTemplateColumns: '1.1fr 1.7fr 1.1fr 1.2fr' }}>
        <Card title="Journey Details" icon={I.Route}><div className="vtl">{STAGES.map((s, i) => { const t = v.stageTimes[s]; const n = v.stageTimes[STAGES.slice(i + 1).find((x) => v.stageTimes[x])]; const dur = t && n ? Math.round((new Date(n) - new Date(t)) / 60000) : null; return <div key={s} className={i < curIdx || v.stage === 'completed' ? 'done' : i === curIdx ? 'cur' : ''}><div className="row between"><b style={{ fontSize: 14 }}>{STAGE_LABEL[s]}{i === curIdx && s !== 'completed' ? ' (Current)' : ''}</b><span className="small">{t ? fmtTime(t) : '–'}</span></div><div className="row between small muted"><span>{{ registration: 'Patient registered, UHID generated', screening: 'Vision, IOP and preliminary tests', refraction: 'Auto & subjective refraction', consultation: `Doctor consultation with ${doc?.name}`, diagnostics: 'Investigations & imaging', pharmacy: 'Treatment & medication plan', billing: 'Consultation, tests and medications', completed: 'Patient visit completed' }[s]}</span><span>{dur != null ? `(${dur} min)` : i === curIdx && t ? `(${minsSince(t, now)} min+)` : ''}</span></div></div>; })}</div></Card>
        <Card title={`Current Stage – ${STAGE_LABEL[v.stage]}`} icon={I.FileImage} right={<Badge color="green">{v.stage === 'completed' ? 'Done' : 'In Progress'}</Badge>}>
          <div className="row" style={{ gap: 16, alignItems: 'stretch' }}>
            <div style={{ width: '48%' }} className="img-tile">{v.stage === 'diagnostics' ? <OctScan cmt={270} seed={v.id} height={140} /> : <div className="row" style={{ height: 140, justifyContent: 'center', background: 'var(--panel2)' }}>{(() => { const Ic = STAGE_ICON[v.stage]; return <Ic size={70} className="cyan" />; })()}</div>}<span className="lbl">{v.stage === 'diagnostics' ? 'OD' : doc?.room}</span></div>
            <div style={{ flex: 1 }}><b style={{ fontSize: 18 }}>{v.stage === 'diagnostics' ? (dxRun?.test || 'Investigations') : STAGE_LABEL[v.stage]}</b><div className="row between small mt"><span>{v.stage === 'completed' ? 'Visit complete' : 'In progress…'}</span><span>{inStage}%</span></div><Progress value={inStage} /><div className="small muted mt">Avg. time at this stage today: {avgDur[v.stage]} min</div>
              {STAGE_ROUTE[v.stage] && <Btn sm primary style={{ marginTop: 10 }} onClick={() => { setPatientId(v.patientId); nav(STAGE_ROUTE[v.stage]); }}>Open {STAGE_LABEL[v.stage]} →</Btn>}</div>
          </div>
        </Card>
        <Card title="Next Steps" icon={I.Target}><div className="col" style={{ gap: 8 }}>{STAGES.slice(curIdx, 7).map((s) => <div key={s} className="row"><span className="check"><span className="box" /></span><span style={{ flex: 1 }}>{s === v.stage ? `Complete ${STAGE_LABEL[s]}` : STAGE_LABEL[s]}</span><span className="small muted">(≈ {avgDur[s]} min)</span></div>)}{v.stage === 'completed' && <Finding>Journey complete</Finding>}</div></Card>
        <Card title="Other Patients in Journey (Live)" icon={I.Users}><div className="col" style={{ gap: 6 }}>{others.map((o) => <div key={o.id} className="row click-row" onClick={() => setPatientId(o.patientId)}><Badge color="cyan">{o.token}</Badge><span style={{ flex: 1 }}>{pmap[o.patientId]?.name}</span><Badge s={o.stage}>{STAGE_LABEL[o.stage]}</Badge><span className="small muted">{minsSince(o.stageTimes[o.stage], now)} min</span></div>)}</div></Card>
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1.6fr 1fr 1fr' }}>
        <Card title="Patient Location (Live)" icon={I.MapPin} right={<span className="small">Ground Floor</span>}><FloorMap stage={v.stage} /></Card>
        <Card title="Assigned Staff & Tasks" icon={I.Users}><div className="col"><div className="row"><Avatar name={doc?.name} size={44} /><div style={{ flex: 1 }}><b>{doc?.name}</b><div className="small muted">Consultant – {doc?.speciality}</div></div><Badge color={v.stage === 'consultation' ? 'green' : 'blue'}>{v.stage === 'consultation' ? 'In Progress' : STAGES.indexOf(v.stage) < 3 ? 'Next Review' : 'Reviewed'}</Badge></div>{v.stage === 'diagnostics' && <div className="row"><Avatar name="Priya S." size={44} /><div style={{ flex: 1 }}><b>Diagnostic Technician</b><div className="small muted">{dxRun?.test || 'Imaging'}</div></div><Badge color="green">In Progress</Badge></div>}</div></Card>
        <Card title="Journey Insights" icon="ai" glow>
          <Finding level={onTrack ? 'ok' : 'warn'}>Patient is {onTrack ? 'on-track' : 'at risk of SLA breach'} (Total ETA: ~{Math.max(0, Math.round(remaining))} min).</Finding>
          <Finding level={minsSince(v.stageTimes[v.stage], now) <= avgDur[v.stage] * 1.3 ? 'ok' : 'warn'}>{STAGE_LABEL[v.stage]} time {minsSince(v.stageTimes[v.stage], now) <= avgDur[v.stage] * 1.3 ? 'within' : 'above'} today's average ({avgDur[v.stage]} min).</Finding>
          <Finding level="info">{visits.filter((x) => x.stage === 'billing').length} patients at billing now.</Finding>
        </Card>
      </div>
      <Card title="Journey Summary" icon={I.Users}><div className="grid g5">{[['Total Time (So Far)', fmtM(doneAt ?? total), I.Clock], ['Estimated Completion', v.stage === 'completed' ? 'Done' : `~${Math.max(0, Math.round(remaining))} min`, I.Hourglass], ['Expected Total Time', `~${fmtM(Math.round((doneAt ?? total) + (v.stage === 'completed' ? 0 : Math.max(0, remaining))))}`, I.TrendingUp], ['SLA Target', '≤ 2 hr', I.Target], ['Journey Status', onTrack ? 'On Track' : 'Delayed', I.CheckCircle2]].map(([l, val, Ic]) => <div key={l} className="row"><Ic size={34} className="cyan" /><div><div className="small muted">{l}</div><div style={{ fontSize: 22, fontWeight: 700 }} className={l === 'Journey Status' ? (onTrack ? 'green' : 'orange') : ''}>{val}</div></div></div>)}</div></Card>
    </>
  );
}
function FloorMap({ stage }) {
  const rooms = [['registration', 'Registration', 20, 110], ['screening', 'Screening', 120, 50], ['refraction', 'Refraction', 210, 130], ['consultation', 'Consultation', 300, 20], ['diagnostics', 'Diagnostics', 300, 120], ['pharmacy', 'Prescription', 420, 90], ['billing', 'Billing', 510, 90]];
  const cur = rooms.find((r) => r[0] === stage) || rooms.at(-1);
  return <svg viewBox="0 0 620 200" width="100%">{rooms.map(([k, l, x, y], i) => <g key={k}><rect x={x} y={y} width="90" height="60" rx="6" fill={k === stage ? 'rgba(34,211,238,0.18)' : 'rgba(30,58,90,0.6)'} stroke={k === stage ? '#22d3ee' : '#1e3a5a'} strokeWidth={k === stage ? 2 : 1} /><text x={x + 45} y={y + 26} textAnchor="middle" fill="#fff" fontSize="16" fontWeight="700">{i + 1}</text><text x={x + 45} y={y + 44} textAnchor="middle" fill="#cbd5e1" fontSize="11">{l}</text></g>)}{rooms.slice(0, -1).map(([, , x, y], i) => <line key={i} x1={x + 90} y1={y + 30} x2={rooms[i + 1][2]} y2={rooms[i + 1][3] + 30} stroke="#22d3ee" strokeDasharray="4 4" opacity="0.5" />)}<g transform={`translate(${cur[2] + 45},${cur[3] - 4})`}><path d="M0,0 C-10,-14 -10,-26 0,-26 C10,-26 10,-14 0,0z" fill="#22d3ee" /><circle cy="-18" r="4" fill="#04223a" /></g></svg>;
}
