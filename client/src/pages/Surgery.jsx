import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import * as I from 'lucide-react';
import { api, useApi, useApp, inr, fmtTime, fmtDate, fmtDay, todayStr, addDays, minsSince, ageOf, useNow } from '../api';
import { PageHead, Card, Kpi, Badge, Btn, Avatar, Finding, Loading, Empty, Seg, Input, Select, CheckItem, Modal, PatientPicker, Progress } from '../components/ui';
import { LineChart, Legend, Ring, Funnel } from '../components/charts';
import { EyePhoto } from '../components/imaging';

const CHECK = [['consent', 'Consent (Surgery & Anesthesia)'], ['biometry', 'Biometry (AL, K, ACD)'], ['iol', 'IOL Power Calculation'], ['investigations', 'Investigations (CBC, RBS, ECG)'], ['fitness', 'Anesthesia Fitness']];
const PROCS = ['Phaco + IOL', 'Pterygium Excision', 'DCR', 'Trabeculectomy', 'Vitrectomy', 'Anti-VEGF Injection'];
const INTRA = [['timeIn', 'Time In OT'], ['incision', 'Incision Made'], ['phaco', 'Phaco Completed'], ['iol', 'IOL Implantation'], ['completed', 'Surgery Completed']];
const TEAM = { D1: ['Dr. Nithya', 'Dr. Praveen', 'Ms. Devi', 'Mr. Suresh'], D2: ['Dr. Kavya', 'Dr. Praveen', 'Ms. Anu', 'Mr. Ravi'], D3: ['Dr. Nithya', 'Dr. Praveen', 'Ms. Devi', 'Mr. Ravi'] };

function useSurgData() {
  const [surg] = useApi('/surgeries');
  const [patients] = useApi('/patients');
  const { boot } = useApp();
  return useMemo(() => {
    if (!surg || !patients || !boot) return null;
    const pm = Object.fromEntries(patients.map((p) => [p.id, p]));
    const dm = Object.fromEntries(boot.doctors.map((d) => [d.id, d]));
    return { surg, pm, dm, today: surg.filter((s) => s.date === todayStr()).sort((a, b) => (a.time || '').localeCompare(b.time || '')) };
  }, [surg, patients, boot]);
}

export function NewSurgeryModal({ onClose, procedure = 'Phaco + IOL' }) {
  const { run, boot } = useApp();
  const [f, setF] = useState({ patientId: null, procedure, eye: 'OD', surgeonId: 'D1', date: addDays(3), time: '09:00', ot: 'OT-1', anesthesia: 'Topical', iolPower: '' });
  const [pick, setPick] = useState(false);
  const [pt] = useApi(f.patientId ? `/patients/${f.patientId}` : null);
  const [ai] = useApi(f.patientId ? `/ai/patient/${f.patientId}` : null);
  const iol = ai?.cataract?.iol?.[f.eye.toLowerCase()];
  return (
    <Modal title="New Surgery Case" icon={I.Scissors} onClose={onClose}>
      <div className="row mb"><b>Patient:</b>{pt ? `${pt.name} (${pt.id})` : <span className="muted">none</span>}<Btn sm icon={I.Search} onClick={() => setPick(true)}>Select</Btn></div>
      <div className="grid g3"><Select label="Procedure" value={f.procedure} onChange={(v) => setF({ ...f, procedure: v })} options={PROCS} /><Select label="Eye" value={f.eye} onChange={(v) => setF({ ...f, eye: v })} options={['OD', 'OS']} /><Select label="Surgeon" value={f.surgeonId} onChange={(v) => setF({ ...f, surgeonId: v })} options={boot.doctors.map((d) => ({ value: d.id, label: d.name }))} /><Input label="Date" type="date" min={todayStr()} value={f.date} onChange={(v) => setF({ ...f, date: v })} /><Input label="Time" type="time" value={f.time} onChange={(v) => setF({ ...f, time: v })} /><Select label="OT" value={f.ot} onChange={(v) => setF({ ...f, ot: v })} options={['OT-1', 'OT-2']} /><Select label="Anesthesia" value={f.anesthesia} onChange={(v) => setF({ ...f, anesthesia: v })} options={['Topical', 'Topical + Sedation', 'Peribulbar', 'General']} />{f.procedure === 'Phaco + IOL' && <Input label={`IOL Power (D)${iol ? ` – AI: ${iol.power}` : ''}`} value={f.iolPower || iol?.power || ''} onChange={(v) => setF({ ...f, iolPower: v })} />}</div>
      <div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary disabled={!f.patientId} onClick={async () => { const p = +(f.iolPower || iol?.power); const r = await run(() => api.post('/surgeries', { ...f, iol: f.procedure === 'Phaco + IOL' && p ? { type: 'Monofocal (Hydrophobic Acrylic)', power: p } : null, checklist: { consent: false, biometry: !!ai?.cataract?.biometry, iol: !!p, investigations: false, fitness: false } }), 'Surgery scheduled'); if (r) onClose(); }}>Schedule Surgery</Btn></div>
      {pick && <PatientPicker onClose={() => setPick(false)} onPick={(id) => setF((o) => ({ ...o, patientId: id }))} />}
    </Modal>
  );
}
function ScheduleExisting({ s, onClose }) {
  const { run } = useApp(); const [f, setF] = useState({ date: addDays(3), time: '09:00', ot: 'OT-1' });
  return <Modal title={`Schedule ${s.procedure}`} icon={I.CalendarDays} onClose={onClose}><div className="grid g3"><Input label="Date" type="date" min={todayStr()} value={f.date} onChange={(v) => setF({ ...f, date: v })} /><Input label="Time" type="time" value={f.time} onChange={(v) => setF({ ...f, time: v })} /><Select label="OT" value={f.ot} onChange={(v) => setF({ ...f, ot: v })} options={['OT-1', 'OT-2']} /></div><div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary onClick={async () => { const r = await run(() => api.post(`/surgeries/${s.id}/advance`, f), 'Surgery scheduled'); if (r) onClose(); }}>Schedule</Btn></div></Modal>;
}
export function useAdvance() {
  const { run } = useApp();
  return async (s, setSched) => {
    if (s.status === 'planned') return setSched(s);
    const missing = CHECK.filter(([k]) => !s.checklist[k]).map(([, l]) => l);
    if (s.status === 'scheduled' && missing.length && !window.confirm(`Pre-op checklist incomplete:\n• ${missing.join('\n• ')}\n\nProceed anyway?`)) return;
    return run(() => api.post(`/surgeries/${s.id}/advance`, { override: true }), (r) => `${r.procedure} – ${r.status.replace('_', ' ')}`);
  };
}
export function Checklist({ s }) {
  const { run } = useApp();
  return <>{CHECK.map(([k, l]) => <CheckItem key={k} square on={!!s.checklist[k]} onClick={() => s.status !== 'completed' && run(() => api.patch(`/surgeries/${s.id}`, { checklist: { [k]: !s.checklist[k] } }))}>{l}</CheckItem>)}</>;
}
function SurgTimer({ s }) {
  const now = useNow(1000);
  const el = s.intraOp?.timeIn ? Math.floor((now - new Date(s.intraOp.timeIn)) / 1000) : 0;
  const f = (x) => `${String(Math.floor(x / 3600)).padStart(2, '0')}:${String(Math.floor((x % 3600) / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
  return <span>{f(el)} / 00:{s.procedure === 'Phaco + IOL' ? '30' : '45'}:00</span>;
}

export function SurgeryMgmt() {
  const S = useSurgData();
  const nav = useNavigate();
  const advance = useAdvance();
  const { run, setPatientId } = useApp();
  const [ot, setOt] = useState('OT-1'); const [qf, setQf] = useState('all');
  const [sel, setSel] = useState(null); const [nw, setNw] = useState(null); const [sched, setSched] = useState(null);
  const [ai] = useApi(sel ? null : null);
  if (!S) return <Loading />;
  const { surg, pm, dm, today } = S;
  const s = surg.find((x) => x.id === sel) || today.find((x) => x.status === 'in_progress') || today[0] || surg.find((x) => x.status === 'scheduled');
  const p = s && pm[s.patientId];
  const done90 = surg.filter((x) => x.status === 'completed' && x.date >= addDays(-90));
  const week = surg.filter((x) => x.date >= todayStr() && x.date <= addDays(6) && x.status !== 'completed');
  const pipeline = surg.filter((x) => x.date >= todayStr() && x.date <= addDays(30));
  const otMin = today.reduce((a, x) => a + (x.durationMin || (x.status === 'in_progress' ? minsSince(x.intraOp.timeIn) : 0)), 0);
  const qList = today.filter((x) => qf === 'all' || (qf === 'ot' && x.status === 'in_progress') || (qf === 'pending' && x.status === 'scheduled') || (qf === 'done' && x.status === 'completed'));
  const fu = s?.date ? [[0, 'Day 0 – Post-op'], [1, 'Day 1 – Review'], [7, 'Week 1'], [28, 'Week 4'], [90, 'Month 3']].map(([n, l]) => { const d = new Date(s.date + 'T00:00'); d.setDate(d.getDate() + n); return [l, d.toLocaleDateString('en-CA')]; }) : [];
  const comorb = p?.comorbidities || [];
  return (
    <>
      <PageHead icon={I.Scissors} title="Surgery Management" sub="End-to-end eye surgery workflow – planning, OT, intra-op, post-op and outcomes">
        <Btn primary icon={I.Plus} onClick={() => setNw('Phaco + IOL')}>New Surgery Case</Btn>
        <Btn icon={I.CalendarDays} onClick={() => nav('/ot')}>OT Schedule</Btn>
        <Btn icon={I.ListOrdered} onClick={() => document.getElementById('sq')?.scrollIntoView({ behavior: 'smooth' })}>Surgery List</Btn>
        <Btn icon={I.Printer} onClick={() => window.print()}>Reports</Btn>
      </PageHead>
      {nw && <NewSurgeryModal procedure={nw} onClose={() => setNw(null)} />}{sched && <ScheduleExisting s={sched} onClose={() => setSched(null)} />}
      {s && p && <Card className="mb"><div className="row wrap" style={{ gap: 28 }}><div className="pt-head"><Avatar name={p.name} src={p.photo} size={60} /><div><div className="row"><h3>{p.name}</h3><Badge color="green">Surgery {s.status.replace('_', ' ')}</Badge></div><div className="row small muted" style={{ gap: 10, marginTop: 4 }}><span className="badge b-gray">UHID {p.id}</span><span>{ageOf(p.dob)} yrs / {p.gender}</span><span>{p.phone}</span></div></div></div>{[['Planned Surgery', s.procedure], ['Eye', s.eye === 'OD' ? 'Right Eye (OD)' : 'Left Eye (OS)'], ['Surgeon', dm[s.surgeonId]?.name], ['Surgery Date', s.date ? `${fmtDate(s.date)}, ${s.time}` : 'Not scheduled']].map(([k, v]) => <div key={k}><div className="small muted">{k}</div><b>{v}</b></div>)}<Badge color="purple">Day Care</Badge></div></Card>}
      <div className="grid g6 mb">
        <Kpi icon={I.Scissors} label="Today's Surgeries" value={today.length} sub={`(${today.filter((x) => x.status === 'completed').length} Completed, ${today.filter((x) => x.status === 'in_progress').length} In Progress)`} />
        <Kpi icon={I.ClipboardList} label="Scheduled" value={week.length} sub="(This Week)" />
        <Kpi icon={I.CalendarDays} label="Pipeline" value={pipeline.length} sub="(Next 30 Days)" />
        <Kpi icon={I.Target} label="OT Utilization" value={`${Math.min(100, Math.round((otMin / (8 * 60 * 2)) * 100))}%`} sub="today, 2 OTs" />
        <Kpi icon={I.Clock} label="Avg. OT Time" value={`${Math.round(done90.reduce((a, x) => a + (x.durationMin || 0), 0) / Math.max(1, done90.length))} mins`} />
        <Kpi icon={I.ShieldCheck} label="Surgery Success Rate" value={`${(100 - (done90.filter((x) => x.complication).length / Math.max(1, done90.length)) * 100).toFixed(1)}%`} sub="(Last 3 Months)" />
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1fr 1.3fr 1.2fr 1.1fr' }}>
        <Card title="Surgery Pipeline" icon={I.Layers}><Funnel rows={[['Referred / Evaluated', Object.values(pm).filter((x) => x.conditions.some((c) => ['Cataract', 'Pterygium', 'POAG'].includes(c))).length], ['Surgery Advised', surg.filter((x) => ['planned', 'scheduled'].includes(x.status)).length], ['Scheduled', surg.filter((x) => x.status === 'scheduled').length], ['This Week', week.length], ['Today', today.length]].map(([label, value]) => ({ label, value }))} /></Card>
        <Card title={`OT Schedule – Today (2 OTs)`} icon={I.CalendarDays}><Seg options={[{ key: 'OT-1', label: 'OT-1 (Cataract / Anterior)' }, { key: 'OT-2', label: 'OT-2 (Retina / Vitreo)' }]} value={ot} onChange={setOt} /><div className="col mt" style={{ gap: 6 }}>{today.filter((x) => x.ot === ot).map((x) => <div key={x.id} className={`slot ${s?.id === x.id ? 'sel' : ''}`} onClick={() => setSel(x.id)}><span className="small">{x.time}</span><b>{pm[x.patientId]?.name}</b><span className="small" style={{ flex: 1 }}>– {x.procedure} ({x.eye})</span><Badge s={x.status}>{x.status}</Badge></div>)}{!today.filter((x) => x.ot === ot).length && <Empty>No cases</Empty>}</div></Card>
        <Card title="Surgery Queue (Today)" icon={I.Users}><div id="sq" className="row mb" style={{ gap: 6 }}>{[['all', `All (${today.length})`], ['ot', 'In OT'], ['pending', 'Pending'], ['done', 'Completed']].map(([k, l]) => <button key={k} className={`chip ${qf === k ? 'on' : ''}`} onClick={() => setQf(k)}>{l}</button>)}</div><table className="t"><thead><tr><th>Token</th><th>Patient</th><th>Surgery</th><th>Status</th></tr></thead><tbody>{qList.map((x, i) => <tr key={x.id} className={`click ${s?.id === x.id ? 'sel' : ''}`} onClick={() => setSel(x.id)}><td>S{String(i + 1).padStart(3, '0')}</td><td>{pm[x.patientId]?.name}</td><td>{x.procedure}</td><td><Badge s={x.status}>{x.status === 'in_progress' ? 'In OT' : x.status === 'scheduled' ? 'Waiting' : x.status}</Badge></td></tr>)}</tbody></table></Card>
        <Card title="AI Surgery Intelligence" icon="ai" glow>{s && p ? <>
          <Finding level={comorb.length ? 'warn' : 'ok'}>{comorb.length ? `Comorbidities: ${comorb.join(', ')} – ensure control pre-op` : 'Surgically fit (low anesthesia risk)'}</Finding>
          <Finding level={s.checklist.biometry && s.checklist.iol ? 'ok' : 'warn'}>Biometry & IOL power {s.checklist.biometry && s.checklist.iol ? 'calculated' : 'pending'}{s.iol ? ` (${s.iol.power} D)` : ''}</Finding>
          <Finding level={CHECK.every(([k]) => s.checklist[k]) ? 'ok' : 'warn'}>Pre-op checklist {CHECK.filter(([k]) => s.checklist[k]).length}/{CHECK.length} complete</Finding>
          <Finding level="info">Estimated OT time: ~{s.procedure === 'Phaco + IOL' ? '20–25' : '30–45'} mins</Finding>
          <div className="alert-box mt"><h4><I.Target size={16} />Outcome Prediction</h4><span className="small">High chance of good visual outcome (~{Math.max(85, 98 - comorb.length * 3)}% based on {done90.filter((x) => x.procedure === s.procedure).length} similar cases).</span></div></> : <Empty>Select a case</Empty>}</Card>
      </div>
      {s && <div className="grid mb" style={{ gridTemplateColumns: '1.5fr 1fr 1.1fr 1fr' }}>
        <Card title="Surgery Details & Plan" icon={I.ClipboardList}><div className="row" style={{ alignItems: 'stretch' }}><div className="img-tile" style={{ width: '44%' }}><EyePhoto grade={+(p?.conditions.includes('Cataract') ? 3 : 1)} size={150} /></div><div className="kv-list small" style={{ flex: 1 }}>{[['Diagnosis', p?.conditions.join(', ')], ['Planned Procedure', s.procedure], ['IOL Type', s.iol ? `${s.iol.type} – ${s.iol.power} D` : '–'], ['Eye', s.eye], ['Anesthesia', s.anesthesia], ['OT', s.ot || '–'], ['OT Time (Est.)', s.procedure === 'Phaco + IOL' ? '20 – 25 mins' : '30 – 45 mins']].map(([k, v]) => [<span key={k}>{k}</span>, <b key={k + 'v'}>{v}</b>])}</div></div></Card>
        <Card title="Pre-operative Checklist" icon={I.ClipboardCheck}><Checklist s={s} /></Card>
        <Card title="Intra-operative (Live / Record)" icon={I.Video}><div className="img-tile"><EyePhoto grade={s.status === 'completed' ? 0 : 3} size={130} />{s.status === 'in_progress' && <span className="lbl" style={{ background: 'rgba(244,63,94,0.8)' }}>● Live</span>}<div className="row small" style={{ padding: 6, gap: 8 }}><I.Play size={14} />{s.status === 'in_progress' ? <SurgTimer s={s} /> : s.status === 'completed' ? `Duration ${s.durationMin} min` : 'Not started'}</div></div></Card>
        <Card title="Post-operative & Follow-up" icon={I.CalendarDays}>{fu.length ? <div className="vtl">{fu.map(([l, d], i) => <div key={l} className={d < todayStr() ? 'done' : d === todayStr() || (i === 0 && s.status === 'completed') ? 'cur' : ''}><span className="small">{l} – {fmtDate(d)}</span></div>)}</div> : <Empty>Schedule the surgery first</Empty>}</Card>
      </div>}
      <div className="grid" style={{ gridTemplateColumns: '1.3fr 1.5fr 1fr' }}>
        <Card title="Outcomes & Analytics (Last 3 Months)" icon={I.BarChart3}><div className="grid g5">{[['Total Surgeries', done90.length], ['Success Rate', `${(100 - (done90.filter((x) => x.complication).length / Math.max(1, done90.length)) * 100).toFixed(1)}%`], ['Avg. Visual Gain', `+${(done90.reduce((a, x) => a + (x.postOpVaGain || 0), 0) / Math.max(1, done90.filter((x) => x.postOpVaGain).length)).toFixed(1)} lines`], ['Avg. OT Time', `${Math.round(done90.reduce((a, x) => a + (x.durationMin || 0), 0) / Math.max(1, done90.length))} mins`], ['Complication Rate', `${((done90.filter((x) => x.complication).length / Math.max(1, done90.length)) * 100).toFixed(1)}%`]].map(([l, v]) => <div key={l} className="statbox"><div className="l">{l}</div><div className="v" style={{ fontSize: 20 }}>{v}</div></div>)}</div></Card>
        <Card title="Surgery Templates" icon={I.Layers}><div className="row wrap" style={{ gap: 8 }}>{['Phaco + IOL', 'Pterygium Excision', 'DCR', 'Trabeculectomy', 'Vitrectomy'].map((t) => <button key={t} className="chip" onClick={() => setNw(t)}>{t}</button>)}</div><div className="small muted mt">Click a template to create a new case with that procedure.</div></Card>
        <Card>{s && <div className="row" style={{ height: '100%', justifyContent: 'center' }}>{s.status !== 'completed' ? <Btn primary onClick={() => advance(s, setSched)}>{{ planned: 'Schedule Surgery', scheduled: 'Start Surgery (Send to OT)', in_progress: 'Complete Surgery' }[s.status]} →</Btn> : <Btn primary onClick={() => { setPatientId(s.patientId); nav('/ip'); }}>Admit / Post-op Care →</Btn>}</div>}</Card>
      </div>
    </>
  );
}

export function OT() {
  const S = useSurgData();
  const advance = useAdvance();
  const { run } = useApp();
  const [sel, setSel] = useState(null); const [nw, setNw] = useState(false); const [sched, setSched] = useState(null);
  const [maint, setMaint] = useState(() => localStorage.getItem('ot3') !== 'ready');
  useNow(30000);
  if (!S) return <Loading />;
  const { surg, pm, dm, today } = S;
  const live = today.find((x) => x.status === 'in_progress');
  const s = surg.find((x) => x.id === sel) || live || today.find((x) => x.status === 'scheduled') || today[0];
  const p = s && pm[s.patientId];
  const otState = (ot) => { const cur = today.find((x) => x.ot === ot && x.status === 'in_progress'); const next = today.find((x) => x.ot === ot && x.status === 'scheduled'); return { cur, next }; };
  const used = today.reduce((a, x) => a + (x.durationMin || (x.status === 'in_progress' ? minsSince(x.intraOp.timeIn) : 0)), 0);
  const avail = 8 * 60;
  const m30 = surg.filter((x) => x.status === 'completed' && x.date >= addDays(-30));
  const months = Array.from({ length: 4 }, (_, i) => { const d = new Date(); d.setMonth(d.getMonth() - (3 - i)); const k = d.toISOString().slice(0, 7); const ms = surg.filter((x) => x.status === 'completed' && x.date?.startsWith(k)); const days = new Set(ms.map((x) => x.date)).size || 1; return { label: d.toLocaleDateString('en-GB', { month: 'short' }), value: Math.min(100, Math.round((ms.reduce((a, x) => a + (x.durationMin || 0), 0) / (days * avail)) * 100 * 4)) }; });
  const elapsedPct = s?.status === 'in_progress' ? Math.min(99, Math.round((INTRA.filter(([k]) => s.intraOp[k]).length / INTRA.length) * 100)) : s?.status === 'completed' ? 100 : 0;
  const team = s ? [['Surgeon', dm[s.surgeonId]?.name], ...['Assistant', 'Anesthetist', 'OT Nurse', 'Technician'].map((r, i) => [r, (TEAM[s.surgeonId] || TEAM.D1)[i]])] : [];
  return (
    <>
      <PageHead icon={I.Syringe} title="OT Management" sub="Operating theatre operations – scheduling, live surgery, resources and outcomes">
        <Btn primary icon={I.Plus} onClick={() => setNw(true)}>Schedule Surgery</Btn>
        <Btn icon={I.CalendarDays} onClick={() => document.getElementById('ots')?.scrollIntoView({ behavior: 'smooth' })}>OT Status</Btn>
        <Btn icon={I.Clock} onClick={() => document.getElementById('otu')?.scrollIntoView({ behavior: 'smooth' })}>OT Utilization</Btn>
        <Btn icon={I.ShieldCheck} onClick={() => { const v = !maint; setMaint(v); localStorage.setItem('ot3', v ? 'maint' : 'ready'); run(async () => 1, `OT-3 ${v ? 'sent for sterilization / maintenance' : 'marked ready'}`); }}>Sterilization</Btn>
        <Btn icon={I.Printer} onClick={() => window.print()}>OT Reports</Btn>
      </PageHead>
      {nw && <NewSurgeryModal onClose={() => setNw(false)} />}{sched && <ScheduleExisting s={sched} onClose={() => setSched(null)} />}
      {s && p && <Card className="mb"><div className="row wrap" style={{ gap: 28 }}><div className="pt-head"><Avatar name={p.name} src={p.photo} size={60} /><div><div className="row"><h3>{p.name}</h3><Badge color="green">{s.status === 'in_progress' ? 'In Surgery' : s.status}</Badge></div><div className="row small muted" style={{ gap: 10, marginTop: 4 }}><span className="badge b-gray">UHID {p.id}</span><span>{ageOf(p.dob)} yrs / {p.gender}</span></div></div></div>{[['Procedure', s.procedure], ['Eye', s.eye], ['Surgeon', dm[s.surgeonId]?.name], ['OT', s.ot], ['Start Time', s.time]].map(([k, v]) => <div key={k}><div className="small muted">{k}</div><b>{v}</b></div>)}{s.status === 'in_progress' && <Badge color="purple"><SurgTimer s={s} /></Badge>}</div></Card>}
      <div className="grid mb" style={{ gridTemplateColumns: '1.4fr 1.3fr 1fr' }}>
        <Card title="OT Status (Live)" icon={I.CalendarDays}><div id="ots" className="grid g3">{['OT-1', 'OT-2'].map((ot) => { const { cur, next } = otState(ot); return <div key={ot} className={`ot-box ${cur ? 'busy' : ''}`} onClick={() => setSel((cur || next)?.id)}><b>{ot}</b><div className={cur ? 'green' : 'cyan'}>• {cur ? 'In Surgery' : 'Ready'}</div><div className="small">{cur ? cur.procedure : next ? `Next: ${next.procedure}` : 'No more cases'}</div><div className="small">{cur ? `● ${Math.max(0, 30 - minsSince(cur.intraOp.timeIn))} min left` : next ? `⏱ ${next.time}` : ''}</div></div>; })}<div className="ot-box" onClick={() => { const v = !maint; setMaint(v); localStorage.setItem('ot3', v ? 'maint' : 'ready'); }}><b>OT-3</b><div className={maint ? 'yellow' : 'cyan'}>{maint ? 'Maintenance' : 'Ready'}</div><div className="small">{maint ? 'Sterilization cycle' : 'Available for emergency'}</div></div></div></Card>
        <Card title="Today's Summary" icon={I.CalendarDays}><div className="grid g4">{[['Total Surgeries', today.length, I.BedDouble], ['Completed', today.filter((x) => x.status === 'completed').length, I.CheckCircle2], ['In Progress', today.filter((x) => x.status === 'in_progress').length, I.RefreshCw], ['Pending', today.filter((x) => x.status === 'scheduled').length, I.Clock]].map(([l, v, Ic]) => <div key={l} className="statbox"><Ic className="cyan" /><div className="v">{v}</div><div className="l">{l}</div></div>)}</div></Card>
        <Card title="OT Utilization (Today)" icon={I.Users}><div id="otu" className="row"><Ring value={(used / (avail * 2)) * 100} size={110} /><div className="kv-list" style={{ flex: 1 }}><span>OT Time Used</span><b>{Math.floor(used / 60)}h {used % 60}m</b><span>Available Time</span><b>{(avail * 2) / 60}h 00m</b><span>Idle Time</span><b>{Math.floor((avail * 2 - used) / 60)}h {(avail * 2 - used) % 60}m</b></div></div></Card>
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1.3fr 1.3fr 1.1fr 1fr' }}>
        <Card title={`Today's OT Schedule (${today.length} Cases)`} icon={I.CalendarDays}><div className="col" style={{ gap: 5 }}>{today.map((x) => <div key={x.id} className={`slot ${s?.id === x.id ? 'sel' : ''}`} onClick={() => setSel(x.id)}><span className="small">{x.time}</span><b style={{ fontSize: 14 }}>{pm[x.patientId]?.name}</b><span className="small" style={{ flex: 1 }}>{x.procedure} ({x.eye})</span><Badge s={x.status}>{x.status === 'in_progress' ? 'In Surgery' : x.status}</Badge></div>)}</div></Card>
        <Card title={`Live Surgery – ${s?.ot || ''}`} icon={I.Video} right={s?.status === 'in_progress' && <Badge color="green">● Live</Badge>}>{s ? <div className="img-tile"><EyePhoto grade={s.status === 'completed' ? 0 : 3 - INTRA.filter(([k]) => s.intraOp[k]).length * 0.5} size={170} /><span className="lbl">{s.procedure} ({s.eye})</span>{s.status === 'in_progress' && <span className="lbl" style={{ left: 'auto', right: 8, background: 'rgba(244,63,94,0.85)' }}>● Live</span>}<div className="row small" style={{ padding: 6, gap: 8 }}>{s.status === 'in_progress' ? <><I.Pause size={14} /><SurgTimer s={s} /></> : s.status === 'completed' ? `Recorded · ${s.durationMin} min` : 'Awaiting start'}</div></div> : <Empty />}</Card>
        <Card title="Surgery Details" icon={I.ClipboardList}>{s ? <div className="kv-list">{[['Procedure', s.procedure], ['IOL Type', s.iol?.type || '–'], ['IOL Power', s.iol ? `+${s.iol.power} D` : '–'], ['Anesthesia', s.anesthesia], ['Incision', s.procedure === 'Phaco + IOL' ? '2.8 mm' : '–'], ['Status', <Badge key="s" s={s.status}>{s.status === 'in_progress' ? `In Progress (${elapsedPct}%)` : s.status}</Badge>]].map(([k, v]) => [<span key={k}>{k}</span>, <b key={k + 'v'}>{v}</b>])}</div> : <Empty />}</Card>
        <Card title="OT Team" icon={I.Users}><div className="kv-list">{team.map(([r, n]) => [<span key={r}>{r}</span>, <b key={r + 'n'}>{n}</b>])}</div></Card>
      </div>
      {s && <div className="grid mb" style={{ gridTemplateColumns: '1fr 1fr 1fr 1.1fr' }}>
        <Card title="Pre-operative Checklist" icon={I.ClipboardCheck}><Checklist s={s} /></Card>
        <Card title="Intra-operative Record" icon={I.FileText}>{INTRA.map(([k, l]) => <div key={k} className="row between" style={{ padding: '3px 0' }}><CheckItem on={!!s.intraOp[k]} onClick={() => s.status === 'in_progress' && !s.intraOp[k] && (k === 'completed' ? advance(s, setSched) : run(() => api.post(`/surgeries/${s.id}/intraop`, { step: k }), `${l} recorded`))}>{l}</CheckItem><span className="small">{s.intraOp[k] ? fmtTime(s.intraOp[k]) : '–'}</span></div>)}</Card>
        <Card title="Post-operative Plan" icon={I.CalendarDays}>{[['Immediate Post-op (Day 0) – OT to Recovery', s.status === 'completed'], ['Medications (Eye Drops)', s.status === 'completed'], ['Discharge Plan – Same Day', s.status === 'completed'], [`Review – Day 1 (${s.date ? fmtDate(addDays(Math.round((new Date(s.date) - new Date(todayStr())) / 86400000) + 1)) : '–'})`, false], ['Follow-up – Week 1', false]].map(([l, on]) => <CheckItem key={l} square on={on}><span className="small">{l}</span></CheckItem>)}</Card>
        <Card title="Surgery Intelligence" icon="ai" glow><Finding level={CHECK.every(([k]) => s.checklist[k]) ? 'ok' : 'warn'}>{CHECK.every(([k]) => s.checklist[k]) ? 'All pre-op requirements completed.' : `${CHECK.filter(([k]) => !s.checklist[k]).length} pre-op items pending.`}</Finding><Finding level={s.iol ? 'ok' : 'info'}>{s.iol ? 'IOL power optimal for selected eye.' : 'No IOL for this procedure.'}</Finding><Finding level={p?.comorbidities.length ? 'warn' : 'ok'}>{p?.comorbidities.length ? `Comorbidity: ${p.comorbidities.join(', ')}` : 'No anesthesia risk flags.'}</Finding><Finding level="info">Estimated surgical time: {s.procedure === 'Phaco + IOL' ? '20 – 25' : '30 – 45'} mins.</Finding></Card>
      </div>}
      <div className="grid" style={{ gridTemplateColumns: '1.3fr 1.2fr 1fr' }}>
        <Card title="Surgery Outcomes (Last 30 Days)" icon={I.BarChart3}><div className="grid g4">{[['Total Surgeries', m30.length, ''], ['Success Rate', `${(100 - (m30.filter((x) => x.complication).length / Math.max(1, m30.length)) * 100).toFixed(1)}%`, 'green'], ['Avg. OT Time', `${Math.round(m30.reduce((a, x) => a + (x.durationMin || 0), 0) / Math.max(1, m30.length))} mins`, 'cyan'], ['Complication Rate', `${((m30.filter((x) => x.complication).length / Math.max(1, m30.length)) * 100).toFixed(1)}%`, 'yellow']].map(([l, v, c]) => <div key={l} className="statbox"><div className="l">{l}</div><div className={`v ${c}`}>{v}</div></div>)}</div></Card>
        <Card title="OT Performance Trend" icon={I.CalendarDays}><LineChart series={[{ name: 'Utilization', color: '#22d3ee', values: months.map((m) => m.value) }]} labels={months.map((m) => m.label)} height={120} min={0} max={100} fmt={(v) => v + '%'} /></Card>
        <Card>{s && s.status !== 'completed' ? <div className="row" style={{ height: '100%', justifyContent: 'center' }}><Btn primary onClick={() => advance(s, setSched)}>{{ planned: 'Schedule Surgery', scheduled: 'Start Surgery', in_progress: 'Complete Surgery & Update Record' }[s.status]} →</Btn></div> : <div className="empty">Surgery record complete</div>}</Card>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- IP */
export function AdmitModal({ bedId, onClose }) {
  const { run } = useApp();
  const [beds] = useApi('/beds?status=available');
  const [surg] = useApi('/surgeries');
  const [f, setF] = useState({ patientId: null, bedId: bedId || '', procedure: 'Observation', surgeryId: null, priority: 'Normal' });
  const [pick, setPick] = useState(false);
  const [pt] = useApi(f.patientId ? `/patients/${f.patientId}` : null);
  const candidates = (surg || []).filter((s) => s.date === todayStr() || s.date === addDays(1));
  return (
    <Modal title="Admit Patient" icon={I.BedDouble} onClose={onClose}>
      <div className="row mb"><b>Patient:</b>{pt ? `${pt.name} (${pt.id})` : <span className="muted">none</span>}<Btn sm icon={I.Search} onClick={() => setPick(true)}>Select</Btn></div>
      {candidates.length > 0 && !f.patientId && <div className="small muted mb">Today's / tomorrow's surgery patients: {candidates.slice(0, 6).map((s) => <button key={s.id} className="chip" style={{ margin: 2 }} onClick={() => setF({ ...f, patientId: s.patientId, surgeryId: s.id, procedure: `${s.procedure} (${s.eye})` })}>{s.procedure} · {s.patientId}</button>)}</div>}
      <div className="grid g3"><Select label="Bed" value={f.bedId} onChange={(v) => setF({ ...f, bedId: v })} options={[{ value: '', label: 'Select bed' }, ...(beds || []).map((b) => ({ value: b.id, label: `${b.id} – ${b.ward}` }))]} /><Input label="Procedure / Reason" value={f.procedure} onChange={(v) => setF({ ...f, procedure: v })} /><Select label="Priority" value={f.priority} onChange={(v) => setF({ ...f, priority: v })} options={['Normal', 'High']} /></div>
      <div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary disabled={!f.patientId || !f.bedId} onClick={async () => { const r = await run(() => api.post('/admissions', f), 'Patient admitted – nursing care plan generated'); if (r) onClose(); }}>Admit</Btn></div>
      {pick && <PatientPicker onClose={() => setPick(false)} onPick={(id) => setF((o) => ({ ...o, patientId: id }))} />}
    </Modal>
  );
}
export function VitalsModal({ adm, onClose }) {
  const { run } = useApp(); const last = adm.vitals.at(-1) || {};
  const [f, setF] = useState({ bpSys: last.bpSys || 120, bpDia: last.bpDia || 80, hr: last.hr || 72, spo2: last.spo2 || 98, temp: last.temp || 36.6 });
  return <Modal title={`Record Vitals – ${adm.bedId}`} icon={I.HeartPulse} onClose={onClose}><div className="grid g5">{[['bpSys', 'BP Systolic'], ['bpDia', 'BP Diastolic'], ['hr', 'Pulse (bpm)'], ['spo2', 'SpO₂ (%)'], ['temp', 'Temp (°C)']].map(([k, l]) => <Input key={k} label={l} type="number" value={f[k]} onChange={(v) => setF({ ...f, [k]: v })} />)}</div><div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary onClick={async () => { const r = await run(() => api.post(`/admissions/${adm.id}/vitals`, f), (a) => (a.vitals.at(-1).flags.length ? `⚠ ${a.vitals.at(-1).flags.join(', ')}` : 'Vitals recorded – stable')); if (r) onClose(); }}>Save Vitals</Btn></div></Modal>;
}
export function useIP() {
  const [adms] = useApi('/admissions?status=admitted');
  const [beds] = useApi('/beds');
  const [tasks] = useApi('/nursingTasks');
  const [patients] = useApi('/patients');
  if (!adms || !beds || !tasks || !patients) return null;
  return { adms, beds, tasks, pm: Object.fromEntries(patients.map((p) => [p.id, p])) };
}
export function VitalsChart({ adm, h = 140 }) {
  const v = adm.vitals.slice(-12);
  return <><LineChart series={[{ name: 'BP (Sys)', color: '#22d3ee', values: v.map((x) => x.bpSys) }, { name: 'BP (Dia)', color: '#e879f9', values: v.map((x) => x.bpDia) }, { name: 'HR', color: '#22c55e', values: v.map((x) => x.hr) }]} labels={v.map((x) => fmtTime(x.at))} height={h} min={50} /><Legend items={[{ name: 'BP (Systolic)', color: '#22d3ee' }, { name: 'BP (Diastolic)', color: '#e879f9' }, { name: 'HR', color: '#22c55e' }]} /></>;
}
export function VitalTiles({ v }) {
  if (!v) return <Empty>No vitals recorded</Empty>;
  return <div className="grid g4">{[['BP', `${v.bpSys}/${v.bpDia}`, 'mmHg', I.Heart, 'red'], ['HR', v.hr, 'bpm', I.HeartPulse, 'green'], ['SpO₂', `${v.spo2}%`, '', I.Droplet, 'cyan'], ['Temp', `${v.temp}°C`, '', I.Thermometer, 'orange']].map(([l, val, u, Ic, c]) => <div key={l} className="statbox"><div className="row small" style={{ justifyContent: 'center', gap: 4 }}><Ic size={14} className={c} />{l}</div><div className="v" style={{ fontSize: 21 }}>{val}</div><div className="l">{u}</div></div>)}</div>;
}

export function IP() {
  const D = useIP();
  const { run, setPatientId } = useApp();
  const nav = useNavigate();
  const [sel, setSel] = useState(null); const [admit, setAdmit] = useState(null); const [vit, setVit] = useState(false);
  const [allAdm] = useApi('/admissions');
  if (!D) return <Loading />;
  const { adms, beds, tasks, pm } = D;
  const a = adms.find((x) => x.id === sel) || adms[0];
  const p = a && pm[a.patientId];
  const wards = [...new Set(beds.map((b) => b.ward))];
  const occ = beds.filter((b) => b.status === 'occupied').length;
  const discharged = (allAdm || []).filter((x) => x.status === 'discharged');
  const los = discharged.length ? (discharged.reduce((s, x) => s + (new Date(x.dischargedAt) - new Date(x.admittedAt)) / 86400000, 0) / discharged.length).toFixed(1) : '–';
  const yest = (allAdm || []).filter((x) => x.admittedAt.slice(0, 10) <= addDays(-1) && (!x.dischargedAt || x.dischargedAt.slice(0, 10) > addDays(-1))).length;
  const myTasks = a ? tasks.filter((t) => t.admissionId === a.id && t.status !== 'cancelled').sort((x, y) => x.due.localeCompare(y.due)) : [];
  const meds = myTasks.filter((t) => t.category === 'Medication');
  const lastV = a?.vitals.at(-1);
  const clickBed = (b) => { if (b.status === 'occupied') setSel(b.admissionId); else if (b.status === 'available') setAdmit(b.id); else run(() => api.post(`/beds/${b.id}/status`, { status: 'available' }), `${b.id} cleaned & available`); };
  const ipSteps = a ? [['Admission', fmtTime(a.admittedAt), true], ['Pre-op', 'Completed', true], ['Surgery', a.surgeryId ? 'Done' : '–', !!a.surgeryId], ['Post-op Care', `(Day ${Math.floor((Date.now() - new Date(a.admittedAt)) / 86400000)})`, true], ['Recovery', 'Day 1', Object.values(a.dischargeChecklist).filter(Boolean).length >= 2], ['Discharge', fmtDate(a.expectedDischarge), false]] : [];
  const curStep = ipSteps.findIndex((x) => !x[2]);
  return (
    <>
      <PageHead icon={I.BedDouble} title="IP Management (Inpatient Care)" sub="Inpatient admission, bed management, clinical care, nursing, medications and discharge">
        <Btn primary icon={I.Plus} onClick={() => setAdmit('')}>Admit Patient</Btn>
        <Btn icon={I.LayoutGrid} onClick={() => document.getElementById('bb')?.scrollIntoView({ behavior: 'smooth' })}>Bed Board</Btn>
        <Btn icon={I.ClipboardList} onClick={() => nav('/nursing')}>Ward Rounds</Btn>
        <Btn icon={I.DoorOpen} onClick={() => nav('/agents/discharge')}>Discharge List</Btn>
        <Btn icon={I.Printer} onClick={() => window.print()}>IP Reports</Btn>
      </PageHead>
      {admit !== null && <AdmitModal bedId={admit} onClose={() => setAdmit(null)} />}{vit && a && <VitalsModal adm={a} onClose={() => setVit(false)} />}
      {a && p && <Card className="mb"><div className="row wrap" style={{ gap: 28 }}><div className="pt-head"><Avatar name={p.name} src={p.photo} size={60} /><div><div className="row"><h3>{p.name}</h3><Badge color="green">Admitted ({a.surgeryId ? 'Post-op' : 'IP'})</Badge></div><div className="row small muted" style={{ gap: 10, marginTop: 4 }}><span className="badge b-gray">UHID {p.id}</span><span>{ageOf(p.dob)} yrs / {p.gender}</span><span>{p.phone}</span></div></div></div>{[['Admission No', a.id], ['Procedure', a.procedure], ['Ward / Bed', `${beds.find((b) => b.id === a.bedId)?.ward.split(' (')[0]} / ${a.bedId}`], ['Admitted On', `${fmtDate(a.admittedAt)}, ${fmtTime(a.admittedAt)}`], ['Expected Discharge', fmtDate(a.expectedDischarge)]].map(([k, v]) => <div key={k}><div className="small muted">{k}</div><b>{v}</b></div>)}</div></Card>}
      <div className="grid g5 mb">
        <Kpi icon={I.Users} label="Admitted Patients" value={adms.length} sub={`${adms.length - yest >= 0 ? '+' : ''}${adms.length - yest} (vs yesterday)`} />
        <div className="card kpi"><Ring value={(occ / beds.length) * 100} size={56} thickness={7} label="" /><div><div className="kl">Bed Occupancy</div><div className="kv">{Math.round((occ / beds.length) * 100)}%</div><div className="ks">({occ} / {beds.length} beds)</div></div></div>
        <Kpi icon={I.Hourglass} label="Avg. Length of Stay" value={`${los} Days`} />
        <Kpi icon={I.User} label="Post-op Patients" value={adms.filter((x) => x.surgeryId).length} sub={`(${Math.round((adms.filter((x) => x.surgeryId).length / Math.max(1, adms.length)) * 100)}%)`} />
        <Kpi icon={I.AlertTriangle} label="High Priority" value={adms.filter((x) => x.priority === 'High' || x.vitals.at(-1)?.flags?.length).length} sub="(Closer Monitoring)" color="var(--yellow)" />
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1fr 1.5fr 1fr' }}>
        <Card title="Bed Occupancy by Ward" icon={I.Building2}><div className="col" style={{ gap: 14 }}>{wards.map((w, i) => { const t = beds.filter((b) => b.ward === w).length, o = beds.filter((b) => b.ward === w && b.status === 'occupied').length; return <div key={w} className="row"><span style={{ width: 140 }}>{w}</span><div className="progress" style={{ flex: 1 }}><div style={{ width: `${(o / t) * 100}%`, background: ['#22c55e', '#22d3ee', '#a78bfa', '#facc15'][i] }} /></div><span className="small" style={{ width: 80, textAlign: 'right' }}>{o} / {t} &nbsp; {Math.round((o / t) * 100)}%</span></div>; })}</div></Card>
        <Card title="Ward Bed Board (Live)" icon={I.LayoutGrid} right={<Legend items={[{ name: 'Occupied', color: '#22c55e' }, { name: 'Available', color: '#94a3b8' }, { name: 'Cleaning', color: '#facc15' }]} />}><div id="bb" className="col" style={{ gap: 8 }}>{wards.map((w) => <div key={w} className="row" style={{ gap: 6 }}><b style={{ width: 90, fontSize: 14 }}>{w.split(' (')[0]}</b><div className="row wrap" style={{ gap: 6, flex: 1 }}>{beds.filter((b) => b.ward === w).map((b) => <div key={b.id} title={b.patientId ? pm[b.patientId]?.name : b.status === 'cleaning' ? 'Click to mark cleaned' : 'Click to admit'} className={`bed ${b.status} ${a?.bedId === b.id ? 'sel' : ''}`} style={{ width: 64 }} onClick={() => clickBed(b)}><I.BedDouble size={16} /><div>{b.id}</div></div>)}</div></div>)}</div></Card>
        <Card title="IP Care Insights" icon="ai" glow>{a ? <>
          <Finding level={a.surgeryId ? 'ok' : 'info'}>{a.surgeryId ? `Post-op recovery (POD ${Math.floor((Date.now() - new Date(a.admittedAt)) / 86400000)})` : 'Under observation'}</Finding>
          <Finding level={lastV?.flags?.length ? 'high' : 'ok'}>{lastV?.flags?.length ? `Abnormal vitals: ${lastV.flags.join(', ')}` : 'Vitals within normal range.'}</Finding>
          <Finding level={a.postOp.pain > 4 ? 'warn' : 'ok'}>Pain score {a.postOp.pain}/10{a.postOp.pain > 4 ? ' – review analgesia' : ' – no pain or nausea reported.'}</Finding>
          <Finding level={myTasks.some((t) => t.status === 'pending' && t.due < new Date().toISOString()) ? 'warn' : 'ok'}>{myTasks.filter((t) => t.status === 'pending' && t.due < new Date().toISOString()).length} overdue nursing tasks.</Finding>
          <Finding level={Object.values(a.dischargeChecklist).filter(Boolean).length >= 2 ? 'ok' : 'info'}>{Object.values(a.dischargeChecklist).filter(Boolean).length}/5 discharge criteria met – {a.expectedDischarge <= todayStr() ? 'due for discharge today' : 'fit for next-day discharge (if stable)'}.</Finding></> : <Empty>No inpatients</Empty>}</Card>
      </div>
      {a && <div className="grid mb" style={{ gridTemplateColumns: '1.1fr 1.2fr 1fr 1fr' }}>
        <Card title={`Today's Inpatients (${adms.length})`} icon={I.BedDouble}><div className="col" style={{ gap: 5, maxHeight: 250, overflowY: 'auto' }}>{adms.map((x) => <div key={x.id} className={`slot ${a.id === x.id ? 'sel' : ''}`} onClick={() => setSel(x.id)}><I.BedDouble size={15} /><b className="small">{x.bedId}</b><span style={{ flex: 1 }} className="small">{pm[x.patientId]?.name} · {x.procedure}</span><Badge color={x.vitals.at(-1)?.flags?.length || x.priority === 'High' ? 'yellow' : 'green'}>{x.vitals.at(-1)?.flags?.length || x.priority === 'High' ? 'Monitor' : 'Stable'}</Badge></div>)}</div></Card>
        <Card title={`Care Plan & Nursing Tasks (${a.bedId})`} icon={I.ClipboardList}><div className="col" style={{ gap: 4 }}>{myTasks.slice(0, 7).map((t) => <div key={t.id} className="row between"><CheckItem square on={t.status === 'completed'} onClick={() => run(() => api.patch(`/nursingTasks/${t.id}`, { status: t.status === 'completed' ? 'pending' : 'completed' }))}><span className="small">{t.title}</span></CheckItem><Badge color={t.status === 'completed' ? 'green' : t.due < new Date().toISOString() ? 'red' : 'gray'}>{t.status === 'completed' ? 'Done' : `Next: ${fmtTime(t.due)}`}</Badge></div>)}</div></Card>
        <Card title="Vitals (Last 24 Hours)" icon={I.Activity} right={<Btn sm icon={I.Plus} onClick={() => setVit(true)}>Record</Btn>}><VitalTiles v={lastV} /><div className="mt"><LineChart series={[{ name: 'SpO₂', color: '#22d3ee', values: a.vitals.slice(-10).map((x) => x.spo2) }]} labels={a.vitals.slice(-10).map((x) => fmtTime(x.at))} height={100} min={90} max={100} /></div></Card>
        <Card title={`Medication Chart (${a.bedId})`} icon={I.Pill}>{meds.length ? meds.map((t) => <div key={t.id} className="row between"><CheckItem square on={t.status === 'completed'} onClick={() => run(() => api.patch(`/nursingTasks/${t.id}`, { status: t.status === 'completed' ? 'pending' : 'completed' }), t.status === 'completed' ? 'Undone' : 'Medication administered')}><span className="small">{t.title.replace('Eye drops – ', 'Eye Drops (') + (t.title.includes('–') ? ')' : '')}</span></CheckItem><span className="small">{t.status === 'completed' ? fmtTime(t.completedAt) : fmtTime(t.due)}</span></div>) : <Empty>No medications charted</Empty>}</Card>
      </div>}
      {a && <div className="grid" style={{ gridTemplateColumns: '2fr 1.1fr' }}>
        <Card title="Patient Journey (IP)" icon={I.Route}><div className="steps">{ipSteps.map(([l, sub], i) => <div key={l} className={`step ${i < curStep ? 'done' : i === curStep ? 'cur' : ''}`}><div className="dot">{i < curStep ? <I.Check strokeWidth={3} /> : i === curStep ? '●' : ''}</div><b>{l}</b><div className="small muted">{sub}</div></div>)}</div></Card>
        <Card title="Discharge Planning" icon={I.FileText}><div className="row between"><div className="col" style={{ gap: 4 }}><span className="small">Expected Discharge: <b>{fmtDate(a.expectedDischarge)}</b></span><span className="small">Criteria: {Object.values(a.dischargeChecklist).filter(Boolean).length}/5 met</span></div><Btn primary onClick={() => { setPatientId(a.patientId); nav('/agents/discharge'); }}>Initiate Discharge →</Btn></div></Card>
      </div>}
    </>
  );
}

/* ---------------------------------------------------------------- Nursing */
const TEMPLATES = { 'Post-op Cataract': [['Eye drops – Moxifloxacin', 'Medication', 30], ['Eye drops – Prednisolone', 'Medication', 60], ['Post-op eye check & dressing', 'Care', 120], ['Vitals monitoring (BP, Pulse, SpO2)', 'Monitoring', 90]], 'Post-op Retina': [['Posture check (face-down)', 'Care', 60], ['IOP check', 'Monitoring', 120], ['Eye drops – Atropine', 'Medication', 240]], 'Pterygium Care': [['Eye pad check', 'Care', 60], ['Eye drops – Tobramycin + Dexamethasone', 'Medication', 120]], 'Glaucoma Care': [['IOP check', 'Monitoring', 120], ['Eye drops – Timolol', 'Medication', 180]], 'General IP Care': [['Vitals monitoring (BP, Pulse, SpO2)', 'Monitoring', 60], ['Diet – Soft', 'Other', 120], ['Mobilization – as tolerated', 'Care', 180]] };
export function NursingView({ agent }) {
  const D = useIP();
  const { run } = useApp();
  const nav = useNavigate();
  const [sel, setSel] = useState(null); const [vit, setVit] = useState(false); const [cat, setCat] = useState('All');
  const [hand, setHand] = useState(false); const [addT, setAddT] = useState(false); const [tf, setTf] = useState({ title: '', category: 'Care', time: '' });
  const [note, setNote] = useState(null);
  useNow(30000);
  if (!D) return <Loading />;
  const { adms, tasks, pm } = D;
  const a = adms.find((x) => x.id === sel) || adms[0];
  const p = a && pm[a.patientId];
  const admIds = new Set(adms.map((x) => x.id));
  const tod = tasks.filter((t) => admIds.has(t.admissionId) && t.status !== 'cancelled');
  const pending = tod.filter((t) => t.status === 'pending');
  const nowIso = new Date().toISOString();
  const soon = new Date(Date.now() + 2 * 3600000).toISOString();
  const shown = tod.filter((t) => cat === 'All' || t.category === cat).sort((x, y) => (x.status === 'completed') - (y.status === 'completed') || x.due.localeCompare(y.due));
  const lastV = a?.vitals.at(-1);
  const vitDue = adms.filter((x) => !x.vitals.length || Date.now() - new Date(x.vitals.at(-1).at) > 4 * 3600000).length;
  const h = new Date().getHours();
  const rounds = [['Morning Round', 8], ['Afternoon Round', 14], ['Evening Round', 20], ['Night Round', 26]].map(([l, hr]) => [l, `${String(hr % 24).padStart(2, '0')}:00`, h >= hr + 2 ? 'completed' : h >= hr ? 'in_progress' : 'pending']);
  const post = a?.postOpChecklist || {};
  const nextMed = a && pending.filter((t) => t.admissionId === a.id && t.category === 'Medication').sort((x, y) => x.due.localeCompare(y.due))[0];
  const toggle = (t) => run(() => api.patch(`/nursingTasks/${t.id}`, { status: t.status === 'completed' ? 'pending' : 'completed' }), t.status === 'completed' ? 'Task reopened' : `Done: ${t.title}`);
  const applyTpl = (name) => a && run(async () => { for (const [title, category, off] of TEMPLATES[name]) await api.post('/nursingTasks', { admissionId: a.id, patientId: a.patientId, bedId: a.bedId, title, category, due: new Date(Date.now() + off * 60000).toISOString() }); }, `${name} template applied to ${a.bedId}`);
  const handover = `Shift handover (${h < 14 ? 'Night → Morning' : 'Day → Night'}) – ${new Date().toLocaleDateString('en-GB')}\n• ${adms.length} patients under nursing care\n• ${adms.filter((x) => x.priority === 'High' || x.vitals.at(-1)?.flags?.length).length} high care\n• ${pending.length} pending tasks (${pending.filter((t) => t.due < nowIso).length} overdue)\n${adms.filter((x) => x.vitals.at(-1)?.flags?.length).map((x) => `• ⚠ ${x.bedId}: ${x.vitals.at(-1).flags.join(', ')}`).join('\n') || '• No critical events'}`;
  return (
    <>
      <PageHead icon={agent ? I.ClipboardCheck : I.HeartPulse} title={agent ? 'Nursing Agent' : 'Nursing Management'} sub={agent ? 'AI-powered nursing workflow, patient care, post-operative monitoring and task management' : 'Patient care, medication, tasks, rounds, post-operative care and nursing documentation'} active={agent}>
        <Btn primary icon={I.Plus} onClick={() => setAddT(true)}>{agent ? 'New Nursing Task' : 'Add Nursing Task'}</Btn>
        <Btn icon={I.ClipboardList} onClick={() => document.getElementById('rounds')?.scrollIntoView({ behavior: 'smooth' })}>Nursing Rounds</Btn>
        <Btn icon={I.ArrowLeftRight} onClick={() => setHand(true)}>Handover</Btn>
        <Btn icon={I.Layers} onClick={() => document.getElementById('tpl')?.scrollIntoView({ behavior: 'smooth' })}>Care Templates</Btn>
        <Btn icon={I.Printer} onClick={() => window.print()}>Reports</Btn>
      </PageHead>
      {vit && a && <VitalsModal adm={a} onClose={() => setVit(false)} />}
      {hand && <Modal title="Shift Handover (AI Summary)" icon={I.ArrowLeftRight} onClose={() => setHand(false)}><pre className="pre">{handover}</pre><div className="row" style={{ justifyContent: 'flex-end' }}><Btn primary onClick={async () => { await run(() => Promise.all(adms.slice(0, 1).map((x) => api.patch(`/admissions/${x.id}`, { handover: { text: handover, at: new Date().toISOString() } }))), 'Handover recorded'); setHand(false); }}>Create Handover</Btn></div></Modal>}
      {addT && a && <Modal title={`Add Nursing Task – ${a.bedId}`} icon={I.Plus} onClose={() => setAddT(false)}><div className="grid g3"><Input label="Task" value={tf.title} onChange={(v) => setTf({ ...tf, title: v })} /><Select label="Category" value={tf.category} onChange={(v) => setTf({ ...tf, category: v })} options={['Medication', 'Monitoring', 'Care', 'Other']} /><Input label="Due time" type="time" value={tf.time} onChange={(v) => setTf({ ...tf, time: v })} /></div><div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary disabled={!tf.title || !tf.time} onClick={async () => { const due = new Date(`${todayStr()}T${tf.time}`).toISOString(); const r = await run(() => api.post('/nursingTasks', { admissionId: a.id, patientId: a.patientId, bedId: a.bedId, title: tf.title, category: tf.category, due }), 'Task added'); if (r) setAddT(false); }}>Add Task</Btn></div></Modal>}
      {a && p && <Card className="mb"><div className="row wrap" style={{ gap: 28 }}><div className="pt-head"><Avatar name={p.name} src={p.photo} size={60} /><div><div className="row"><h3>{p.name}</h3><Badge color="green">IP – {a.surgeryId ? `Post-op (Day ${Math.floor((Date.now() - new Date(a.admittedAt)) / 86400000)})` : 'Observation'}</Badge></div><div className="row small muted" style={{ gap: 10, marginTop: 4 }}><span className="badge b-gray">UHID {p.id}</span><span>{ageOf(p.dob)} yrs / {p.gender}</span></div></div></div>{[['Ward / Bed', a.bedId], ['Procedure', a.procedure], ['Admission', fmtDate(a.admittedAt)], ['Expected Discharge', fmtDate(a.expectedDischarge)]].map(([k, v]) => <div key={k}><div className="small muted">{k}</div><b>{v}</b></div>)}</div></Card>}
      <div className="grid g6 mb">
        <Kpi icon={I.BedDouble} label="Patients Under Care" value={adms.length} sub={`(IP: ${adms.filter((x) => !x.bedId.startsWith('D')).length} | Day Care: ${adms.filter((x) => x.bedId.startsWith('D')).length})`} />
        <Kpi icon={I.ClipboardCheck} label="Pending Nursing Tasks" value={pending.length} color="var(--yellow)" />
        <Kpi icon={I.Pill} label="Due Medications" value={pending.filter((t) => t.category === 'Medication' && t.due <= soon).length} color="var(--orange)" />
        <Kpi icon={I.HeartPulse} label="Vitals Due" value={vitDue} color="var(--yellow)" />
        <Kpi icon={I.Shield} label="Dressing / Eye Care" value={pending.filter((t) => /dressing|eye check|pad/i.test(t.title)).length} />
        <Kpi icon={I.AlertTriangle} label="High Priority" value={adms.filter((x) => x.priority === 'High' || x.vitals.at(-1)?.flags?.length).length} color="var(--red)" />
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1fr 1.3fr 1.2fr 1.1fr' }}>
        <Card title="My Patients (Today)" icon={I.Users} right={<b>{adms.length}</b>}><div className="col" style={{ gap: 4, maxHeight: 260, overflowY: 'auto' }}>{adms.map((x) => <div key={x.id} className={`slot ${a?.id === x.id ? 'sel' : ''}`} onClick={() => setSel(x.id)}><span className={`live-dot ${x.vitals.at(-1)?.flags?.length ? 'off' : ''}`} /><b className="small">{x.bedId}</b><span className="small" style={{ flex: 1 }}>{pm[x.patientId]?.name}</span><span className="small muted">{x.surgeryId ? `Post-op (Day ${Math.floor((Date.now() - new Date(x.admittedAt)) / 86400000)})` : 'Observation'}</span></div>)}</div></Card>
        <Card title="Nursing Tasks (Today)" icon={I.ClipboardList} right={<Badge color="yellow">{pending.length} Pending</Badge>}><div className="row mb" style={{ gap: 5 }}>{['All', 'Medication', 'Monitoring', 'Care', 'Other'].map((c) => <button key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c} ({c === 'All' ? tod.length : tod.filter((t) => t.category === c).length})</button>)}</div><div className="col" style={{ gap: 3, maxHeight: 230, overflowY: 'auto' }}>{shown.slice(0, 20).map((t) => <div key={t.id} className={`row between task ${t.status === 'pending' && t.due < nowIso ? 'due' : ''}`}><CheckItem square on={t.status === 'completed'} onClick={() => toggle(t)}><span className="small">{t.title} – {t.bedId}</span></CheckItem><span className="row" style={{ gap: 4 }}><span className="small">{fmtTime(t.due)}</span><Badge color={t.status === 'completed' ? 'green' : t.due < nowIso ? 'red' : 'gray'}>{t.status === 'completed' ? 'Completed' : t.due < nowIso ? 'Due Now' : 'Pending'}</Badge></span></div>)}</div></Card>
        <Card title={`Vitals Monitoring – ${a?.bedId || ''}`} icon={I.HeartPulse} right={<Btn sm icon={I.Plus} onClick={() => setVit(true)} disabled={!a}>Record Vitals</Btn>}>{a ? <><VitalTiles v={lastV} /><div className="mt"><VitalsChart adm={a} h={130} /></div></> : <Empty />}</Card>
        <Card title={agent ? 'AI Nursing Assistant' : 'Nursing Assistant'} icon="ai" glow>{a ? <>
          <Finding level={lastV?.flags?.length ? 'high' : 'ok'}>{lastV?.flags?.length ? `Abnormal: ${lastV.flags.join(', ')}` : `Vitals stable (last ${fmtTime(lastV?.at)}).`}</Finding>
          <Finding level={nextMed && nextMed.due < nowIso ? 'warn' : 'ok'}>{nextMed ? `Next medication ${nextMed.due < nowIso ? 'overdue' : `due in ${Math.max(0, Math.round((new Date(nextMed.due) - Date.now()) / 60000))} mins`} – ${nextMed.title}` : 'No pending medications.'}</Finding>
          <Finding level="ok">{a.surgeryId ? 'Post-op – routine recovery.' : 'Observation patient.'}</Finding>
          <Finding level={a.vitals.length && Date.now() - new Date(a.vitals.at(-1).at) < 4 * 3600000 ? 'ok' : 'warn'}>{a.vitals.length && Date.now() - new Date(a.vitals.at(-1).at) < 4 * 3600000 ? 'Vitals up to date.' : `Vitals due (${a.bedId}).`}</Finding>
          <div className="alert-box mt"><h4><I.Target size={16} />Suggestion:</h4><span className="small">{Object.values(a.dischargeChecklist).filter(Boolean).length >= 2 ? 'Consider discharge tomorrow (if recovery remains stable). ' : ''}Complete eye drop education and post-op care instructions today.</span></div></> : <Empty />}</Card>
      </div>
      {a && <div className="grid mb" style={{ gridTemplateColumns: '1.3fr 1fr 1fr' }}>
        <Card title={`Medication Schedule – ${a.bedId}`} icon={I.Pill} right={<Badge color="yellow">{tod.filter((t) => t.admissionId === a.id && t.category === 'Medication').length} Doses Today</Badge>}><table className="t"><thead><tr><th>Medication</th><th>Route</th><th>Next Due</th><th>Status</th><th></th></tr></thead><tbody>{tod.filter((t) => t.admissionId === a.id && t.category === 'Medication').map((t) => <tr key={t.id}><td className="small">{t.title}</td><td>{/Tab/.test(t.title) ? 'PO' : a.procedure.includes('OS') ? 'OS' : 'OD'}</td><td>{fmtTime(t.due)}</td><td><Badge color={t.status === 'completed' ? 'green' : t.due < nowIso ? 'yellow' : 'gray'}>{t.status === 'completed' ? 'Given' : t.due < nowIso ? 'Due' : 'Pending'}</Badge></td><td>{t.status !== 'completed' && <Btn sm onClick={() => toggle(t)}>Administer</Btn>}</td></tr>)}</tbody></table></Card>
        <Card title="Post-operative Care Checklist" icon={I.ClipboardCheck}>{[['vitals', 'Vital signs monitored & recorded'], ['pad', 'Eye pad / shield intact'], ['pain', 'No complaint of severe pain'], ['nausea', 'Nausea / vomiting – Nil'], ['oral', 'Tolerated oral intake'], ['review', 'Doctor review completed']].map(([k, l]) => <CheckItem key={k} square on={!!post[k]} onClick={() => run(() => api.patch(`/admissions/${a.id}`, { postOpChecklist: { ...post, [k]: !post[k] }, ...(k === 'review' && !post[k] ? { dischargeChecklist: { clinical: true } } : {}) }))}><span className="small">{l}</span></CheckItem>)}<textarea className="inp mt" rows={2} placeholder="Nursing notes…" value={note ?? a.notes ?? ''} onChange={(e) => setNote(e.target.value)} onBlur={() => note != null && run(() => api.patch(`/admissions/${a.id}`, { notes: note, dischargeChecklist: { nursing: true } }), 'Nursing note saved')} /></Card>
        <Card title="Nursing Rounds" icon={I.ClipboardList}><div id="rounds" className="col" style={{ gap: 8 }}>{rounds.map(([l, t, s]) => <div key={l} className="row between"><span className="row" style={{ gap: 8 }}><I.Clock size={16} className="cyan" />{l}</span><span className="small">{t}</span><Badge s={s}>{s === 'completed' ? '✓ Completed' : s === 'in_progress' ? 'In Progress' : 'Pending'}</Badge></div>)}</div></Card>
      </div>}
      <div className="grid" style={{ gridTemplateColumns: '1fr 1.4fr' }}>
        <Card title="Nursing Handover (Shift)" icon={I.Users} right={<Badge color="purple">{h < 14 ? 'Night → Morning' : 'Day → Night'}</Badge>}><div className="row between"><span>Patients: <b>{adms.length}</b></span><span>Pending Tasks: <b>{pending.length}</b></span><span>Critical: <b className="red">{adms.filter((x) => x.vitals.at(-1)?.flags?.length).length}</b></span><Btn sm onClick={() => setHand(true)}>View / Create Handover</Btn></div></Card>
        <Card title="Care Templates" icon={I.Layers}><div id="tpl" className="row wrap" style={{ gap: 8 }}>{Object.keys(TEMPLATES).map((t) => <button key={t} className="chip" disabled={!a} onClick={() => applyTpl(t)}>{t}</button>)}</div><div className="small muted mt">Apply a template to generate tasks for {a?.bedId || 'the selected patient'}.</div></Card>
      </div>
    </>
  );
}
export const Nursing = () => <NursingView />;
