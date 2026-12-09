import { useState, useEffect, useCallback, useRef } from 'react';
import { NavLink, Routes, Route, useNavigate, Navigate, useLocation } from 'react-router-dom';
import * as I from 'lucide-react';
import { api, useApi, useApp, AppCtx, useNow, useLive, getToken, logout } from './api';
import { Login } from './pages/Login';
import { Avatar } from './components/ui';
import * as Cmd from './pages/Command';
import * as Pt from './pages/Patients';
import * as Cl from './pages/Clinical';
import * as Sp from './pages/Specialty';
import * as Sg from './pages/Surgery';
import * as Op from './pages/Ops';
import * as Ag from './pages/Agents';
import * as Ad from './pages/Admin';
import * as Tk from './pages/Tokens';
import * as Vt from './pages/VisionTests';

export const NAV = [
  { items: [['/', 'Command Center', I.Home, Cmd.CommandCenter], ['/analytics', 'Analytics', I.BarChart3, Cmd.Analytics]] },
  { title: 'Patient Management', items: [['/frontdesk', 'Token Counter', I.Ticket, Tk.FrontDesk], ['/calls', 'Call Queue', I.Megaphone, Tk.CallQueue], ['/registration', 'Patient Registration', I.UserPlus, Pt.Registration], ['/patient360', 'Patient 360', I.User, Pt.Patient360], ['/appointments', 'Appointments', I.CalendarDays, Pt.Appointments], ['/queue', 'OP Queue', I.ListOrdered, Pt.OPQueue], ['/journey', 'Patient Journey', I.Route, Pt.Journey]] },
  { title: 'Eye Care', items: [['/vision-tests', 'Digital Eye Tests', I.MonitorSmartphone, Vt.VisionTests], ['/screening', 'Vision Screening', I.Eye, Cl.Screening], ['/refraction', 'Refraction', I.Glasses, Cl.Refraction], ['/consultation', 'Consultation', I.Stethoscope, Cl.Consultation], ['/diagnostics', 'Diagnostics', I.FileImage, Cl.Diagnostics], ['/retina', 'Retina Intelligence', I.ScanEye, Sp.Retina, true], ['/glaucoma', 'Glaucoma Monitoring', I.Eye, Sp.Glaucoma, true], ['/surgery', 'Surgery Management', I.Scissors, Sg.SurgeryMgmt]] },
  { title: 'Surgery & IP', items: [['/ot', 'OT Management', I.Syringe, Sg.OT], ['/ip', 'IP Management', I.BedDouble, Sg.IP], ['/nursing', 'Nursing', I.HeartPulse, Sg.Nursing]] },
  { title: 'Operations', items: [['/pharmacy', 'Pharmacy', I.Pill, Op.Pharmacy], ['/optical', 'Optical Management', I.Glasses, Op.Optical], ['/billing', 'Billing & Insurance', I.Receipt, Op.Billing], ['/inventory', 'Inventory & Purchase', I.Package, Op.Inventory]] },
  { title: 'Intelligence', items: [['/ai', 'AI Command Center', I.BrainCircuit, Cmd.AICommandCenter], ['/agents/manage', 'AI Agents', I.Bot, Ag.AgentsManagement], ['/voice', 'Voice & Communication', I.MessageSquare, Ad.Voice], ['/knowledge', 'Clinical Knowledge', I.BookOpen, Ad.Knowledge]] },
  { title: 'AI Agents', items: [
    ['/agents', 'AI Agents Hub', I.Bot, Ag.AgentsHub],
    ['/agents/screening', 'Screening Agent', I.Eye, Ag.ScreeningAgent], ['/agents/consultation', 'Consultation Agent', I.Stethoscope, Ag.ConsultationAgent],
    ['/agents/retina', 'Retina Agent', I.ScanEye, Ag.RetinaAgent], ['/agents/glaucoma', 'Glaucoma Agent', I.Eye, Ag.GlaucomaAgent],
    ['/agents/cataract', 'Cataract Agent', I.CircleDot, Ag.CataractAgent], ['/agents/diagnostics', 'Diagnostics Agent', I.FileImage, Ag.DiagnosticsAgent],
    ['/agents/pharmacy', 'Pharmacy Agent', I.Pill, Ag.PharmacyAgent], ['/agents/nursing', 'Nursing Agent', I.ClipboardCheck, Ag.NursingAgent],
    ['/agents/discharge', 'Discharge Agent', I.DoorOpen, Ag.DischargeAgent]] },
  { title: 'Administration', items: [['/staff', 'Staff Management', I.Users, Ad.Staff], ['/reports', 'Reports', I.FileText, Ad.Reports], ['/devices', 'Device Integration', I.Cpu, Ad.Devices], ['/settings', 'Settings', I.Settings, Ad.SettingsPage], ['/audit', 'Audit Center', I.ShieldCheck, Ad.Audit]] },
];

// Pages each role can open (admin can open everything). Server enforces the same rules on every change.
const COMMON = ['/', '/patient360', '/queue', '/calls', '/knowledge', '/settings'];
export const ROLE_PAGES = {
  doctor: [...COMMON, '/vision-tests', '/analytics', '/agents', '/agents/screening', '/agents/consultation', '/agents/retina', '/agents/glaucoma', '/agents/cataract', '/agents/diagnostics', '/appointments', '/journey', '/screening', '/refraction', '/consultation', '/diagnostics', '/retina', '/glaucoma', '/surgery', '/ot', '/ip', '/nursing', '/ai', '/voice', '/reports'],
  nurse: [...COMMON, '/frontdesk', '/vision-tests', '/agents', '/agents/screening', '/agents/nursing', '/agents/discharge', '/registration', '/appointments', '/journey', '/screening', '/surgery', '/ot', '/ip', '/nursing', '/voice'],
  optometrist: [...COMMON, '/vision-tests', '/agents/screening', '/journey', '/screening', '/refraction', '/optical'],
  lab: [...COMMON, '/agents/diagnostics', '/diagnostics', '/retina', '/glaucoma', '/devices'],
  cashier: [...COMMON, '/billing', '/optical', '/agents/discharge', '/reports'],
  pharmacist: [...COMMON, '/agents/pharmacy', '/pharmacy', '/inventory'],
  frontdesk: [...COMMON, '/frontdesk', '/registration', '/appointments', '/journey', '/voice'],
};
export const canOpen = (user, path) => !!user && (user.role === 'admin' || (ROLE_PAGES[user.role] || []).includes(path));

function EyeLogo(props) {
  return <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.4" {...props}><path d="M3 24s8-13 21-13 21 13 21 13-8 13-21 13S3 24 3 24z" /><circle cx="24" cy="24" r="7" /><circle cx="24" cy="24" r="2.5" fill="currentColor" /></svg>;
}

function Sidebar({ open: drawer, onClose }) {
  const { user } = useApp();
  const [open, setOpen] = useState(() => JSON.parse(localStorage.getItem('navOpen') || '{"AI Agents":true}'));
  const toggle = (t) => { const n = { ...open, [t]: !open[t] }; setOpen(n); localStorage.setItem('navOpen', JSON.stringify(n)); };
  return (
    <aside className={`sidebar ${drawer ? 'open' : ''}`}>
      <button className="icon-btn drawer-close" onClick={onClose} aria-label="Close menu"><I.X size={18} /></button>
      <div className="brand"><EyeLogo className="brand-logo" /><div><h1>JESA EyeCare <span>AI OS</span></h1><small>AI Operating System for Eye Hospitals</small></div></div>
      <nav className="nav">
        {NAV.map((s) => ({ ...s, items: s.items.filter(([to]) => canOpen(user, to)) })).filter((s) => s.items.length).map((sec, si) => (
          <div key={si}>
            {sec.title && <div className="nav-section" style={{ cursor: 'pointer', display: 'flex' }} onClick={() => toggle(sec.title)}>{sec.title}<I.ChevronDown size={14} style={{ marginLeft: 'auto', transform: open[sec.title] === false ? 'rotate(-90deg)' : 'none' }} /></div>}
            {open[sec.title] !== false && sec.items.map(([to, label, Icon, , ai]) => <NavLink key={to} to={to} end onClick={onClose}><Icon />{label}{ai && <span className="ai-tag">AI</span>}</NavLink>)}
          </div>
        ))}
      </nav>
      <div className="brand" style={{ marginTop: 26, opacity: 0.9 }}><EyeLogo className="brand-logo" /><h1 style={{ fontSize: 22 }}>JESA <span>EyeCare</span></h1></div>
    </aside>
  );
}

function SearchBox() {
  const [q, setQ] = useState(''); const [res, setRes] = useState([]); const [show, setShow] = useState(false);
  const ref = useRef(); const nav = useNavigate(); const { setPatientId } = useApp();
  useEffect(() => { const h = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); ref.current?.focus(); } }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, []);
  useEffect(() => { if (!q) return setRes([]); const t = setTimeout(() => api.get('/patients/search?q=' + encodeURIComponent(q)).then(setRes), 150); return () => clearTimeout(t); }, [q]);
  const pick = (p) => { setPatientId(p.id); setQ(''); setShow(false); nav('/patient360'); };
  return (
    <div className="top-pill search">
      <I.Search size={17} />
      <input ref={ref} placeholder="Search patient (Name / UHID / Phone)..." value={q} onChange={(e) => { setQ(e.target.value); setShow(true); }} onFocus={() => setShow(true)} onBlur={() => setTimeout(() => setShow(false), 200)} onKeyDown={(e) => e.key === 'Enter' && res[0] && pick(res[0])} />
      <span className="kbd">Ctrl + K</span>
      {show && res.length > 0 && <div className="search-results">{res.map((p) => <div key={p.id} onMouseDown={() => pick(p)}><span>{p.name}</span><span className="muted small">{p.id} · {p.phone}</span></div>)}</div>}
    </div>
  );
}

function TopBar({ onMenu }) {
  const now = useNow(1000); const live = useLive();
  const { boot } = useApp();
  const [dash] = useApi('/dashboard', { interval: 60000 });
  const [notif, setNotif] = useState(false);
  const nav = useNavigate();
  const d = new Date(now);
  const alerts = [...(dash?.alerts || []), ...(dash?.insights || []).map((i) => ({ level: i.level, text: i.title }))];
  return (
    <header className="topbar">
      <button className="icon-btn menu-btn" onClick={onMenu} aria-label="Open menu"><I.Menu /></button>
      <div className="top-pill hide-m"><I.Building2 size={17} />{boot?.settings.hospital || 'Jesa Eye Hospital'}</div>
      <div className="top-pill hide-m"><I.CalendarDays size={17} />{d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}<b style={{ marginLeft: 10 }}>{d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</b></div>
      <SearchBox />
      <div className="top-icons">
        <span title={live ? 'Live – realtime updates connected' : 'Reconnecting…'} className="row small muted live-ind" style={{ gap: 6 }}><span className={`live-dot ${live ? '' : 'off'}`} />{live ? 'Live' : 'Offline'}</span>
        <ThemeToggle />
        <button className="icon-btn" onClick={() => setNotif(!notif)} title="Notifications"><I.Bell />{alerts.length > 0 && <span className="dot" />}</button>
        <button className="icon-btn hide-m" onClick={() => nav('/voice')} title="WhatsApp"><I.MessageCircle style={{ color: '#22c55e' }} /></button>
        <button className="icon-btn hide-m" onClick={() => nav('/voice')} title="Calls"><I.Phone /></button>
        <UserMenu />
      </div>
      {notif && (
        <div className="notif-panel">
          <div className="row between mb"><b>Notifications ({alerts.length})</b><button className="icon-btn" onClick={() => setNotif(false)}><I.X size={16} /></button></div>
          {alerts.length === 0 && <div className="empty">All clear</div>}
          {alerts.map((a, i) => <div key={i} className="finding" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 8 }}><I.AlertTriangle style={{ color: a.level === 'high' ? 'var(--red)' : a.level === 'warn' ? 'var(--yellow)' : 'var(--cyan)' }} /><span>{a.text}</span></div>)}
        </div>
      )}
    </header>
  );
}

function UserMenu() {
  const { user } = useApp(); const nav = useNavigate(); const [open, setOpen] = useState(false);
  const ref = useRef();
  useEffect(() => { const h = (e) => !ref.current?.contains(e.target) && setOpen(false); document.addEventListener('pointerdown', h); return () => document.removeEventListener('pointerdown', h); }, []);
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <div className="user" style={{ cursor: 'pointer' }} onClick={() => setOpen(!open)}><Avatar name={user.name} size={38} /><div><b>{user.name}</b><small>{user.roleLabel}</small></div><I.ChevronDown size={16} /></div>
      {open && <div className="user-menu">
        <div className="small muted" style={{ padding: '4px 10px 8px' }}>Signed in as <b>{user.username}</b></div>
        <button onClick={() => { setOpen(false); nav('/settings'); }}><I.KeyRound size={16} />My Account & Password</button>
        <button className="danger" onClick={logout}><I.LogOut size={16} />Logout</button>
      </div>}
    </div>
  );
}

export default function App() {
  if (window.location.pathname === '/chart') return <Vt.PatientChart />; // patient vision chart: no login, letters only
  if (window.location.pathname === '/display') return <Tk.TokenDisplay />; // TV screen: no login, tokens & rooms only
  const [user, setUser] = useState(() => (getToken() ? JSON.parse(localStorage.getItem('user') || 'null') : null));
  if (!user) return <Login onLogin={(r) => { localStorage.setItem('token', r.token); localStorage.setItem('user', JSON.stringify(r.user)); setUser(r.user); }} />;
  return <Shell user={user} setUser={setUser} />;
}

function Shell({ user, setUser }) {
  const [boot] = useApi('/bootstrap');
  const [me] = useApi('/auth/me');
  useEffect(() => { if (me) { setUser(me); localStorage.setItem('user', JSON.stringify(me)); } }, [me?.name, me?.role]); // eslint-disable-line
  const [patientId, setPid] = useState(() => localStorage.getItem('patientId') || null);
  const [toasts, setToasts] = useState([]);
  const setPatientId = useCallback((id) => { setPid(id); if (id) localStorage.setItem('patientId', id); }, []);
  const toast = useCallback((text, type = 'success') => { const id = Math.random(); setToasts((t) => [...t, { id, text, type }]); setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200); }, []);
  /** Wraps an async action: shows a success toast or the server's error message. */
  const run = useCallback(async (fn, ok) => { try { const r = await fn(); if (ok) toast(typeof ok === 'function' ? ok(r) : ok); return r; } catch (e) { toast(e.message, 'error'); return null; } }, [toast]);
  const routes = NAV.flatMap((s) => s.items);
  const [drawer, setDrawer] = useState(false);
  const loc = useLocation();
  useEffect(() => { setDrawer(false); }, [loc.pathname]);
  return (
    <AppCtx.Provider value={{ boot, user, patientId, setPatientId, toast, run }}>
      <div className="app">
        <Sidebar open={drawer} onClose={() => setDrawer(false)} />
        {drawer && <div className="drawer-backdrop" onClick={() => setDrawer(false)} />}
        <div className="main">
          <TopBar onMenu={() => setDrawer(true)} />
          <main className="content">
            <Routes>
              {routes.filter(([to]) => canOpen(user, to)).map(([to, , , C]) => <Route key={to} path={to} element={<C />} />)}
              <Route path="*" element={<Navigate to="/" />} />
            </Routes>
          </main>
        </div>
      </div>
      <div className="toasts">{toasts.map((t) => <div key={t.id} className={`toast ${t.type}`}>{t.text}</div>)}</div>
    </AppCtx.Provider>
  );
}

function ThemeToggle() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'dark');
  const flip = () => { const t = theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; localStorage.setItem('theme', t); setTheme(t); };
  return <button className="icon-btn theme-btn" onClick={flip} title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>{theme === 'dark' ? <I.Sun /> : <I.Moon />}</button>;
}
