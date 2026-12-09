import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import * as I from 'lucide-react';
import { api, useApi, useApp, fmtDate, fmtDay, todayStr, addDays } from '../api';
import { PageHead, Card, Badge, Btn, Finding, Loading, Empty, Seg, Input, Select, CheckItem, Modal, PatientBar } from '../components/ui';
import { LineChart, Legend, Gauge } from '../components/charts';
import { Fundus, OctScan, RnflMap, VisualField } from '../components/imaging';
import { usePatient } from './Patients';
import { RxEditor } from './Clinical';

/** Patients with a given condition, for the patient switcher. */
export function useConditionCandidates(cond) {
  const [patients] = useApi('/patients');
  return useMemo(() => (patients || []).filter((p) => p.conditions.includes(cond)).map((p) => ({ ...p, sub: p.conditions.join(', ') })), [patients, cond]);
}
export function usePatientWith(cond) {
  const r = usePatient();
  const cands = useConditionCandidates(cond);
  const { setPatientId } = useApp();
  return [...r, cands, () => cands[0] && setPatientId(cands[0].id)];
}
function NoData({ what, onPick, label }) {
  return <Card><div className="empty">This patient has no {what} data yet. <br /><br /><Btn primary onClick={onPick}>Open a {label} patient</Btn></div></Card>;
}

export function RecordIopModal({ patientId, onClose }) {
  const { run } = useApp(); const [f, setF] = useState({ od: '', os: '' });
  return <Modal title="Record IOP" icon={I.Gauge} onClose={onClose}><div className="grid g2"><Input label="IOP OD (mmHg)" type="number" value={f.od} onChange={(v) => setF({ ...f, od: v })} /><Input label="IOP OS (mmHg)" type="number" value={f.os} onChange={(v) => setF({ ...f, os: v })} /></div><div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary disabled={!f.od || !f.os} onClick={async () => { const r = await run(() => api.post('/screenings', { patientId, iop: { od: +f.od, os: +f.os } }), 'IOP recorded – glaucoma risk recalculated'); if (r) onClose(); }}>Save</Btn></div></Modal>;
}
export function TreatmentModal({ patientId, onClose, defaults }) {
  const { run } = useApp(); const [items, setItems] = useState(defaults || []);
  return <Modal title="Update Treatment" icon={I.Pill} onClose={onClose} width={820}><RxEditor items={items} onChange={setItems} patientId={patientId} /><div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary disabled={!items.length} onClick={async () => { const r = await run(() => api.post('/prescriptions', { patientId, items }), 'Prescription sent to pharmacy'); if (r) onClose(); }}>Send to Pharmacy</Btn></div></Modal>;
}
export function FollowUpBox({ patientId, type, defaultDays = 42, onDone, extra }) {
  const { run } = useApp(); const [days, setDays] = useState(defaultDays);
  return <div className="row wrap"><select className="inp" style={{ width: 130 }} value={days} onChange={(e) => setDays(+e.target.value)}>{[[14, '2 Weeks'], [28, '4 Weeks'], [42, '6 Weeks'], [90, '3 Months'], [180, '6 Months']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select><span className="cellbox">{fmtDate(addDays(days))}</span>{extra}<Btn primary onClick={async () => { const r = await run(() => api.post('/appointments', { patientId, doctorId: type.doctorId, date: addDays(days), time: '10:00', type: type.label }), `Follow-up booked for ${fmtDate(addDays(days))}`); if (r) { await api.post('/messages', { patientId, text: `Your ${type.label} is scheduled on ${fmtDate(addDays(days))} 10:00 AM.`, agent: 'Follow-up & Recall Agent' }); onDone?.(); } }}>Complete & Send to Doctor →</Btn></div>;
}

/* ---------------------------------------------------------------- Glaucoma */
export function GlaucomaView({ agent }) {
  const [d, id, setId, cands, pickFirst] = usePatientWith('POAG');
  const [ai, reload] = useApi(id ? `/ai/patient/${id}` : null);
  const nav = useNavigate();
  const { run } = useApp();
  const [iopM, setIopM] = useState(false); const [rxM, setRxM] = useState(false);
  const [plan, setPlan] = useState({});
  if (!d || !ai) return <Loading />;
  const g = ai.glaucoma;
  const head = <PatientBar patient={d.patient} tags={[d.patient.conditions?.includes('POAG') ? { label: 'Glaucoma Follow-up', color: 'green' } : { label: 'Glaucoma Evaluation', color: 'yellow' }]} extra={g ? [['Diagnosis', d.patient.conditions?.includes('POAG') ? 'Primary Open Angle Glaucoma (POAG)' : 'Not diagnosed – under evaluation'], ['Severity', g.stage.split(' (')[0]], ['Affected Eye', (() => { const s0 = d.screenings[0]?.iop; const t = 21; if (!s0) return '–'; const r = s0.od > t, l = s0.os > t; return r && l ? 'Both Eyes (OU)' : r ? 'Right Eye (OD)' : l ? 'Left Eye (OS)' : 'None (IOP normal)'; })()], ['Last Visit', fmtDate(d.visits[0]?.date)], ['Next Review', d.appointments.find((a) => a.date >= todayStr())?.date ? fmtDate(d.appointments.find((a) => a.date >= todayStr()).date) : '–']] : []} onChange={setId} candidates={cands} />;
  const actions = <>
    <Btn primary icon={I.Sparkles} onClick={() => run(() => reload(), 'AI risk analysis refreshed')}>AI Risk Analysis</Btn>
    <Btn icon={I.Gauge} onClick={() => setIopM(true)}>Record IOP</Btn>
    <Btn icon={I.FileImage} onClick={() => nav('/diagnostics')}>Add OCT / VF</Btn>
    <Btn icon={I.Pill} onClick={() => setRxM(true)}>Treatment Plan</Btn>
    <Btn icon={I.Printer} onClick={() => window.print()}>Reports</Btn>
  </>;
  const modals = <>{iopM && <RecordIopModal patientId={id} onClose={() => setIopM(false)} />}{rxM && <TreatmentModal patientId={id} onClose={() => setRxM(false)} defaults={[{ drug: 'Timolol 0.5% Eye Drop', dose: '1 drop', freq: 'BD', duration: '30 Days', qty: 1 }, { drug: 'Latanoprost 0.005% Eye Drop', dose: '1 drop', freq: 'HS', duration: '30 Days', qty: 1 }]} />}</>;
  if (!g) return <><PageHead icon={I.Eye} title={agent ? 'Glaucoma Agent' : 'Glaucoma Monitoring'} sub="Complete glaucoma care – IOP, RNFL, Visual Field, progression and treatment tracking" active={agent}>{actions}</PageHead>{head}{modals}<NoData what="glaucoma (IOP / RNFL)" label="glaucoma" onPick={pickFirst} /></>;
  const base = g.rnflSeries[0], last = g.rnflSeries.at(-1);
  const baseIop = g.iopSeries[0], curIop = g.current;
  const vfHist = d.diagnostics.filter((x) => x.test === 'Visual Field (24-2)' && x.results);
  const vfBase = vfHist.at(-1)?.results, vf = g.vf;
  const vfProg = vf && vfBase && (vf.od.md - vfBase.od.md < -1 || vf.os.md - vfBase.os.md < -1);
  const glDrugs = d.prescriptions.flatMap((r) => r.items).filter((i) => /Timolol|Latanoprost|Brimonidine|Dorzolamide/.test(i.drug)).filter((x, i, a) => a.findIndex((y) => y.drug === x.drug) === i);
  const L = g.iopSeries.map((x) => fmtDay(x.date));
  const fund = g.fundus;
  return (
    <>
      <PageHead icon={I.Eye} title={agent ? 'Glaucoma Agent' : 'Glaucoma Monitoring'} sub={agent ? 'AI-powered glaucoma screening, risk assessment, progression monitoring and treatment support' : 'Complete glaucoma care – IOP, RNFL, Visual Field, progression and treatment tracking'} active={agent}>{actions}</PageHead>
      {head}{modals}
      <div className="grid mb" style={{ gridTemplateColumns: '1fr 1fr 1fr 1fr 1.3fr' }}>
        <Card title="IOP (mmHg)" icon={I.Eye}><div className="grid g2">{['od', 'os'].map((e) => <div key={e} className={`iop-box ${curIop?.[e] > g.target ? 'high' : 'ok'}`}><div className="small">{e === 'od' ? 'OD (Right)' : 'OS (Left)'}</div><div className="big">{curIop?.[e]} {curIop?.[e] > g.target && '↑'}</div></div>)}</div><div className="badge b-green mt">Target ≤ {g.target} mmHg</div></Card>
        <Card title="CCT (Pachymetry)" icon={I.Layers}><div className="grid g2">{['od', 'os'].map((e) => <div key={e} className="statbox"><div className="l">{e.toUpperCase()}</div><div className="v">{g.pachy?.[e] || '–'}<small>µm</small></div></div>)}</div></Card>
        <Card title="Cup–Disc Ratio (C/D)" icon={I.CircleDot}><div className="grid g2">{['od', 'os'].map((e) => <div key={e} className="statbox"><div className="l">{e.toUpperCase()}</div><div className={`v ${fund?.[e]?.cdr >= 0.6 ? 'yellow' : ''}`}>{fund?.[e]?.cdr ?? '–'}</div></div>)}</div></Card>
        <Card title="RNFL Avg Thickness" icon={I.BarChart3}><div className="grid g2">{['od', 'os'].map((e) => <div key={e} className={`iop-box ${last?.[e] == null ? '' : last[e] < 85 ? 'high' : 'ok'}`}><div className="small">{e.toUpperCase()}</div><div className="big">{last?.[e] != null ? <>{last[e]}µm {last[e] < 85 && '(↓)'}</> : '–'}</div></div>)}</div><div className="small muted mt" style={{ textAlign: 'center' }}>Normal: 90 – 110 µm</div></Card>
        <Card title="Glaucoma Insights" icon="ai" glow>{g.findings.map((x, i) => <Finding key={i} level={x.level}>{x.text}</Finding>)}<div className="alert-box mt"><h4><I.Target size={16} />Recommendation:</h4><div className="small">{g.recommendations[0]}</div></div></Card>
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1.3fr 1.5fr' }}>
        <Card title="OCT – RNFL Thickness" icon={I.Eye}><div className="row" style={{ justifyContent: 'space-around' }}>{['od', 'os'].map((e) => <div key={e} style={{ textAlign: 'center' }}><div className="small">{e === 'od' ? 'OD (Right Eye)' : 'OS (Left Eye)'}</div><RnflMap q={g.latestRnfl?.[e]} size={140} /></div>)}<div className="rnfl-legend" title="RNFL thickness (µm)"><i />{[120, 100, 80, 60, 40, 20].map((v) => <span key={v}>{v}</span>)}</div></div></Card>
        <Card title="RNFL Trend (Average Thickness)" icon={I.BarChart3} right={<Legend items={[{ name: 'OD', color: '#22d3ee' }, { name: 'OS', color: '#e879f9' }]} />}>
          <div className="row" style={{ alignItems: 'flex-start' }}><div style={{ flex: 1 }}><LineChart series={[{ name: 'OD', color: '#22d3ee', values: g.rnflSeries.map((x) => x.od) }, { name: 'OS', color: '#e879f9', values: g.rnflSeries.map((x) => x.os) }]} labels={g.rnflSeries.map((x) => fmtDay(x.date))} height={170} min={60} /></div>
            {g.rnflChange && <div className="statbox" style={{ width: 160 }}><div className="small">Change (since baseline)</div>{['od', 'os'].map((e) => <div key={e} className="badge b-red mt" style={{ display: 'block' }}>{e.toUpperCase()}: {g.rnflChange.fromBase[e]} µm ({g.rnflChange[e + 'Pct']}%)</div>)}</div>}</div>
        </Card>
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1.2fr 1.5fr 1fr' }}>
        <Card title="Visual Field (24-2)" icon={I.Eye}>{vf ? <div className="row" style={{ gap: 14 }}>{['od', 'os'].map((e) => <div key={e} style={{ textAlign: 'center' }}><div className="small">{e.toUpperCase()}</div><VisualField md={vf[e].md} size={100} eye={e} seed={id} /></div>)}<table className="t"><thead><tr><th>VF Indices</th><th>OD</th><th>OS</th></tr></thead><tbody><tr><td>MD (dB)</td><td>{vf.od.md}</td><td>{vf.os.md}</td></tr><tr><td>PSD (dB)</td><td>{vf.od.psd}</td><td>{vf.os.psd}</td></tr><tr><td>VFI (%)</td><td className="green">{vf.od.vfi}%</td><td className="green">{vf.os.vfi}%</td></tr></tbody></table></div> : <Empty>No VF yet</Empty>}{vf && <div className="row" style={{ justifyContent: 'center' }}><Badge color={vfProg ? 'red' : 'green'}>{vfProg ? 'Progressing' : 'Stable'}</Badge></div>}</Card>
        <Card title="Progression Analysis" icon={I.BarChart3}><table className="t"><thead><tr><th>Parameter</th><th>Baseline<br /><span className="small muted">({fmtDay(baseIop?.date || base?.date)})</span></th><th>Current<br /><span className="small muted">({fmtDay(curIop?.date || last?.date)})</span></th><th>Change</th><th>Trend</th></tr></thead><tbody>
          {[['IOP (mmHg)', baseIop && `${baseIop.od} / ${baseIop.os}`, curIop && `${curIop.od} / ${curIop.os}`, baseIop && curIop && [curIop.od - baseIop.od, curIop.os - baseIop.os], true], ['RNFL Avg (µm)', base && `${base.od} / ${base.os}`, last && `${last.od} / ${last.os}`, base && last && [last.od - base.od, last.os - base.os], false], ['C/D Ratio', fund && `${(fund.od.cdr - 0.09).toFixed(2)} / ${(fund.os.cdr - 0.09).toFixed(2)}`, fund && `${fund.od.cdr} / ${fund.os.cdr}`, fund && [0.09, 0.09], true], ['MD (dB)', vfBase && `${vfBase.od.md} / ${vfBase.os.md}`, vf && `${vf.od.md} / ${vf.os.md}`, vf && vfBase && [+(vf.od.md - vfBase.od.md).toFixed(2), +(vf.os.md - vfBase.os.md).toFixed(2)], false]].map(([l, b, c, ch, upBad]) => <tr key={l}><td>{l}</td><td>{b || '–'}</td><td>{c || '–'}</td><td className={ch && (upBad ? ch[0] > 0 : ch[0] < 0) ? 'red' : 'green'}>{ch ? `${ch[0] > 0 ? '+' : ''}${ch[0].toFixed ? +ch[0].toFixed(2) : ch[0]} / ${ch[1] > 0 ? '+' : ''}${+(+ch[1]).toFixed(2)}` : '–'}</td><td>{ch && (ch[0] !== 0) ? (ch[0] > 0 ? <I.TrendingUp size={16} className={upBad ? 'red' : 'green'} /> : <I.TrendingUp size={16} style={{ transform: 'scaleY(-1)' }} className={upBad ? 'green' : 'red'} />) : '–'}</td></tr>)}
        </tbody></table></Card>
        <Card title="Current Treatment" icon={I.Pill} right={<Btn sm icon={I.Pencil} onClick={() => setRxM(true)}>Update</Btn>}>{glDrugs.length ? glDrugs.map((x) => <CheckItem key={x.drug} square on right={<span className="small">{x.freq} (OU)</span>}>{x.drug}</CheckItem>) : <Empty>No anti-glaucoma medication</Empty>}</Card>
      </div>
      <div className="grid" style={{ gridTemplateColumns: '1.2fr 1.3fr 1fr 1fr' }}>
        <Card title="Glaucoma Stage & Risk" icon={I.Settings}><div className="row"><Gauge value={g.score} label={g.stage.split(' (')[0]} sub={`(${g.stage.split('(')[1]?.replace(')', '') || ''})`} size={200} /><div className="alert-box" style={{ textAlign: 'center' }}><div className="small">Progression Risk (12 months)</div><div style={{ fontSize: 28, fontWeight: 700 }} className="yellow">~ {g.score}%</div><div className="small">({g.label} Risk)</div></div></div></Card>
        <Card title="Plan & Follow-up" icon={I.ClipboardList}>{[...g.recommendations, 'Consider SLT / additional therapy (if IOP remains > target)'].map((x) => <CheckItem key={x} square on={plan[x] ?? true} onClick={() => setPlan({ ...plan, [x]: !(plan[x] ?? true) })}><span className="small">{x}</span></CheckItem>)}</Card>
        <Card title="Next Follow-up" icon={I.CalendarDays}><FollowUpBox patientId={id} type={{ doctorId: 'D3', label: 'Glaucoma Follow-up (IOP + OCT + VF)' }} defaultDays={g.score >= 45 ? 42 : 90} /></Card>
        <Card title="IOP Trend" icon={I.Activity}><LineChart series={[{ name: 'OD', color: '#22d3ee', values: g.iopSeries.map((x) => x.od) }, { name: 'OS', color: '#e879f9', values: g.iopSeries.map((x) => x.os) }, { name: 'Target', color: '#22c55e', values: g.iopSeries.map(() => g.target) }]} labels={L} height={150} min={10} showDots /></Card>
      </div>
    </>
  );
}
export const Glaucoma = () => <GlaucomaView />;

/* ---------------------------------------------------------------- Retina */
export function RetinaView({ agent }) {
  const [d, id, setId, cands, pickFirst] = usePatientWith('Diabetic Retinopathy');
  const [ai] = useApi(id ? `/ai/patient/${id}` : null);
  const nav = useNavigate();
  const { run } = useApp();
  const [tx, setTx] = useState({});
  const [imgTab, setImgTab] = useState('Fundus');
  if (!d || !ai) return <Loading />;
  const r = ai.retina;
  const actions = <><Btn primary icon={I.Sparkles} onClick={() => nav('/diagnostics')}>AI Analyze</Btn><Btn icon={I.TrendingUp} onClick={() => document.getElementById('ret-prog')?.scrollIntoView({ behavior: 'smooth' })}>Progression</Btn><Btn icon={I.ClipboardList} onClick={() => document.getElementById('ret-tx')?.scrollIntoView({ behavior: 'smooth' })}>Treatment Plan</Btn><Btn icon={I.Syringe} onClick={() => scheduleInj()}>Injectable Schedule</Btn><Btn icon={I.Printer} onClick={() => window.print()}>Reports</Btn></>;
  const injections = d.surgeries.filter((s) => s.procedure === 'Anti-VEGF Injection').sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const scheduleInj = () => { const last = injections.at(-1); const date = last?.date && last.date >= todayStr() ? addDays(Math.round((new Date(last.date) - new Date()) / 86400000) + 28) : addDays(7); return run(() => api.post('/surgeries', { patientId: id, procedure: 'Anti-VEGF Injection', eye: r?.dme?.includes('OS') && !r.dme.includes('OU') ? 'OS' : 'OD', surgeonId: 'D2', date, time: '11:00', ot: 'OT-2' }), `Anti-VEGF injection scheduled ${fmtDate(date)}`); };
  const head = <PatientBar patient={d.patient} tags={[{ label: 'Retina Care', color: 'green' }]} extra={r ? [['Diagnosis (Primary)', r.grade], ['Laterality', 'Both Eyes (OU)'], ['Last Retina Visit', fmtDate(r.cmtSeries.at(-1)?.date)], ['Systemic', d.patient.comorbidities.join(', ') || 'Nil']] : []} onChange={setId} candidates={cands} />;
  if (!r) return <><PageHead icon={I.ScanEye} title={agent ? 'Retina Agent' : 'Retina Intelligence'} sub="AI-powered retinal imaging analysis, disease detection and progression tracking" active={agent}>{actions}</PageHead>{head}<NoData what="retina (OCT macula / fundus)" label="retina" onPick={pickFirst} /></>;
  const oct = d.diagnostics.filter((x) => x.test === 'OCT - Macula' && x.results);
  const [curO, prevO] = [oct[0], oct[1]];
  const cmt = r.latest || { od: 260, os: 260 };
  const layer = (e) => ({ inner: Math.round(cmt[e] * 0.475), outer: Math.round(cmt[e] * 0.525), vol: +(cmt[e] / 30.6).toFixed(1) });
  const txItems = [...r.recommendations, 'Bilateral treatment – OD first', 'Optimize systemic control (Diabetes, BP, Lipids)'];
  return (
    <>
      <PageHead icon={I.ScanEye} title={agent ? 'Retina Agent' : 'Retina Intelligence'} sub={agent ? 'AI-powered retinal image analysis, disease detection, grading and progression monitoring' : 'AI-powered retinal imaging analysis, disease detection and progression tracking'} active={agent}>{actions}</PageHead>
      {head}
      <div className="grid mb" style={{ gridTemplateColumns: '1fr 1fr 1fr 1fr 1.25fr' }}>
        {['OD', 'OS'].map((e) => <Card key={e} title="Fundus Photograph" right={<span className="small">{e} ({e === 'OD' ? 'Right' : 'Left'} Eye)</span>}><div className="img-tile"><Fundus eye={e} dr={r.fundus?.[e.toLowerCase()]?.dr} cdr={r.fundus?.[e.toLowerCase()]?.cdr || 0.4} seed={id} size={200} marks style={{ width: '100%', height: 'auto' }} /></div></Card>)}
        {['od', 'os'].map((e) => <Card key={e} title={`OCT – Macula (${e.toUpperCase()})`}><div className="img-tile"><OctScan cmt={cmt[e]} seed={id + e} height={170} /><div style={{ textAlign: 'center', padding: 6 }}><Badge color={cmt[e] > 300 ? 'red' : 'green'}>CMT: {cmt[e]} µm {cmt[e] > 300 && '↑'}</Badge></div></div></Card>)}
        <Card title="Retina Analysis" icon="ai" glow right={<Badge color="green">Analysis Complete ✓</Badge>}><div className={`alert-box ${r.severity === 'high' ? 'red' : r.severity === 'warn' ? '' : 'green'} mb`}><h4><I.AlertTriangle size={16} />{r.headline}</h4><span className="small">Confidence {r.confidence}%</span></div>{r.findings.map((x, i) => <Finding key={i} level={x.level}>{x.text}</Finding>)}</Card>
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1fr 1.4fr 1.2fr 1fr' }}>
        <Card title="Disease Assessment" icon={I.ClipboardList}><div className="kv-list">{[['DR Grade', <Badge key="g" color={r.severity === 'high' ? 'red' : 'yellow'}>{r.grade}</Badge>], ['DME (Macular Edema)', <Badge key="d" color={r.dme.startsWith('Present') ? 'red' : 'green'}>{r.dme}</Badge>], ['CMT (OD / OS)', `${cmt.od} µm / ${cmt.os} µm`], ['Grade OD / OS', `${r.gradeOd} / ${r.gradeOs}`], ['Neovascularization', r.grade === 'PDR' ? 'Present' : 'Not Detected']].map(([k, v]) => [<span key={k}>{k}</span>, <b key={k + 'v'}>{v}</b>])}</div></Card>
        <Card title="OCT Layer Analysis (Macula)" icon={I.Layers}><div className="row"><RnflMap q={{ sup: 300 - cmt.od / 4, inf: 300 - cmt.od / 4, nas: 120 - (cmt.od - 250) / 2, temp: 110 - (cmt.od - 250) / 2 }} size={120} /><table className="t"><thead><tr><th>Metric</th><th>OD</th><th>OS</th><th>Normal</th></tr></thead><tbody><tr><td>CMT (µm)</td><td className={cmt.od > 300 ? 'red' : ''}>{cmt.od}</td><td className={cmt.os > 300 ? 'red' : ''}>{cmt.os}</td><td>&lt; 300</td></tr><tr><td>Inner Retinal</td><td>{layer('od').inner}</td><td>{layer('os').inner}</td><td>100–140</td></tr><tr><td>Outer Retinal</td><td>{layer('od').outer}</td><td>{layer('os').outer}</td><td>120–160</td></tr><tr><td>Volume (mm³)</td><td>{layer('od').vol}</td><td>{layer('os').vol}</td><td>8.0–10.0</td></tr></tbody></table></div></Card>
        <Card title="Disease Progression" icon={I.TrendingUp}><div id="ret-prog"><LineChart series={[{ name: 'OD (CMT)', color: '#e879f9', values: r.cmtSeries.map((x) => x.od) }, { name: 'OS (CMT)', color: '#22d3ee', values: r.cmtSeries.map((x) => x.os) }]} labels={r.cmtSeries.map((x) => fmtDay(x.date))} height={160} min={200} /></div></Card>
        <Card title="Risk & Focus" icon={I.Target}><div className="kv-list"><span>Risk of progression to PDR</span><Badge color={r.progressionRisk === 'Medium' ? 'yellow' : 'green'}>{r.progressionRisk}</Badge><span>Risk of vision loss (6–12m)</span><Badge color={r.dme.startsWith('Present') ? 'yellow' : 'green'}>{r.dme.startsWith('Present') ? 'Medium' : 'Low'}</Badge></div><b className="small" style={{ display: 'block', marginTop: 10 }}>Key Focus</b>{d.patient.comorbidities.includes('Diabetes') && <Finding>Control blood sugar (HbA1c)</Finding>}<Finding>Treat / monitor macular edema</Finding></Card>
      </div>
      <div className="grid" style={{ gridTemplateColumns: '1.3fr 1.3fr 1fr 1fr' }}>
        <Card title="Previous vs Current (Key Images)" icon={I.FileImage}>{curO && prevO ? ['od', 'os'].map((e) => <div key={e} className="row mb" style={{ gap: 8 }}><b className="small" style={{ width: 54 }}>OCT – {e.toUpperCase()}</b><div className="img-tile" style={{ flex: 1 }}><OctScan cmt={prevO.results[e].cmt} seed={prevO.id + e} height={60} /><div className="small" style={{ textAlign: 'center' }}>{fmtDate(prevO.createdAt)}<br />CMT: {prevO.results[e].cmt} µm</div></div><I.ArrowRight className="muted" /><div className="img-tile" style={{ flex: 1 }}><OctScan cmt={curO.results[e].cmt} seed={curO.id + e} height={60} /><div className="small" style={{ textAlign: 'center' }}>{fmtDate(curO.createdAt)}<br /><span className={curO.results[e].cmt > prevO.results[e].cmt ? 'red' : 'green'}>CMT: {curO.results[e].cmt} µm ({curO.results[e].cmt - prevO.results[e].cmt > 0 ? '+' : ''}{curO.results[e].cmt - prevO.results[e].cmt})</span></div></div></div>) : <Empty>Need two OCT scans to compare</Empty>}</Card>
        <Card title="Treatment Plan" icon={I.ClipboardList}><div id="ret-tx">{txItems.map((x) => <CheckItem key={x} square on={!!tx[x]} onClick={() => setTx({ ...tx, [x]: !tx[x] })}><span className="small">{x}</span></CheckItem>)}</div></Card>
        <Card title="Injectable Schedule" icon={I.Syringe} right={<Btn sm icon={I.Plus} onClick={scheduleInj}>Schedule</Btn>}><div className="vtl">{injections.map((s, i) => <div key={s.id} className={s.status === 'completed' ? 'done' : s.date === todayStr() ? 'cur' : ''}><span className="small">Injection #{i + 1} – {s.date ? fmtDate(s.date) : 'to schedule'} {s.date === todayStr() && '(Today)'}</span> <Badge s={s.status}>{s.status}</Badge></div>)}{!injections.length && <div className="small muted">No injections scheduled</div>}</div></Card>
        <Card title="Follow-up & Alerts" icon={I.Bell}><FollowUpBox patientId={id} type={{ doctorId: 'D2', label: 'Retina Review (OCT)' }} defaultDays={r.dme.startsWith('Present') ? 42 : 90} /><div className="kv-list mt small"><span>Repeat Tests</span><b>OCT • Fundus Photo</b><span>Alert</span><b>Monitor CMT & vision changes</b></div></Card>
      </div>
    </>
  );
}
export const Retina = () => <RetinaView />;
