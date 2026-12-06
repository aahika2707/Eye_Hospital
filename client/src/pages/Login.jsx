import { useState } from 'react';
import * as I from 'lucide-react';
import { api } from '../api';

const DEMO = [
  ['admin', 'admin123', 'Administrator', I.ShieldCheck],
  ['doctor', 'doctor123', 'Doctor', I.Stethoscope],
  ['nurse', 'nurse123', 'Nurse', I.HeartPulse],
  ['optom', 'optom123', 'Optometrist', I.Glasses],
  ['lab', 'lab123', 'Lab / Diagnostics', I.FlaskConical],
  ['cashier', 'cashier123', 'Cashier / Billing', I.Receipt],
  ['pharma', 'pharma123', 'Pharmacist', I.Pill],
  ['front', 'front123', 'Front Office', I.UserPlus],
];

export function Login({ onLogin }) {
  const [f, setF] = useState({ username: '', password: '' });
  const [show, setShow] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const theme = document.documentElement.dataset.theme;
  const submit = async (e) => {
    e?.preventDefault(); setBusy(true); setErr('');
    try { onLogin(await api.post('/auth/login', f)); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="login-wrap">
      <button className="icon-btn theme-btn login-theme" title="Toggle theme" onClick={() => { const t = theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; localStorage.setItem('theme', t); setF({ ...f }); }}>{theme === 'dark' ? <I.Sun /> : <I.Moon />}</button>
      <div className="login-grid">
        <div className="login-hero">
          <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.4" className="login-logo"><path d="M3 24s8-13 21-13 21 13 21 13-8 13-21 13S3 24 3 24z" /><circle cx="24" cy="24" r="7" /><circle cx="24" cy="24" r="2.5" fill="currentColor" /></svg>
          <h1>JESA EyeCare <span>AI OS</span></h1>
          <p>AI Operating System for Eye Hospitals – OP to OT, pharmacy, billing and 16 AI agents in one place.</p>
          <div className="login-feats">{[[I.Bot, '16 AI agents'], [I.Activity, 'Real-time updates'], [I.ShieldCheck, 'Role-based access'], [I.Eye, 'Eye-care workflows']].map(([Ic, t]) => <span key={t}><Ic size={16} />{t}</span>)}</div>
        </div>
        <form className="card login-card" onSubmit={submit}>
          <h2>Sign in</h2>
          <p className="small muted" style={{ marginTop: -6 }}>Use your staff account to continue</p>
          <label className="field">Username<div className="login-inp"><I.User size={17} /><input autoFocus autoComplete="username" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} placeholder="e.g. doctor" /></div></label>
          <label className="field">Password<div className="login-inp"><I.Lock size={17} /><input type={show ? 'text' : 'password'} autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} placeholder="••••••••" /><button type="button" className="icon-btn" onClick={() => setShow(!show)} title={show ? 'Hide' : 'Show'}>{show ? <I.EyeOff size={17} /> : <I.Eye size={17} />}</button></div></label>
          {err && <div className="alert-box red small"><I.AlertTriangle size={15} /> {err}</div>}
          <button className="btn primary login-btn" disabled={busy || !f.username || !f.password}>{busy ? 'Signing in…' : 'Sign in'} <I.ArrowRight size={17} /></button>
          <div className="login-demo">
            <div className="small muted">Demo accounts – click to fill</div>
            <div className="login-demo-grid">{DEMO.map(([u, p, l, Ic]) => <button type="button" key={u} className={`chip ${f.username === u ? 'on' : ''}`} onClick={() => setF({ username: u, password: p })}><Ic size={14} /> {l}</button>)}</div>
          </div>
        </form>
      </div>
    </div>
  );
}
