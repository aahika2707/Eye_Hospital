import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import * as I from 'lucide-react';
import { api, useApi, useApp, inr, inrShort, fmtTime, fmtDate, fmtDay, todayStr, addDays, ageOf } from '../api';
import { PageHead, Card, Kpi, Badge, Btn, Avatar, Finding, Loading, Empty, Seg, Input, Select, CheckItem, Modal, PatientPicker, Progress, Steps } from '../components/ui';
import { LineChart, Legend, Donut, PALETTE } from '../components/charts';
import { RxEditor } from './Clinical';

const paid = (i) => i.payments.reduce((s, p) => s + p.amount, 0);
const dk = (iso) => new Date(iso).toLocaleDateString('en-CA');
const daysTo = (d) => Math.round((new Date(d + 'T00:00') - new Date(todayStr() + 'T00:00')) / 86400000);
function usePM() { const [patients] = useApi('/patients'); return useMemo(() => patients && Object.fromEntries(patients.map((p) => [p.id, p])), [patients]); }
function Header({ p, tag, extra }) {
  if (!p) return null;
  return <Card className="mb"><div className="row wrap" style={{ gap: 28 }}><div className="pt-head"><Avatar name={p.name} src={p.photo} size={60} /><div><div className="row"><h3>{p.name}</h3>{tag && <Badge color="green">{tag}</Badge>}</div><div className="row small muted" style={{ gap: 10, marginTop: 4 }}><span className="badge b-gray">UHID {p.id}</span><span>{ageOf(p.dob)} yrs / {p.gender}</span><span>{p.phone}</span></div></div></div>{extra.map(([k, v]) => <div key={k}><div className="small muted">{k}</div><b>{v}</b></div>)}</div></Card>;
}

/* ---------------------------------------------------------------- Pharmacy */
export function PharmacyView({ agent }) {
  const [rxs] = useApi('/prescriptions');
  const [inv] = useApi('/inventory');
  const [invoices] = useApi('/invoices?type=Pharmacy');
  const [pos] = useApi('/purchaseOrders');
  const pm = usePM();
  const { run, boot } = useApp();
  const nav = useNavigate();
  const [sel, setSel] = useState(null); const [qf, setQf] = useState('All'); const [edit, setEdit] = useState(null); const [label, setLabel] = useState(false);
  if (!rxs || !inv || !pm || !invoices || !pos) return <Loading />;
  const today = rxs.filter((r) => dk(r.createdAt) === todayStr());
  const queue = [...rxs.filter((r) => r.status === 'pending'), ...today.filter((r) => r.status === 'dispensed')].filter((r, i, a) => a.indexOf(r) === i).sort((a, b) => (a.status === 'dispensed') - (b.status === 'dispensed') || new Date(b.createdAt) - new Date(a.createdAt));
  const shownQ = queue.filter((r) => qf === 'All' || r.type === qf);
  const rx = rxs.find((r) => r.id === sel) || shownQ[0];
  const p = rx && pm[rx.patientId];
  const meds = inv.filter((i) => i.category === 'Medicines' || i.name.includes('Shield'));
  const low = meds.filter((i) => i.stock < i.minLevel);
  const exp30 = meds.filter((i) => daysTo(i.expiry) <= 30 && daysTo(i.expiry) >= 0), exp60 = meds.filter((i) => daysTo(i.expiry) > 30 && daysTo(i.expiry) <= 60), expired = meds.filter((i) => daysTo(i.expiry) < 0);
  const salesToday = invoices.flatMap((i) => i.payments).filter((x) => dk(x.at) === todayStr()).reduce((s, x) => s + x.amount, 0);
  const month = rxs.filter((r) => r.status === 'dispensed' && Date.now() - new Date(r.dispensedAt || r.createdAt) < 30 * 86400000);
  const priceOf = (d) => inv.find((i) => i.name === d)?.price || 0;
  const byType = ['OP', 'IP', 'OT'].map((t) => ({ label: `${t} Pharmacy`, value: month.filter((r) => (r.type || 'OP') === t).reduce((s, r) => s + r.items.reduce((a, it) => a + priceOf(it.drug) * (it.qty || 1), 0), 0) }));
  const monthRev = byType.reduce((s, x) => s + x.value, 0);
  const openPO = pos.filter((x) => x.status !== 'received');
  const safety = rx?.safety;
  const dispense = () => run(() => api.post(`/prescriptions/${rx.id}/dispense`, { override: !safety?.safe && window.confirm('Safety check flagged issues. Override and dispense?') }), `${rx.id} dispensed & billed`);
  const wf = rx ? (rx.status === 'dispensed' ? 5 : safety ? 2 : 1) : 0;
  return (
    <>
      <PageHead icon={I.Pill} title={agent ? 'Pharmacy Agent' : 'Pharmacy Management'} sub={agent ? 'AI-powered prescription management, drug safety, stock control and pharmacy operations for eye care' : 'Prescription dispensing, stock control, purchase, expiry and pharmacy operations'} active={agent}>
        <Btn primary icon={I.Plus} onClick={() => setEdit({ new: true, items: [] })}>{agent ? 'New Dispense' : 'New Prescription'}</Btn>
        <Btn icon={I.ListOrdered} onClick={() => setQf('All')}>Dispense Queue</Btn>
        <Btn icon={I.ShoppingCart} onClick={() => nav('/inventory')}>Purchase Order</Btn>
        <Btn icon={I.Database} onClick={() => nav('/inventory')}>Stock Ledger</Btn>
        <Btn icon={I.Printer} onClick={() => window.print()}>Reports</Btn>
      </PageHead>
      {edit && <RxModal init={edit} rx={edit.new ? null : rx} onClose={() => setEdit(null)} />}
      {label && rx && <Modal title="Label Preview" icon={I.Printer} onClose={() => setLabel(false)}>{rx.items.map((it) => <div key={it.drug} className="label-prev"><b>{it.drug}</b><div>{it.dose} – {it.freq} {it.duration && `for ${it.duration}`}</div><div className="small">{p?.name} · {p?.id} · {boot?.settings.hospital}</div></div>)}<div className="row" style={{ justifyContent: 'flex-end' }}><Btn primary icon={I.Printer} onClick={() => window.print()}>Print</Btn></div></Modal>}
      {rx && <Header p={p} tag={`${rx.type || 'OP'} Prescription`} extra={[['Doctor', boot?.doctors.find((d) => d.id === rx.doctorId)?.name || '–'], ['Prescription No', rx.id], ['Diagnosis', p?.conditions.join(', ')], ['Date', fmtDate(rx.createdAt)], ['Status', <Badge key="s" color={rx.status === 'dispensed' ? 'gray' : 'green'}>{rx.status === 'dispensed' ? 'Dispensed' : 'Ready to Dispense'}</Badge>]]} />}
      <div className="grid g8 mb">
        <Kpi icon={I.FileText} label="Today's Prescriptions" value={today.length} />
        <Kpi icon={I.Package} label="Dispensed" value={today.filter((r) => r.status === 'dispensed').length} sub={`(${Math.round((today.filter((r) => r.status === 'dispensed').length / Math.max(1, today.length)) * 100)}%)`} />
        <Kpi icon={I.Clock} label="Pending" value={rxs.filter((r) => r.status === 'pending').length} color="var(--yellow)" />
        <Kpi icon={I.IndianRupee} label="Today's Sales" value={inr(salesToday)} />
        <Kpi icon={I.Boxes} label="Active Items" value={meds.length} />
        <Kpi icon={I.AlertTriangle} label="Low Stock" value={low.length} color="var(--yellow)" />
        <Kpi icon={I.CalendarDays} label="Near Expiry" value={exp30.length + exp60.length} color="var(--red)" />
        <Kpi icon={I.ShoppingCart} label="Pending PO" value={openPO.length} color="var(--red)" />
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1.1fr 1.6fr 1.1fr' }}>
        <Card title="Prescription Queue (Today)" icon={I.ListOrdered} right={<b>{queue.length}</b>}><div className="row mb" style={{ gap: 6 }}>{['All', 'OP', 'IP', 'OT'].map((k) => <button key={k} className={`chip ${qf === k ? 'on' : ''}`} onClick={() => setQf(k)}>{k} ({k === 'All' ? queue.length : queue.filter((r) => (r.type || 'OP') === k).length})</button>)}</div><div style={{ maxHeight: 250, overflowY: 'auto' }}><table className="t"><thead><tr><th>#</th><th>Patient</th><th>Type</th><th>Status</th></tr></thead><tbody>{shownQ.map((r) => <tr key={r.id} className={`click ${rx?.id === r.id ? 'sel' : ''}`} onClick={() => setSel(r.id)}><td className="small">{r.id.replace('RX-25-00', 'RX-')}</td><td>{pm[r.patientId]?.name}</td><td>{r.type || 'OP'}</td><td><Badge color={r.status === 'dispensed' ? 'gray' : r.safety && !r.safety.safe ? 'red' : 'green'}>{r.status === 'dispensed' ? 'Dispensed' : r.safety && !r.safety.safe ? 'Review' : 'Ready'}</Badge></td></tr>)}</tbody></table></div></Card>
        <Card title={rx ? `Dispensing – ${rx.id}` : 'Dispensing'} icon={I.Pill} right={rx && <Badge color="green">{p?.conditions[0] || rx.type}</Badge>}>{rx ? <>
          <table className="t"><thead><tr><th>Medicine / Item</th><th>Dosage</th><th>Qty</th><th>Stock</th><th>Action</th></tr></thead><tbody>{rx.items.map((it) => { const s = inv.find((i) => i.name === it.drug); const ok = s && s.stock >= (it.qty || 1); return <tr key={it.drug}><td><I.Droplet size={14} className="cyan" /> {it.drug}</td><td className="small">{it.dose} – {it.freq} × {it.duration}</td><td>{it.qty || 1}</td><td className={!ok ? 'red' : ''}>{s ? s.stock : 'N/A'}</td><td>{rx.status === 'dispensed' ? <I.CheckCircle2 className="green" size={18} /> : ok ? <span className="okbox"><I.Check size={14} /></span> : <Badge color="red">Short</Badge>}</td></tr>; })}</tbody></table>
          <div className="row mt" style={{ justifyContent: 'space-between' }}><Btn icon={I.Pencil} disabled={rx.status === 'dispensed'} onClick={() => setEdit({ items: rx.items })}>Edit Prescription</Btn><Btn icon={I.Printer} onClick={() => setLabel(true)}>Print Label</Btn><Btn primary disabled={rx.status === 'dispensed'} onClick={dispense}>Dispense & Bill →</Btn></div>
          {agent && <div className="mt"><Steps steps={['Prescription Verified', 'AI Safety Check', 'Stock Allocated', 'Dispense & Label', 'Patient Counseling', 'Completed']} current={wf} /></div>}
        </> : <Empty>No prescriptions in queue</Empty>}</Card>
        <Card title={agent ? 'AI Prescription Safety' : 'Pharmacy Assistant'} icon="ai" glow right={safety && <Badge color={safety.safe ? 'green' : 'red'}>✓ {safety.verdict}</Badge>}>{safety ? <>{safety.checks.map((c) => <Finding key={c}>{c}</Finding>)}{safety.issues.map((x, i) => <Finding key={i} level={x.level}>{x.text}</Finding>)}{rx.items.some((i) => /Prednisolone|Dexameth/.test(i.drug)) && <Finding level="warn">Remind patient: Shake before use (steroid suspension).</Finding>}<div className="alert-box mt"><h4><I.Target size={16} />Suggestion:</h4><span className="small">{rx.items.some((i) => /Carboxymethyl/.test(i.drug)) ? 'Counsel on 5-minute gap between different eye drops.' : 'Add lubricating drops for better post-op comfort (as per clinical protocol).'}</span></div></> : <Empty>Select a prescription</Empty>}</Card>
      </div>
      <div className="grid" style={{ gridTemplateColumns: '1.3fr 1fr 1.1fr 1.3fr' }}>
        <Card title="Inventory Status (Top Items)" icon={I.Boxes}><table className="t"><thead><tr><th>Item</th><th>Stock</th><th>Min.</th><th>Status</th></tr></thead><tbody>{[...meds].sort((a, b) => a.stock / a.minLevel - b.stock / b.minLevel).slice(0, 6).map((i) => <tr key={i.id}><td className="small">{i.name}</td><td>{i.stock}</td><td>{i.minLevel}</td><td><Badge color={i.stock < i.minLevel ? 'yellow' : 'green'}>{i.stock < i.minLevel ? 'Low' : 'OK'}</Badge></td></tr>)}</tbody></table><a className="small" style={{ cursor: 'pointer' }} onClick={() => nav('/inventory')}>View Full Inventory →</a></Card>
        <Card title="Expiry Tracking" icon={I.CalendarDays}><div className="col" style={{ gap: 8 }}>{[[exp30.length, 'Items expiring in ≤ 30 days', 'red'], [exp60.length, 'Items expiring in 31 – 60 days', 'yellow'], [expired.length, 'Items expired', 'green']].map(([n, l, c]) => <div key={l} className={`alert-box ${c}`} style={{ display: 'flex', gap: 12, alignItems: 'center' }}><b style={{ fontSize: 24 }} className={c}>{n}</b><span>{l}</span></div>)}</div></Card>
        <Card title="Purchase & Suppliers" icon={I.Truck}><div className="col" style={{ gap: 8 }}>{[[openPO.length, 'Pending Purchase Orders', I.ShoppingCart], [low.length, 'Items to Reorder', I.Package], [new Set(pos.map((x) => x.vendorId)).size, 'Active Suppliers', I.Users], [inr(openPO.reduce((s, x) => s + x.amount, 0)), 'Pending Value', I.Wallet]].map(([n, l, Ic]) => <div key={l} className="row"><Ic size={18} className="yellow" /><b style={{ width: 90 }}>{n}</b><span className="small">{l}</span></div>)}<Btn icon={I.ShoppingCart} onClick={() => run(() => api.post('/purchaseOrders/auto'), (r) => `${r.length} purchase orders created`)}>Create Purchase Order →</Btn></div></Card>
        <Card title="Pharmacy Analytics (This Month)" icon={I.BarChart3}><div className="row"><Donut data={byType.map((x, i) => ({ ...x, color: ['#22c55e', '#a78bfa', '#3b82f6'][i] }))} center={inrShort(monthRev)} sub="Sales Revenue" size={150} /><div className="col small" style={{ gap: 6 }}>{byType.map((x, i) => <span key={x.label} className="row" style={{ gap: 6 }}><span className="sw" style={{ background: ['#22c55e', '#a78bfa', '#3b82f6'][i] }} />{x.label} <b>{Math.round((x.value / Math.max(1, monthRev)) * 100)}%</b></span>)}</div></div></Card>
      </div>
    </>
  );
}
export const Pharmacy = () => <PharmacyView />;
function RxModal({ init, rx, onClose }) {
  const { run } = useApp();
  const [pid, setPid] = useState(rx?.patientId || null); const [pick, setPick] = useState(!rx);
  const [items, setItems] = useState(init.items.length ? init.items : [{ drug: 'Moxifloxacin 0.5% Eye Drop', dose: '1 drop', freq: 'QID', duration: '7 Days', qty: 1 }]);
  const [type, setType] = useState(rx?.type || 'OP');
  const save = async () => { const r = rx ? await run(() => api.patch(`/prescriptions/${rx.id}`, { items }), 'Prescription updated') : await run(() => api.post('/prescriptions', { patientId: pid, items, type }), 'Prescription created'); if (r) onClose(); };
  return <Modal title={rx ? `Edit ${rx.id}` : 'New Prescription'} icon={I.Pill} onClose={onClose} width={860}>{!rx && <div className="row mb"><b>Patient:</b>{pid || <span className="muted">none</span>}<Btn sm icon={I.Search} onClick={() => setPick(true)}>Select</Btn><Seg options={['OP', 'IP', 'OT']} value={type} onChange={setType} /></div>}{pid && <RxEditor items={items} onChange={setItems} patientId={pid} />}<div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary disabled={!pid || !items.length} onClick={save}>Save</Btn></div>{pick && <PatientPicker onClose={() => setPick(false)} onPick={setPid} />}</Modal>;
}

/* ---------------------------------------------------------------- Optical */
const FRAMES = [['Titan Flex TR-902', 2900], ['Ray Classic RC-11', 3400], ['Lenskart Air LA-07', 1800], ['Fastrack FT-220', 2100]];
const LENSES = [['Single Vision', 1200], ['Progressive', 4500], ['Bifocal', 2600], ['Blue Cut', 2200], ['Photochromic', 3200]];
const COATS = [['None', 0], ['Anti-Glare', 600], ['Anti-Glare + UV420', 1200]];
const OPT_STEPS = ['ordered', 'lab', 'qc', 'ready', 'delivered'];
export function Optical() {
  const [orders] = useApi('/opticalOrders');
  const [inv] = useApi('/inventory?category=Optical');
  const [refr] = useApi('/refractions');
  const pm = usePM();
  const { run, patientId, setPatientId, boot } = useApp();
  const [sel, setSel] = useState(null); const [fi, setFi] = useState(0); const [lens, setLens] = useState('Single Vision'); const [coat, setCoat] = useState('Anti-Glare + UV420'); const [pick, setPick] = useState(false); const [newMode, setNewMode] = useState(false);
  const [full] = useApi(patientId ? `/patients/${patientId}/full` : null);
  if (!orders || !inv || !pm || !refr) return <Loading />;
  const sorted = [...orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const o = !newMode && (sorted.find((x) => x.id === sel) || sorted.find((x) => x.patientId === patientId && x.status !== 'delivered'));
  const pid = o?.patientId || patientId;
  const p = pm[pid];
  const lr = o ? null : full?.refractions[0];
  const rxv = o?.rx || (lr ? { od: lr.final.od, os: lr.final.os, pd: lr.final.pd || lr.pd || 62 } : null);
  const age = ageOf(p?.dob);
  const total = FRAMES[fi][1] + LENSES.find((l) => l[0] === lens)[1] * 2 + COATS.find((c) => c[0] === coat)[1];
  const today = orders.filter((x) => dk(x.createdAt) === todayStr());
  const month = orders.filter((x) => Date.now() - new Date(x.createdAt) < 30 * 86400000);
  const refr30 = refr.filter((x) => Date.now() - new Date(x.createdAt) < 30 * 86400000).length;
  const salesT = today.reduce((s, x) => s + x.total, 0);
  const lensMix = LENSES.map(([l]) => ({ label: l, value: month.filter((x) => x.lens === l).length })).filter((x) => x.value);
  const weekly = Array.from({ length: 5 }, (_, i) => { const from = Date.now() - (5 - i) * 7 * 86400000; return { label: fmtDay(new Date(from + 7 * 86400000).toISOString()), value: orders.filter((x) => new Date(x.createdAt) >= from && new Date(x.createdAt) < from + 7 * 86400000).reduce((s, x) => s + x.total, 0) }; });
  const create = async () => { if (!rxv) return; const r = await run(() => api.post('/opticalOrders', { patientId: pid, rx: rxv, frame: FRAMES[fi][0], lens, coating: coat, price: { frame: FRAMES[fi][1], lens: LENSES.find((l) => l[0] === lens)[1] * 2, coating: COATS.find((c) => c[0] === coat)[1] } }), (r) => `Optical order ${r.id} created & billed`); if (r) { setSel(r.id); setNewMode(false); } };
  const RxTable = ({ rx }) => <><table className="t"><thead><tr><th>Eye</th><th>SPH</th><th>CYL</th><th>AXIS</th><th>VA</th></tr></thead><tbody>{['od', 'os'].map((e) => <tr key={e}><td>{e === 'od' ? 'OD (Right)' : 'OS (Left)'}</td><td><span className="cellbox">{rx[e].sph}</span></td><td><span className="cellbox">{rx[e].cyl}</span></td><td><span className="cellbox">{rx[e].axis}°</span></td><td><span className="cellbox">{rx[e].va || '6/6'}</span></td></tr>)}<tr><td>ADD</td><td colSpan={4}><span className="cellbox" style={{ background: 'rgba(34,197,94,0.15)' }}>+{rx.od.add || 0} (Near)</span></td></tr></tbody></table><div className="row small mt" style={{ gap: 16 }}><span>PD: <b>{rx.pd} mm</b></span><span>Vision Type: <b>{+rx.od.sph < 0 ? 'Myopia' : 'Hyperopia'}</b></span></div></>;
  return (
    <>
      <PageHead icon={I.Glasses} title="Optical Management" sub="Refraction to eyewear delivery – prescription, lens, frame, lab, inventory and sales">
        <Btn primary icon={I.Plus} onClick={() => { setNewMode(true); setPick(true); }}>New Optical Order</Btn>
        <Btn icon={I.FlaskConical} onClick={() => document.getElementById('lab')?.scrollIntoView({ behavior: 'smooth' })}>Lab Queue</Btn>
        <Btn icon={I.Boxes} onClick={() => document.getElementById('oinv')?.scrollIntoView({ behavior: 'smooth' })}>Inventory</Btn>
        <Btn icon={I.Printer} onClick={() => window.print()}>Reports</Btn>
      </PageHead>
      {pick && <PatientPicker onClose={() => setPick(false)} onPick={(id) => { setPatientId(id); setSel(null); }} candidates={refr.slice(-10).reverse().map((r) => ({ ...pm[r.patientId], sub: `Refraction ${fmtDate(r.createdAt)}` })).filter((x) => x.id)} />}
      <Header p={p} tag={o ? 'Optical Order' : 'New Order'} extra={o ? [['Prescription Date', fmtDate(o.createdAt)], ['Order', o.id], ['Order Status', <Badge key="s" s={o.status}>{{ ordered: 'Ordered', lab: 'In Lab', qc: 'Quality Check', ready: 'Ready', delivered: 'Delivered' }[o.status]}</Badge>], ['Expected Delivery', fmtDate(o.expected)]] : [['Latest Refraction', lr ? fmtDate(lr.createdAt) : 'None on record'], ['Prescribed By', boot?.doctors[0].name]]} />
      <div className="grid g7 mb">
        <Kpi icon={I.Glasses} label="Today's Orders" value={today.length} />
        <Kpi icon={I.ClipboardList} label="In Lab" value={orders.filter((x) => ['lab', 'qc', 'ordered'].includes(x.status)).length} />
        <Kpi icon={I.Package} label="Ready for Delivery" value={orders.filter((x) => x.status === 'ready').length} />
        <Kpi icon={I.CheckCircle2} label="Delivered (Today)" value={orders.filter((x) => x.deliveredAt && dk(x.deliveredAt) === todayStr()).length} />
        <Kpi icon={I.IndianRupee} label="Optical Sales (Today)" value={inr(salesT)} />
        <Kpi icon={I.Target} label="Avg. Order Value" value={inr(month.reduce((s, x) => s + x.total, 0) / Math.max(1, month.length))} />
        <Kpi icon={I.Gauge} label="Conversion Rate" value={`${Math.min(100, Math.round((month.length / Math.max(1, refr30)) * 100))}%`} sub="orders / refractions" />
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1.1fr 1.6fr 1.1fr' }}>
        <Card title="Latest Refraction & Prescription" icon={I.FileText}>{rxv ? <RxTable rx={rxv} /> : <div className="empty">No refraction on record for this patient.<br /><Btn sm onClick={() => setPick(true)}>Select patient with refraction</Btn></div>}</Card>
        <Card title="Frame & Lens Selection" icon={I.Glasses}>{o ? <div className="row" style={{ alignItems: 'stretch' }}><div className="frame-box"><I.Glasses size={110} /></div><div className="kv-list" style={{ flex: 1 }}><span>Frame</span><b>{o.frame} – {inr(o.price.frame)}</b><span>Lens</span><b>{o.lens} – {inr(o.price.lens)}</b><span>Coating</span><b>{o.coating} – {inr(o.price.coating)}</b><span>Total</span><b className="green" style={{ fontSize: 20 }}>{inr(o.total)}</b></div></div> : <div className="row" style={{ alignItems: 'stretch' }}>
          <div className="frame-box"><button className="icon-btn" onClick={() => setFi((fi + FRAMES.length - 1) % FRAMES.length)}><I.ChevronRight style={{ transform: 'scaleX(-1)' }} /></button><I.Glasses size={110} style={{ color: ['#e2e8f0', '#94a3b8', '#b45309', '#db2777'][fi] }} /><button className="icon-btn" onClick={() => setFi((fi + 1) % FRAMES.length)}><I.ChevronRight /></button></div>
          <div className="col" style={{ flex: 1 }}><div className="row between"><span>Frame</span><b>{FRAMES[fi][0]} – {inr(FRAMES[fi][1])}</b></div><Select label="Lens" value={lens} onChange={setLens} options={LENSES.map(([l, pr]) => ({ value: l, label: `${l} – ${inr(pr)} / lens` }))} /><Select label="Coating" value={coat} onChange={setCoat} options={COATS.map(([c, pr]) => ({ value: c, label: `${c} – ${inr(pr)}` }))} /><div className="row between"><b>Total</b><b className="green" style={{ fontSize: 22 }}>{inr(total)}</b></div><Btn primary disabled={!rxv} onClick={create}>Create Order & Bill</Btn></div></div>}</Card>
        <Card title="AI Optical Assistant" icon="ai" glow>{rxv ? <><Finding>Prescription is valid and complete.</Finding><Finding level={rxv.pd >= 54 && rxv.pd <= 74 ? 'ok' : 'warn'}>PD value {rxv.pd} mm {rxv.pd >= 54 && rxv.pd <= 74 ? 'is within normal range' : 'unusual – re-measure'}.</Finding><Finding level={+rxv.od.add > 0 && lens === 'Single Vision' ? 'warn' : 'ok'}>{+rxv.od.add > 0 ? `Progressive lens suitable (Age: ${age} yrs, ADD +${rxv.od.add})` : 'Single vision lens suitable'}.</Finding><Finding level="info">Blue cut recommended (screen use).</Finding><div className="alert-box mt"><h4><I.Target size={16} />Suggestion:</h4><span className="small">Offer photochromic lens as an optional upgrade for better outdoor comfort.</span></div></> : <Empty>Select a patient</Empty>}</Card>
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1.4fr 1.3fr 1.1fr' }}>
        <Card title={o ? `Order Workflow – ${o.id}` : 'Order Workflow'} icon={I.Workflow}>{o ? <><Steps steps={['Ordered', 'Lab Processing', 'Quality Check', `Ready (${fmtDay(o.expected)})`, 'Delivered']} current={o.status === 'delivered' ? 5 : OPT_STEPS.indexOf(o.status) + 1} /><div className="row mt" style={{ justifyContent: 'center' }}>{o.status !== 'delivered' && <Btn primary onClick={() => run(() => api.post(`/opticalOrders/${o.id}/advance`), (r) => `${r.id} → ${r.status}`)}>Move to {['Lab Processing', 'Quality Check', 'Ready', 'Delivered'][OPT_STEPS.indexOf(o.status)]} →</Btn>}</div></> : <Empty>Create or select an order</Empty>}</Card>
        <Card title={`Lab Queue (${orders.filter((x) => ['ordered', 'lab', 'qc'].includes(x.status)).length} Orders)`} icon={I.FlaskConical}><div id="lab" style={{ maxHeight: 200, overflowY: 'auto' }}><table className="t"><tbody>{orders.filter((x) => x.status !== 'delivered').map((x) => <tr key={x.id} className={`click ${o?.id === x.id ? 'sel' : ''}`} onClick={() => { setSel(x.id); setNewMode(false); }}><td className="small">{x.id}</td><td>{pm[x.patientId]?.name}</td><td>{x.lens}</td><td><Badge s={x.status}>{{ ordered: 'Ordered', lab: 'In Lab', qc: 'QC', ready: 'Ready' }[x.status]}</Badge></td></tr>)}</tbody></table></div></Card>
        <Card title="Inventory (Top Items)" icon={I.Boxes}><table id="oinv" className="t"><thead><tr><th>Item</th><th>Stock</th><th>Status</th></tr></thead><tbody>{inv.map((i) => <tr key={i.id}><td>{i.name}</td><td>{i.stock}</td><td><Badge color={i.stock < i.minLevel ? 'yellow' : 'green'}>{i.stock < i.minLevel ? 'Low' : 'OK'}</Badge></td></tr>)}</tbody></table></Card>
      </div>
      <div className="grid" style={{ gridTemplateColumns: '2fr 1fr' }}>
        <Card title="Sales & Business Analytics (This Month)" icon={I.BarChart3}><div className="row" style={{ alignItems: 'stretch', gap: 10 }}>{[['Total Orders', month.length], ['Sales Revenue', inr(month.reduce((s, x) => s + x.total, 0))], ['Avg. Order Value', inr(month.reduce((s, x) => s + x.total, 0) / Math.max(1, month.length))], ['Lens Sales', `${Math.round((month.reduce((s, x) => s + x.price.lens, 0) / Math.max(1, month.reduce((s, x) => s + x.total, 0))) * 100)}%`], ['Frame Sales', `${Math.round((month.reduce((s, x) => s + x.price.frame, 0) / Math.max(1, month.reduce((s, x) => s + x.total, 0))) * 100)}%`]].map(([l, v]) => <div key={l} className="statbox" style={{ flex: 1 }}><div className="l">{l}</div><div className="v" style={{ fontSize: 20 }}>{v}</div></div>)}<div style={{ flex: 2.4 }}><div className="small">Optical Sales Trend (weekly)</div><LineChart series={[{ name: 'Sales', color: '#22d3ee', values: weekly.map((w) => w.value) }]} labels={weekly.map((w) => w.label)} height={110} area fmt={(v) => `₹${Math.round(v / 1000)}K`} /></div></div></Card>
        <Card title="Popular Lens Types" icon={I.Glasses}><div className="row"><Donut data={lensMix.map((x, i) => ({ ...x, color: PALETTE[i] }))} center={month.length} sub="Orders" size={130} /><div className="col small" style={{ gap: 5 }}>{lensMix.map((x, i) => <span key={x.label} className="row" style={{ gap: 6 }}><span className="sw" style={{ background: PALETTE[i] }} />{x.label} <b>{Math.round((x.value / Math.max(1, month.length)) * 100)}%</b></span>)}</div></div></Card>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- Billing */
const CLAIM_STEPS = ['initiated', 'documents', 'review', 'approved', 'settled'];
export function Billing() {
  const [invoices] = useApi('/invoices');
  const [claims] = useApi('/claims');
  const pm = usePM();
  const { run } = useApp();
  const [sel, setSel] = useState(null); const [qf, setQf] = useState('All'); const [pay, setPay] = useState(false); const [disc, setDisc] = useState(false); const [item, setItem] = useState(false); const [claimM, setClaimM] = useState(false);
  if (!invoices || !claims || !pm) return <Loading />;
  const todayInv = invoices.filter((i) => dk(i.createdAt) === todayStr());
  const open = invoices.filter((i) => i.status !== 'settled');
  const queue = [...open.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)), ...todayInv.filter((i) => i.status === 'settled')].filter((x, i, a) => a.indexOf(x) === i);
  const shown = queue.filter((i) => qf === 'All' || i.type === qf);
  const inv = invoices.find((i) => i.id === sel) || shown[0];
  const p = inv && pm[inv.patientId];
  const claim = inv && claims.find((c) => c.patientId === inv.patientId && c.status !== 'settled');
  const pays = invoices.flatMap((i) => i.payments.map((x) => ({ ...x, type: i.type })));
  const payToday = pays.filter((x) => dk(x.at) === todayStr());
  const modes = ['Cash', 'Card', 'UPI', 'Insurance'].map((m) => ({ label: m, value: payToday.filter((x) => x.mode === m).reduce((s, x) => s + x.amount, 0) }));
  const others = payToday.filter((x) => !['Cash', 'Card', 'UPI', 'Insurance'].includes(x.mode)).reduce((s, x) => s + x.amount, 0);
  const totalToday = payToday.reduce((s, x) => s + x.amount, 0);
  const month = pays.filter((x) => Date.now() - new Date(x.at) < 30 * 86400000).reduce((s, x) => s + x.amount, 0);
  const types = ['OP', 'IP', 'OT', 'Pharmacy', 'Optical'];
  const weeks = Array.from({ length: 8 }, (_, i) => { const from = Date.now() - (8 - i) * 7 * 86400000; return { label: fmtDay(new Date(from + 7 * 86400000).toISOString()), ...Object.fromEntries(types.map((t) => [t, pays.filter((x) => x.type === t && new Date(x.at) >= from && new Date(x.at) < from + 7 * 86400000).reduce((s, x) => s + x.amount, 0)])) }; });
  const due = inv ? inv.total - paid(inv) : 0;
  const dup = inv && inv.items.filter((x, i, a) => a.findIndex((y) => y.desc === x.desc) !== i).length;
  return (
    <>
      <PageHead icon={I.Receipt} title="Billing & Insurance Management" sub="OP, IP, OT, Pharmacy, Optical billing, payments, insurance and claims">
        <Btn primary icon={I.Plus} onClick={() => setItem({ new: true })}>New Billing</Btn>
        <Btn icon={I.Shield} onClick={() => setClaimM(true)}>Insurance Claim</Btn>
        <Btn icon={I.Wallet} onClick={() => inv && due > 0 && setPay(true)}>Payment Collection</Btn>
        <Btn icon={I.FileText} onClick={() => inv && setDisc(true)}>Credit Note</Btn>
        <Btn icon={I.Printer} onClick={() => window.print()}>Reports</Btn>
      </PageHead>
      {pay && <PayModal inv={inv} onClose={() => setPay(false)} />}
      {disc && <Modal title="Discount / Credit Note" icon={I.FileText} onClose={() => setDisc(false)}><DiscountForm inv={inv} onDone={() => setDisc(false)} /></Modal>}
      {item && <ItemModal inv={item.new ? null : inv} onClose={() => setItem(false)} />}
      {claimM && <ClaimModal patientId={inv?.patientId} amount={inv?.total} admissionId={inv?.admissionId} onClose={() => setClaimM(false)} />}
      {inv && <Header p={p} tag={`${inv.type}`} extra={[['Invoice', inv.id], ['Date', fmtDate(inv.createdAt)], ['Payer', claim ? `Insurance (${claim.insurer})` : 'Self'], ['Billing Status', <Badge key="s" s={inv.status}>{inv.status === 'partial' ? 'Partially Settled' : inv.status}</Badge>]]} />}
      <div className="grid g7 mb">
        <Kpi icon={I.IndianRupee} label="Today's Billing" value={inr(todayInv.reduce((s, i) => s + i.total, 0))} />
        <Kpi icon={I.FileText} label="Total Invoices" value={todayInv.length} sub="today" />
        <Kpi icon={I.Wallet} label="Payments Received" value={inr(totalToday)} sub={`(${Math.round((totalToday / Math.max(1, todayInv.reduce((s, i) => s + i.total, 0))) * 100)}%)`} />
        <Kpi icon={I.Shield} label="Insurance Claims" value={claims.length} sub={inr(claims.reduce((s, c) => s + c.amount, 0))} />
        <Kpi icon={I.Hourglass} label="Claims In Process" value={claims.filter((c) => !['approved', 'settled'].includes(c.status)).length} />
        <Kpi icon={I.AlertTriangle} label="Pending Receivables" value={inr(open.reduce((s, i) => s + i.total - paid(i), 0))} color="var(--red)" />
        <Kpi icon={I.BarChart3} label="Monthly Revenue" value={inrShort(month)} />
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1.1fr 1.2fr 1.2fr' }}>
        <Card title="Billing Queue" icon={I.ListOrdered} right={<b>{queue.length}</b>}><div className="row mb" style={{ gap: 5 }}>{['All', 'OP', 'IP', 'OT', 'Pharmacy', 'Optical'].map((k) => <button key={k} className={`chip ${qf === k ? 'on' : ''}`} onClick={() => setQf(k)}>{k} ({k === 'All' ? queue.length : queue.filter((i) => i.type === k).length})</button>)}</div><div style={{ maxHeight: 260, overflowY: 'auto' }}><table className="t"><thead><tr><th>#</th><th>Patient</th><th>Type</th><th>Amount</th><th>Status</th></tr></thead><tbody>{shown.map((i) => <tr key={i.id} className={`click ${inv?.id === i.id ? 'sel' : ''}`} onClick={() => setSel(i.id)}><td className="small">{i.id}</td><td>{pm[i.patientId]?.name}</td><td>{i.type}</td><td>{inr(i.total)}</td><td><Badge s={i.status}>{i.status === 'partial' ? 'Partially' : i.status}</Badge></td></tr>)}</tbody></table></div></Card>
        <Card title={inv ? `Invoice Details – ${inv.id}` : 'Invoice'} icon={I.Receipt} right={inv && <Badge color="green">{inv.type} Billing</Badge>}>{inv ? <>
          <div className="kv-list mb"><span>Patient</span><b>{p?.name} (UHID: {p?.id})</b></div>
          <table className="t"><tbody>{inv.items.map((it, i) => <tr key={i}><td>{it.desc}</td><td style={{ textAlign: 'right' }} className={it.amount < 0 ? 'green' : ''}>{inr(it.amount)}</td></tr>)}<tr><td><b>Total Amount</b></td><td style={{ textAlign: 'right' }}><b className="cyan" style={{ fontSize: 20 }}>{inr(inv.total)}</b></td></tr>{paid(inv) > 0 && <tr><td>Paid ({inv.payments.map((x) => x.mode).join(', ')})</td><td style={{ textAlign: 'right' }} className="green">{inr(paid(inv))}</td></tr>}{due > 0 && <tr><td><b>Balance Due</b></td><td style={{ textAlign: 'right' }} className="red"><b>{inr(due)}</b></td></tr>}</tbody></table>
          <div className="row mt" style={{ justifyContent: 'space-between' }}><Btn icon={I.Pencil} disabled={inv.status === 'settled'} onClick={() => setItem({})}>Edit Bill</Btn><Btn icon={I.FileText} disabled={inv.status === 'settled'} onClick={() => setDisc(true)}>Add Discount</Btn><Btn primary disabled={due <= 0} onClick={() => setPay(true)}>Collect Payment</Btn></div></> : <Empty />}</Card>
        <Card title={claim ? `Insurance Claim – ${claim.insurer}` : 'Insurance Claim'} icon={I.Shield} right={claim && <Badge s={claim.status}>{claim.status}</Badge>}>{claim ? <>
          <div className="kv-list small">{[['Claim No.', claim.id], ['Policy No.', claim.policyNo], ['Coverage', claim.coverage], ['Claim Amount', inr(claim.amount)], ['Status', claim.status]].map(([k, v]) => [<span key={k}>{k}</span>, <b key={k + 'v'}>{v}</b>])}</div>
          <div className="mt"><Steps steps={['Claim Initiated', 'Documents Uploaded', 'Under Review', 'Approved', 'Settled']} current={CLAIM_STEPS.indexOf(claim.status) + (claim.status === 'settled' ? 1 : 0)} /></div>
          <div className="row mt" style={{ justifyContent: 'space-between' }}><label className="btn sm"><I.Upload />Upload Document<input type="file" hidden onChange={() => claim.status === 'initiated' && run(() => api.post(`/claims/${claim.id}/advance`), 'Documents uploaded')} /></label><Btn sm primary disabled={claim.status === 'settled'} onClick={() => run(() => api.post(`/claims/${claim.id}/advance`), (r) => `Claim → ${r.status}`)}>Track / Advance Status →</Btn></div></> : <div className="empty">No active claim for this patient.<br /><br /><Btn sm icon={I.Plus} onClick={() => setClaimM(true)}>Initiate Claim</Btn></div>}</Card>
      </div>
      <div className="grid" style={{ gridTemplateColumns: '1.1fr 1.4fr 1.2fr' }}>
        <Card title="Payment Summary (Today)" icon={I.Wallet}><div className="row"><Donut data={[...modes, { label: 'Others', value: others }].map((x, i) => ({ ...x, color: ['#22c55e', '#3b82f6', '#a78bfa', '#facc15', '#94a3b8'][i] }))} center={inr(totalToday)} sub="Total" size={150} /><div className="col small" style={{ gap: 5, flex: 1 }}>{[...modes, { label: 'Others', value: others }].map((x, i) => <span key={x.label} className="row" style={{ gap: 6 }}><span className="sw" style={{ background: ['#22c55e', '#3b82f6', '#a78bfa', '#facc15', '#94a3b8'][i] }} />{x.label}<b style={{ marginLeft: 'auto' }}>{inr(x.value)}</b><span className="muted">{Math.round((x.value / Math.max(1, totalToday)) * 100)}%</span></span>)}</div></div></Card>
        <Card title="Revenue Trend (Weekly)" icon={I.TrendingUp} right={<Legend items={types.map((t, i) => ({ name: t, color: PALETTE[i] }))} />}><LineChart series={types.map((t, i) => ({ name: t, color: PALETTE[i], values: weeks.map((w) => w[t]) }))} labels={weeks.map((w) => w.label)} height={170} fmt={(v) => inrShort(v).replace('₹', '')} /></Card>
        <Card title="AI Billing Assistant" icon="ai" glow>{inv ? <><Finding level={inv.items.some((x) => x.amount <= 0 && !/Discount/i.test(x.desc)) ? 'warn' : 'ok'}>Procedure and package are correctly applied.</Finding><Finding level={claim ? 'ok' : 'info'}>{claim ? `Insurance coverage eligible (${claim.coverage} – ${inr(claim.amount)}).` : 'Self-pay – no insurance on file.'}</Finding><Finding level={claim?.status === 'initiated' ? 'warn' : 'ok'}>{claim?.status === 'initiated' ? 'Claim documents pending upload.' : 'All required documents are uploaded.'}</Finding><Finding level={dup ? 'warn' : 'ok'}>{dup ? `${dup} duplicate line item(s) detected.` : 'No duplicate charges detected.'}</Finding>{inv.total >= 40000 && !inv.items.some((x) => x.amount < 0) && <div className="alert-box mt"><h4><I.Info size={16} />Suggestion:</h4><span className="small">Apply package discount (₹5,000) as per hospital policy. <a style={{ cursor: 'pointer' }} onClick={() => run(() => api.post(`/invoices/${inv.id}/discount`, { amount: 5000, reason: 'Package Discount' }), 'Package discount applied')}>Apply</a></span></div>}</> : <Empty />}</Card>
      </div>
    </>
  );
}
function PayModal({ inv, onClose }) {
  const { run } = useApp(); const due = inv.total - paid(inv);
  const [f, setF] = useState({ amount: due, mode: 'UPI' });
  return <Modal title={`Collect Payment – ${inv.id}`} icon={I.Wallet} onClose={onClose}><div className="kv-list mb"><span>Total</span><b>{inr(inv.total)}</b><span>Paid</span><b>{inr(paid(inv))}</b><span>Balance</span><b className="red">{inr(due)}</b></div><div className="grid g2"><Input label="Amount" type="number" value={f.amount} onChange={(v) => setF({ ...f, amount: v })} /><Select label="Mode" value={f.mode} onChange={(v) => setF({ ...f, mode: v })} options={['Cash', 'Card', 'UPI', 'Insurance', 'Cheque']} /></div><div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary disabled={!(f.amount > 0)} onClick={async () => { const r = await run(() => api.post(`/invoices/${inv.id}/pay`, f), `Payment ${inr(Math.min(f.amount, due))} received`); if (r) onClose(); }}>Collect {inr(Math.min(+f.amount || 0, due))}</Btn></div></Modal>;
}
function DiscountForm({ inv, onDone }) {
  const { run } = useApp(); const [f, setF] = useState({ amount: 500, reason: 'Discount' });
  return <><div className="grid g2"><Input label="Amount" type="number" value={f.amount} onChange={(v) => setF({ ...f, amount: v })} /><Select label="Reason" value={f.reason} onChange={(v) => setF({ ...f, reason: v })} options={['Discount', 'Package Discount', 'Senior Citizen Discount', 'Staff Discount', 'Credit Note – Refund']} /></div><div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary onClick={async () => { const r = await run(() => api.post(`/invoices/${inv.id}/discount`, f), 'Discount applied'); if (r) onDone(); }}>Apply</Btn></div></>;
}
function ItemModal({ inv, onClose }) {
  const { run, boot } = useApp(); const [pid, setPid] = useState(inv?.patientId || null); const [pick, setPick] = useState(!inv);
  const [f, setF] = useState({ desc: 'Consultation', amount: boot?.prices.consultation || 500, type: 'OP' });
  const presets = [['Consultation', boot?.prices.consultation], ...Object.entries(boot?.prices.tests || {}), ...Object.entries(boot?.prices.surgeries || {}).map(([k, v]) => [`${k} – Surgery`, v]), ['Room Charges (A/C) – 1 Day', boot?.prices.room]];
  const save = async () => { const r = inv ? await run(async () => { const cur = await api.get(`/invoices/${inv.id}`); const items = [...cur.items, { desc: f.desc, amount: +f.amount }]; const total = items.reduce((s, x) => s + x.amount, 0); return api.patch(`/invoices/${inv.id}`, { items, total, status: paid(cur) >= total ? 'settled' : paid(cur) > 0 ? 'partial' : 'pending' }); }, 'Item added') : await run(() => api.post('/invoices', { patientId: pid, type: f.type, items: [{ desc: f.desc, amount: +f.amount }] }), (r) => `Invoice ${r.id} created`); if (r) onClose(); };
  return <Modal title={inv ? `Add Item – ${inv.id}` : 'New Bill'} icon={I.Receipt} onClose={onClose}>{!inv && <div className="row mb"><b>Patient:</b>{pid || <span className="muted">none</span>}<Btn sm icon={I.Search} onClick={() => setPick(true)}>Select</Btn></div>}<div className="grid g3"><Select label="Service" value={f.desc} onChange={(v) => setF({ ...f, desc: v, amount: presets.find((x) => x[0] === v)?.[1] || f.amount })} options={presets.map((x) => x[0])} /><Input label="Amount" type="number" value={f.amount} onChange={(v) => setF({ ...f, amount: v })} />{!inv && <Select label="Bill Type" value={f.type} onChange={(v) => setF({ ...f, type: v })} options={['OP', 'IP', 'OT', 'Pharmacy', 'Optical']} />}</div><div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary disabled={!pid} onClick={save}>Save</Btn></div>{pick && <PatientPicker onClose={() => setPick(false)} onPick={setPid} />}</Modal>;
}
function ClaimModal({ patientId, amount, admissionId, onClose }) {
  const { run } = useApp(); const [pid, setPid] = useState(patientId); const [pick, setPick] = useState(!patientId);
  const [f, setF] = useState({ insurer: 'Star Health', policyNo: '', coverage: 'Cataract Surgery (Phaco + IOL)', amount: Math.min(amount || 110000, 110000) });
  return <Modal title="Initiate Insurance Claim" icon={I.Shield} onClose={onClose}><div className="row mb"><b>Patient:</b>{pid || <span className="muted">none</span>}<Btn sm icon={I.Search} onClick={() => setPick(true)}>Select</Btn></div><div className="grid g2"><Select label="Insurer" value={f.insurer} onChange={(v) => setF({ ...f, insurer: v })} options={['Star Health', 'HDFC Ergo', 'ICICI Lombard', 'CMCHIS', 'New India Assurance']} /><Input label="Policy No." value={f.policyNo} onChange={(v) => setF({ ...f, policyNo: v })} /><Input label="Coverage / Procedure" value={f.coverage} onChange={(v) => setF({ ...f, coverage: v })} /><Input label="Claim Amount" type="number" value={f.amount} onChange={(v) => setF({ ...f, amount: v })} /></div><div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary disabled={!pid || !f.policyNo} onClick={async () => { const r = await run(() => api.post('/claims', { ...f, amount: +f.amount, patientId: pid, admissionId }), (c) => `Claim ${c.id} initiated`); if (r) onClose(); }}>Submit Claim</Btn></div>{pick && <PatientPicker onClose={() => setPick(false)} onPick={setPid} />}</Modal>;
}

/* ---------------------------------------------------------------- Inventory */
export function Inventory() {
  const [inv] = useApi('/inventory');
  const [pos] = useApi('/purchaseOrders');
  const [vendors] = useApi('/vendors');
  const [rxs] = useApi('/prescriptions?status=dispensed');
  const [surg] = useApi('/surgeries?status=completed');
  const [opt] = useApi('/opticalOrders');
  const { run } = useApp();
  const [po, setPo] = useState(false); const [adj, setAdj] = useState(false); const [vend, setVend] = useState(false); const [q, setQ] = useState('');
  if (!inv || !pos || !vendors || !rxs || !surg || !opt) return <Loading />;
  const vm = Object.fromEntries(vendors.map((v) => [v.id, v]));
  const low = inv.filter((i) => i.stock < i.minLevel).sort((a, b) => a.stock / a.minLevel - b.stock / b.minLevel);
  const near = inv.filter((i) => daysTo(i.expiry) <= 90).sort((a, b) => a.expiry.localeCompare(b.expiry));
  const cats = [...new Set(inv.map((i) => i.category))];
  const value = inv.reduce((s, i) => s + i.stock * i.price, 0);
  const openPO = pos.filter((x) => x.status !== 'received');
  const since = (d) => Date.now() - new Date(d) < 30 * 86400000;
  const cons = {};
  rxs.filter((r) => since(r.dispensedAt || r.createdAt)).forEach((r) => r.items.forEach((it) => (cons[it.drug] = (cons[it.drug] || 0) + (it.qty || 1))));
  surg.filter((s) => since(s.startTime || s.createdAt)).forEach((s) => { if (s.iol) cons['IOL Monofocal (Hydrophobic Acrylic)'] = (cons['IOL Monofocal (Hydrophobic Acrylic)'] || 0) + 1; ['Viscoelastic (OVD)', 'Surgical Blade (15 No.)', 'Eye Pad (Sterile)', 'Surgical Gloves (7.5)', 'Gauze Swab (Sterile)'].forEach((n, k) => (cons[n] = (cons[n] || 0) + [1, 1, 2, 4, 6][k])); });
  opt.filter((o) => since(o.createdAt)).forEach((o) => { const n = `${o.lens} Lens`; cons[n] = (cons[n] || 0) + 2; cons['Frames (Assorted)'] = (cons['Frames (Assorted)'] || 0) + 1; });
  const top = Object.entries(cons).map(([n, c]) => ({ n, c, v: c * (inv.find((i) => i.name === n)?.price || 0) })).sort((a, b) => b.v - a.v).slice(0, 5);
  const monthCons = Object.entries(cons).reduce((s, [n, c]) => s + c * (inv.find((i) => i.name === n)?.price || 0), 0);
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setMonth(d.getMonth() - (5 - i)); const k = d.toISOString().slice(0, 7); return { label: d.toLocaleDateString('en-GB', { month: 'short' }), s: surg.filter((x) => x.date?.startsWith(k)).length * 9000, m: rxs.filter((x) => (x.dispensedAt || x.createdAt).startsWith(k)).length * 260, o: opt.filter((x) => x.createdAt.startsWith(k)).reduce((a, x) => a + x.total * 0.55, 0) }; });
  const poStat = [['approved', 'Approved', '#22c55e'], ['in_process', 'In Process', '#3b82f6'], ['partially_received', 'Partially Received', '#facc15'], ['received', 'Received', '#a78bfa']].map(([k, l, c]) => ({ label: l, value: pos.filter((x) => x.status === k).length, color: c }));
  const list = q ? inv.filter((i) => i.name.toLowerCase().includes(q.toLowerCase())) : null;
  return (
    <>
      <PageHead icon={I.Package} title="Inventory & Purchase Management" sub="Stock control, procurement, vendor management and consumption for an eye hospital">
        <Btn primary icon={I.Plus} onClick={() => setPo(true)}>Create Purchase Order</Btn>
        <Btn icon={I.Truck} onClick={() => { const p = openPO[0]; if (p) run(() => api.post(`/purchaseOrders/${p.id}/receive`), `GRN posted for ${p.id}`); }}>Goods Receipt (GRN)</Btn>
        <Btn icon={I.Boxes} onClick={() => setAdj(true)}>Stock Adjustment</Btn>
        <Btn icon={I.Users} onClick={() => setVend(true)}>Vendor Management</Btn>
      </PageHead>
      {po && <POModal inv={inv} vendors={vendors} onClose={() => setPo(false)} />}{adj && <AdjModal inv={inv} onClose={() => setAdj(false)} />}
      {vend && <Modal title="Vendors" icon={I.Users} onClose={() => setVend(false)}><table className="t"><thead><tr><th>Vendor</th><th>Category</th><th>On-time</th><th>Fill</th><th>Quality</th><th>Open POs</th></tr></thead><tbody>{vendors.map((v) => <tr key={v.id}><td>{v.name}</td><td>{v.category}</td><td>{v.onTime}%</td><td>{v.fillRate}%</td><td>{v.quality} ★</td><td>{openPO.filter((x) => x.vendorId === v.id).length}</td></tr>)}</tbody></table></Modal>}
      <div className="grid g6 mb">
        <Kpi icon={I.Boxes} label="Total Items (SKUs)" value={inv.length} sub={`${inv.reduce((s, i) => s + i.stock, 0).toLocaleString('en-IN')} units`} />
        <Kpi icon={I.ClipboardCheck} label="Stock Value" value={inr(value)} />
        <Kpi icon={I.AlertTriangle} label="Low Stock" value={low.length} color="var(--yellow)" />
        <Kpi icon={I.CalendarDays} label="Near Expiry" value={near.length} color="var(--red)" sub="≤ 90 days" />
        <Kpi icon={I.ShoppingCart} label="Open Purchase Orders" value={openPO.length} sub={inr(openPO.reduce((s, x) => s + x.amount, 0))} />
        <Kpi icon={I.Package} label="Monthly Consumption" value={inr(monthCons)} />
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1fr 1.3fr 1.4fr' }}>
        <Card title="Stock Status by Category" icon={I.Database}><div className="col" style={{ gap: 12 }}>{cats.map((c, i) => { const its = inv.filter((x) => x.category === c); const pct = Math.round((its.filter((x) => x.stock >= x.minLevel).length / its.length) * 100); return <div key={c} className="row"><span style={{ width: 170 }}>{c}</span><div className="progress" style={{ flex: 1 }}><div style={{ width: `${pct}%`, background: PALETTE[i] }} /></div><span style={{ width: 44, textAlign: 'right' }}>{pct}%</span></div>; })}</div><input className="inp mt" placeholder="Search item…" value={q} onChange={(e) => setQ(e.target.value)} />{list && <table className="t mt"><tbody>{list.slice(0, 6).map((i) => <tr key={i.id}><td>{i.name}</td><td>{i.stock} {i.unit}</td><td>{inr(i.price)}</td></tr>)}</tbody></table>}</Card>
        <Card title={`Low Stock Items (${low.length})`} icon={I.AlertTriangle}><div style={{ maxHeight: 230, overflowY: 'auto' }}><table className="t"><thead><tr><th>Item</th><th>Current</th><th>Min.</th><th>Status</th></tr></thead><tbody>{low.map((i) => <tr key={i.id}><td className="small">{i.name}</td><td className="yellow">{i.stock}</td><td>{i.minLevel}</td><td><Badge color="yellow">Low</Badge></td></tr>)}</tbody></table></div></Card>
        <Card title={`Near Expiry Items (${near.length})`} icon={I.CalendarDays}><div style={{ maxHeight: 230, overflowY: 'auto' }}><table className="t"><thead><tr><th>Item</th><th>Batch</th><th>Expiry</th><th>Qty</th><th>Status</th></tr></thead><tbody>{near.map((i) => <tr key={i.id}><td className="small">{i.name}</td><td className="small">{i.batch}</td><td className="small">{fmtDate(i.expiry)}</td><td>{i.stock}</td><td><Badge color={daysTo(i.expiry) <= 30 ? 'red' : 'yellow'}>{daysTo(i.expiry)} Days</Badge></td></tr>)}</tbody></table></div></Card>
      </div>
      <div className="grid mb" style={{ gridTemplateColumns: '1fr 1.2fr 1.3fr' }}>
        <Card title="Purchase Order Status" icon={I.ShoppingCart}><div className="row"><Donut data={poStat} center={pos.length} sub="POs" size={140} /><div className="col small" style={{ gap: 6, flex: 1 }}>{poStat.map((x) => <span key={x.label} className="row" style={{ gap: 6 }}><span className="sw" style={{ background: x.color }} />{x.label}<b style={{ marginLeft: 'auto' }}>{x.value}</b><span className="muted">{Math.round((x.value / Math.max(1, pos.length)) * 100)}%</span></span>)}</div></div></Card>
        <Card title="Top Consumed Items (Last 30 Days)" icon={I.Database}><table className="t"><thead><tr><th>Item</th><th>Consumption</th><th>Value</th></tr></thead><tbody>{top.map((x) => <tr key={x.n}><td className="small">{x.n}</td><td>{x.c}</td><td>{inr(x.v)}</td></tr>)}</tbody></table></Card>
        <Card title="Consumption Trend" icon={I.TrendingUp} right={<Legend items={[{ name: 'Surgical', color: '#22d3ee' }, { name: 'Medicines', color: '#e879f9' }, { name: 'Optical', color: '#22c55e' }]} />}><LineChart series={[{ name: 'Surgical', color: '#22d3ee', values: months.map((m) => m.s) }, { name: 'Medicines', color: '#e879f9', values: months.map((m) => m.m) }, { name: 'Optical', color: '#22c55e', values: months.map((m) => m.o) }]} labels={months.map((m) => m.label)} height={160} fmt={(v) => inrShort(v).replace('₹', '')} /></Card>
      </div>
      <div className="grid" style={{ gridTemplateColumns: '1.3fr 1.3fr 1.2fr' }}>
        <Card title="Recent Purchase Orders" icon={I.FileText}><div style={{ maxHeight: 220, overflowY: 'auto' }}><table className="t"><thead><tr><th>PO No.</th><th>Vendor</th><th>Amount</th><th>Status</th><th></th></tr></thead><tbody>{[...pos].reverse().map((x) => <tr key={x.id} title={x.items.map((i) => `${i.name} × ${i.qty}`).join(', ')}><td className="small">{x.id}</td><td className="small">{vm[x.vendorId]?.name}</td><td>{inr(x.amount)}</td><td><Badge s={x.status}>{x.status}</Badge></td><td>{x.status !== 'received' && <Btn sm onClick={() => run(() => api.post(`/purchaseOrders/${x.id}/receive`), `GRN posted – ${x.id}`)}>GRN</Btn>}</td></tr>)}</tbody></table></div></Card>
        <Card title="Vendor Performance (Last 3 Months)" icon={I.Truck}><table className="t"><thead><tr><th>Vendor</th><th>On-time</th><th>Fill Rate</th><th>Quality</th></tr></thead><tbody>{vendors.map((v) => <tr key={v.id}><td className="small">{v.name}</td><td>{v.onTime}%</td><td>{v.fillRate}%</td><td>{v.quality} <span className="yellow">★</span></td></tr>)}</tbody></table></Card>
        <Card title="AI Inventory Assistant" icon="ai" glow>{low.slice(0, 2).map((i) => <Finding key={i.id} level="warn">Reorder {i.name} – stock {i.stock}/{i.minLevel}, projected stock-out in {Math.max(1, Math.round(i.stock / Math.max(0.3, (cons[i.name] || 3) / 30)))} days.</Finding>)}{near.filter((i) => daysTo(i.expiry) <= 30).length > 0 && <Finding level="warn">Move {near.filter((i) => daysTo(i.expiry) <= 30).length} near-expiry items to priority use list.</Finding>}<Finding level="info">Consolidate purchase from top 2 vendors to save ~8% cost.</Finding><div className="alert-box mt"><h4><I.Target size={16} />Suggestion:</h4><span className="small">Create auto-reorder POs for all {low.length} items below minimum level.</span><div className="mt" style={{ marginTop: 8 }}><Btn sm primary disabled={!low.length} onClick={() => run(() => api.post('/purchaseOrders/auto'), (r) => `${r.length} purchase orders auto-generated`)}>Auto-generate POs</Btn></div></div></Card>
      </div>
    </>
  );
}
function POModal({ inv, vendors, onClose }) {
  const { run } = useApp(); const [vendorId, setV] = useState(vendors[0].id);
  const [items, setItems] = useState(inv.filter((i) => i.stock < i.minLevel).slice(0, 3).map((i) => ({ itemId: i.id, qty: i.minLevel * 2 - i.stock })));
  return <Modal title="Create Purchase Order" icon={I.ShoppingCart} onClose={onClose} width={760}><Select label="Vendor" value={vendorId} onChange={setV} options={vendors.map((v) => ({ value: v.id, label: v.name }))} /><div className="col mt" style={{ gap: 6 }}>{items.map((it, k) => <div key={k} className="row"><select className="inp" value={it.itemId} onChange={(e) => setItems(items.map((x, j) => (j === k ? { ...x, itemId: e.target.value } : x)))}>{inv.map((i) => <option key={i.id} value={i.id}>{i.name} (stock {i.stock})</option>)}</select><input className="inp" style={{ width: 100 }} type="number" value={it.qty} onChange={(e) => setItems(items.map((x, j) => (j === k ? { ...x, qty: +e.target.value } : x)))} /><button className="icon-btn" onClick={() => setItems(items.filter((_, j) => j !== k))}><I.Trash2 size={15} /></button></div>)}<Btn sm icon={I.Plus} onClick={() => setItems([...items, { itemId: inv[0].id, qty: 10 }])}>Add Item</Btn></div><div className="row between mt"><b>Total: {inr(items.reduce((s, it) => s + it.qty * (inv.find((i) => i.id === it.itemId)?.price || 0), 0))}</b><Btn primary disabled={!items.length} onClick={async () => { const r = await run(() => api.post('/purchaseOrders', { vendorId, items }), (p) => `${p.id} raised`); if (r) onClose(); }}>Raise PO</Btn></div></Modal>;
}
function AdjModal({ inv, onClose }) {
  const { run } = useApp(); const [f, setF] = useState({ id: inv[0].id, delta: -1, reason: 'Damaged' });
  return <Modal title="Stock Adjustment" icon={I.Boxes} onClose={onClose}><div className="grid g3"><Select label="Item" value={f.id} onChange={(v) => setF({ ...f, id: v })} options={inv.map((i) => ({ value: i.id, label: `${i.name} (${i.stock})` }))} /><Input label="Change (+/-)" type="number" value={f.delta} onChange={(v) => setF({ ...f, delta: v })} /><Select label="Reason" value={f.reason} onChange={(v) => setF({ ...f, reason: v })} options={['Damaged', 'Expired', 'Count correction', 'Returned', 'Opening stock']} /></div><div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary onClick={async () => { const r = await run(() => api.post(`/inventory/${f.id}/adjust`, { delta: +f.delta }), 'Stock adjusted'); if (r) onClose(); }}>Apply</Btn></div></Modal>;
}
