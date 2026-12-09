import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import * as I from 'lucide-react';
import { api, useApi, useApp, inr, fmtTime, fmtDate, fmtDay, todayStr, addDays, ageOf, minsSince } from '../api';
import { PageHead, Card, Kpi, Badge, Btn, Avatar, Finding, Loading, Empty, Seg, Input, Select, CheckItem, Modal, PatientBar, Progress, Steps, Tabs } from '../components/ui';
import { LineChart, Legend, Donut, Ring, Gauge, Sparkline, PALETTE } from '../components/charts';
import { Fundus, OctScan, EyePhoto, RnflMap } from '../components/imaging';
import { usePatient, Toggle, STAGE_LABEL } from './Patients';
import { useScreeningForm, useConsult, RxEditor, useStageCandidates, TestImage, NewInvestigation, TESTS, VA } from './Clinical';
import { RetinaView, GlaucomaView, usePatientWith } from './Specialty';
import { ResultEntry } from './Results';
import { NursingView, useIP, NewSurgeryModal } from './Surgery';
import { PharmacyView } from './Ops';

const CORE = [
  ['screening', 'Screening Agent', I.Eye, '#22d3ee'], ['consultation', 'Consultation Agent', I.Stethoscope, '#a78bfa'], ['retina', 'Retina Agent', I.ScanEye || I.Eye, '#f472b6'],
  ['glaucoma', 'Glaucoma Agent', I.Gauge, '#22c55e'], ['cataract', 'Cataract Agent', I.CircleDot, '#facc15'], ['diagnostics', 'Diagnostics Agent', I.FlaskConical, '#60a5fa'],
  ['pharmacy', 'Pharmacy Agent', I.Pill, '#fb923c'], ['nursing', 'Nursing Agent', I.HeartPulse, '#f87171'], ['discharge', 'Discharge Agent', I.LogOut, '#94a3b8'],
];
const ICON = Object.fromEntries(CORE.map((c) => [c[0], c[2]]));
const EXTRA_ICON = { call: I.Phone, appointment: I.CalendarDays, surgery: I.Scissors, inventory: I.Boxes, revenue: I.IndianRupee, engagement: I.MessageCircle, claims: I.Shield };
const iconOf = (k) => ICON[k] || EXTRA_ICON[k] || I.Bot;

/** Live scan of one agent: what it checked, its findings (click → open the patient/module), Run now. */
function AgentFindings({ k, max = 340, onRan }) {
  const [s, load] = useApi(`/agents/${k}/scan`); const { run, setPatientId } = useApp(); const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  if (!s) return <Loading />;
  const doRun = async () => { setBusy(true); const r = await run(() => api.post(`/agents/${k}/run`), (x) => `${x.name}: ${x.findings.length ? `${x.findings.length} finding(s)` : 'all clear'}`); setBusy(false); if (r) { load(); onRan?.(r); } };
  const open = (f) => { if (!f.link) return; if (f.patientId) setPatientId(f.patientId); nav(f.link); };
  return (
    <div>
      <div className="row between small" style={{ marginBottom: 6 }}>
        <span className="muted"><I.Radar size={13} style={{ verticalAlign: -2 }} /> Live check: {s.checked}</span>
        {s.last && <span className="muted">Last run {fmtTime(s.last.at)} · {s.last.findings} finding(s)</span>}
      </div>
      <div className={`col ag-findings ${busy ? 'scanning' : ''}`} style={{ gap: 2, maxHeight: max, overflowY: 'auto' }}>
        {s.findings.length ? s.findings.map((f, i) => (
          <div key={i} className={`af-row ${f.link ? 'link' : ''}`} style={{ animationDelay: `${Math.min(i, 25) * 35}ms` }} onClick={() => open(f)} title={f.link ? 'Open' : undefined}>
            <Finding level={f.level}>{f.text}</Finding>{f.link && <I.ChevronRight size={15} className="muted" />}
          </div>)) : <Finding level="ok">All clear – nothing needs attention right now.</Finding>}
      </div>
      <div className="row mt" style={{ justifyContent: 'flex-end', gap: 8 }}>
        <Btn primary icon={busy ? I.Loader2 : I.Play} disabled={busy || !s.enabled} onClick={doRun} title={s.enabled ? undefined : 'Agent is paused'}>{busy ? 'Scanning…' : s.enabled ? 'Run agent now' : 'Paused'}</Btn>
      </div>
    </div>
  );
}

function AgentModal({ a, onClose }) {
  const { run } = useApp(); const nav = useNavigate(); const Ic = iconOf(a.key); const core = CORE.find((c) => c[0] === a.key);
  return (
    <Modal title={a.name} icon={I.Bot} onClose={onClose} width={760}>
      <div className="row" style={{ gap: 12, marginBottom: 10 }}>
        <span className={`ic-dot big ag-bot ${a.active ? 'live' : ''}`} style={{ color: core?.[3] }}><Ic size={22} /></span>
        <div style={{ flex: 1 }}><div className="small muted">{a.desc}</div><div className="row small" style={{ gap: 6, marginTop: 4 }}><Badge color={a.active ? 'green' : 'gray'}>{a.active ? 'Active' : 'Paused'}</Badge><Badge color="blue">{a.group}</Badge><span>{a.today} today · {a.week} this week</span></div></div>
        <Toggle on={a.active} onClick={() => run(() => api.post(`/agents/${a.key}/toggle`), (r) => `${a.name} ${r.active ? 'activated' : 'paused'}`)} />
      </div>
      <AgentFindings k={a.key} />
      {core && <div className="row" style={{ justifyContent: 'flex-start', marginTop: -36 }}><Btn icon={I.ArrowRight} onClick={() => { onClose(); nav(`/agents/${a.key}`); }}>Open Agent Workspace</Btn></div>}
    </Modal>
  );
}

/** Animated agent network: flowing links + data packets between the orchestrator and each agent. */
function AgentNetwork({ core, R, busy, onPick }) {
  const S = 2 * R + 130, cx = R + 65; const dur = busy ? 0.8 : 2.4;
  return (
    <div className={`hub ${busy ? 'busy' : ''}`} style={{ height: S }}>
      <svg className="hub-lines" viewBox={`0 0 ${S} ${S}`} preserveAspectRatio="xMidYMid meet">
        <defs><filter id="pglow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.5" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
        <circle cx={cx} cy={cx} r={R * 0.62} className="hub-orbit o1" /><circle cx={cx} cy={cx} r={R * 0.8} className="hub-orbit o2" /><circle cx={cx} cy={cx} r={R + 2} className="hub-orbit o3" />
        {core.map((a, i) => { const t = (i / core.length) * Math.PI * 2 - Math.PI / 2; const x2 = cx + R * Math.cos(t), y2 = cx + R * Math.sin(t); const d = `M${cx},${cx} L${x2},${y2}`; return (
          <g key={a.key}>
            <path id={`hl${i}`} d={d} className={`hub-link ${a.active ? 'on' : 'off'}`} style={{ stroke: a.active ? a.c : '#334155' }} />
            {a.active && [0, 1].map((j) => { const back = j === 1; return (
              <circle key={j} r="3.6" fill={a.c} opacity="0" filter="url(#pglow)">
                <animateMotion dur={`${dur}s`} begin={`${(i * 0.27 + j * dur / 2).toFixed(2)}s`} repeatCount="indefinite" keyPoints={back ? '1;0' : '0;1'} keyTimes="0;1" calcMode="linear"><mpath href={`#hl${i}`} /></animateMotion>
                <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.15;0.85;1" dur={`${dur}s`} begin={`${(i * 0.27 + j * dur / 2).toFixed(2)}s`} repeatCount="indefinite" />
              </circle>); })}
          </g>); })}
      </svg>
      <div className="hub-center"><span className="hub-halo" /><I.BrainCircuit size={40} /><b>JESA AI</b><span className="small muted">{busy ? 'Running agents…' : 'Orchestrator'}</span></div>
      {core.map((a, i) => { const t = (i / core.length) * Math.PI * 2 - Math.PI / 2; const n = a.lastRun?.findings; return (
        <button key={a.key} className={`hub-node ${a.active ? 'live' : 'off'} ${busy && a.active ? 'scanning' : ''}`} style={{ left: `calc(50% + ${R * Math.cos(t)}px)`, top: `calc(50% + ${R * Math.sin(t)}px)`, borderColor: a.c, '--c': a.c, '--d': `${i * 0.15}s` }} onClick={() => onPick(a)}>
          {n != null && <span className={`hub-badge ${a.lastRun.high ? 'hi' : n ? 'w' : 'ok'}`} title="Findings in last scan">{n}</span>}
          <a.Ic size={22} style={{ color: a.c }} /><span className="hub-label">{a.name.replace(' Agent', '')}</span><span className="small muted">{a.today} today</span>
        </button>); })}
    </div>
  );
}

/* ---------------------------------------------------------------- Agents Command Center (hub) */
export function AgentsHub() {
  const [A] = useApi('/agents', { interval: 30000 });
  const nav = useNavigate();
  const { run } = useApp();
  const [busy, setBusy] = useState(false); const [found, setFound] = useState(null); const [pick, setPick] = useState(null);
  if (!A) return <Loading />;
  const am = Object.fromEntries(A.agents.map((a) => [a.key, a]));
  const core = CORE.map(([k, n, Ic, c]) => ({ ...am[k], Ic, c }));
  const runAll = async () => { setBusy(true); const t0 = Date.now(); const r = await run(() => api.post('/agents/run'), (x) => `${x.runs.length} agents ran – ${x.findings.length} finding(s)`); await new Promise((ok) => setTimeout(ok, Math.max(0, 1500 - (Date.now() - t0)))); setBusy(false); if (r) setFound(r); };
  const days = core[0].trend.map((t) => t.label);
  const total = days.map((_, i) => A.agents.reduce((s, a) => s + a.trend[i].value, 0));
  const R = 205;
  return (
    <>
      <PageHead icon={I.Bot} title="AI Agents Command Center" sub="Specialised AI agents orchestrated across the complete eye-care pathway" active>
        <Btn icon={I.Settings} onClick={() => nav('/agents/manage')}>Manage Agents</Btn>
        <Btn icon={I.Sparkles} onClick={() => nav('/ai')}>AI Command Center</Btn>
        <Btn primary icon={busy ? I.Loader2 : I.Play} disabled={busy} onClick={runAll}>{busy ? 'Running agents…' : 'Run All Agents'}</Btn>
      </PageHead>
      <div className="grid g5 mb">
        <Kpi icon={I.Bot} label="Active Agents" value={`${A.totals.active}/${A.totals.agents}`} />
        <Kpi icon={I.ListChecks} label="Tasks Completed Today" value={A.totals.tasksToday} />
        <Kpi icon={I.Users} label="Patients Assisted" value={A.totals.patientsAssisted} />
        <Kpi icon={I.Clock} label="Est. Time Saved" sub="3 min per task" value={`${Math.floor(A.totals.minutesSaved / 60)}h ${A.totals.minutesSaved % 60}m`} />
        <Kpi icon={I.Target} label="No-alert Runs" sub="runs with no warning" value={`${(core.reduce((s, a) => s + a.accuracy, 0) / core.length).toFixed(1)}%`} />
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1.6fr 1fr' }}>
        <Card title="Clinical Agent Network" icon="ai" glow right={busy && <Badge color="purple">Swarm running…</Badge>}>
          <AgentNetwork core={core} R={R} busy={busy} onPick={setPick} />
          <div className="small muted" style={{ textAlign: 'center' }}>Click an agent to see what it found · badge = findings in its last scan</div>
        </Card>
        <Card title="Live Agent Activity" icon={I.Activity} right={<span className="live-dot" />}><div className="col" style={{ gap: 8, maxHeight: 560, overflowY: 'auto' }}>{A.recent.map((x, i) => { const k = A.agents.find((a) => x.agent && a.name === x.agent)?.key; const Ic = iconOf(k); return <div key={x.id || i} className="row act-in" style={{ alignItems: 'flex-start', animationDelay: `${i * 35}ms` }}><span className="ic-dot"><Ic size={14} /></span><div style={{ flex: 1 }}><div className="small"><b>{x.agent}</b> <span className="muted">· {fmtTime(x.at)}</span></div><div className="small">{x.message}</div></div></div>; })}{!A.recent.length && <Empty>No activity yet</Empty>}</div></Card>
      </div>
      <Card title="Patient Pathway Orchestration" icon={I.Workflow} className="mb"><div className={`chev-steps flow ${busy ? 'busy' : ''}`}>{CORE.map(([k, n, Ic, c], i) => <div key={k} className={am[k].today ? 'done' : ''} onClick={() => setPick(am[k])} style={{ cursor: 'pointer', '--d': `${i * 0.35}s` }}><span className="n">{i + 1}</span><Ic size={16} style={{ color: c }} /> {n.replace(' Agent', '')}<div className="small muted">{am[k].today} tasks</div></div>)}</div></Card>
      {found && <Card title={`Agent Swarm Findings – ${found.runs.length} agents, ${found.findings.length} finding(s)`} icon={I.Sparkles} className="mb" right={<Btn sm ghost icon={I.X} onClick={() => setFound(null)}>Close</Btn>}>
        <div className="grid g4 mb">{found.runs.map((r) => { const RI = iconOf(r.key); return <button key={r.key} className="statbox click-box act-in" style={{ textAlign: 'left' }} onClick={() => setPick(am[r.key])}><div className="l"><RI size={13} /> {r.name}</div><div className="v" style={{ color: r.count ? 'var(--yellow)' : 'var(--green)' }}>{r.count || '✓'}</div><div className="small muted">{r.checked}</div></button>; })}</div>
      </Card>}
      {pick && <AgentModal a={A.agents.find((x) => x.key === pick.key) || pick} onClose={() => setPick(null)} />}
      <div className="grid" style={{ gridTemplateColumns: '1.3fr 1fr' }}>
        <Card title="Agent Performance (Today)" icon={I.BarChart3}><table className="t"><thead><tr><th>Agent</th><th>Status</th><th>Today</th><th>7 Days</th><th>No-alert %</th><th>Trend</th><th>Last Action</th><th></th></tr></thead><tbody>{core.map((a) => <tr key={a.key}><td><a.Ic size={14} style={{ color: a.c }} /> {a.name}</td><td><Badge color={a.active ? 'green' : 'gray'}>{a.active ? 'Active' : 'Paused'}</Badge></td><td>{a.today}</td><td>{a.week}</td><td>{a.accuracy}%</td><td><Sparkline values={a.trend.map((t) => t.value)} color={a.c} /></td><td className="small muted">{a.last ? `${fmtTime(a.last.at)}` : '–'}</td><td><Toggle on={a.active} onClick={() => run(() => api.post(`/agents/${a.key}/toggle`), (r) => `${a.name} ${r.active ? 'activated' : 'paused'}`)} /></td></tr>)}</tbody></table></Card>
        <Card title="Agent Workload Trend (7 Days)" icon={I.TrendingUp}><LineChart series={[{ name: 'Tasks', color: '#22d3ee', values: total }]} labels={days.map((d) => fmtDay(d))} height={230} area /></Card>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- Agents Management */
export function AgentsManagement() {
  const [A] = useApi('/agents', { interval: 30000 });
  const [act] = useApi('/activity');
  const { run } = useApp();
  const nav = useNavigate();
  const [tab, setTab] = useState('All'); const [sel, setSel] = useState('screening'); const [q, setQ] = useState('');
  if (!A || !act) return <Loading />;
  const groups = ['All', ...new Set(A.agents.map((a) => a.group))];
  const list = A.agents.filter((a) => (tab === 'All' || a.group === tab) && a.name.toLowerCase().includes(q.toLowerCase()));
  const a = A.agents.find((x) => x.key === sel) || A.agents[0];
  const Ic = iconOf(a.key);
  const re = { screening: /Screening Agent/, consultation: /Consultation Agent/ };
  const mine = act.filter((x) => x.agent && (re[a.key] ? re[a.key].test(x.agent) : x.agent.startsWith(a.name.split(' ')[0]))).slice(-12).reverse();
  const toggle = (x) => run(() => api.post(`/agents/${x.key}/toggle`), (r) => `${x.name} ${r.active ? 'activated' : 'paused'}`);
  return (
    <>
      <PageHead icon={I.Settings} title="AI Agents Management" sub="Configure, monitor and control every AI agent working across the hospital">
        <input className="inp" style={{ width: 220 }} placeholder="Search agents…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Btn icon={I.LayoutGrid} onClick={() => nav('/agents')}>Command Center</Btn>
      </PageHead>
      <div className="grid g5 mb">
        <Kpi icon={I.Bot} label="Total Agents" value={A.totals.agents} />
        <Kpi icon={I.Power} label="Active" value={A.totals.active} color="var(--green)" />
        <Kpi icon={I.PauseCircle} label="Paused" value={A.totals.agents - A.totals.active} color="var(--yellow)" />
        <Kpi icon={I.ListChecks} label="Tasks Today" value={A.totals.tasksToday} />
        <Kpi icon={I.Clock} label="Minutes Saved" value={A.totals.minutesSaved} />
      </div>
      <Tabs tabs={groups.map((g) => ({ key: g, label: `${g} (${g === 'All' ? A.agents.length : A.agents.filter((x) => x.group === g).length})` }))} value={tab} onChange={setTab} />
      <div className="grid mt" style={{ gridTemplateColumns: '1.7fr 1fr' }}>
        <div className="grid g3" style={{ alignContent: 'start' }}>{list.map((x) => { const XI = iconOf(x.key); return (
          <div key={x.key} className={`card click-box ${sel === x.key ? 'sel' : ''}`} onClick={() => setSel(x.key)}>
            <div className="row between"><span className="ic-dot big"><XI size={20} /></span><span onClick={(e) => e.stopPropagation()}><Toggle on={x.active} onClick={() => toggle(x)} /></span></div>
            <h4 style={{ margin: '10px 0 4px' }}>{x.name}</h4><div className="small muted" style={{ minHeight: 34 }}>{x.desc}</div>
            <div className="row between mt"><span className="small">Today <b>{x.today}</b></span><span className="small">No-alert <b>{x.accuracy}%</b></span><Sparkline values={x.trend.map((t) => t.value)} w={70} h={24} color={x.active ? '#22c55e' : '#64748b'} /></div>
          </div>); })}</div>
        <Card title="Agent Details" icon={I.Info}>
          <div className="row"><span className="ic-dot big"><Ic size={22} /></span><div><h3 style={{ margin: 0 }}>{a.name}</h3><div className="row small" style={{ gap: 6 }}><Badge color={a.active ? 'green' : 'gray'}>{a.active ? 'Active' : 'Paused'}</Badge><Badge color="blue">{a.group}</Badge></div></div><span style={{ marginLeft: 'auto' }}><Toggle on={a.active} onClick={() => toggle(a)} /></span></div>
          <p className="small muted">{a.desc}</p>
          <div className="grid g3 mb">{[['Today', a.today], ['7 Days', a.week], ['All time', a.total]].map(([l, v]) => <div key={l} className="statbox"><div className="l">{l}</div><div className="v">{v}</div></div>)}</div>
          <div className="row"><Ring value={a.accuracy} size={100} label={`${a.accuracy}%`} sub="No-alert runs" color="#22c55e" /><div style={{ flex: 1 }}><div className="small muted">Activity – last 7 days</div><LineChart series={[{ name: a.name, color: '#22d3ee', values: a.trend.map((t) => t.value) }]} labels={a.trend.map((t) => fmtDay(t.label))} height={110} area /></div></div>
          <h4>Live Findings</h4><AgentFindings key={a.key} k={a.key} max={260} />
          <h4>Recent Actions</h4><div className="col" style={{ gap: 6, maxHeight: 220, overflowY: 'auto' }}>{mine.map((x, i) => <div key={i} className="small"><span className="muted">{fmtDate(x.at)} {fmtTime(x.at)}</span> – {x.message}</div>)}{!mine.length && <Empty>No actions recorded</Empty>}</div>
          {CORE.some((c) => c[0] === a.key) && <Btn primary style={{ marginTop: 12 }} onClick={() => nav(`/agents/${a.key}`)}>Open Agent Workspace →</Btn>}
        </Card>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- shared */
function AgentStats({ k }) {
  const [A] = useApi('/agents');
  const a = A?.agents.find((x) => x.key === k);
  if (!a) return null;
  return <div className="grid g4 mb"><Kpi icon={I.ListChecks} label="Tasks Today" value={a.today} /><Kpi icon={I.CalendarDays} label="Last 7 Days" value={a.week} /><Kpi icon={I.Target} label="No-alert Runs" value={`${a.accuracy}%`} /><Kpi icon={I.Clock} label="Last Action" value={a.last ? fmtTime(a.last.at) : '–'} sub={a.last?.message?.slice(0, 38)} /></div>;
}

/* ---------------------------------------------------------------- Screening Agent */
export function ScreeningAgent() {
  const [d, id, setId] = usePatient();
  const { run } = useApp();
  const nav = useNavigate();
  const [visits] = useApi('/visits?date=today');
  const [patients] = useApi('/patients');
  const S = useScreeningForm(d);
  if (!d || !visits || !patients) return <Loading />;
  const pm = Object.fromEntries(patients.map((p) => [p.id, p]));
  const queue = visits.filter((v) => ['registration', 'screening'].includes(v.stage)).sort((a, b) => (b.priority === 'High') - (a.priority === 'High') || a.token.localeCompare(b.token));
  const { f, set, analysis, done } = S;
  const iops = [...d.screenings].reverse().filter((s) => s.iop?.od != null);
  const vaSel = (v, on) => <select className="inp sm-inp" value={v || ''} onChange={(e) => on(e.target.value)}><option value="">–</option>{VA.map((x) => <option key={x}>{x}</option>)}</select>;
  const save = async (complete) => { const r = await run(() => api.post('/screenings', S.payload(complete)), complete ? 'Screening completed – patient routed to consultation' : 'Draft saved'); if (r && complete) { const nxt = queue.find((v) => v.patientId !== id); if (nxt) setId(nxt.patientId); } };
  const lensGrade = +(/Grade (\d)/.exec(f.anterior.lens)?.[1] || 0);
  return (
    <>
      <PageHead icon={I.Eye} title="Screening Agent" sub="AI-assisted vision screening – VA, IOP, refraction validation and instant risk triage" active>
        <Btn icon={I.Eye} onClick={() => nav('/screening')}>Full Screening Form</Btn>
        <Btn icon={I.ListOrdered} onClick={() => nav('/queue')}>OP Queue</Btn>
      </PageHead>
      <AgentStats k="screening" />
      <PatientBar patient={d.patient} tags={[{ label: d.activeVisit ? STAGE_LABEL[d.activeVisit.stage] : 'No active visit', color: d.activeVisit ? 'green' : 'gray' }]} extra={[['Token', d.activeVisit?.token || '–'], ['Department', d.activeVisit?.dept || d.patient.dept], ['Conditions', d.patient.conditions.join(', ') || 'None']]} onChange={setId} />
      <div className="grid" style={{ gridTemplateColumns: '260px 1fr 340px' }}>
        <Card title={`Screening Queue (${queue.length})`} icon={I.ListOrdered}><div className="col" style={{ gap: 6, maxHeight: 620, overflowY: 'auto' }}>{queue.map((v) => <div key={v.id} className={`click-row ${v.patientId === id ? 'sel' : ''}`} onClick={() => setId(v.patientId)}><b className="cyan">{v.token}</b><div style={{ flex: 1 }}><div>{pm[v.patientId]?.name}</div><div className="small muted">{STAGE_LABEL[v.stage]} · {minsSince(v.stageTimes[v.stage])} min</div></div>{v.priority === 'High' && <Badge color="red">High</Badge>}</div>)}{!queue.length && <Empty>Queue empty</Empty>}</div></Card>
        <div className="col" style={{ gap: 14 }}>
          <Card title="Live Screening Data" icon={I.ClipboardList} right={<Badge color={done.va && done.iop ? 'green' : 'yellow'}>{Object.values(done).filter(Boolean).length}/{Object.keys(done).length} captured</Badge>}>
            <div className="grid g2">
              <table className="t"><thead><tr><th>Visual Acuity</th><th>OD</th><th>OS</th></tr></thead><tbody>{[['Unaided', 'unaided'], ['Pinhole', 'pinhole'], ['With Glasses', 'glasses']].map(([l, k]) => <tr key={k}><td>{l}</td><td>{vaSel(f.va[k].od, set(`va.${k}.od`))}</td><td>{vaSel(f.va[k].os, set(`va.${k}.os`))}</td></tr>)}</tbody></table>
              <table className="t"><thead><tr><th>Auto-Refraction</th><th>OD</th><th>OS</th></tr></thead><tbody>{['sph', 'cyl', 'axis'].map((k) => <tr key={k}><td>{k.toUpperCase()}</td>{['od', 'os'].map((e) => <td key={e}><input className="inp sm-inp" type="number" step={k === 'axis' ? 5 : 0.25} value={f.autoRef[e][k] ?? ''} onChange={(ev) => set(`autoRef.${e}.${k}`)(ev.target.value)} /></td>)}</tr>)}</tbody></table>
            </div>
            <div className="grid g4 mt">{['od', 'os'].map((e) => <div key={e} className={`iop-box ${+f.iop[e] > 21 ? 'high' : +f.iop[e] > 0 ? 'ok' : ''}`}><div className="small">IOP {e.toUpperCase()}</div><input type="number" value={f.iop[e] ?? ''} onChange={(ev) => set(`iop.${e}`)(ev.target.value)} /></div>)}{['od', 'os'].map((e) => <div key={e} className="iop-box"><div className="small">Pachy {e.toUpperCase()}</div><input type="number" value={f.pachy?.[e] ?? ''} onChange={(ev) => set(`pachy.${e}`)(ev.target.value)} /></div>)}</div>
            <div className="grid g3 mt"><Select label="Lens" value={f.anterior.lens} onChange={set('anterior.lens')} options={['Clear', 'NS Grade 1', 'NS Grade 2', 'NS Grade 3', 'NS Grade 4', 'Pseudophakia']} /><Select label="Pupil" value={f.pupil} onChange={set('pupil')} options={['', 'Reactive, Round, Equal', 'Sluggish', 'RAPD present']} /><Select label="Colour Vision" value={f.colorVision} onChange={set('colorVision')} options={['', 'Normal', 'Red-Green Deficiency', 'Blue-Yellow Deficiency']} /></div>
          </Card>
          <div className="grid g2">
            <Card title="Captured Images" icon={I.Camera}><div className="row" style={{ justifyContent: 'space-around' }}><div className="col" style={{ alignItems: 'center' }}><EyePhoto grade={lensGrade} size={130} /><span className="small muted">Anterior (OD)</span></div><div className="col" style={{ alignItems: 'center' }}><Fundus eye="OD" size={130} seed={d.patient.id} cdr={d.diagnostics.find((x) => x.test === 'Fundus Photography' && x.results)?.results.od.cdr || 0.4} dr={d.diagnostics.find((x) => x.test === 'Fundus Photography' && x.results)?.results.od.dr} /><span className="small muted">Fundus (OD)</span></div></div></Card>
            <Card title="IOP Trend" icon={I.TrendingUp} right={<Legend items={[{ name: 'OD', color: '#22d3ee' }, { name: 'OS', color: '#a78bfa' }]} />}>{iops.length > 1 ? <LineChart series={[{ name: 'OD', color: '#22d3ee', values: iops.map((s) => s.iop.od) }, { name: 'OS', color: '#a78bfa', values: iops.map((s) => s.iop.os) }]} labels={iops.map((s) => fmtDay(s.createdAt))} height={150} /> : <Empty>Not enough readings for a trend</Empty>}</Card>
          </div>
        </div>
        <div className="col" style={{ gap: 14 }}>
          <Card title="AI Screening Analysis" icon="ai" glow right={analysis && <Badge color={analysis.risk === 'High' ? 'red' : analysis.risk === 'Moderate' ? 'yellow' : 'green'}>{analysis.risk} Risk</Badge>}>{analysis ? <>{analysis.findings.map((x, i) => <Finding key={i} level={x.level}>{x.text}</Finding>)}<div className={`alert-box mt ${analysis.risk === 'High' ? 'red' : ''}`}><h4><I.Target size={16} />Triage</h4>{analysis.triage}</div>{analysis.referrals.length > 0 && <><h4>Suggested Referrals</h4><div className="row wrap" style={{ gap: 6 }}>{analysis.referrals.map((r) => <Badge key={r} color="blue">{r}</Badge>)}</div></>}</> : <Empty>Capture measurements for analysis</Empty>}</Card>
          <Card title="Agent Actions" icon={I.Zap}><div className="col" style={{ gap: 8 }}><Btn onClick={() => save(false)}>Save Draft</Btn><Btn primary disabled={!done.va || !done.iop} onClick={() => save(true)}>Complete & Route to Doctor →</Btn><Btn icon={I.FlaskConical} onClick={() => nav('/diagnostics')}>Order Diagnostics</Btn></div></Card>
        </div>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- Consultation Agent */
function useDictation(onText) {
  const rec = useRef(null); const [on, setOn] = useState(false);
  const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  const start = () => {
    if (!SR) return false;
    const r = new SR(); r.lang = 'en-IN'; r.continuous = true; r.interimResults = false;
    r.onresult = (e) => { const t = Array.from(e.results).slice(e.resultIndex).filter((x) => x.isFinal).map((x) => x[0].transcript).join(' '); if (t) onText(t.trim()); };
    r.onend = () => setOn(false); r.start(); rec.current = r; setOn(true); return true;
  };
  const stop = () => { rec.current?.stop(); setOn(false); };
  useEffect(() => () => rec.current?.stop(), []);
  return { on, start, stop, supported: !!SR };
}
export function ConsultationAgent() {
  const [d, id, setId] = usePatient();
  const { run, toast } = useApp();
  const nav = useNavigate();
  const cands = useStageCandidates(['consultation', 'refraction', 'screening']);
  const [ai] = useApi(id ? `/ai/patient/${id}` : null);
  const [f, setF, submit] = useConsult(d, ai);
  const [field, setField] = useState('notes');
  const dict = useDictation((t) => setF((o) => (field === 'complaint' ? { ...o, complaint: `${o.complaint} ${t}`.trim() } : field === 'objective' ? { ...o, objective: `${o.objective}\n${t}`.trim() } : { ...o, notes: `${o.notes} ${t}`.trim() })));
  if (!d || !f) return <Loading />;
  const upd = (k) => (v) => setF((o) => ({ ...o, [k]: v }));
  const tog = (k, v) => setF((o) => ({ ...o, [k]: o[k].includes(v) ? o[k].filter((x) => x !== v) : [...o[k], v] }));
  const mic = (k) => <button className={`icon-btn ${dict.on && field === k ? 'rec' : ''}`} title="Voice dictation" onClick={() => { if (dict.on) return dict.stop(); setField(k); if (!dict.start()) toast('Voice dictation is not supported in this browser', 'error'); }}><I.Mic size={15} /></button>;
  const finish = async () => { const r = await submit(run, true); if (r) nav('/queue'); };
  const sug = ai?.consult;
  return (
    <>
      <PageHead icon={I.Stethoscope} title="Consultation Agent" sub="Voice-enabled SOAP documentation, AI differential insights and one-click orders & prescriptions" active>
        <Btn icon={I.User} onClick={() => nav('/patient360')}>Patient 360</Btn>
        <Btn icon={dict.on ? I.MicOff : I.Mic} primary={dict.on} onClick={() => (dict.on ? dict.stop() : (setField('notes'), dict.start() || toast('Voice dictation is not supported in this browser', 'error')))}>{dict.on ? 'Stop Dictation' : 'Start Dictation'}</Btn>
      </PageHead>
      <AgentStats k="consultation" />
      <PatientBar patient={d.patient} tags={[{ label: d.activeVisit ? STAGE_LABEL[d.activeVisit.stage] : 'No active visit', color: 'green' }]} extra={[['Token', d.activeVisit?.token || '–'], ['Allergies', d.patient.allergies || 'Nil'], ['Comorbidities', d.patient.comorbidities?.join(', ') || 'None'], ['Visits', d.visits.length]]} onChange={setId} candidates={cands} />
      <div className="grid" style={{ gridTemplateColumns: '1.5fr 1fr' }}>
        <div className="col" style={{ gap: 14 }}>
          <Card title="SOAP Note" icon={I.FileText} right={dict.on && <Badge color="red">● Listening ({field})</Badge>}>
            <div className="soap"><div className="row between"><b className="cyan">S – Subjective</b>{mic('complaint')}</div><textarea className="inp" rows={2} value={f.complaint} onChange={(e) => upd('complaint')(e.target.value)} /><div className="grid g2 mt"><Input label="Duration" value={f.duration} onChange={upd('duration')} /><Input label="Past Ocular History" value={f.history.pastOcular} onChange={(v) => setF({ ...f, history: { ...f.history, pastOcular: v } })} /></div></div>
            <div className="soap"><div className="row between"><b className="cyan">O – Objective</b>{mic('objective')}</div><textarea className="inp" rows={3} value={f.objective} onChange={(e) => upd('objective')(e.target.value)} /></div>
            <div className="soap"><b className="cyan">A – Assessment</b><div className="row wrap mt" style={{ gap: 6 }}>{f.diagnoses.map((x) => <span key={x} className="dx-chip">{x}<I.X size={12} onClick={() => tog('diagnoses', x)} /></span>)}<input className="inp" style={{ width: 240 }} placeholder="Add diagnosis + Enter" onKeyDown={(e) => { if (e.key === 'Enter' && e.target.value) { tog('diagnoses', e.target.value); e.target.value = ''; } }} /></div><Select label="Severity" value={f.severity} onChange={upd('severity')} options={['Mild', 'Moderate', 'Moderate (OD > OS)', 'Severe']} style={{ maxWidth: 240, marginTop: 8 }} /></div>
            <div className="soap"><div className="row between"><b className="cyan">P – Plan</b>{mic('notes')}</div><textarea className="inp" rows={2} value={f.notes} onChange={(e) => upd('notes')(e.target.value)} placeholder="Dictate or type plan / advice…" /></div>
          </Card>
          <Card title="Investigations" icon={I.FlaskConical}><div className="row wrap" style={{ gap: 6 }}>{TESTS.map((t) => <button key={t} className={`chip ${f.orders.includes(t) ? 'on' : ''}`} onClick={() => tog('orders', t)}>{f.orders.includes(t) && '✓ '}{t}</button>)}</div></Card>
          <Card title="Prescription" icon={I.Pill}><RxEditor items={f.prescription} onChange={upd('prescription')} patientId={id} /></Card>
        </div>
        <div className="col" style={{ gap: 14 }}>
          <Card title="AI Clinical Insights" icon="ai" glow right={sug && <Badge color="blue">{sug.confidence}% confidence</Badge>}>{sug ? <>{sug.analysis.map((x) => <Finding key={x} level="info">{x}</Finding>)}<h4>Suggested Diagnoses</h4><div className="row wrap" style={{ gap: 6 }}>{sug.diagnoses.map((x) => <button key={x} className={`chip ${f.diagnoses.includes(x) ? 'on' : ''}`} onClick={() => tog('diagnoses', x)}>{x}</button>)}{!sug.diagnoses.length && <span className="small muted">None</span>}</div></> : <Loading />}</Card>
          <Card title="Patient Summary" icon={I.User}>{ai?.summary.map((x) => <Finding key={x} level="info">{x}</Finding>)}</Card>
          <Card title="Follow-up & Surgery" icon={I.CalendarDays}><div className="grid g2"><Select label="Follow-up" value={f.followDays} onChange={(v) => upd('followDays')(+v)} options={[{ value: 0, label: 'None' }, { value: 14, label: '2 Weeks' }, { value: 28, label: '4 Weeks' }, { value: 42, label: '6 Weeks' }, { value: 90, label: '3 Months' }]} /><div><div className="small muted">Date</div><b>{f.followDays ? fmtDate(addDays(f.followDays)) : '–'}</b></div></div><CheckItem square on={!!f.surgery} onClick={() => setF({ ...f, surgery: f.surgery ? null : { procedure: d.patient.conditions.includes('Cataract') ? 'Phaco + IOL' : 'Trabeculectomy', eye: 'OD' } })}>Plan surgery {f.surgery && `– ${f.surgery.procedure} (${f.surgery.eye})`}</CheckItem></Card>
          <div className="row" style={{ justifyContent: 'flex-end' }}><Btn onClick={() => submit(run, false)}>Save Draft</Btn><Btn primary onClick={finish}>Complete Consultation →</Btn></div>
        </div>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- Retina / Glaucoma / Nursing / Pharmacy wrappers */
export const RetinaAgent = () => <RetinaView agent />;
export const GlaucomaAgent = () => <GlaucomaView agent />;
export const NursingAgent = () => <NursingView agent />;
export const PharmacyAgent = () => <PharmacyView agent />;

/* ---------------------------------------------------------------- Cataract Agent */
export function CataractAgent() {
  const [d, id, setId, cands, pickFirst] = usePatientWith('Cataract');
  const { run } = useApp();
  const nav = useNavigate();
  const [ai] = useApi(id ? `/ai/patient/${id}` : null);
  const [eye, setEye] = useState('od'); const [target, setTarget] = useState(0); const [aConst, setAConst] = useState(118.7); const [calc, setCalc] = useState(null); const [plan, setPlan] = useState(false);
  const c = ai?.cataract; const bio = c?.biometry?.[eye];
  useEffect(() => { if (!bio) return setCalc(null); api.post('/ai/iol', { al: bio.al, k1: bio.k1, k2: bio.k2, aConst, target }).then(setCalc); }, [bio?.al, bio?.k1, bio?.k2, aConst, target]); // eslint-disable-line
  if (!d || !ai) return <Loading />;
  const surg = d.surgeries.find((s) => ['planned', 'scheduled', 'in_progress'].includes(s.status) && /Phaco|Cataract|SICS/.test(s.procedure));
  if (!c) return <><PageHead icon={I.CircleDot} title="Cataract Agent" sub="Cataract grading, biometry & IOL planning, surgery readiness" active /><PatientBar patient={d.patient} onChange={setId} candidates={cands} /><Card><div className="empty">No cataract findings for this patient.<br /><br /><Btn primary onClick={pickFirst}>Open a cataract patient</Btn></div></Card></>;
  const L = c.lens[eye];
  const ready = surg ? Object.values(surg.checklist).filter(Boolean).length / Object.keys(surg.checklist).length * 100 : 0;
  const order = () => run(() => api.post('/diagnostics', { patientId: id, tests: ['Biometry (IOL)'] }), 'Biometry ordered');
  return (
    <>
      <PageHead icon={I.CircleDot} title="Cataract Agent" sub="AI cataract grading, biometry & IOL power calculation, surgical planning and outcome prediction" active>
        <Btn icon={I.FlaskConical} onClick={order}>Order Biometry</Btn>
        <Btn icon={I.Scissors} onClick={() => setPlan(true)}>Plan Surgery</Btn>
        <Btn primary icon={I.ArrowRight} disabled={!surg} onClick={() => nav('/surgery')}>Proceed to Surgery</Btn>
      </PageHead>
      {plan && <NewSurgeryModal onClose={() => setPlan(false)} />}
      <AgentStats k="cataract" />
      <PatientBar patient={d.patient} tags={[{ label: c.summary.split('.')[0], color: 'yellow' }]} extra={[['Surgery', surg ? `${surg.procedure} (${surg.eye}) – ${surg.date ? fmtDate(surg.date) : 'planned'}` : 'Not planned'], ['Comorbidities', d.patient.comorbidities?.join(', ') || 'None']]} onChange={setId} candidates={cands} />
      <div className="row mb"><Seg options={[{ key: 'od', label: 'Right Eye (OD)' }, { key: 'os', label: 'Left Eye (OS)' }]} value={eye} onChange={setEye} /></div>
      <div className="grid mb" style={{ gridTemplateColumns: '1fr 1fr 1.1fr' }}>
        <Card title="Slit Lamp Image" icon={I.Camera}><div className="row" style={{ justifyContent: 'center' }}><EyePhoto grade={L.nuclear} size={210} eye={eye.toUpperCase()} /></div></Card>
        <Card title="LOCS III Grading" icon={I.Layers}>{[['Nuclear Opalescence (NO)', L.nuclear], ['Cortical (C)', L.cortical], ['Posterior Subcapsular (P)', L.psc]].map(([l, v]) => <div key={l} className="mb"><div className="row between small"><span>{l}</span><b>Grade {v}</b></div><div className="scale-bar">{[1, 2, 3, 4, 5, 6].map((g) => <span key={g} className={g <= v ? 'on' : ''} />)}</div></div>)}<div className="alert-box"><b>{c.summary}</b></div></Card>
        <Card title="AI Risk Assessment" icon="ai" glow><div className="row" style={{ justifyContent: 'center' }}><Gauge value={Math.min(100, c.risk.score)} label={`${c.risk.score}%`} sub={c.risk.label} size={180} /></div>{c.risk.checks.map((x) => <Finding key={x.text} level={x.ok ? 'ok' : 'warn'}>{x.text}</Finding>)}</Card>
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1.2fr 1fr 1fr' }}>
        <Card title="Biometry" icon={I.Ruler}>{c.biometry ? <table className="t"><thead><tr><th>Parameter</th><th>OD</th><th>OS</th></tr></thead><tbody>{[['Axial Length (mm)', 'al'], ['K1 (D)', 'k1'], ['K2 (D)', 'k2'], ['ACD (mm)', 'acd'], ['Lens Thickness (mm)', 'lt']].map(([l, k]) => <tr key={k}><td>{l}</td><td className={eye === 'od' ? 'cyan' : ''}>{c.biometry.od[k]}</td><td className={eye === 'os' ? 'cyan' : ''}>{c.biometry.os[k]}</td></tr>)}<tr><td>Corneal Astigmatism (D)</td><td>{(c.biometry.od.k2 - c.biometry.od.k1).toFixed(2)}</td><td>{(c.biometry.os.k2 - c.biometry.os.k1).toFixed(2)}</td></tr></tbody></table> : <div className="empty">Biometry not yet performed.<br /><br /><Btn primary onClick={order}>Order Biometry</Btn></div>}</Card>
        <Card title="IOL Power Calculation" icon={I.Calculator}>{bio ? <><div className="grid g2"><Input label="A-Constant" type="number" step="0.1" value={aConst} onChange={(v) => setAConst(+v)} /><Select label="Target Refraction" value={target} onChange={(v) => setTarget(+v)} options={[0, -0.5, -1, -2, -3].map((x) => ({ value: x, label: `${x} D` }))} /></div>{calc && <div className="iol-result"><div className="small muted">{c.formula}</div><div className="big cyan">{calc.power.toFixed(1)} D</div><div className="small">Predicted refraction <b>{calc.predicted} D</b> · Emmetropic {calc.emmetropic} D</div></div>}</> : <Empty>Requires biometry</Empty>}</Card>
        <Card title="Recommended IOL" icon={I.Sparkles}><div className="kv-list"><span>Type</span><b>{c.recommendedIol.type}</b><span>Material</span><b>{c.recommendedIol.material}</b><span>Model</span><b>{c.recommendedIol.model}</b><span>Power ({eye.toUpperCase()})</span><b className="cyan">{calc ? `${calc.power.toFixed(1)} D` : '–'}</b></div><h4>Expected Outcome</h4><div className="row" style={{ justifyContent: 'space-around' }}><Ring value={c.expected.od} size={90} label={`${Math.round(c.expected.od)}%`} sub="OD 6/6-6/9" color="#22c55e" /><Ring value={c.expected.os} size={90} label={`${Math.round(c.expected.os)}%`} sub="OS 6/6-6/9" color="#22d3ee" /></div></Card>
      </div>
      <Card title="Surgery Planning & Readiness" icon={I.Scissors}>{surg ? <div className="grid" style={{ gridTemplateColumns: '1fr 2fr' }}><div className="kv-list"><span>Procedure</span><b>{surg.procedure} ({surg.eye})</b><span>Date</span><b>{surg.date ? `${fmtDate(surg.date)} ${surg.time || ''}` : 'Not scheduled'}</b><span>OT</span><b>{surg.ot || '–'}</b><span>IOL</span><b>{surg.iol ? `${surg.iol.type} ${surg.iol.power} D` : 'Pending'}</b></div><div><div className="row between"><b>Pre-op checklist</b><span>{Math.round(ready)}%</span></div><Progress value={ready} color="var(--green)" /><div className="grid g3 mt">{Object.entries(surg.checklist).map(([k, v]) => <CheckItem key={k} square on={v} onClick={() => run(() => api.patch(`/surgeries/${surg.id}`, { checklist: { [k]: !v } }), 'Checklist updated')}>{k[0].toUpperCase() + k.slice(1)}</CheckItem>)}</div>{!surg.iol && calc && <Btn sm style={{ marginTop: 8 }} onClick={() => run(() => api.patch(`/surgeries/${surg.id}`, { iol: { type: `${c.recommendedIol.type} – ${c.recommendedIol.model}`, power: calc.power }, checklist: { iol: true } }), 'IOL assigned to surgery')}>Assign {calc.power.toFixed(1)} D IOL</Btn>}</div></div> : <div className="empty">No cataract surgery planned.<br /><br /><Btn primary onClick={() => run(() => api.post('/surgeries', { patientId: id, procedure: 'Phaco + IOL', eye: eye.toUpperCase(), surgeonId: 'D1', iol: calc ? { type: `${c.recommendedIol.type} – ${c.recommendedIol.model}`, power: calc.power } : null, checklist: { consent: false, biometry: !!c.biometry, iol: !!calc, investigations: false, fitness: false } }), 'Surgery planned')}>Plan Phaco + IOL ({eye.toUpperCase()})</Btn></div>}</Card>
    </>
  );
}

/* ---------------------------------------------------------------- Diagnostics Agent */
export function DiagnosticsAgent() {
  const [d, id, setId] = usePatient();
  const [entry, setEntry] = useState(null);
  const { run } = useApp();
  const nav = useNavigate();
  const [all] = useApi('/diagnostics', { interval: 20000 });
  const [patients] = useApi('/patients');
  const [ai] = useApi(id ? `/ai/patient/${id}` : null);
  const [newI, setNewI] = useState(false); const [view, setView] = useState(null);
  if (!d || !all || !patients) return <Loading />;
  const pm = Object.fromEntries(patients.map((p) => [p.id, p]));
  const pending = all.filter((x) => x.status !== 'completed');
  const tests = d.diagnostics;
  const open = tests.filter((x) => x.status !== 'completed');
  const done = tests.filter((x) => x.results).slice(0, 6);
  const shown = tests.find((x) => x.id === view) || done[0];
  const setStatus = (t, status) => run(() => api.post(`/diagnostics/${t.id}/status`, { status }), status === 'completed' ? `${t.test} completed – results AI-analysed` : `${t.test} started`);
  const todayDone = all.filter((x) => x.completedAt?.slice(0, 10) === todayStr()).length;
  return (
    <>
      <PageHead icon={I.FlaskConical} title="Diagnostics Agent" sub="Investigation coordination, device result capture, AI image analysis and report comparison" active>
        <Btn icon={I.Plus} onClick={() => setNewI(true)}>New Investigation</Btn>
        <Btn icon={I.FileImage} onClick={() => nav('/diagnostics')}>Diagnostics Workspace</Btn>
      </PageHead>
      {entry && <ResultEntry test={entry} onClose={() => setEntry(null)} onDone={() => setView(entry.id)} />}
      {newI && <NewInvestigation patientId={id} onClose={() => setNewI(false)} />}
      <div className="grid g4 mb"><Kpi icon={I.ListOrdered} label="Pending Tests" value={pending.length} color="var(--yellow)" /><Kpi icon={I.Loader} label="In Progress" value={pending.filter((x) => x.status === 'in_progress').length} /><Kpi icon={I.CheckCircle2} label="Completed Today" value={todayDone} color="var(--green)" /><Kpi icon={I.Target} label="AI Confidence" value={ai ? `${ai.diagnostics.confidence}%` : '–'} /></div>
      <PatientBar patient={d.patient} extra={[['Ordered', open.length], ['Completed', tests.length - open.length], ['Conditions', d.patient.conditions.join(', ') || 'None']]} onChange={setId} candidates={[...new Set(pending.map((x) => x.patientId))].map((pid) => ({ ...pm[pid], sub: pending.filter((x) => x.patientId === pid).map((x) => x.test).join(', ') })).filter((x) => x.id)} />
      <div className="grid mb" style={{ gridTemplateColumns: '1.1fr 1.4fr 1fr' }}>
        <Card title="Ordered Investigations" icon={I.ClipboardList}>{open.length ? <div className="col" style={{ gap: 8 }}>{open.map((t) => <div key={t.id} className="test-tile"><div style={{ flex: 1 }}><b>{t.test}</b><div className="small muted">{t.id} · ordered {fmtTime(t.createdAt)}</div></div><Badge s={t.status}>{t.status === 'in_progress' ? 'In Progress' : 'Ordered'}</Badge>{t.status === 'ordered' ? <Btn sm onClick={() => setStatus(t, 'in_progress')}>Start</Btn> : <Btn sm primary onClick={() => setEntry(t)}>Enter Results</Btn>}</div>)}</div> : <Empty>No pending investigations</Empty>}<h4>Test Workflow</h4><Steps steps={['Ordered', 'Patient Prepared', 'Test Performed', 'AI Analysis', 'Reported']} current={!tests.length ? 0 : open.some((x) => x.status === 'in_progress') ? 2 : open.length ? 1 : 5} /></Card>
        <Card title="Imaging" icon={I.FileImage} right={shown && <Badge color="blue">{shown.test}</Badge>}>{shown ? <><div className="grid g2">{['od', 'os'].map((e) => <div key={e}><div className="small muted mb">{e.toUpperCase()}</div><TestImage x={shown} eye={e} h={150} /></div>)}</div>{shown.test === 'OCT - RNFL' && <div className="row mt" style={{ justifyContent: 'space-around' }}><RnflMap q={shown.results.od} size={110} /><RnflMap q={shown.results.os} size={110} /></div>}<div className="row wrap mt" style={{ gap: 6 }}>{done.map((x) => <button key={x.id} className={`thumb ${shown.id === x.id ? 'on' : ''}`} onClick={() => setView(x.id)}>{x.test}<div className="small muted">{fmtDay(x.completedAt)}</div></button>)}</div></> : <Empty>No completed imaging</Empty>}</Card>
        <Card title="AI Analysis & Impression" icon="ai" glow>{ai ? <>{ai.diagnostics.findings.map((x, i) => <Finding key={i} level={x.level}>{x.text}</Finding>)}{!ai.diagnostics.findings.length && <Empty>No results to analyse</Empty>}{ai.diagnostics.impression.length > 0 && <div className="alert-box mt"><h4><I.Target size={16} />Impression</h4>{ai.diagnostics.impression.map((x) => <div key={x} className="small">• {x}</div>)}</div>}</> : <Loading />}</Card>
      </div>
      <Card title="Reports & Actions" icon={I.FileText}><table className="t"><thead><tr><th>Test</th><th>Completed</th><th>Result</th><th></th></tr></thead><tbody>{tests.filter((x) => x.results).map((x) => <tr key={x.id}><td>{x.test}</td><td>{fmtDate(x.completedAt)} {fmtTime(x.completedAt)}</td><td className="small">{summary(x)}</td><td><Btn sm onClick={() => setView(x.id)}>View</Btn></td></tr>)}</tbody></table><div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn icon={I.Printer} onClick={() => window.print()}>Print Reports</Btn><Btn primary icon={I.Send} disabled={!!open.length} onClick={() => run(() => api.post('/messages', { patientId: id, channel: 'WhatsApp', text: `Your diagnostic reports are ready. Please visit the consultation desk.`, agent: 'Diagnostics Agent' }), 'Reports shared with patient')}>Send Reports to Doctor & Patient</Btn></div></Card>
    </>
  );
}
function summary(x) {
  const r = x.results; if (!r) return '–';
  if (r.summary) return r.summary;
  if (r.od?.avg) return `RNFL avg OD ${r.od.avg} / OS ${r.os.avg} µm`;
  if (r.od?.cmt) return `CMT OD ${r.od.cmt} / OS ${r.os.cmt} µm`;
  if (r.od?.md != null) return `MD OD ${r.od.md} / OS ${r.os.md} dB, VFI ${r.od.vfi}/${r.os.vfi}%`;
  if (r.od?.cdr) return `CDR OD ${r.od.cdr} / OS ${r.os.cdr}, DR ${r.od.dr}/${r.os.dr}`;
  if (r.od?.al) return `AL OD ${r.od.al} / OS ${r.os.al} mm`;
  if (r.k1) return `K1 ${r.k1} K2 ${r.k2}, Cyl ${r.cyl} @ ${r.axis}°`;
  if (typeof r.od === 'number') return `OD ${r.od} / OS ${r.os} µm`;
  return 'Recorded';
}

/* ---------------------------------------------------------------- Discharge Agent */
const DC_ITEMS = [['clinical', 'Clinical clearance (doctor review)', I.Stethoscope], ['nursing', 'Nursing clearance & post-op checks', I.HeartPulse], ['billing', 'Billing & pharmacy clearance', I.Receipt], ['documents', 'Discharge summary & documents', I.FileText], ['instructions', 'Patient education & instructions', I.BookOpen]];
const INSTR = {
  English: ['Use eye drops exactly as prescribed; wash hands before instilling.', 'Wear the protective eye shield while sleeping for 1 week.', 'Do not rub or press the operated eye.', 'Avoid water entering the eye for 7 days; no head bath.', 'Avoid heavy lifting, bending and dusty places.', 'Report immediately if pain, redness or reduced vision.'],
  Tamil: ['மருந்து சொட்டுகளை மருத்துவர் கூறியபடி பயன்படுத்தவும்; கைகளை கழுவிய பின் போடவும்.', 'ஒரு வாரம் தூங்கும்போது கண் பாதுகாப்பு கவசம் அணியவும்.', 'அறுவை சிகிச்சை செய்த கண்ணை தேய்க்கவோ அழுத்தவோ வேண்டாம்.', '7 நாட்களுக்கு கண்ணில் தண்ணீர் படாமல் பார்த்துக்கொள்ளவும்.', 'கனமான பொருட்களை தூக்குவதையும் தூசி நிறைந்த இடங்களையும் தவிர்க்கவும்.', 'வலி, சிவப்பு அல்லது பார்வை குறைவு இருந்தால் உடனே தொடர்பு கொள்ளவும்.'],
};
export function DischargeAgent() {
  const D = useIP();
  const [invoices] = useApi('/invoices');
  const [rxs] = useApi('/prescriptions');
  const { run, boot } = useApp();
  const nav = useNavigate();
  const [sel, setSel] = useState(null); const [lang, setLang] = useState('English'); const [fu, setFu] = useState(7);
  if (!D || !invoices || !rxs) return <Loading />;
  const { adms, pm } = D;
  const list = adms.filter((a) => a.status === 'admitted').sort((a, b) => a.expectedDischarge.localeCompare(b.expectedDischarge));
  const a = list.find((x) => x.id === sel) || list[0];
  if (!a) return <><PageHead icon={I.LogOut} title="Discharge Agent" sub="Discharge readiness, clearance and follow-up" active /><Card><Empty>No admitted patients</Empty></Card></>;
  const p = pm[a.patientId];
  const invs = invoices.filter((i) => i.patientId === a.patientId && i.status !== 'settled');
  const due = invs.reduce((s, i) => s + i.total - i.payments.reduce((x, y) => x + y.amount, 0), 0);
  const pendRx = rxs.filter((r) => r.patientId === a.patientId && r.status === 'pending');
  const cl = a.dischargeChecklist;
  const score = Math.round((Object.values(cl).filter(Boolean).length / 5) * 70 + (due === 0 ? 15 : 0) + (pendRx.length ? 0 : 10) + (a.vitals.at(-1)?.flags?.length ? 0 : 5));
  const toggle = (k) => run(() => api.patch(`/admissions/${a.id}`, { dischargeChecklist: { [k]: !cl[k] } }), `${k} ${cl[k] ? 'un-cleared' : 'cleared'}`);
  const discharge = async () => { const missing = Object.entries(cl).filter(([, v]) => !v).map(([k]) => k); const override = missing.length > 0; if (override && !window.confirm(`Checklist incomplete (${missing.join(', ')}). Discharge anyway?`)) return; const r = await run(() => api.post(`/admissions/${a.id}/discharge`, { override }), `${p?.name} discharged – bed ${a.bedId} sent for cleaning`); if (r) { if (fu !== 7) await api.post('/appointments', { patientId: a.patientId, doctorId: 'D1', date: addDays(fu), time: '10:30', type: 'Post-op Review' }).catch(() => {}); setSel(null); } };
  const sendWA = () => run(() => api.post('/messages', { patientId: a.patientId, channel: 'WhatsApp', text: `${boot?.settings.hospital}: Discharge instructions (${lang}) –\n${INSTR[lang].join('\n')}\nFollow-up: ${fmtDate(addDays(fu))}`, agent: 'Discharge Agent' }), 'Instructions sent on WhatsApp');
  return (
    <>
      <PageHead icon={I.LogOut} title="Discharge Agent" sub="Discharge readiness scoring, clearances, summary generation, instructions and follow-up booking" active>
        <Btn icon={I.Bed} onClick={() => nav('/ip')}>IP Management</Btn>
        <Btn icon={I.Printer} onClick={() => window.print()}>Print Summary</Btn>
      </PageHead>
      <AgentStats k="discharge" />
      <div className="grid" style={{ gridTemplateColumns: '260px 1fr 340px' }}>
        <Card title={`Inpatients (${list.length})`} icon={I.Bed}><div className="col" style={{ gap: 6 }}>{list.map((x) => { const n = Object.values(x.dischargeChecklist).filter(Boolean).length; return <div key={x.id} className={`click-row ${x.id === a.id ? 'sel' : ''}`} onClick={() => setSel(x.id)}><b className="cyan">{x.bedId}</b><div style={{ flex: 1 }}><div>{pm[x.patientId]?.name}</div><div className="small muted">{x.procedure} · EDD {fmtDay(x.expectedDischarge)}</div></div><Badge color={n === 5 ? 'green' : n >= 3 ? 'yellow' : 'gray'}>{n}/5</Badge></div>; })}</div></Card>
        <div className="col" style={{ gap: 14 }}>
          <Card><div className="row wrap" style={{ gap: 26 }}><div className="pt-head"><Avatar name={p?.name} src={p?.photo} size={56} /><div><h3 style={{ margin: 0 }}>{p?.name}</h3><div className="small muted">{p?.id} · {ageOf(p?.dob)} yrs / {p?.gender}</div></div></div>{[['Bed', a.bedId], ['Procedure', a.procedure], ['Admitted', `${fmtDate(a.admittedAt)} ${fmtTime(a.admittedAt)}`], ['Expected Discharge', fmtDate(a.expectedDischarge)]].map(([k, v]) => <div key={k}><div className="small muted">{k}</div><b>{v}</b></div>)}</div></Card>
          <Card title="Discharge Workflow" icon={I.Workflow}><Steps steps={DC_ITEMS.map((x) => x[1].split(' ')[0])} current={DC_ITEMS.findIndex(([k]) => !cl[k]) === -1 ? 5 : DC_ITEMS.findIndex(([k]) => !cl[k])} /><div className="col mt" style={{ gap: 6 }}>{DC_ITEMS.map(([k, l, Ic]) => <CheckItem key={k} square on={cl[k]} onClick={() => toggle(k)} right={<Ic size={16} className="muted" />}>{l}</CheckItem>)}</div></Card>
          <div className="grid g2">
            <Card title="Billing Clearance" icon={I.Receipt}>{invs.length ? <>{invs.map((i) => <div key={i.id} className="row between small"><span>{i.id} ({i.type})</span><b className="red">{inr(i.total - i.payments.reduce((x, y) => x + y.amount, 0))}</b></div>)}<div className="row between mt"><b>Balance due</b><b className="red">{inr(due)}</b></div><Btn sm style={{ marginTop: 8 }} onClick={() => nav('/billing')}>Go to Billing →</Btn></> : <Finding>All bills settled</Finding>}{pendRx.length > 0 ? <Finding level="warn">{pendRx.length} discharge prescription(s) pending at pharmacy</Finding> : <Finding>Pharmacy cleared</Finding>}</Card>
            <Card title="Documents" icon={I.FileText}>{[['Discharge Summary', cl.documents], ['Operative Notes', !!a.surgeryId], ['Prescription', !pendRx.length], ['Consent Forms', true], ['Insurance Papers', cl.billing]].map(([l, ok]) => <div key={l} className="row between small" style={{ padding: '4px 0' }}><span><I.FileText size={13} /> {l}</span>{ok ? <I.CheckCircle2 size={16} className="green" /> : <I.Clock size={16} className="yellow" />}</div>)}</Card>
          </div>
          <Card title="Discharge Instructions" icon={I.BookOpen} right={<Seg options={['English', 'Tamil']} value={lang} onChange={setLang} />}><ol className="instr">{INSTR[lang].map((x) => <li key={x}>{x}</li>)}</ol><div className="row" style={{ justifyContent: 'flex-end' }}><Btn icon={I.MessageCircle} onClick={sendWA}>Send via WhatsApp</Btn></div></Card>
        </div>
        <div className="col" style={{ gap: 14 }}>
          <Card title="Discharge Readiness" icon="ai" glow><div className="row" style={{ justifyContent: 'center' }}><Gauge value={score} label={`${score}%`} sub={score >= 90 ? 'Ready for discharge' : score >= 60 ? 'Nearly ready' : 'Not ready'} size={190} /></div>{DC_ITEMS.filter(([k]) => !cl[k]).map(([k, l]) => <Finding key={k} level="warn">Pending: {l}</Finding>)}{due > 0 && <Finding level="warn">Outstanding balance {inr(due)}</Finding>}{a.vitals.at(-1)?.flags?.length ? <Finding level="high">Last vitals: {a.vitals.at(-1).flags.join(', ')}</Finding> : <Finding>Vitals stable</Finding>}<Finding level="info">Post-op: dressing {a.postOp.dressing}, pain {a.postOp.pain}/10, VA {a.postOp.va}</Finding></Card>
          <Card title="Follow-up" icon={I.CalendarDays}><Select label="Review after" value={fu} onChange={(v) => setFu(+v)} options={[[1, 'Day 1'], [7, '1 Week'], [14, '2 Weeks'], [30, '1 Month']].map(([v, l]) => ({ value: v, label: l }))} /><div className="small mt">Appointment: <b>{fmtDate(addDays(fu))}</b> with {boot?.doctors[0]?.name}</div></Card>
          <Btn primary onClick={discharge}>Complete Discharge →</Btn>
        </div>
      </div>
    </>
  );
}
