import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import * as I from 'lucide-react';
import { api, useApi, useApp, fmtTime, fmtDate, fmtDay, todayStr, addDays, minsSince, ageOf } from '../api';
import { PageHead, Card, Badge, Btn, Finding, Loading, Empty, Seg, Tabs, Input, Select, Field, CheckItem, Modal, PatientBar, Progress } from '../components/ui';
import { LineChart, Legend } from '../components/charts';
import { Fundus, OctScan, RnflMap, VisualField, TopoMap, UbmScan } from '../components/imaging';
import { usePatient, resultText, STAGE_LABEL } from './Patients';
import { ResultEntry, openReport } from './Results';

export const clone = (o) => JSON.parse(JSON.stringify(o));
export function setPath(obj, path, v) { const o = clone(obj); const ks = path.split('.'); let c = o; ks.slice(0, -1).forEach((k) => { c[k] ||= {}; c = c[k]; }); c[ks.at(-1)] = v; return o; }
export const VA = ['6/6', '6/9', '6/12', '6/18', '6/24', '6/36', '6/60', 'CF', 'HM', 'PL'];
const SPH = Array.from({ length: 41 }, (_, i) => (i - 28) * 0.25).map((v) => (v > 0 ? '+' : '') + v.toFixed(2));
const CYL = Array.from({ length: 17 }, (_, i) => (-i * 0.25).toFixed(2));
export const TESTS = ['OCT - RNFL', 'OCT - Macula', 'Fundus Photography', 'Visual Field (24-2)', 'Corneal Topography', 'Pachymetry', 'UBM', 'B-Scan', 'OCTA - Macula', 'Biometry (IOL)'];

/** Candidate list from today's visits in the given stages, for patient pickers. */
export function useStageCandidates(stages) {
  const [visits] = useApi('/visits?date=today');
  const [patients] = useApi('/patients');
  return useMemo(() => {
    if (!visits || !patients) return [];
    const pm = Object.fromEntries(patients.map((p) => [p.id, p]));
    return visits.filter((v) => stages.includes(v.stage)).map((v) => ({ ...pm[v.patientId], sub: `${v.token} · ${STAGE_LABEL[v.stage]} · ${minsSince(v.stageTimes[v.stage])} min` }));
  }, [visits, patients]); // eslint-disable-line
}

/* ---------------------------------------------------------------- Vision Screening */
const BLANK_SCR = { va: { unaided: { od: '', os: '' }, pinhole: { od: '', os: '' }, glasses: { od: '', os: '' } }, iop: { od: '', os: '' }, autoRef: { od: { sph: '', cyl: '', axis: '' }, os: { sph: '', cyl: '', axis: '' } }, pachy: { od: '', os: '' }, anterior: { cornea: 'Clear', lens: 'Clear' }, colorVision: '', pupil: '', notes: '', nextAction: 'consult' };
export function useScreeningForm(d) {
  const today = d?.screenings.find((s) => s.createdAt.slice(0, 10) === todayStr() || (d.activeVisit && s.visitId === d.activeVisit.id));
  const [f, setF] = useState(BLANK_SCR);
  const key = d?.patient.id + (today?.id || '');
  useEffect(() => { if (!d) return; if (!today) return setF(clone(BLANK_SCR)); const t = clone(today); const blank = (x) => (x == null ? '' : x); setF({ ...BLANK_SCR, ...t, va: { ...clone(BLANK_SCR.va), ...(t.va || {}) }, iop: { od: blank(t.iop?.od), os: blank(t.iop?.os) }, pachy: { od: blank(t.pachy?.od), os: blank(t.pachy?.os) }, autoRef: { od: { sph: blank(t.autoRef?.od?.sph), cyl: blank(t.autoRef?.od?.cyl), axis: blank(t.autoRef?.od?.axis) }, os: { sph: blank(t.autoRef?.os?.sph), cyl: blank(t.autoRef?.os?.cyl), axis: blank(t.autoRef?.os?.axis) } }, anterior: { ...BLANK_SCR.anterior, ...(t.anterior || {}) } }); }, [key]); // eslint-disable-line
  const [analysis, setAnalysis] = useState(null);
  useEffect(() => { const t = setTimeout(() => { const n = (x) => (x === '' ? undefined : +x); api.post('/ai/screening', { ...f, iop: { od: n(f.iop.od), os: n(f.iop.os) }, pachy: f.pachy.od ? { od: +f.pachy.od, os: +f.pachy.os } : null, autoRef: { od: { ...f.autoRef.od, sph: +f.autoRef.od.sph || 0, cyl: +f.autoRef.od.cyl || 0 }, os: { ...f.autoRef.os, sph: +f.autoRef.os.sph || 0, cyl: +f.autoRef.os.cyl || 0 } } }).then(setAnalysis).catch(() => {}); }, 300); return () => clearTimeout(t); }, [f]);
  const set = (path) => (v) => setF((o) => setPath(o, path, v));
  const done = { verify: !!d, va: !!(f.va.unaided.od && f.va.unaided.os), ref: f.autoRef.od.sph !== '' && f.autoRef.os.sph !== '', iop: f.iop.od !== '' && f.iop.os !== '', ant: !!f.pupil, color: !!f.colorVision, extra: f.pachy.od !== '' };
  const payload = (complete) => { const n = (x) => (x === '' || x == null ? null : +x); return { patientId: d.patient.id, visitId: d.activeVisit?.id, digital: f.digital, va: f.va, iop: { od: n(f.iop.od), os: n(f.iop.os) }, autoRef: { od: { sph: n(f.autoRef.od.sph), cyl: n(f.autoRef.od.cyl), axis: n(f.autoRef.od.axis) }, os: { sph: n(f.autoRef.os.sph), cyl: n(f.autoRef.os.cyl), axis: n(f.autoRef.os.axis) } }, pachy: f.pachy.od !== '' ? { od: n(f.pachy.od), os: n(f.pachy.os) } : null, anterior: f.anterior, colorVision: f.colorVision, pupil: f.pupil, notes: f.notes, complete }; };
  return { f, set, analysis, done, payload, existing: today };
}
const vaSel = (value, onChange) => <select className="inp sm-inp" value={value || ''} onChange={(e) => onChange(e.target.value)}><option value="">–</option>{VA.map((v) => <option key={v}>{v}</option>)}</select>;

export function Screening() {
  const [d, id, setId] = usePatient();
  const { run } = useApp();
  const nav = useNavigate();
  const cands = useStageCandidates(['screening', 'registration']);
  const S = useScreeningForm(d);
  const [tab, setTab] = useState('va');
  if (!d) return <Loading />;
  const { f, set, analysis, done } = S;
  const prev = d.screenings.find((s) => s.id !== S.existing?.id);
  const steps = [['Patient Verification', done.verify], ['Visual Acuity (VA)', done.va], ['Refraction (Auto)', done.ref], ['IOP (Tonometry)', done.iop], ['Pupil & Anterior Segment', done.ant], ['Colour Vision', done.color], ['Additional Tests', done.extra], ['Summary & Submit', !!S.existing]];
  const curStep = steps.findIndex((s) => !s[1]);
  const pctDone = Math.round((steps.filter((s) => s[1]).length / steps.length) * 100);
  const save = async (complete) => { const r = await run(() => api.post('/screenings', S.payload(complete)), complete ? 'Screening completed & sent to doctor' : 'Screening draft saved'); if (r && complete) nav('/queue'); };
  return (
    <>
      <PageHead icon={I.Eye} title="Vision Screening" sub="Comprehensive pre-consultation eye assessment & vision tests">
        <Btn icon={I.MonitorSmartphone} onClick={() => nav('/vision-tests')}>Digital Eye Tests</Btn>
        <Btn icon={I.FileText} onClick={() => nav('/patient360')}>Previous Reports</Btn>
        <Btn icon={I.FileImage} onClick={() => nav('/diagnostics')}>Order Diagnostics</Btn>
        <Btn icon={I.Send} onClick={() => save(true)}>Send to Doctor</Btn>
      </PageHead>
      <PatientBar patient={d.patient} tags={[{ label: d.activeVisit ? `In ${STAGE_LABEL[d.activeVisit.stage]}` : 'No active visit', color: d.activeVisit ? 'green' : 'gray' }]} extra={[['Visit Type', d.activeVisit ? `OP – ${d.activeVisit.type}` : '–'], ['Department', d.activeVisit?.dept || d.patient.dept], ['Token', d.activeVisit?.token || '–'], ['Visit Date & Time', d.activeVisit ? `${fmtDate(d.activeVisit.date)} ${fmtTime(d.activeVisit.createdAt)}` : '–']]} onChange={setId} candidates={cands} />
      <div className="grid" style={{ gridTemplateColumns: '240px 1fr 330px' }}>
        <div className="col" style={{ gap: 14 }}>
          <Card title="Screening Workflow" icon={I.ClipboardList}><div className="col" style={{ gap: 4 }}>{steps.map(([s, ok], i) => <div key={s} className="row" style={{ padding: '6px 0' }}><span className={`wf-dot ${ok ? 'done' : i === curStep ? 'cur' : ''}`}>{ok && <I.Check size={14} />}</span><span style={{ flex: 1, fontSize: 14 }} className={i === curStep ? 'cyan' : ''}>{s}</span>{i === curStep && <span className="small cyan">In Progress</span>}</div>)}</div></Card>
          <Card><div className="row"><I.Clock size={30} className="cyan" /><div><div className="small muted">Completion</div><b style={{ fontSize: 20 }}>{pctDone}%</b></div></div><Progress value={pctDone} /></Card>
        </div>
        <div className="col" style={{ gap: 14 }}>
          <Seg options={[{ key: 'va', label: 'Visual Acuity' }, { key: 'ref', label: 'Refraction' }, { key: 'iop', label: 'IOP' }, { key: 'pachy', label: 'Pachymetry' }, { key: 'color', label: 'Colour Vision' }, { key: 'pupil', label: 'Pupil' }, { key: 'ant', label: 'Anterior Segment' }]} value={tab} onChange={(t) => { setTab(t); document.getElementById('scr-' + t)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }} />
          <div className="grid g2">
            <Card title="Visual Acuity (Snellen)" icon={I.Eye} className={tab === 'va' ? 'focus' : ''}>
              <div id="scr-va" className="row" style={{ gap: 16, alignItems: 'flex-start' }}>
                <div className="snellen">{['E', 'F P', 'T O Z', 'L P E D', 'P E C F D'].map((r, i) => <div key={r} style={{ fontSize: 34 - i * 6 }}>{r}</div>)}</div>
                <table className="t"><thead><tr><th></th><th>Right Eye (OD)</th><th>Left Eye (OS)</th></tr></thead><tbody>{[['Unaided VA', 'unaided'], ['Pinhole VA', 'pinhole'], ['With Glasses', 'glasses']].map(([l, k]) => <tr key={k}><td>{l}</td><td>{vaSel(f.va[k].od, set(`va.${k}.od`))}</td><td>{vaSel(f.va[k].os, set(`va.${k}.os`))}</td></tr>)}</tbody></table>
              </div>
            </Card>
            <Card title="Refraction (Auto)" icon={I.Glasses} className={tab === 'ref' ? 'focus' : ''}>
              <table id="scr-ref" className="t"><thead><tr><th>Parameter</th><th>OD (Right)</th><th>OS (Left)</th></tr></thead><tbody>{['sph', 'cyl', 'axis'].map((k) => <tr key={k}><td>{{ sph: 'Sphere (SPH)', cyl: 'Cylinder (CYL)', axis: 'Axis' }[k]}</td>{['od', 'os'].map((e) => <td key={e}><input className="inp sm-inp" type="number" step={k === 'axis' ? 5 : 0.25} value={f.autoRef[e][k] ?? ''} onChange={(ev) => set(`autoRef.${e}.${k}`)(ev.target.value)} /></td>)}</tr>)}
                <tr><td>S.E.</td>{['od', 'os'].map((e) => <td key={e}>{f.autoRef[e].sph !== '' ? (+f.autoRef[e].sph + (+f.autoRef[e].cyl || 0) / 2).toFixed(2) + ' D' : '–'}</td>)}</tr></tbody></table>
            </Card>
          </div>
          <div className="grid g4">
            <Card title="IOP (Tonometry)" icon={I.Gauge} right={<Badge color="gray">mmHg</Badge>} className={tab === 'iop' ? 'focus' : ''}><div id="scr-iop" className="grid g2">{['od', 'os'].map((e) => <div key={e} className={`iop-box ${+f.iop[e] > 21 ? 'high' : +f.iop[e] > 0 ? 'ok' : ''}`}><div className="small">{e.toUpperCase()}</div><input type="number" value={f.iop[e] ?? ''} onChange={(ev) => set(`iop.${e}`)(ev.target.value)} /></div>)}</div>{(+f.iop.od > 21 || +f.iop.os > 21) && <div className="badge b-red mt">↑ Higher than normal (&gt; 21 mmHg)</div>}</Card>
            <Card title="Pachymetry" icon={I.Layers} right={<Badge color="gray">µm</Badge>} className={tab === 'pachy' ? 'focus' : ''}><div id="scr-pachy" className="grid g2">{['od', 'os'].map((e) => <div key={e} className="iop-box"><div className="small">{e.toUpperCase()}</div><input type="number" value={f.pachy?.[e] ?? ''} onChange={(ev) => set(`pachy.${e}`)(ev.target.value)} /></div>)}</div></Card>
            <Card title="Colour Vision" icon={I.Sun} className={tab === 'color' ? 'focus' : ''}><div id="scr-color" className="col">{['Normal', 'Red-Green Deficiency', 'Blue-Yellow Deficiency'].map((c) => <CheckItem key={c} on={f.colorVision === c} onClick={() => set('colorVision')(c)}>{c}</CheckItem>)}<div className="small muted">Ishihara plates</div></div></Card>
            <Card title="Pupil" icon={I.CircleDot} className={tab === 'pupil' ? 'focus' : ''}><div id="scr-pupil" className="col">{['Reactive, Round, Equal', 'Sluggish', 'RAPD present'].map((c) => <CheckItem key={c} on={f.pupil === c} onClick={() => set('pupil')(c)}>{c}</CheckItem>)}</div></Card>
          </div>
          <Card title="Anterior Segment" icon={I.Eye} className={tab === 'ant' ? 'focus' : ''}><div id="scr-ant" className="grid g2"><Select label="Cornea" value={f.anterior.cornea} onChange={set('anterior.cornea')} options={['Clear', 'Opacity', 'Edema', 'Pterygium']} /><Select label="Lens" value={f.anterior.lens} onChange={set('anterior.lens')} options={['Clear', 'NS Grade 1', 'NS Grade 2', 'NS Grade 3', 'NS Grade 4', 'Pseudophakia']} /></div></Card>
          <div className="grid g2">
            <Card title="Preliminary Assessment (Technician Notes)" icon={I.ClipboardList}><textarea className="inp" rows={3} value={f.notes} onChange={(e) => set('notes')(e.target.value)} placeholder={analysis ? `${analysis.findings.map((x) => x.text).slice(0, 2).join('. ')}. ${analysis.triage}.` : ''} /></Card>
            <Card title="Next Action" icon={I.ArrowRight}>{[['consult', `Send to Consultation (${d.activeVisit ? 'assigned doctor' : 'doctor'})`], ['diag', 'Order Diagnostics (OCT / VF / Fundus)'], ['hold', 'Hold & Re-screen']].map(([k, l]) => <CheckItem key={k} on={f.nextAction === k} onClick={() => set('nextAction')(k)}>{l}</CheckItem>)}</Card>
          </div>
        </div>
        <div className="col" style={{ gap: 14 }}>
          {f.digital && <Card title="Digital Eye Tests" icon={I.MonitorSmartphone} right={<a style={{ cursor: 'pointer' }} onClick={() => nav('/vision-tests')}>Open</a>}><div className="col small" style={{ gap: 3 }} data-testid="digital-summary">
            {f.digital.near && <div>Near: {Object.entries(f.digital.near).map(([e, n]) => `${e.toUpperCase()} ${n}`).join(' · ')}</div>}
            {f.digital.color && <div>Colour plates: {f.digital.color.correct}/{f.digital.color.total}</div>}
            {f.digital.amsler && <div>Amsler: {Object.entries(f.digital.amsler).map(([e, a]) => `${e.toUpperCase()} ${a.normal ? 'normal' : 'abnormal'}`).join(' · ')}</div>}
            {f.digital.astig && <div>Astigmatism dial: {Object.entries(f.digital.astig).map(([e, a]) => `${e.toUpperCase()} ${a.equal ? 'none' : a.darker + ' (≈' + a.axis + '°)'}`).join(' · ')}</div>}
            {f.digital.by && <div className="muted">by {f.digital.by}</div>}</div></Card>}
          <Card title="Screening Insights" icon="ai" glow>
            {analysis ? <>{analysis.findings.map((x, i) => <Finding key={i} level={x.level}>{x.text}</Finding>)}<div className={`alert-box mt ${analysis.risk === 'High' ? 'red' : ''}`}><h4><I.Target size={16} />Suggestion</h4>{analysis.triage}{analysis.referrals.length > 0 && ' – consider OCT RNFL & Visual Field during consultation.'}<div className="small mt" style={{ marginTop: 4 }}>Risk: <b>{analysis.risk}</b></div></div></> : <Empty>Enter measurements to see AI insights</Empty>}
          </Card>
          <Card title={`Previous Screening${prev ? ` (${fmtDate(prev.createdAt)})` : ''}`} icon={I.BarChart3}>{prev ? <table className="t"><thead><tr><th>Test</th><th>OD</th><th>OS</th></tr></thead><tbody><tr><td>Visual Acuity (UA)</td><td>{prev.va?.unaided?.od}</td><td>{prev.va?.unaided?.os}</td></tr><tr><td>IOP (mmHg)</td><td>{prev.iop?.od}</td><td>{prev.iop?.os}</td></tr><tr><td>Pachymetry (µm)</td><td>{prev.pachy?.od}</td><td>{prev.pachy?.os}</td></tr><tr><td>Lens</td><td colSpan={2}>{prev.anterior?.lens}</td></tr></tbody></table> : <Empty>First screening</Empty>}</Card>
        </div>
      </div>
      <div className="row between mt"><Btn icon={I.ListOrdered} onClick={() => nav('/queue')}>← Back to Queue</Btn><div className="row"><Btn onClick={() => save(false)}>Save as Draft</Btn><Btn primary disabled={!done.va || !done.iop} onClick={() => save(true)}>Complete & Send to Doctor →</Btn></div></div>
    </>
  );
}

/* ---------------------------------------------------------------- Refraction */
export function Refraction() {
  const [d, id, setId] = usePatient();
  const { run } = useApp();
  const nav = useNavigate();
  const cands = useStageCandidates(['refraction', 'screening']);
  const [mode, setMode] = useState('Distance');
  const [f, setF] = useState(null);
  const [bino, setBino] = useState({ cover: true, npc: true, aca: true, stereo: true, worth: false, amsler: false, phoria: false });
  const [remarks, setRemarks] = useState('');
  const [fu, setFu] = useState(180);
  const scr = d?.screenings[0];
  const prev = d?.refractions[0];
  useEffect(() => { if (!d) return; const ar = scr?.autoRef || { od: { sph: 0, cyl: 0, axis: 180 }, os: { sph: 0, cyl: 0, axis: 180 } }; const r = (e) => ({ sph: ((ar[e].sph ?? 0) + 0.25).toFixed(2), cyl: (ar[e].cyl ?? 0).toFixed(2), axis: ar[e].axis ?? 180, add: ageOf(d.patient.dob) >= 40 ? (ageOf(d.patient.dob) >= 55 ? '2.50' : ageOf(d.patient.dob) >= 48 ? '1.75' : '1.00') : '0.00', va: '6/6' }); setF({ od: r('od'), os: r('os'), pd: 62 }); }, [d?.patient.id]); // eslint-disable-line
  if (!d || !f) return <Loading />;
  const set = (p) => (v) => setF((o) => setPath(o, p, v));
  const se = (e) => (+f[e].sph + +f[e].cyl / 2).toFixed(2);
  const stage = 2 + (Object.values(bino).filter(Boolean).length >= 4 ? 1 : 0);
  const stable = prev && Math.abs(+prev.final?.od?.sph - +f.od.sph) <= 0.25 && Math.abs(+prev.final?.od?.cyl - +f.od.cyl) <= 0.25;
  const myopic = +f.od.sph < 0 || +f.os.sph < 0; const astig = +f.od.cyl <= -0.5 || +f.os.cyl <= -0.5; const presby = +f.od.add > 0;
  const lens = presby ? 'Progressive' : 'Single Vision';
  const save = async (complete) => { const r = await run(() => api.post('/refractions', { patientId: d.patient.id, visitId: d.activeVisit?.id, auto: scr?.autoRef, final: f, binocular: bino, remarks, followUp: addDays(fu), lensType: lens, complete }), complete ? 'Final Rx saved & sent to doctor' : 'Draft saved'); if (r && complete) nav('/queue'); };
  const Sel = ({ e, k, opts }) => <select className="inp" value={f[e][k]} onChange={(ev) => set(`${e}.${k}`)(ev.target.value)}>{opts.map((o) => <option key={o}>{o}</option>)}</select>;
  return (
    <>
      <PageHead icon={I.Glasses} title="Refraction" sub="Comprehensive refraction assessment, prescription and vision correction">
        <Btn icon={I.CalendarDays} onClick={() => nav('/patient360')}>Previous Records</Btn>
        <Btn icon={I.Download} onClick={() => scr && setF((o) => ({ ...o, od: { ...o.od, sph: (+scr.autoRef.od.sph).toFixed(2), cyl: (+scr.autoRef.od.cyl).toFixed(2), axis: scr.autoRef.od.axis }, os: { ...o.os, sph: (+scr.autoRef.os.sph).toFixed(2), cyl: (+scr.autoRef.os.cyl).toFixed(2), axis: scr.autoRef.os.axis } }))}>Auto Refraction Import</Btn>
        <Btn icon={I.BarChart3} onClick={() => document.getElementById('ref-trend')?.scrollIntoView({ behavior: 'smooth' })}>Comparative View</Btn>
        <Btn icon={I.Printer} onClick={() => window.print()}>Print Prescription</Btn>
      </PageHead>
      <PatientBar patient={d.patient} tags={[{ label: d.activeVisit?.stage === 'refraction' ? 'In Refraction' : d.activeVisit ? STAGE_LABEL[d.activeVisit.stage] : 'No active visit', color: 'green' }]} extra={[['Visit Type', d.activeVisit ? `OP – ${d.activeVisit.type}` : '–'], ['Department', d.activeVisit?.dept || d.patient.dept], ['Visit', d.activeVisit ? `${fmtDate(d.activeVisit.date)} ${fmtTime(d.activeVisit.createdAt)}` : '–']]} onChange={setId} candidates={cands} />
      <div className="chev-steps mb">{['VA (Vision Acuity)', 'Auto Refraction', 'Subjective Refraction', 'Binocular Test', 'Final Rx'].map((s, i) => <div key={s} className={i < stage ? 'done' : i === stage ? 'cur' : ''}>{i < stage ? <I.CheckCircle2 size={22} /> : <span className="n">{i + 1}</span>}{s}</div>)}</div>
      <div className="grid mb" style={{ gridTemplateColumns: '1fr 1.5fr 1fr 1fr' }}>
        <div className="col" style={{ gap: 14 }}>
          <Card title="Visual Acuity (VA)" icon={I.Eye}><table className="t"><thead><tr><th>Test</th><th>OD (Right)</th><th>OS (Left)</th></tr></thead><tbody>{[['Unaided VA', 'unaided'], ['Pinhole VA', 'pinhole'], ['With Present Glasses', 'glasses']].map(([l, k]) => <tr key={k}><td>{l}</td><td><span className="cellbox">{scr?.va?.[k]?.od || '–'}</span></td><td><span className="cellbox">{scr?.va?.[k]?.os || '–'}</span></td></tr>)}</tbody></table></Card>
          <Card title="Auto Refraction (AR)" icon={I.Download} right={scr && <span className="small green">✓ Imported {fmtTime(scr.createdAt)}</span>}>{scr ? <table className="t"><thead><tr><th>Parameter</th><th>OD</th><th>OS</th></tr></thead><tbody>{['sph', 'cyl', 'axis'].map((k) => <tr key={k}><td>{k.toUpperCase()}</td><td>{scr.autoRef?.od?.[k]}{k !== 'axis' ? ' D' : '°'}</td><td>{scr.autoRef?.os?.[k]}{k !== 'axis' ? ' D' : '°'}</td></tr>)}<tr><td>PD</td><td colSpan={2}><input className="inp sm-inp" type="number" value={f.pd} onChange={(e) => set('pd')(e.target.value)} /> mm</td></tr></tbody></table> : <Empty>No screening data</Empty>}</Card>
        </div>
        <Card title="Subjective Refraction (Final)" icon={I.Glasses} right={<Seg options={['Distance', 'Near (Add)']} value={mode} onChange={setMode} />}>
          <table className="t"><thead><tr><th>Parameter</th><th>OD (Right)</th><th>OS (Left)</th></tr></thead><tbody>
            {(mode === 'Distance' ? [['Sphere (SPH)', 'sph', SPH], ['Cylinder (CYL)', 'cyl', CYL], ['Axis (AXIS)', 'axis', Array.from({ length: 36 }, (_, i) => (i + 1) * 5)], ['VA with Rx', 'va', VA]] : [['Add (ADD)', 'add', ['0.00', '0.75', '1.00', '1.25', '1.50', '1.75', '2.00', '2.25', '2.50', '2.75', '3.00']]]).map(([l, k, opts]) => <tr key={k}><td>{l}</td><td><Sel e="od" k={k} opts={opts} /></td><td><Sel e="os" k={k} opts={opts} /></td></tr>)}
            <tr><td>S.E.</td><td>{se('od')} D</td><td>{se('os')} D</td></tr></tbody></table>
        </Card>
        <Card title="Binocular & Additional Tests" icon={I.Glasses}>{[['cover', 'Cover Test', 'Orthophoria'], ['npc', 'NPC (Near Point of Convergence)', '8 cm'], ['aca', 'AC/A Ratio', '4:1'], ['stereo', 'Stereopsis', '40 sec (Normal)'], ['worth', 'Worth 4 Dot', 'Fusion'], ['amsler', 'Amsler Grid', 'Normal'], ['phoria', 'Phoria', 'Ortho']].map(([k, l, r]) => <CheckItem key={k} square on={bino[k]} onClick={() => setBino({ ...bino, [k]: !bino[k] })} right={<span className="small">{bino[k] ? r : '–'}</span>}>{l}</CheckItem>)}</Card>
        <Card title="Refraction Insights" icon="ai" glow>
          <Finding level="info">{myopic ? 'Myopic' : 'Hyperopic'}{astig ? ' astigmatism' : ''} ({+f.od.sph === +f.os.sph ? 'OU' : 'anisometropia ' + Math.abs(+f.od.sph - +f.os.sph).toFixed(2) + ' D'}).</Finding>
          {prev ? <Finding level={stable ? 'ok' : 'warn'}>{stable ? 'Stable compared to previous visit' : 'Change from previous Rx'} (ΔSPH OD: {(+f.od.sph - +(prev.final?.od?.sph || 0)).toFixed(2)} D).</Finding> : <Finding level="info">No previous refraction on record.</Finding>}
          <Finding>Visual acuity improves to {f.od.va} / {f.os.va} with recommended correction.</Finding>
          <Finding>Suitable for {lens.toLowerCase()} lenses{presby ? ` (age ${ageOf(d.patient.dob)} – presbyopic add)` : ''}.</Finding>
          <Finding level="info">Consider blue-cut / anti-glare for prolonged screen use.</Finding>
        </Card>
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1.5fr 1fr 1fr' }}>
        <Card title="Final Prescription (Rx)" icon={I.FileText} right={<Btn sm icon={I.Copy || I.FileText} onClick={() => { navigator.clipboard?.writeText(`OD ${f.od.sph}/${f.od.cyl}x${f.od.axis} ADD ${f.od.add}; OS ${f.os.sph}/${f.os.cyl}x${f.os.axis} ADD ${f.os.add}; PD ${f.pd}`); }}>Copy Rx</Btn>}>
          <table className="t"><thead><tr><th>Eye</th><th>SPH</th><th>CYL</th><th>Axis</th><th>ADD</th><th>VA (With Rx)</th></tr></thead><tbody>{['od', 'os'].map((e) => <tr key={e}><td className="cyan"><b>{e.toUpperCase()}</b></td><td>{f[e].sph} D</td><td>{f[e].cyl} D</td><td>{f[e].axis}°</td><td>+{f[e].add} D</td><td>{f[e].va}</td></tr>)}</tbody></table>
          <div className="row mt" style={{ gap: 6 }}><Badge color="green">PD: {f.pd} mm</Badge><Badge color="blue">Lens Type: {lens}</Badge><Badge color="green">Lens Suggestion: Anti-Glare / Blue-Cut</Badge></div>
        </Card>
        <Card title="Previous vs Current (Trend)" icon={I.BarChart3}><div id="ref-trend">{prev ? <table className="t"><thead><tr><th>Parameter</th><th>Previous ({fmtDay(prev.createdAt)})</th><th>Current</th><th>Change</th></tr></thead><tbody>{[['SPH (OD)', 'od', 'sph'], ['CYL (OD)', 'od', 'cyl'], ['SPH (OS)', 'os', 'sph'], ['CYL (OS)', 'os', 'cyl']].map(([l, e, k]) => { const c = (+f[e][k] - +(prev.final?.[e]?.[k] || 0)).toFixed(2); return <tr key={l}><td>{l}</td><td>{prev.final?.[e]?.[k]} D</td><td>{f[e][k]} D</td><td><Badge color={Math.abs(c) <= 0.25 ? 'green' : 'yellow'}>{c}</Badge></td></tr>; })}</tbody></table> : <Empty>No previous refraction</Empty>}</div></Card>
        <Card title="Lens & Optical Recommendation" icon={I.Glasses}><div className="row"><I.Glasses size={70} className="cyan" /><div className="col" style={{ gap: 2 }}>{[`${lens} (${presby ? 'Distance + Near' : 'Distance'})`, 'Anti-Glare Coating', 'Blue-Cut (Digital Protection)', 'UV Protection'].map((x) => <CheckItem key={x} square on>{x}</CheckItem>)}</div></div><Btn sm icon={I.ShoppingCart} onClick={() => nav('/optical')} style={{ marginTop: 8 }}>Create Optical Order</Btn></Card>
      </div>
      <div className="grid" style={{ gridTemplateColumns: '2fr 1fr 1.2fr' }}>
        <Card title="Remarks / Technician Notes" icon={I.ClipboardList}><textarea className="inp" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Subjective refraction done. Patient comfortable with final power." /></Card>
        <Card title="Follow-up" icon={I.CalendarDays}><select className="inp" value={fu} onChange={(e) => setFu(+e.target.value)}>{[[30, '1 Month'], [90, '3 Months'], [180, '6 Months'], [365, '1 Year']].map(([v, l]) => <option key={v} value={v}>{l} ({fmtDate(addDays(v))})</option>)}</select></Card>
        <Card><div className="row" style={{ height: '100%', justifyContent: 'center' }}><Btn onClick={() => save(false)}>Save as Draft</Btn><Btn primary onClick={() => save(true)}>Complete & Send to Doctor →</Btn></div></Card>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- Consultation */
export function useConsult(d, ai) {
  const [f, setF] = useState(null);
  useEffect(() => {
    if (!d) return;
    const s = d.screenings[0]; const sug = ai?.consult;
    setF({
      complaint: d.patient.conditions.includes('Cataract') ? 'Gradual, painless blurring of vision; difficulty in night vision and glare.' : d.patient.conditions.includes('POAG') ? 'Blurring of vision, occasional eye heaviness.' : 'Routine eye check-up.',
      duration: '6 months', history: { present: 'Gradual, no pain', pastOcular: d.consultations[0] ? (d.consultations[0].diagnoses || []).join(', ') : 'Nil', family: '' },
      objective: s ? `VA: OD ${s.va?.unaided?.od}, OS ${s.va?.unaided?.os}\nIOP: OD ${s.iop?.od}, OS ${s.iop?.os} mmHg\nLens: ${s.anterior?.lens}` : '',
      diagnoses: sug?.diagnoses?.length ? [...sug.diagnoses] : [], severity: ai?.glaucoma?.score >= 45 ? 'Moderate (OD > OS)' : 'Mild',
      orders: sug?.orders ? [...sug.orders] : [], prescription: sug?.treatment ? clone(sug.treatment) : [],
      plan: [], notes: '', followDays: 42, surgery: null,
    });
  }, [d?.patient.id, !!ai]); // eslint-disable-line
  const submit = async (run, complete) => {
    const body = { patientId: d.patient.id, visitId: d.activeVisit?.id, subjective: `${f.complaint} Duration: ${f.duration}.`, objective: f.objective, assessment: f.diagnoses.join('; '), plan: [...f.plan, f.notes].filter(Boolean).join('. '), diagnoses: f.diagnoses, severity: f.severity, orders: complete ? f.orders.filter((o) => !d.diagnostics.some((x) => x.test === o && x.status !== 'completed')) : [], prescription: complete ? f.prescription : [], followUp: complete && f.followDays ? addDays(f.followDays) : null, surgery: complete ? f.surgery : null, complete };
    return run(() => api.post('/consultations', body), complete ? 'Consultation completed – orders, Rx and follow-up created' : 'Consultation draft saved');
  };
  return [f, setF, submit];
}
export function RxEditor({ items, onChange, patientId }) {
  const [inv] = useApi('/inventory?category=Medicines');
  const [safety, setSafety] = useState(null);
  useEffect(() => { if (!items.length) return setSafety(null); const t = setTimeout(() => api.post('/ai/prescription-safety', { patientId, items }).then(setSafety), 300); return () => clearTimeout(t); }, [JSON.stringify(items), patientId]); // eslint-disable-line
  const upd = (i, k, v) => onChange(items.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <div className="col" style={{ gap: 6 }}>
      {items.map((it, i) => <div key={i} className="rx-row"><I.Droplet size={16} className="cyan" /><select className="inp" value={it.drug} onChange={(e) => upd(i, 'drug', e.target.value)}>{(inv || [{ name: it.drug }]).map((m) => <option key={m.name}>{m.name}</option>)}{inv && !inv.some((m) => m.name === it.drug) && <option>{it.drug}</option>}</select><input className="inp" style={{ width: 70 }} value={it.dose} onChange={(e) => upd(i, 'dose', e.target.value)} /><select className="inp" style={{ width: 90 }} value={it.freq} onChange={(e) => upd(i, 'freq', e.target.value)}>{['OD', 'BD', 'TID', 'QID', 'HS', 'PRN', 'Q2H', 'OD (Before Food)'].map((x) => <option key={x}>{x}</option>)}</select><input className="inp" style={{ width: 90 }} value={it.duration} onChange={(e) => upd(i, 'duration', e.target.value)} /><button className="icon-btn" onClick={() => onChange(items.filter((_, j) => j !== i))}><I.Trash2 size={15} /></button></div>)}
      <Btn sm icon={I.Plus} onClick={() => onChange([...items, { drug: inv?.[0]?.name || 'Carboxymethylcellulose 0.5% Eye Drop', dose: '1 drop', freq: 'TID', duration: '30 Days', qty: 1 }])}>Add Medicine</Btn>
      {safety && <div className={`alert-box ${safety.safe ? 'green' : 'red'}`}><b>{safety.verdict}</b>{safety.issues.map((x, i) => <Finding key={i} level={x.level}>{x.text}</Finding>)}</div>}
    </div>
  );
}

export function Consultation() {
  const [d, id, setId] = usePatient();
  const { run, boot } = useApp();
  const nav = useNavigate();
  const cands = useStageCandidates(['consultation', 'refraction', 'screening']);
  const [ai] = useApi(id ? `/ai/patient/${id}` : null);
  const [f, setF, submit] = useConsult(d, ai);
  const [eye, setEye] = useState('od');
  const [img, setImg] = useState('Fundus');
  const [dxIn, setDxIn] = useState('');
  if (!d || !f) return <Loading />;
  const s = d.screenings[0];
  const upd = (k) => (v) => setF((o) => ({ ...o, [k]: v }));
  const tog = (k, v) => setF((o) => ({ ...o, [k]: o[k].includes(v) ? o[k].filter((x) => x !== v) : [...o[k], v] }));
  const lastOf = (t) => d.diagnostics.find((x) => x.test === t && x.results);
  const fun = lastOf('Fundus Photography'), oct = lastOf('OCT - RNFL') || lastOf('OCT - Macula'), vf = lastOf('Visual Field (24-2)');
  const doc = boot?.doctors.find((x) => x.id === d.activeVisit?.doctorId);
  const finish = async () => { const r = await submit(run, true); if (r) nav('/queue'); };
  return (
    <>
      <PageHead icon={I.Stethoscope} title="Consultation" sub="Clinical evaluation, diagnosis and treatment plan">
        <Btn icon={I.User} onClick={() => nav('/patient360')}>Patient 360</Btn>
        <Btn icon={I.Clock} onClick={() => nav('/patient360')}>Previous Visits</Btn>
        <Btn icon={I.Activity} onClick={() => nav('/journey')}>Clinical Timeline</Btn>
        <Btn icon={I.FileImage} onClick={() => nav('/diagnostics')}>Order Diagnostics</Btn>
        <Btn icon={I.Scissors} onClick={() => setF({ ...f, surgery: f.surgery ? null : { procedure: d.patient.conditions.includes('Pterygium') ? 'Pterygium Excision' : d.patient.conditions.includes('POAG') && !d.patient.conditions.includes('Cataract') ? 'Trabeculectomy' : 'Phaco + IOL', eye: 'OD' } })}>{f.surgery ? '✓ Surgery Plan' : 'Surgery Plan'}</Btn>
      </PageHead>
      <PatientBar patient={d.patient} tags={[{ label: d.activeVisit?.stage === 'consultation' ? 'OP – In Consultation' : d.activeVisit ? STAGE_LABEL[d.activeVisit.stage] : 'No active visit', color: 'green' }]} extra={[['Visit', d.activeVisit?.token || '–'], ['Department', d.activeVisit?.dept || d.patient.dept], ['Doctor', doc?.name || '–'], ['No. of Visits', d.visits.length]]} onChange={setId} candidates={cands} />
      <div className="grid mb" style={{ gridTemplateColumns: '1fr 1.25fr 1.4fr 1.3fr' }}>
        <div className="col" style={{ gap: 14 }}>
          <Card title="Chief Complaint" icon={I.MessageSquare}><textarea className="inp" rows={3} value={f.complaint} onChange={(e) => upd('complaint')(e.target.value)} /><Input label="Duration" value={f.duration} onChange={upd('duration')} /></Card>
          <Card title="History" icon={I.ClipboardList}><div className="kv-list small">{[['Present History', f.history.present], ['Past Ocular History', f.history.pastOcular], ['Systemic History', d.patient.comorbidities.join(', ') || 'Nil'], ['Medications', d.patient.medications || 'Nil'], ['Allergies', d.patient.allergies]].map(([k, v]) => [<span key={k}>{k}</span>, <b key={k + 'v'}>{v}</b>])}</div></Card>
        </div>
        <Card title="Examination (Today)" icon={I.Eye}>{s ? <table className="t"><thead><tr><th>Parameter</th><th>OD (Right)</th><th>OS (Left)</th></tr></thead><tbody>
          <tr><td>Visual Acuity (UCVA)</td><td><span className="cellbox">{s.va?.unaided?.od}</span></td><td><span className="cellbox">{s.va?.unaided?.os}</span></td></tr>
          <tr><td>Visual Acuity (BCVA)</td><td><span className="cellbox">{d.refractions[0]?.final?.od?.va || s.va?.glasses?.od}</span></td><td><span className="cellbox">{d.refractions[0]?.final?.os?.va || s.va?.glasses?.os}</span></td></tr>
          <tr><td>IOP (mmHg)</td><td><span className={`cellbox ${s.iop?.od > 21 ? 'warn' : ''}`}>{s.iop?.od}</span></td><td><span className={`cellbox ${s.iop?.os > 21 ? 'warn' : ''}`}>{s.iop?.os}</span></td></tr>
          <tr><td>Pupil</td><td colSpan={2}>{s.pupil || 'Round, Reactive'}</td></tr><tr><td>Anterior Segment</td><td colSpan={2}>{s.anterior?.cornea === 'Clear' ? 'Normal' : s.anterior?.cornea}</td></tr><tr><td>Lens</td><td colSpan={2}>{s.anterior?.lens}</td></tr>
          <tr><td>Posterior Segment</td><td><span className={`cellbox ${fun?.results.od.cdr >= 0.6 ? 'bad' : ''}`}>{fun ? `C/D ${fun.results.od.cdr}` : '–'}</span></td><td><span className={`cellbox ${fun?.results.os.cdr >= 0.6 ? 'bad' : ''}`}>{fun ? `C/D ${fun.results.os.cdr}` : '–'}</span></td></tr>
        </tbody></table> : <Empty>Screening not done yet</Empty>}</Card>
        <Card title="Eye Findings" icon={I.ScanEye} right={<Seg options={[{ key: 'od', label: 'OD (Right)' }, { key: 'os', label: 'OS (Left)' }]} value={eye} onChange={setEye} />}>
          <div className="row" style={{ alignItems: 'stretch' }}>
            <div className="img-tile" style={{ flex: 1 }}>{img === 'Fundus' ? <Fundus eye={eye.toUpperCase()} size={230} cdr={fun?.results[eye].cdr || 0.4} dr={fun?.results[eye].dr} seed={d.patient.id} style={{ width: '100%', height: 'auto' }} /> : img === 'OCT' ? <OctScan cmt={oct?.results[eye].cmt || 260} seed={d.patient.id + eye} height={230} /> : <div className="row" style={{ justifyContent: 'center', background: '#fff', height: 230 }}><VisualField md={vf?.results[eye].md || -1} size={200} eye={eye} seed={d.patient.id} /></div>}<span className="lbl">{eye.toUpperCase()} – {img}</span></div>
            <div className="col" style={{ width: 90, gap: 6 }}>{[['Fundus', fun], ['OCT', oct], ['VF', vf]].map(([k, has]) => <div key={k} className={`thumb ${img === k ? 'on' : ''}`} onClick={() => setImg(k)}>{k === 'Fundus' ? <Fundus size={60} cdr={fun?.results.od.cdr || 0.4} seed={d.patient.id} /> : k === 'OCT' ? <OctScan height={50} seed={d.patient.id} /> : <VisualField size={56} md={vf?.results.od.md || -1} seed={d.patient.id} />}<span>{k}{!has && ' (–)'}</span></div>)}</div>
          </div>
        </Card>
        <Card title="Clinical Assistant" icon="ai" glow>
          {ai ? <>
            <b className="small">Clinical Summary</b>
            {(ai.summary || []).map((x) => <div key={x} className="small">• {x}</div>)}
            <b className="small" style={{ display: 'block', marginTop: 10 }}>AI Suggestions (Decision Support)</b>
            {ai.consult.diagnoses.map((x) => <CheckItem key={x} square on={f.diagnoses.includes(x)} onClick={() => tog('diagnoses', x)}><span className="small"><b className="green">Dx:</b> {x}</span></CheckItem>)}
            {ai.consult.orders.map((x) => <CheckItem key={x} square on={f.orders.includes(x)} onClick={() => tog('orders', x)}><span className="small">Order: {x}</span></CheckItem>)}
            <div className="small muted mt">AI suggestions are for clinical decision support only. Final diagnosis and treatment are at the doctor's discretion.</div>
          </> : <Loading />}
        </Card>
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1fr 1fr 1.1fr 1.2fr' }}>
        <Card title="Investigations" icon={I.FlaskConical}>{TESTS.slice(0, 7).concat('Biometry (IOL)').map((t) => { const ex = d.diagnostics.find((x) => x.test === t && x.createdAt.slice(0, 10) === todayStr()); return <CheckItem key={t} square on={!!ex || f.orders.includes(t)} onClick={() => !ex && tog('orders', t)} right={ex ? <Badge s={ex.status}>{ex.status}</Badge> : f.orders.includes(t) ? <Badge color="cyan">To order</Badge> : null}>{t}</CheckItem>; })}</Card>
        <Card title="Diagnosis" icon={I.Target}>
          <div className="col" style={{ gap: 6 }}>{f.diagnoses.map((x) => <div key={x} className="dx-chip">{x}<button onClick={() => tog('diagnoses', x)}><I.X size={14} /></button></div>)}</div>
          <div className="row mt"><input className="inp" list="dx-list" placeholder="Add diagnosis…" value={dxIn} onChange={(e) => setDxIn(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && dxIn) { tog('diagnoses', dxIn); setDxIn(''); } }} /><Btn sm icon={I.Plus} onClick={() => { if (dxIn) { tog('diagnoses', dxIn); setDxIn(''); } }} /></div>
          <datalist id="dx-list">{['Primary Open Angle Glaucoma (POAG) – Both Eyes', 'Senile Cataract – Grade 2', 'Senile Cataract – Grade 3', 'Moderate NPDR with DME', 'Dry Eye Disease', 'Myopic Astigmatism', 'Pterygium', 'Keratoconus'].map((x) => <option key={x}>{x}</option>)}</datalist>
          <div className="mt"><Select label="Severity" value={f.severity} onChange={upd('severity')} options={['Mild', 'Moderate (OD > OS)', 'Moderate (OS > OD)', 'Severe']} /></div>
        </Card>
        <Card title="Treatment Plan" icon={I.ClipboardCheck}>{[...(ai?.glaucoma ? ['Start / optimise anti-glaucoma medication', `Target IOP: < ${ai.glaucoma.target} mmHg`] : []), ...(ai?.cataract ? ['Cataract surgical evaluation and IOL planning'] : []), ...(ai?.retina?.severity && ai.retina.severity !== 'ok' ? [ai.retina.recommendations[0]] : []), 'Review with IOP & VF at follow-up', 'Counsel on disease, compliance & follow-up'].map((x) => <CheckItem key={x} square on={f.plan.includes(x)} onClick={() => tog('plan', x)}>{x}</CheckItem>)}{f.surgery && <div className="alert-box mt"><b>Surgery planned:</b> <select className="inp sm-inp" value={f.surgery.procedure} onChange={(e) => upd('surgery')({ ...f.surgery, procedure: e.target.value })}>{['Phaco + IOL', 'Trabeculectomy', 'Pterygium Excision', 'DCR', 'Vitrectomy', 'Anti-VEGF Injection'].map((x) => <option key={x}>{x}</option>)}</select> <select className="inp sm-inp" value={f.surgery.eye} onChange={(e) => upd('surgery')({ ...f.surgery, eye: e.target.value })}><option>OD</option><option>OS</option></select></div>}</Card>
        <Card title="Prescription" icon={I.Pill}><RxEditor items={f.prescription} onChange={upd('prescription')} patientId={d.patient.id} /></Card>
      </div>
      <div className="grid" style={{ gridTemplateColumns: '2fr 1fr 1.2fr' }}>
        <Card title="Clinical Notes" icon={I.FileText}><textarea className="inp" rows={3} value={f.notes} onChange={(e) => upd('notes')(e.target.value)} placeholder="Likely POAG OU. IOP elevated with glaucomatous disc changes. Review after 6 weeks with IOP and VF." /></Card>
        <Card title="Follow-up" icon={I.CalendarDays}><div className="row"><select className="inp" value={f.followDays} onChange={(e) => upd('followDays')(+e.target.value)}>{[[0, 'None'], [7, '1 Week'], [14, '2 Weeks'], [28, '4 Weeks'], [42, '6 Weeks'], [90, '3 Months'], [180, '6 Months']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select><span className="cellbox">{f.followDays ? fmtDate(addDays(f.followDays)) : '–'}</span></div></Card>
        <Card><div className="row" style={{ justifyContent: 'center', height: '100%' }}><Btn onClick={() => submit(run, false)}>Save as Draft</Btn><Btn primary disabled={!f.diagnoses.length} onClick={finish}>Complete Consultation →</Btn></div></Card>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- Diagnostics */
export function TestImage({ x, eye = 'od', h = 130 }) {
  const r = x?.results;
  if (!x) return null;
  if (x.test === 'Fundus Photography') return <Fundus eye={eye.toUpperCase()} size={h} cdr={r?.[eye]?.cdr || 0.4} dr={r?.[eye]?.dr} seed={x.patientId} style={{ width: '100%', height: h }} />;
  if (x.test.startsWith('OCT')) return <OctScan cmt={r?.[eye]?.cmt || (r?.[eye]?.avg ? 250 + (95 - r[eye].avg) : 260)} seed={x.id + eye} height={h} />;
  if (x.test.startsWith('Visual')) return <div className="row" style={{ justifyContent: 'center', background: '#fff', height: h }}><VisualField md={r?.[eye]?.md || -1} size={h - 10} eye={eye} seed={x.patientId} /></div>;
  if (x.test === 'Corneal Topography') return <div className="row" style={{ justifyContent: 'center', background: '#000', height: h }}><TopoMap cyl={r?.cyl} axis={r?.axis} size={h - 10} /></div>;
  if (x.test === 'UBM' || x.test === 'B-Scan') return <UbmScan height={h} />;
  return <div className="row" style={{ justifyContent: 'center', height: h, background: 'var(--panel2)' }}><I.FileImage size={40} className="cyan" /></div>;
}
export function NewInvestigation({ patientId, onClose }) {
  const { run } = useApp(); const [sel, setSel] = useState([]);
  return <Modal title="New Investigation" icon={I.FlaskConical} onClose={onClose}><div className="grid g2">{TESTS.map((t) => <CheckItem key={t} square on={sel.includes(t)} onClick={() => setSel(sel.includes(t) ? sel.filter((x) => x !== t) : [...sel, t])}>{t}</CheckItem>)}</div><div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary disabled={!sel.length} onClick={async () => { const r = await run(() => api.post('/diagnostics', { patientId, tests: sel }), `${sel.length} investigation(s) ordered`); if (r) onClose(); }}>Order {sel.length || ''} Test(s)</Btn></div></Modal>;
}

export function Diagnostics() {
  const [d, id, setId] = usePatient();
  const { run, setPatientId } = useApp();
  const nav = useNavigate();
  const [queue] = useApi('/diagnostics', { interval: 20000 });
  const [patients] = useApi('/patients');
  const [ai] = useApi(id ? `/ai/patient/${id}` : null);
  const [selTest, setSelTest] = useState(null);
  const [entry, setEntry] = useState(null);
  const [cat, setCat] = useState('All');
  const [view, setView] = useState('RNFL');
  const [order, setOrder] = useState(false);
  if (!d || !queue || !patients) return <Loading />;
  const pm = Object.fromEntries(patients.map((p) => [p.id, p]));
  const pending = queue.filter((x) => x.status !== 'completed');
  const visitTests = d.diagnostics.filter((x) => (d.activeVisit && x.visitId === d.activeVisit.id) || x.createdAt.slice(0, 10) === todayStr());
  const tests = visitTests.length ? visitTests : d.diagnostics.slice(0, 6);
  const CATS = { 'Imaging': ['OCT - RNFL', 'OCT - Macula', 'Fundus Photography', 'OCTA - Macula', 'B-Scan'], 'Functional': ['Visual Field (24-2)'], 'Anterior Segment': ['Corneal Topography', 'Pachymetry', 'UBM', 'Biometry (IOL)'] };
  const shown = tests.filter((t) => cat === 'All' || CATS[cat].includes(t.test));
  const cur = tests.find((t) => t.id === selTest) || tests.find((t) => t.status === 'in_progress') || tests[0];
  const hist = (t) => d.diagnostics.filter((x) => x.test === t && x.results).reverse();
  const rnfl = hist('OCT - RNFL');
  const lastR = rnfl.at(-1)?.results;
  const wfIdx = !tests.length ? 0 : tests.every((t) => t.status === 'completed') ? 4 : tests.some((t) => t.status === 'in_progress') ? 2 : 1;
  const setStatus = (t, status) => run(() => api.post(`/diagnostics/${t.id}/status`, { status }), status === 'completed' ? `${t.test} completed – device results received & AI-analysed` : `${t.test} started`);
  const finalize = async () => { const open = tests.filter((x) => x.status !== 'completed'); if (open.length) { run(async () => { throw new Error(`Enter results first: ${open.map((x) => x.test).join(', ')}`); }); setEntry(open[0]); return; } run(async () => true, 'All reports finalized & sent to doctor'); };
  return (
    <>
      <PageHead icon={I.FileImage} title="Diagnostics" sub="Eye investigations, image analysis and diagnostic reports">
        <Btn primary icon={I.Plus} onClick={() => setOrder(true)}>New Investigation</Btn>
        <Btn icon={I.CalendarDays} onClick={() => nav('/patient360')}>View Reports</Btn>
        <Btn icon={I.BarChart3} onClick={() => setView('Trend')}>Compare</Btn>
        <Btn icon={I.Send} onClick={finalize}>Send to Doctor</Btn>
      </PageHead>
      {order && <NewInvestigation patientId={d.patient.id} onClose={() => setOrder(false)} />}
      {entry && <ResultEntry test={entry} onClose={() => setEntry(null)} onDone={() => setSelTest(entry.id)} />}
      <PatientBar patient={d.patient} tags={[{ label: 'Diagnostics', color: 'green' }]} extra={[['Visit Type', d.activeVisit ? `OP – ${d.activeVisit.type}` : '–'], ['Department', d.activeVisit?.dept || d.patient.dept], ['Visit', d.activeVisit ? `${fmtDate(d.activeVisit.date)} ${fmtTime(d.activeVisit.createdAt)}` : '–']]} onChange={setId} candidates={[...new Set(pending.map((x) => x.patientId))].map((pid) => ({ ...pm[pid], sub: pending.filter((x) => x.patientId === pid).map((x) => x.test).join(', ') }))} />
      <div className="grid mb" style={{ gridTemplateColumns: '210px 1fr 280px' }}>
        <div className="col" style={{ gap: 14 }}>
          <Card title="Investigation Workflow" icon={I.ClipboardList}>{['Order Investigation', 'Schedule / Queue', 'Perform Test', 'AI Analysis', 'Report Review', 'Send to Doctor', 'Completed'].map((s, i) => <div key={s} className="row" style={{ padding: '7px 0' }}><span className={`wf-dot ${i < wfIdx ? 'done' : i === wfIdx ? 'cur' : ''}`}>{i < wfIdx && <I.Check size={14} />}</span><span className={i === wfIdx ? 'cyan' : ''}>{s}</span></div>)}</Card>
          <Card title="Current Status">{cur ? <><div className="row"><I.RefreshCw size={22} className={cur.status === 'in_progress' ? 'cyan spin' : 'muted'} /><div><b>{cur.test}</b><div className="small muted">{cur.status === 'in_progress' ? 'Acquiring & Analyzing…' : cur.status === 'completed' ? 'Report ready' : 'Waiting in queue'}</div></div></div><div className="mt"><Progress value={cur.status === 'completed' ? 100 : cur.status === 'in_progress' ? Math.min(95, 20 + minsSince(cur.startedAt || cur.createdAt) * 6) : 5} /></div>
            <div className="row mt" style={{ gap: 6 }}>{cur.status === 'ordered' && <Btn sm primary icon={I.Play} onClick={() => setStatus(cur, 'in_progress')}>Start Test</Btn>}{cur.status === 'in_progress' && <Btn sm primary icon={I.Check} onClick={() => setEntry(cur)}>Enter Results</Btn>}</div></> : <Empty>No tests</Empty>}</Card>
        </div>
        <div className="col" style={{ gap: 14 }}>
          <div className="row between"><Seg options={['All', ...Object.keys(CATS)].map((k) => ({ key: k, label: `${k} (${k === 'All' ? tests.length : tests.filter((t) => CATS[k].includes(t.test)).length})` }))} value={cat} onChange={setCat} /></div>
          <div className="row wrap" style={{ gap: 10 }}>{shown.map((t) => <div key={t.id} className={`test-tile ${cur?.id === t.id ? 'on' : ''}`} onClick={() => setSelTest(t.id)}>{t.status === 'completed' && <I.CheckCircle2 className="tick" />}<div style={{ height: 60, overflow: 'hidden', borderRadius: 6 }}><TestImage x={t} h={60} /></div><b>{t.test.split(' (')[0]}</b><Badge s={t.status}>{t.status}</Badge></div>)}{!shown.length && <Empty>No investigations for this visit – click New Investigation</Empty>}</div>
          {cur && <Card title={`${cur.test} – Analysis (Both Eyes)`} icon={I.ScanEye} right={cur.test === 'OCT - RNFL' && <Seg options={['RNFL', 'Trend']} value={view} onChange={setView} />}>
            {cur.status !== 'completed' ? <div className="empty">Results will appear here once the test is completed. <br /><br />{cur.status === 'ordered' ? <Btn primary icon={I.Play} onClick={() => setStatus(cur, 'in_progress')}>Start {cur.test}</Btn> : <Btn primary icon={I.Check} onClick={() => setEntry(cur)}>Enter results from machine report</Btn>}</div> : <>
              <div className="grid g2">{['od', 'os'].map((e) => <div key={e} className="img-tile"><TestImage x={cur} eye={e} h={150} /><div className="small" style={{ padding: 6, textAlign: 'center' }}><b>{e === 'od' ? 'OD (Right Eye)' : 'OS (Left Eye)'}</b><br />{cur.test === 'OCT - RNFL' && <Badge color={cur.results[e].avg < 75 ? 'red' : cur.results[e].avg < 85 ? 'yellow' : 'green'}>Avg RNFL: {cur.results[e].avg} µm {cur.results[e].avg < 75 ? '(↓ Abnormal)' : cur.results[e].avg < 85 ? '(↓ Borderline)' : '(Normal)'}</Badge>}</div></div>)}</div>
              <div className="small mt row wrap" style={{ gap: 8 }}>{resultText(cur)}{cur.source === 'demo' && <span className="badge b-yellow">DEMO values – not real</span>}{cur.source === 'manual' && <span className="badge b-green">Entered{cur.enteredBy ? ` by ${cur.enteredBy}` : ''}</span>}{cur.report && <a style={{ cursor: 'pointer' }} onClick={() => openReport(cur.id)}><I.Paperclip size={13} /> {cur.report.name}</a>}{cur.remarks && <span className="muted">· {cur.remarks}</span>}</div>
              {cur.test === 'OCT - RNFL' && <div className="grid g3 mt">
                <div><b className="small">RNFL Thickness (µm)</b><LineChart series={[{ name: 'OD', color: '#22d3ee', values: rnfl.map((x) => x.results.od.avg) }, { name: 'OS', color: '#e879f9', values: rnfl.map((x) => x.results.os.avg) }]} labels={rnfl.map((x) => fmtDay(x.createdAt))} height={140} min={40} /></div>
                <div><b className="small">RNFL Deviation Map</b><div className="row" style={{ justifyContent: 'space-around' }}><div style={{ textAlign: 'center' }}><RnflMap q={lastR?.od} size={90} /><div className="small">OD</div></div><div style={{ textAlign: 'center' }}><RnflMap q={lastR?.os} size={90} /><div className="small">OS</div></div></div></div>
                <div><b className="small">Quadrant Analysis (µm)</b><table className="t"><thead><tr><th>Quadrant</th><th>OD</th><th>OS</th></tr></thead><tbody>{[['Superior', 'sup'], ['Inferior', 'inf'], ['Nasal', 'nas'], ['Temporal', 'temp']].map(([l, k]) => <tr key={k}><td>{l}</td><td className={lastR?.od[k] < 70 ? 'red' : ''}>{lastR?.od[k]}</td><td className={lastR?.os[k] < 70 ? 'red' : ''}>{lastR?.os[k]}</td></tr>)}</tbody></table></div>
              </div>}
            </>}
          </Card>}
        </div>
        <div className="col" style={{ gap: 14 }}>
          <Card title="Diagnostic Insights" icon="ai" glow>{ai?.diagnostics ? <>{ai.diagnostics.findings.slice(0, 6).map((x, i) => <Finding key={i} level={x.level}>{x.text}</Finding>)}{ai.diagnostics.impression.length > 0 && <div className="alert-box mt"><h4><I.Target size={16} />Impression</h4>{ai.diagnostics.impression.map((x) => <div key={x} className="small">{x}</div>)}</div>}</> : <Empty>No completed tests yet</Empty>}</Card>
          <Card title="Diagnostics Queue" icon={I.ListOrdered} right={<span className="small">{pending.length}</span>}><div className="col" style={{ gap: 6, maxHeight: 220, overflowY: 'auto' }}>{pending.slice(0, 12).map((x) => <div key={x.id} className="row click-row" onClick={() => { setPatientId(x.patientId); setSelTest(x.id); }}><Badge color="cyan">{pm[x.patientId]?.name.split(' ').slice(1, 2).join('')}</Badge><span className="small" style={{ flex: 1 }}>{x.test}</span><Badge s={x.status}>{x.status === 'ordered' ? 'Waiting' : 'In Progress'}</Badge></div>)}{!pending.length && <Empty>Queue clear</Empty>}</div></Card>
          <Card title="Previous Reports (Trend)" icon={I.FileText}>{d.diagnostics.filter((x) => x.status === 'completed' && !tests.includes(x)).slice(0, 4).map((x) => <div key={x.id} className="row between" style={{ padding: '4px 0' }}><div><div style={{ fontSize: 14 }}>{x.test}</div><div className="small muted">{fmtDate(x.createdAt)}</div></div><Btn sm icon={I.Eye} onClick={() => setSelTest(x.id)}>View</Btn></div>)}</Card>
        </div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: '3fr 1fr' }}>
        <Card title="All Investigations (This Visit)" icon={I.CalendarDays}><div className="row wrap" style={{ gap: 8 }}>{tests.map((t) => <div key={t.id} className="inv-chip" onClick={() => setSelTest(t.id)}>{t.status === 'completed' ? <I.CheckCircle2 className="green" /> : t.status === 'in_progress' ? <I.RefreshCw className="cyan spin" /> : <I.Clock className="muted" />}<div><b>{t.test}</b><div className="small muted">{t.status === 'ordered' ? 'Queued' : t.status.replace('_', ' ')}</div></div></div>)}</div></Card>
        <Card><div className="row" style={{ height: '100%', justifyContent: 'center' }}><Btn primary disabled={!tests.length} onClick={finalize}>Finalize Report & Send to Doctor →</Btn></div></Card>
      </div>
    </>
  );
}
