import { useState, useEffect } from 'react';
import { Check, CheckCircle2, AlertTriangle, Info, XCircle, X, Search, Phone, CalendarDays } from 'lucide-react';
import { api, useApp, ageOf, pct } from '../api';

export function PageHead({ icon: Icon, title, sub, active = false, children }) {
  return (
    <div className="page-head">
      {Icon && <Icon className="ph-icon" strokeWidth={1.6} />}
      <div>
        <h2>{title}{active && <span className="active-pill">Active</span>}</h2>
        {sub && <p>{sub}</p>}
      </div>
      <div className="actions">{children}</div>
    </div>
  );
}

export function Card({ title, icon: Icon, right, children, className = '', style, glow }) {
  return (
    <div className={`card ${glow ? 'glow' : ''} ${className}`} style={style}>
      {title && <div className="card-title">{Icon && (Icon === 'ai' ? <span className="ai-head">AI</span> : <Icon />)}<span>{title}</span>{right && <span className="right">{right}</span>}</div>}
      {children}
    </div>
  );
}

export function Kpi({ icon: Icon, label, value, sub, delta, invert, color }) {
  const up = delta > 0;
  const good = invert ? !up : up;
  return (
    <div className="card kpi">
      {Icon && <Icon className="kicon" strokeWidth={1.5} style={color ? { color } : undefined} />}
      <div style={{ minWidth: 0 }}>
        <div className="kl">{label}</div>
        <div className="kv" style={color ? { color } : undefined}>{value}{delta != null && isFinite(delta) && delta !== 0 && <span className={`delta ${good ? 'up' : 'down'}`}>{up ? '↑' : '↓'} {Math.abs(delta)}%</span>}</div>
        {sub && <div className="ks">{sub}</div>}
      </div>
    </div>
  );
}
export const deltaOf = pct;

const STATUS_COLORS = {
  completed: 'green', settled: 'green', dispensed: 'green', delivered: 'green', received: 'green', approved: 'green', available: 'green', confirmed: 'green', stable: 'green', ready: 'green', ok: 'green', discharged: 'gray', Available: 'green',
  in_progress: 'blue', in_process: 'blue', screening: 'blue', lab: 'yellow', review: 'blue', checked_in: 'purple', consultation: 'purple', 'In Visit': 'purple', Consulting: 'purple', admitted: 'cyan', occupied: 'green',
  pending: 'yellow', ordered: 'gray', waiting: 'yellow', partial: 'yellow', partially_received: 'yellow', scheduled: 'blue', booked: 'yellow', qc: 'purple', documents: 'orange', initiated: 'gray', planned: 'gray', cleaning: 'yellow',
  refraction: 'cyan', diagnostics: 'cyan', pharmacy: 'orange', billing: 'yellow', registration: 'gray',
  cancelled: 'red', no_show: 'red', overdue: 'red', high: 'red', urgent: 'red', Due: 'yellow', Low: 'yellow', Off: 'red',
};
export function Badge({ children, color, s }) {
  const c = color || STATUS_COLORS[s ?? children] || 'gray';
  const label = typeof children === 'string' ? children.replace(/_/g, ' ').replace(/^\w/, (m) => m.toUpperCase()) : children;
  return <span className={`badge b-${c}`}>{label}</span>;
}

export function Btn({ icon: Icon, children, primary, danger, sm, ghost, onClick, disabled, type = 'button', title, style }) {
  const [busy, setBusy] = useState(false);
  const click = async (e) => {
    if (!onClick) return;
    const r = onClick(e);
    if (r && r.then) { setBusy(true); try { await r; } finally { setBusy(false); } }
  };
  return (
    <button type={type} title={title} style={style} className={`btn ${primary ? 'primary' : ''} ${danger ? 'danger' : ''} ${sm ? 'sm' : ''} ${ghost ? 'ghost' : ''}`} onClick={click} disabled={disabled || busy}>
      {Icon && <Icon />}{children}
    </button>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return <div className="tabs">{tabs.map((t) => { const k = t.key ?? t; return <button key={k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{t.label ?? t}</button>; })}</div>;
}
export function Seg({ options, value, onChange }) {
  return <div className="seg">{options.map((o) => { const k = o.key ?? o; return <button key={k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{o.label ?? o}</button>; })}</div>;
}

export function Field({ label, req, children, style }) {
  return <label className="field" style={style}><span>{label}{req && <span className="req"> *</span>}</span>{children}</label>;
}
export function Input({ label, req, value, onChange, type = 'text', style, ...rest }) {
  return <Field label={label} req={req} style={style}><input type={type} value={value ?? ''} onChange={(e) => onChange(type === 'number' ? (e.target.value === '' ? '' : +e.target.value) : e.target.value)} {...rest} /></Field>;
}
export function Select({ label, req, value, onChange, options, style }) {
  return <Field label={label} req={req} style={style}><select value={value ?? ''} onChange={(e) => onChange(e.target.value)}>{options.map((o) => { const v = o.value ?? o; return <option key={v} value={v}>{o.label ?? o}</option>; })}</select></Field>;
}

export function CheckItem({ on, onClick, children, square, right }) {
  return <div className={`check ${on ? 'on' : ''} ${square ? 'sq' : ''}`} onClick={onClick}><span className="box">{on && <Check strokeWidth={3} />}</span><span style={{ flex: 1 }}>{children}</span>{right}</div>;
}

export function Finding({ level = 'ok', children }) {
  const map = { ok: [CheckCircle2, 'var(--green)'], info: [Info, 'var(--blue)'], warn: [AlertTriangle, 'var(--yellow)'], high: [XCircle, 'var(--red)'] };
  const [I, c] = map[level] || map.ok;
  return <div className="finding"><I style={{ color: c }} /><span>{children}</span></div>;
}

const AV_COLORS = ['#22d3ee', '#a78bfa', '#f472b6', '#34d399', '#fbbf24', '#60a5fa', '#fb923c'];
export function Avatar({ name = '?', size = 44, src }) {
  if (src) return <img src={src} alt={name} className="avatar" style={{ width: size, height: size, objectFit: 'cover' }} />;
  const n = name.replace(/^(Mr|Mrs|Ms|Dr|Sr)\.\s*/, '');
  const ini = n.split(' ').map((w) => w[0]).slice(0, 2).join('');
  const c = AV_COLORS[[...n].reduce((s, ch) => s + ch.charCodeAt(0), 0) % AV_COLORS.length];
  return <div className="avatar" style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(135deg, ${c}, ${c}99)` }}>{ini}</div>;
}

export function Modal({ title, icon: Icon, onClose, children, width }) {
  useEffect(() => { const h = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={width ? { width } : undefined}>
        <h3>{Icon && <Icon style={{ color: 'var(--cyan)' }} />}{title}<button className="icon-btn" style={{ marginLeft: 'auto' }} onClick={onClose}><X /></button></h3>
        {children}
      </div>
    </div>
  );
}

export function Steps({ steps, current }) {
  return <div className="steps">{steps.map((s, i) => <div key={s} className={`step ${i < current ? 'done' : i === current ? 'cur' : ''}`}><div className="dot">{i < current ? <Check strokeWidth={3} /> : i === current ? '●' : ''}</div>{s}</div>)}</div>;
}

export function Empty({ children = 'No data yet' }) { return <div className="empty">{children}</div>; }
export function Loading() { return <div className="empty pulse">Loading…</div>; }
export function Progress({ value, color = 'var(--cyan)' }) { return <div className="progress"><div style={{ width: `${Math.min(100, Math.max(0, value))}%`, background: color }} /></div>; }

/** Patient selector + header strip used on every clinical page. */
export function PatientBar({ patient, tags = [], extra, onChange, candidates }) {
  const [open, setOpen] = useState(false);
  if (!patient) return <Card className="mb"><div className="row between"><span className="muted">No patient selected.</span><Btn icon={Search} onClick={() => setOpen(true)}>Select Patient</Btn></div>{open && <PatientPicker onClose={() => setOpen(false)} onPick={onChange} candidates={candidates} />}</Card>;
  return (
    <Card className="mb">
      <div className="row wrap" style={{ gap: 22 }}>
        <div className="pt-head">
          <Avatar name={patient.name} src={patient.photo} size={64} />
          <div>
            <div className="row"><h3>{patient.name}</h3>{tags.map((t) => <Badge key={t.label || t} color={t.color || 'green'}>{t.label || t}</Badge>)}</div>
            <div className="row small muted" style={{ gap: 14, marginTop: 4 }}><span className="badge b-gray">UHID {patient.id}</span><span>{ageOf(patient.dob)} Y / {patient.gender?.[0]}</span><span className="row" style={{ gap: 4 }}><Phone size={13} />{patient.phone}</span></div>
            <div className="row small" style={{ gap: 6, marginTop: 6 }}>{(patient.conditions || []).map((c) => <Badge key={c} color="purple">{c}</Badge>)}{patient.allergies && patient.allergies !== 'Nil' && <Badge color="red">Allergy: {patient.allergies}</Badge>}</div>
          </div>
        </div>
        {extra && <div className="row wrap" style={{ gap: 26, flex: 1 }}>{extra.map(([k, v]) => <div key={k}><div className="small muted">{k}</div><div style={{ fontWeight: 600 }}>{v}</div></div>)}</div>}
        {onChange && <Btn sm icon={Search} onClick={() => setOpen(true)} style={{ marginLeft: 'auto' }}>Change Patient</Btn>}
      </div>
      {open && <PatientPicker onClose={() => setOpen(false)} onPick={onChange} candidates={candidates} />}
    </Card>
  );
}

export function PatientPicker({ onClose, onPick, candidates }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState([]);
  useEffect(() => { if (!q) { setRes([]); return; } const t = setTimeout(() => api.get('/patients/search?q=' + encodeURIComponent(q)).then(setRes), 150); return () => clearTimeout(t); }, [q]);
  const list = q ? res : candidates || [];
  return (
    <Modal title="Select Patient" icon={Search} onClose={onClose}>
      <input className="inp" autoFocus placeholder="Search by name, UHID or phone…" value={q} onChange={(e) => setQ(e.target.value)} />
      {!q && candidates?.length > 0 && <div className="small muted mt">Patients relevant to this module</div>}
      <table className="t mt"><tbody>
        {list.map((p) => <tr key={p.id + (p.sub || '')} className="click" onClick={() => { onPick(p.id); onClose(); }}><td><div className="row"><Avatar name={p.name} size={30} />{p.name}</div></td><td className="muted">{p.id}</td><td>{p.sub || p.phone}</td></tr>)}
      </tbody></table>
      {q && !res.length && <Empty>No matching patients</Empty>}
    </Modal>
  );
}

/** Uses the globally selected patient, falling back to the first candidate. */
export function usePatientSelection(candidates) {
  const { patientId, setPatientId } = useApp();
  const ids = (candidates || []).map((c) => c.id);
  const id = patientId && (!candidates || ids.includes(patientId) || patientId) ? patientId : ids[0];
  useEffect(() => { if (!patientId && ids[0]) setPatientId(ids[0]); }, [patientId, ids[0]]); // eslint-disable-line
  return [id, setPatientId];
}

export function DateBadge({ date }) { return <span className="row small" style={{ gap: 5 }}><CalendarDays size={14} />{date}</span>; }
