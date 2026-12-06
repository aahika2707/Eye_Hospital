import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as I from 'lucide-react';
import { api, useApi, useApp, inr, inrShort, fmtTime, pct, fmtDay, useNow, addDays } from '../api';
import { PageHead, Card, Kpi, Badge, Btn, Avatar, Finding, Loading, Empty, Seg, Progress } from '../components/ui';
import { LineChart, Donut, Ring, StackedBars, HBars, Funnel, Legend, PALETTE } from '../components/charts';

const STAGE_ICON = { registration: I.UserPlus, screening: I.Eye, refraction: I.Glasses, consultation: I.Stethoscope, diagnostics: I.FileImage, pharmacy: I.Pill, billing: I.Receipt, completed: I.CheckCircle2 };
const INS_ICON = { alert: I.AlertTriangle, users: I.Users, box: I.Package, clock: I.Clock, calendar: I.CalendarDays, file: I.FileText, rupee: I.IndianRupee, shield: I.Shield };
const INS_LINK = { alert: '/queue', users: '/queue', box: '/inventory', clock: '/inventory', calendar: '/appointments', file: '/diagnostics', rupee: '/billing', shield: '/billing' };

export function Insights({ items, max = 6 }) {
  const nav = useNavigate();
  if (!items?.length) return <Empty>No insights right now – all systems normal.</Empty>;
  return <div className="col" style={{ gap: 8 }}>{items.slice(0, max).map((i, k) => { const Ic = INS_ICON[i.icon] || I.Sparkles; const col = i.level === 'high' ? 'var(--red)' : i.level === 'warn' ? 'var(--yellow)' : 'var(--cyan)'; return (
    <div key={k} className="row" style={{ border: '1px solid var(--line)', borderRadius: 10, padding: '8px 10px', cursor: 'pointer', background: 'var(--panel2)' }} onClick={() => nav(INS_LINK[i.icon] || '/')}>
      <Ic size={22} style={{ color: col, flex: 'none' }} /><div style={{ flex: 1 }}><div style={{ fontWeight: 600 }}>{i.title}</div><div className="small muted">{i.detail}</div></div><I.ChevronRight size={16} className="muted" />
    </div>); })}</div>;
}

export function CommandCenter() {
  const [d] = useApi('/dashboard', { interval: 30000 });
  const { boot, run, setPatientId, user } = useApp();
  const nav = useNavigate();
  useNow(30000);
  if (!d) return <Loading />;
  const k = d.kpis; const h = new Date().getHours();
  const first = (user?.name || 'Doctor').replace(/^Dr\.\s*/, 'Dr. ').split(' ').slice(0, 2).join(' ');
  return (
    <>
      <div className="row between mb wrap hero">
        <div><h2 style={{ margin: 0, fontSize: 32 }}>Good {h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : 'Evening'}, <span className="cyan">{first}</span> 👋</h2><p className="muted" style={{ margin: '4px 0 0', fontSize: 17 }}>Here's your Eye Hospital Command Center</p></div>
        <div style={{ textAlign: 'right' }}><h2 style={{ margin: 0, fontSize: 28 }}>JESA EyeCare <span className="cyan">AI OS</span></h2><p className="muted" style={{ margin: 0 }}>Autonomous Intelligence for Eye Hospitals</p></div>
      </div>
      <div className="grid g8 mb">
        <Kpi icon={I.Users} label="OP Patients" value={k.op} delta={pct(k.op, k.opLW)} sub={`vs. last week (${k.opLW})`} />
        <Kpi icon={I.CalendarDays} label="Appointments" value={k.appointments} delta={pct(k.appointments, k.appointmentsLW)} sub={`vs. last week (${k.appointmentsLW})`} />
        <Kpi icon={I.Users} label="Waiting" value={k.waiting} sub="in queue now" color={k.waiting > 30 ? 'var(--orange)' : undefined} />
        <Kpi icon={I.User} label="Doctors Available" value={`${k.doctorsAvailable} / ${k.doctorsTotal}`} sub="on duty" />
        <Kpi icon={I.Scissors} label="Surgeries Today" value={k.surgeries} delta={pct(k.surgeries, k.surgeriesLW)} sub={`vs. last week (${k.surgeriesLW})`} />
        <div className="card kpi"><I.BedDouble className="kicon" /><div><div className="kl">Occupied Beds</div><div className="kv">{k.bedsOccupied} / {k.bedsTotal}</div></div><Ring value={(k.bedsOccupied / k.bedsTotal) * 100} size={58} thickness={7} /></div>
        <Kpi icon={I.IndianRupee} label="Today's Revenue" value={inr(k.revenue)} delta={pct(k.revenue, k.revenueLW)} sub={`vs. last week (${inr(k.revenueLW)})`} />
        <Kpi icon={I.FileText} label="Pending Reports" value={k.pendingReports} sub="diagnostics" />
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1.35fr 1.2fr 1fr' }}>
        <Card title="Live Patient Flow" icon={I.Activity}>
          <div className="row" style={{ gap: 6 }}>{d.flow.filter((f) => f.stage !== 'completed' && f.stage !== 'pharmacy').map((f, i, arr) => { const Ic = STAGE_ICON[f.stage]; return <div key={f.stage} className="row" style={{ flex: 1, gap: 6 }}><div className="statbox click-box" style={{ flex: 1 }} onClick={() => nav('/queue')}><Ic size={26} className="cyan" /><div className="l" style={{ color: 'var(--text)', fontSize: 14, textTransform: 'capitalize' }}>{f.stage}</div><div className="v">{f.count}</div><div className="small muted">{f.current} now</div></div>{i < arr.length - 1 && <I.ChevronRight size={18} className="muted" />}</div>; })}</div>
          <div className="mt"><Progress value={(d.flow.find((f) => f.stage === 'completed')?.count / Math.max(1, k.op)) * 100} /><div className="small muted mt" style={{ marginTop: 6 }}>{d.flow.find((f) => f.stage === 'completed')?.count} of {k.op} visits completed</div></div>
        </Card>
        <Card title={<>OP Queue <span className="muted small">(Live)</span></>} icon={I.Users} right={<a onClick={() => nav('/queue')} style={{ cursor: 'pointer' }}>View All →</a>}>
          <table className="t"><thead><tr><th>Token</th><th>Patient</th><th>Department</th><th>Waiting</th><th>Status</th></tr></thead><tbody>
            {d.queue.slice(0, 5).map((v) => <tr key={v.id} className="click" onClick={() => { setPatientId(v.patientId); nav('/journey'); }}><td><Badge color="cyan">{v.token}</Badge></td><td>{v.patientName}</td><td>{v.dept}</td><td className={v.wait > 30 ? 'red' : ''}>{v.wait} min</td><td><Badge s={v.stage}>{v.stage}</Badge></td></tr>)}
          </tbody></table>
          {!d.queue.length && <Empty>Queue is empty</Empty>}
        </Card>
        <Card title={<>OT Schedule <span className="muted small">(Today)</span></>} icon={I.Scissors} right={<a onClick={() => nav('/ot')} style={{ cursor: 'pointer' }}>View OT →</a>}>
          <div className="col" style={{ gap: 6 }}>{d.ot.slice(0, 5).map((s) => <div key={s.id} className="row between" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 5 }}><span className="row small" style={{ gap: 6 }}><I.CalendarDays size={14} />{s.time}</span><div style={{ flex: 1, marginLeft: 8 }}><div style={{ fontSize: 14 }}>{s.procedure} <span className="muted">· {s.ot}</span></div><div className="small muted">{s.patientName} · {s.surgeon}</div></div><Badge s={s.status}>{s.status}</Badge></div>)}</div>
          {!d.ot.length && <Empty>No surgeries today</Empty>}
        </Card>
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1fr 1.1fr 1.1fr 1fr' }}>
        <Card title="Doctor Availability" icon={I.User} right={<a onClick={() => nav('/staff')} style={{ cursor: 'pointer' }}>View All →</a>}>
          <div className="col" style={{ gap: 8 }}>{d.doctors.map((doc) => <div key={doc.id} className="row"><Avatar name={doc.name} size={34} /><div style={{ flex: 1 }}><div style={{ fontSize: 14.5 }}>{doc.name}</div><div className="small muted">{doc.speciality} · queue {doc.queue}</div></div>
            <button className="badge-btn" title="Click to toggle duty status" onClick={() => run(() => api.patch(`/doctors/${doc.id}`, { available: !doc.available }), `${doc.name} marked ${doc.available ? 'off duty' : 'available'}`)}><Badge s={doc.status}>{doc.status}</Badge></button></div>)}</div>
        </Card>
        <Card title="Today's Revenue Trend" icon={I.BarChart3}>
          <div className="row"><span style={{ fontSize: 26, fontWeight: 700 }}>{inr(k.revenue)}</span>{k.revenueLW > 0 && <span className={`delta ${k.revenue >= k.revenueLW ? 'up' : 'down'}`}>{k.revenue >= k.revenueLW ? '▲' : '▼'} {Math.abs(pct(k.revenue, k.revenueLW))}%</span>}</div>
          <LineChart series={[{ name: 'Revenue', color: '#22d3ee', values: d.revenueTrend.map((x) => x.value) }]} labels={d.revenueTrend.map((x) => x.label)} height={160} fmt={(v) => (v >= 1000 ? `${Math.round(v / 1000)}K` : v)} area />
        </Card>
        <Card title={<>AI Agent Activity <span className="muted small">(Live)</span></>} icon={I.Bot} right={<a onClick={() => nav('/agents')} style={{ cursor: 'pointer' }}>View Agents →</a>}>
          <div className="col" style={{ gap: 7 }}>{d.agentActivity.slice(0, 6).map((a) => <div key={a.agent} className="row" title={a.last}><span className="live-dot" /><span style={{ flex: 1, fontSize: 14 }}>{a.agent}</span><span className="small muted">{a.count} actions</span><I.Check size={15} className="green" /></div>)}</div>
          {!d.agentActivity.length && <Empty>No agent activity yet today</Empty>}
        </Card>
        <Card title="Critical Alerts" icon={I.AlertTriangle} className="alert-card">
          <div className="col" style={{ gap: 8 }}>{d.alerts.map((a, i) => <div key={i} className="row between" style={{ cursor: 'pointer' }} onClick={() => nav({ ot: '/ot', file: '/diagnostics', box: '/inventory', users: '/queue', heart: '/nursing' }[a.icon] || '/')}><span className="row" style={{ gap: 8, fontSize: 14 }}><I.AlertTriangle size={16} style={{ color: a.level === 'high' ? 'var(--red)' : a.level === 'warn' ? 'var(--yellow)' : 'var(--cyan)' }} />{a.text}</span><I.ChevronRight size={15} className="muted" /></div>)}</div>
          {!d.alerts.length && <Empty>No critical alerts</Empty>}
        </Card>
      </div>
      <div className="grid" style={{ gridTemplateColumns: '1.3fr 1fr 1.3fr' }}>
        <Card title={<>Department Performance <span className="muted small">(Today)</span></>} icon={I.BarChart3}>
          <table className="t"><thead><tr><th>Department</th><th>OP Count</th><th>Surgeries</th><th>Revenue</th><th style={{ width: '30%' }}></th></tr></thead><tbody>
            {d.departments.map((r) => <tr key={r.dept}><td>{r.dept}</td><td>{r.op}</td><td>{r.surgeries}</td><td>{inr(r.revenue)}</td><td><Progress value={(r.revenue / Math.max(1, ...d.departments.map((x) => x.revenue))) * 100} /></td></tr>)}
          </tbody></table>
        </Card>
        <Card title="Bed Occupancy" icon={I.BedDouble}>
          <div className="row" style={{ gap: 18 }}><div style={{ textAlign: 'center' }}><Ring value={(k.bedsOccupied / k.bedsTotal) * 100} size={130} /><div className="small">{k.bedsOccupied} / {k.bedsTotal}<br />Beds Occupied</div></div>
            <div className="col" style={{ flex: 1, gap: 12 }}>{d.wards.map((w) => <div key={w.ward}><div className="row between small"><span>{w.ward}</span><span>{w.occupied} / {w.total} ({Math.round((w.occupied / w.total) * 100)}%)</span></div><Progress value={(w.occupied / w.total) * 100} /></div>)}</div></div>
        </Card>
        <Card title="AI Insights & Recommendations" icon={I.Sparkles}><Insights items={d.insights} max={4} /></Card>
      </div>
    </>
  );
}

export function Analytics() {
  const [days, setDays] = useState(30);
  const [a] = useApi(`/analytics?days=${days}`);
  const nav = useNavigate();
  if (!a) return <Loading />;
  const k = a.kpis;
  const short = (d) => fmtDay(d);
  const exportCsv = () => {
    const rows = [['Date', 'OP Patients', 'IP Admissions', 'Revenue'], ...a.patientTrend.map((r, i) => [r.label, r.op, r.ip, a.revenueTrend[i].value])];
    const url = URL.createObjectURL(new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv' }));
    Object.assign(document.createElement('a'), { href: url, download: `jesa-analytics-${days}d.csv` }).click();
  };
  const weekly = []; for (let i = 0; i < a.revenueTrend.length; i += 7) { const ch = a.revenueTrend.slice(i, i + 7); weekly.push({ label: short(ch[0].label), value: ch.reduce((s, x) => s + x.value, 0) }); }
  return (
    <>
      <PageHead icon={I.BarChart3} title="Analytics & Performance" sub="Clinical, Operational and Financial Insights for Eye Hospital">
        <Seg options={[{ key: 7, label: '7 Days' }, { key: 30, label: '30 Days' }, { key: 60, label: '60 Days' }]} value={days} onChange={setDays} />
        <Btn icon={I.Download} onClick={exportCsv}>Export Report</Btn>
      </PageHead>
      <div className="grid g7 mb">
        <Kpi icon={I.Users} label="Total OP Patients" value={k.op.toLocaleString('en-IN')} delta={pct(k.op, k.opP)} sub={`vs. ${k.opP.toLocaleString('en-IN')}`} />
        <Kpi icon={I.CalendarDays} label="Appointments" value={k.appointments.toLocaleString('en-IN')} delta={pct(k.appointments, k.appointmentsP)} sub={`vs. ${k.appointmentsP}`} />
        <Kpi icon={I.Scissors} label="Surgeries" value={k.surgeries} delta={pct(k.surgeries, k.surgeriesP)} sub={`vs. ${k.surgeriesP}`} />
        <Kpi icon={I.BedDouble} label="IP Admissions" value={k.ip} delta={pct(k.ip, k.ipP)} sub={`vs. ${k.ipP}`} />
        <Kpi icon={I.IndianRupee} label="Total Revenue" value={inrShort(k.revenue)} delta={pct(k.revenue, k.revenueP)} sub={`vs. ${inrShort(k.revenueP)}`} />
        <Kpi icon={I.BarChart3} label="Collection Rate" value={`${k.collection}%`} sub="paid / billed" />
        <Kpi icon={I.Clock} label="Avg. OP Wait Time" value={`${k.wait} min`} delta={pct(k.wait, k.waitP)} invert sub={`vs. ${k.waitP} min`} />
      </div>
      <div className="grid g3 mb">
        <Card title="Patient Trend" icon={I.User} right={<Legend items={[{ name: 'OP Patients', color: '#22d3ee' }, { name: 'IP Patients', color: '#e879f9' }]} />}>
          <LineChart series={[{ name: 'OP', color: '#22d3ee', values: a.patientTrend.map((x) => x.op) }, { name: 'IP', color: '#e879f9', values: a.patientTrend.map((x) => x.ip) }]} labels={a.patientTrend.map((x) => short(x.label))} height={200} area />
        </Card>
        <Card title="Surgeries Trend" icon={I.Scissors} right={<span className="small muted">By Type</span>}>
          <StackedBars rows={a.surgeryTrend.map((r) => ({ ...r, short: short(r.label) }))} keys={a.procedures} height={170} />
          <Legend items={a.procedures.map((p, i) => ({ name: p, color: PALETTE[i % PALETTE.length] }))} />
        </Card>
        <Card title="Revenue Trend" icon={I.IndianRupee} right={<span className="small muted">Weekly</span>}>
          <LineChart series={[{ name: 'Revenue', color: '#22c55e', values: weekly.map((w) => w.value) }]} labels={weekly.map((w) => w.label)} height={200} area fmt={(v) => inrShort(v).replace('₹', '')} />
        </Card>
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1.3fr 1fr 1fr' }}>
        <Card title="Department Performance" icon={I.User}>
          <table className="t"><thead><tr><th>Department</th><th>OP Count</th><th>Surgeries</th><th>Revenue</th><th>Growth</th></tr></thead><tbody>
            {a.departments.map((r) => { const g = pct(r.op, r.opP); return <tr key={r.dept}><td>{r.dept}</td><td>{r.op.toLocaleString('en-IN')}</td><td>{r.surgeries}</td><td>{inrShort(r.revenue)}</td><td className={g >= 0 ? 'green' : 'red'}>{g >= 0 ? '▲' : '▼'} {Math.abs(g)}%</td></tr>; })}
          </tbody></table>
        </Card>
        <Card title={`Surgery Mix (${k.surgeries})`} icon={I.BarChart3}>
          <div className="row" style={{ gap: 16 }}><Donut data={a.surgeryMix.map((s, i) => ({ ...s, color: PALETTE[i] }))} center={k.surgeries} sub="Surgeries" size={150} /><div className="col small" style={{ gap: 6 }}>{a.surgeryMix.map((s, i) => <span key={s.label} className="row" style={{ gap: 6 }}><span className="sw" style={{ background: PALETTE[i] }} />{s.label} – {s.value} ({Math.round((s.value / Math.max(1, k.surgeries)) * 100)}%)</span>)}</div></div>
        </Card>
        <Card title="Diagnosis Distribution (OP)" icon={I.Settings}>
          <div className="row" style={{ gap: 16 }}><Donut data={a.diagnosis.map((s, i) => ({ ...s, color: PALETTE[i % 8] }))} center={k.op.toLocaleString('en-IN')} sub="Cases" size={150} /><div className="col small" style={{ gap: 6 }}>{a.diagnosis.map((s, i) => <span key={s.label} className="row" style={{ gap: 6 }}><span className="sw" style={{ background: PALETTE[i % 8] }} />{s.label} – {Math.round((s.value / Math.max(1, k.op)) * 100)}%</span>)}</div></div>
        </Card>
      </div>
      <div className="grid" style={{ gridTemplateColumns: '1.3fr 1fr 1.2fr' }}>
        <Card title="Top Performing Doctors" icon={I.User}>
          <table className="t"><thead><tr><th>Doctor</th><th>Department</th><th>OP Count</th><th>Surgeries</th><th>Revenue</th></tr></thead><tbody>
            {a.doctors.map((d) => <tr key={d.name}><td><div className="row"><Avatar name={d.name} size={28} />{d.name}</div></td><td className="small">{d.dept}</td><td>{d.op}</td><td>{d.surgeries}</td><td>{inrShort(d.revenue)}</td></tr>)}
          </tbody></table>
        </Card>
        <Card title="Key Operational Metrics" icon={I.Settings}>
          <div className="grid g2">
            {[['Bed Occupancy', a.ops.bedOccupancy, '%', I.BedDouble], ['Avg. OT Time', a.ops.avgOtMin, ' min', I.Clock], ['OT Utilization', a.ops.otUtilization, '%', I.RefreshCw], ['Follow-up Compliance', a.ops.followUp, '%', I.Users]].map(([l, v, u, Ic]) => <div key={l} className="statbox row between" style={{ textAlign: 'left' }}><div><div className="row small" style={{ gap: 6 }}><Ic size={16} className="cyan" />{l}</div><div className="v">{v}{u}</div></div><Ring value={u === '%' ? v : Math.min(100, v * 3)} size={50} thickness={6} label="" /></div>)}
          </div>
        </Card>
        <Card title="AI Insights & Recommendations" icon={I.Sparkles}><Insights items={a.insights} max={4} /></Card>
      </div>
    </>
  );
}

export function Assistant({ compact }) {
  const [q, setQ] = useState('');
  const [msgs, setMsgs] = useState([]);
  const { run } = useApp();
  const ask = async (text) => { const t = text || q; if (!t.trim()) return; setQ(''); setMsgs((m) => [...m, { me: true, text: t }]); const r = await run(() => api.post('/ai/ask', { q: t })); if (r) setMsgs((m) => [...m, { me: false, lines: r.answer }]); };
  const prompts = [['Show today\'s performance', I.Gauge], ['List high-priority patients', I.Users], ['Predict tomorrow\'s OP volume', I.TrendingUp], ['Suggest purchase order', I.ShoppingCart], ['Generate management report', I.FileText]];
  return (
    <div className="col" style={{ gap: 8 }}>
      {!msgs.length && <div className="alert-box" style={{ borderColor: 'var(--line2)', background: 'var(--panel2)' }}>How can I help your hospital today?</div>}
      {!msgs.length && prompts.map(([p, Ic]) => <button key={p} className="btn" style={{ justifyContent: 'flex-start' }} onClick={() => ask(p)}><Ic />{p}</button>)}
      {msgs.length > 0 && <div className="col chat" style={{ gap: 8, maxHeight: compact ? 260 : 420, overflowY: 'auto' }}>{msgs.map((m, i) => <div key={i} className={`bubble ${m.me ? 'me' : ''}`}>{m.me ? m.text : m.lines.map((l, j) => <div key={j}>{l}</div>)}</div>)}</div>}
      {msgs.length > 0 && <a className="small" style={{ cursor: 'pointer' }} onClick={() => setMsgs([])}>← Suggestions</a>}
      <div className="row" style={{ border: '1px solid var(--line2)', borderRadius: 10, padding: '4px 4px 4px 12px' }}><input className="bare" placeholder="Ask anything about your hospital..." value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ask()} /><button className="icon-btn" onClick={() => ask()}><I.Send className="cyan" /></button></div>
    </div>
  );
}

export function AICommandCenter() {
  const [d] = useApi('/dashboard', { interval: 30000 });
  const [ag] = useApi('/agents');
  const [appts] = useApi('/appointments');
  const [surg] = useApi('/surgeries?status=scheduled');
  const [an] = useApi('/analytics?days=30');
  const [tab, setTab] = useState('overview');
  const nav = useNavigate();
  if (!d || !ag) return <Loading />;
  const k = d.kpis;
  const next7 = Array.from({ length: 7 }, (_, i) => addDays(i + 1));
  const expOp = appts ? Math.round(appts.filter((a) => next7.includes(a.date) && a.status !== 'cancelled').length * 1.15 + (an ? (an.kpis.op / 30) * 7 * 0.35 : 0)) : 0;
  const expSurg = surg ? surg.filter((s) => next7.includes(s.date)).length : 0;
  const expRev = an ? Math.round((an.kpis.revenue / 30) * 7 * (an.kpis.revenueP ? Math.min(1.3, Math.max(0.8, an.kpis.revenue / an.kpis.revenueP)) : 1)) : 0;
  const show = ['call', 'appointment', 'engagement', 'consultation', 'surgery', 'inventory', 'revenue', 'claims'].map((key) => ag.agents.find((x) => x.key === key)).filter(Boolean);
  const glance = [['OP', k.op, I.Users, '/queue'], ['Diagnostics', d.flow.find((f) => f.stage === 'diagnostics')?.count, I.Activity, '/diagnostics'], ['Surgery', k.surgeries, I.Scissors, '/surgery'], ['IP', k.ipPatients, I.BedDouble, '/ip'], ['Optical', d.revenueByType.find((r) => r.type === 'Optical')?.value ? 'Live' : 0, I.Glasses, '/optical'], ['Pharmacy', d.flow.find((f) => f.stage === 'pharmacy')?.count, I.Pill, '/pharmacy']];
  return (
    <>
      <PageHead icon={I.BrainCircuit} title="AI Command Center" sub="Real-time hospital operations, AI insights, alerts and performance for your Eye Hospital">
        {[['overview', 'Hospital Overview', I.Home], ['insights', 'AI Insights', I.Sparkles], ['ops', 'Operations', I.Settings], ['revenue', 'Revenue', I.IndianRupee]].map(([key, l, Ic]) => <Btn key={key} icon={Ic} primary={tab === key} onClick={() => { setTab(key); if (key === 'revenue') nav('/billing'); if (key === 'ops') nav('/queue'); }}>{l}</Btn>)}
        <Btn icon={I.ShieldCheck} onClick={() => nav('/analytics')}>Quality & Outcomes</Btn>
      </PageHead>
      <div className="grid g6 mb">
        <Kpi icon={I.Users} label="Total Patients (Today)" value={k.op} delta={pct(k.op, k.opLW)} />
        <Kpi icon={I.Stethoscope} label="OP Consultations" value={d.flow.find((f) => f.stage === 'consultation')?.count} />
        <Kpi icon={I.Scissors} label="Surgeries (OT)" value={k.surgeries} delta={pct(k.surgeries, k.surgeriesLW)} />
        <Kpi icon={I.BedDouble} label="IP Patients" value={k.ipPatients} />
        <Kpi icon={I.IndianRupee} label="Revenue (Today)" value={inr(k.revenue)} delta={pct(k.revenue, k.revenueLW)} />
        <Kpi icon={I.BedDouble} label="Bed Occupancy" value={`${Math.round((k.bedsOccupied / k.bedsTotal) * 100)}%`} sub={`(${k.bedsOccupied} / ${k.bedsTotal} Beds)`} />
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '3fr 1fr' }}>
        <div className="col" style={{ gap: 14 }}>
          <Card title={<>AI Agents <span className="muted small">(Your Hospital Workforce)</span></>} icon={I.Bot}>
            <div className="grid g8">{show.map((a) => <div key={a.key} className="agent-card" style={{ textAlign: 'center' }} onClick={() => nav('/agents/manage')}><I.Bot size={24} className="cyan" /><div style={{ fontWeight: 600, margin: '4px 0' }}>{a.name}</div><span className={`row small ${a.active ? 'green' : 'red'}`} style={{ justifyContent: 'center', gap: 5 }}><span className={`live-dot ${a.active ? '' : 'off'}`} />{a.active ? 'Active' : 'Paused'} · {a.today}</span></div>)}</div>
          </Card>
          <div className="grid" style={{ gridTemplateColumns: '1.5fr 1fr' }}>
            <Card title="Hospital at a Glance" icon={I.Hospital}>
              <div className="grid" style={{ gridTemplateColumns: '1fr 1.2fr 1fr', alignItems: 'center' }}>
                <div className="col">{glance.slice(0, 3).map(([l, v, Ic, to]) => <div key={l} className="statbox row click-box" onClick={() => nav(to)}><Ic className="cyan" /><div style={{ textAlign: 'left' }}><div className="l">{l}</div><div className="v">{v}</div></div></div>)}</div>
                <div className="hub"><EyeHub /><div className="hub-label">AI<br /><small>Operations Hub</small></div></div>
                <div className="col">{glance.slice(3).map(([l, v, Ic, to]) => <div key={l} className="statbox row click-box" onClick={() => nav(to)}><Ic className="cyan" /><div style={{ textAlign: 'left' }}><div className="l">{l}</div><div className="v">{v}</div></div></div>)}</div>
              </div>
            </Card>
            <Card title="AI Insights & Alerts" icon={I.Lightbulb}><Insights items={d.insights} max={5} /></Card>
          </div>
        </div>
        <Card title="AI Assistant" icon="ai" glow><Assistant compact /></Card>
      </div>
      <div className="grid" style={{ gridTemplateColumns: '1.2fr 1fr 1fr 1fr' }}>
        <Card title={<>Department Performance <span className="muted small">(Today)</span></>} icon={I.Activity}><HBars rows={d.revenueByType.map((r) => ({ label: r.type, value: r.value }))} colors={['#22c55e', '#22d3ee', '#a78bfa', '#facc15', '#60a5fa', '#f472b6']} fmt={inr} /></Card>
        <Card title="Today's Operations" icon={I.Activity}>
          <div className="col" style={{ gap: 8 }}>
            {[['OP Session', '08:00 AM – 01:00 PM', new Date().getHours() >= 13 ? 'completed' : 'in_progress'], ...d.ot.filter((s, i, arr) => arr.findIndex((x) => x.ot === s.ot) === i).map((s) => [`${s.ot} Session`, `${d.ot.filter((x) => x.ot === s.ot)[0].time} onwards`, d.ot.filter((x) => x.ot === s.ot).every((x) => x.status === 'completed') ? 'completed' : d.ot.some((x) => x.ot === s.ot && x.status === 'in_progress') ? 'in_progress' : 'scheduled']), ['Discharge', `${k.ipPatients} inpatients`, 'in_progress']].map(([a, b, s]) => <div key={a} className="row"><I.CheckCircle2 size={18} className={s === 'completed' ? 'green' : 'muted'} /><span style={{ flex: 1 }}>{a}</span><span className="small muted">{b}</span><Badge s={s}>{s}</Badge></div>)}
          </div>
        </Card>
        <Card title="Patient Flow (Today)" icon={I.Workflow}><Funnel rows={[['Registered', 'registration'], ['Consulted', 'consultation'], ['Diagnostics', 'diagnostics'], ['Billing', 'billing']].map(([l, s]) => ({ label: l, value: d.flow.find((f) => f.stage === s)?.count || 0 })).concat([{ label: 'Admitted (IP)', value: k.ipPatients }])} /></Card>
        <Card title={<>AI Forecast <span className="muted small">(Next 7 Days)</span></>} icon={I.TrendingUp}>
          <div className="col" style={{ gap: 10 }}>{[['Expected OP', expOp.toLocaleString('en-IN'), I.Users], ['Expected Surgeries', expSurg, I.Scissors], ['Expected Revenue', inr(expRev), I.IndianRupee]].map(([l, v, Ic]) => <div key={l} className="statbox row" style={{ textAlign: 'left' }}><Ic className="cyan" /><div style={{ flex: 1 }}><div className="l">{l}</div><div className="v">{v}</div></div><I.TrendingUp className="green" size={18} /></div>)}</div>
        </Card>
      </div>
    </>
  );
}

function EyeHub() {
  return <svg viewBox="0 0 200 140" width="100%"><defs><radialGradient id="hubg"><stop offset="0" stopColor="#22d3ee" stopOpacity="0.6" /><stop offset="1" stopColor="#22d3ee" stopOpacity="0" /></radialGradient></defs><ellipse cx="100" cy="110" rx="90" ry="22" fill="url(#hubg)" /><ellipse cx="100" cy="110" rx="70" ry="15" fill="none" stroke="#22d3ee" strokeWidth="1.5" /><ellipse cx="100" cy="110" rx="48" ry="10" fill="none" stroke="#22d3ee" strokeWidth="1" opacity="0.6" /><path d="M40 60s25-35 60-35 60 35 60 35-25 35-60 35-60-35-60-35z" fill="none" stroke="#22d3ee" strokeWidth="3" style={{ filter: 'drop-shadow(0 0 6px #22d3ee)' }} /><circle cx="100" cy="60" r="18" fill="none" stroke="#22d3ee" strokeWidth="3" /><circle cx="100" cy="60" r="7" fill="#22d3ee" /></svg>;
}
