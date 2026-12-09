import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as I from 'lucide-react';
import { api, useApi, useApp, useNow, minsSince, inr, ageOf, fmtTime } from '../api';
import { PageHead, Card, Badge, Btn, Empty, Loading, Avatar, Input, Select, Seg, Finding } from '../components/ui';
import { loadAnnounce, saveAnnounce, voicesFor, isFemale, onVoices, callOut } from '../voice';

/** Announcement language + female voice picker (saved on this computer). */
function VoiceSettings({ value, onChange }) {
  const [, tick] = useState(0);
  useEffect(() => onVoices(() => tick((x) => x + 1)), []);
  const en = voicesFor('en'); const ta = voicesFor('ta');
  const set = (k, v) => { const n = { ...value, [k]: v }; saveAnnounce(n); onChange(n); };
  return <div className="col" style={{ gap: 8 }} data-testid="voice-settings">
    <Seg options={[{ key: 'en', label: 'English' }, { key: 'ta', label: 'தமிழ்' }, { key: 'both', label: 'Both' }]} value={value.lang} onChange={(v) => set('lang', v)} />
    {value.lang !== 'ta' && <label className="field"><span>English voice</span><select className="inp" value={value.voiceEn || en[0]?.name || ''} onChange={(e) => set('voiceEn', e.target.value)}>{en.map((v) => <option key={v.name} value={v.name}>{isFemale(v) ? '♀ ' : ''}{v.name}</option>)}</select></label>}
    {value.lang !== 'en' && (ta.length ? <label className="field"><span>Tamil voice</span><select className="inp" value={value.voiceTa || ta[0]?.name || ''} onChange={(e) => set('voiceTa', e.target.value)}>{ta.map((v) => <option key={v.name} value={v.name}>{isFemale(v) ? '♀ ' : ''}{v.name}</option>)}</select></label> : <div className="small orange">No Tamil voice on this computer. Use Edge browser, or Windows Settings → Time & language → Speech → add Tamil.</div>)}
    {value.lang !== 'ta' && en.length > 0 && !en.some(isFemale) && <div className="small muted">No female English voice found here – the pitch is raised. Edge has natural female voices (e.g. Neerja).</div>}
    <Btn sm icon={I.Volume2} onClick={() => callOut('A-095', 'Consultation - 03', value)}>Test voice</Btn>
  </div>;
}

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const PAY = ['Cash', 'UPI', 'Card', 'Insurance', 'Later'];
const TYPES = ['New', 'Follow-up', 'Review', 'Post-op'];

/** Prints an 80 mm token slip from a hidden frame (no pop-up window). */
export function printSlip(r, hospital) {
  const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'; document.body.appendChild(f);
  const d = f.contentDocument; const at = new Date(r.visit.createdAt);
  d.open(); d.write(`<!doctype html><html><head><meta charset="utf-8"><title>Token ${esc(r.visit.token)}</title><style>@page{size:80mm auto;margin:4mm}body{font-family:Arial,sans-serif;text-align:center;color:#000;margin:0;padding:8px}.h{font-size:15px;font-weight:700}.s{font-size:11px}.l{font-size:11px;letter-spacing:.14em;text-transform:uppercase;margin-top:12px}.n{font-size:64px;font-weight:800;line-height:1.05;margin:4px 0;border-top:1px dashed #000;border-bottom:1px dashed #000;padding:6px 0}.p{font-size:14px;font-weight:700;margin-top:6px}.m{font-size:12px;margin-top:3px}.f{font-size:10px;margin-top:12px;border-top:1px dashed #000;padding-top:6px}</style></head><body>
  <div class="h">${esc(hospital || 'Eye Hospital')}</div><div class="s">JESA EyeCare – Outpatient Token</div>
  <div class="l">Your token</div><div class="n">${esc(r.visit.token)}</div><div class="p">${esc(r.patient.name)}</div><div class="m">UHID: ${esc(r.patient.id)}</div>
  <div class="m">${esc(r.doctor.name)} · ${esc(r.doctor.room)}</div><div class="m">${esc(r.visit.type)} visit${r.visit.priority === 'VIP' ? ' · PRIORITY' : ''}</div>
  ${r.fee != null ? `<div class="m">Consultation fee: Rs. ${esc(r.fee)} (${r.paid ? 'PAID' : 'TO PAY AT BILLING'})</div>` : ''}
  ${r.ahead != null ? `<div class="m">${r.ahead === 0 ? 'You are next for the doctor' : `${r.ahead} ${r.ahead === 1 ? 'person' : 'people'} ahead of you for this doctor`}</div>` : ''}
  <div class="m">First stop: Vision Screening</div>
  <div class="m">Issued ${at.toLocaleDateString('en-GB')} ${at.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</div>
  <div class="f">Please watch the screen. When your number is shown, go to the room it names.</div></body></html>`);
  d.close(); const w = f.contentWindow; const rm = () => f.remove(); w.addEventListener('afterprint', () => setTimeout(rm, 100)); setTimeout(() => w.print(), 60); setTimeout(rm, 60000);
}

/* ------------------------------------------------------------------ Token Counter (front desk) */
const NEWP = { name: '', phone: '+91 ', gender: 'Male', age: '' };
export function FrontDesk() {
  const { boot, run, setPatientId } = useApp(); const nav = useNavigate();
  const [docs, reloadDocs] = useApi('/frontdesk/doctors', { interval: 30000 });
  const [visits] = useApi('/visits?date=today', { interval: 30000 });
  const [q, setQ] = useState(''); const [res, setRes] = useState([]); const [sel, setSel] = useState(null); const [mode, setMode] = useState('find');
  const [np, setNp] = useState(NEWP);
  const [f, setF] = useState({ doctorId: '', type: 'New', payMode: 'Cash', priority: false, fee: '' });
  const [issued, setIssued] = useState(null);
  useEffect(() => { if (!q) return setRes([]); const t = setTimeout(() => api.get('/patients/search?q=' + encodeURIComponent(q)).then(setRes).catch(() => {}), 160); return () => clearTimeout(t); }, [q]);
  if (!docs || !visits || !boot) return <Loading />;
  const choose = (p) => { setSel(p); setIssued(null); setQ(''); setRes([]); setF((x) => ({ ...x, type: 'Follow-up', doctorId: docs.find((d) => d.dept === p.dept)?.id || '' })); };
  const fee = f.fee !== '' ? +f.fee : boot.prices.consultation;
  const npOk = np.name.trim() && np.phone.replace(/\D/g, '').length >= 12 && np.age !== '' && np.gender;
  const ready = f.doctorId && (mode === 'find' ? sel : npOk);
  const issue = async () => {
    const body = { doctorId: f.doctorId, type: f.type, payMode: f.payMode, priority: f.priority, fee, ...(mode === 'find' ? { patientId: sel.id } : { patient: { ...np, phone: np.phone.trim() } }) };
    const r = await run(() => api.post('/frontdesk/token', body), (x) => (x.existing ? `${x.patient.name} already holds token ${x.visit.token} today` : `Token ${x.visit.token} issued – ${x.doctor.name}`));
    if (r) { setIssued(r); reloadDocs(); if (!r.existing) printSlip(r, boot.settings.hospital); }
  };
  const reset = () => { setIssued(null); setSel(null); setNp(NEWP); setF({ doctorId: '', type: 'New', payMode: 'Cash', priority: false, fee: '' }); };
  const todayTokens = [...visits].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 8);
  return (
    <>
      <PageHead icon={I.Ticket} title="Token Counter" sub="Register or find the patient → choose doctor → collect fee → print token">
        <Btn icon={I.Megaphone} onClick={() => nav('/calls')}>Call Queue</Btn>
        <Btn icon={I.Tv} onClick={() => window.open('/display', '_blank')}>Open TV Display</Btn>
      </PageHead>
      <div className="grid" style={{ gridTemplateColumns: '1.35fr 1fr' }}>
        <div className="col" style={{ gap: 14 }}>
          <Card title="1 · Patient" icon={I.User} right={<Seg options={[{ key: 'find', label: 'Existing patient' }, { key: 'new', label: 'New patient' }]} value={mode} onChange={(m) => { setMode(m); setIssued(null); setF((x) => ({ ...x, type: m === 'new' ? 'New' : 'Follow-up' })); }} />}>
            {mode === 'find' ? <>
              <div className="top-pill search" style={{ width: '100%', position: 'relative' }}><I.Search size={17} /><input autoFocus placeholder="Mobile number, name or UHID…" value={q} onChange={(e) => setQ(e.target.value)} />
                {res.length > 0 && <div className="search-results">{res.map((p) => <div key={p.id} onMouseDown={() => choose(p)}><span>{p.name}</span><span className="muted small">{p.id} · {p.phone}</span></div>)}</div>}</div>
              {q && !res.length && <div className="small muted mt">No match. <a style={{ cursor: 'pointer' }} onClick={() => { setMode('new'); setNp({ ...NEWP, [/\d/.test(q) ? 'phone' : 'name']: /\d/.test(q) ? '+91 ' + q.replace(/\D/g, '').slice(-10) : q }); setF((x) => ({ ...x, type: 'New' })); }}>Register as new patient →</a></div>}
              {sel && <div className="row mt" style={{ gap: 12 }}><Avatar name={sel.name} /><div style={{ flex: 1 }}><b>{sel.name}</b><div className="small muted">{sel.id} · {ageOf(sel.dob)} yrs / {sel.gender} · {sel.phone}</div><div className="small muted">Usual dept: {sel.dept}</div></div><Btn sm ghost icon={I.X} onClick={() => setSel(null)}>Change</Btn></div>}
            </> : <div className="grid g2">
              <Input label="Full name" req value={np.name} onChange={(v) => setNp({ ...np, name: v })} />
              <Input label="Mobile" req value={np.phone} onChange={(v) => setNp({ ...np, phone: v })} />
              <Input label="Age (years)" req type="number" value={np.age} onChange={(v) => setNp({ ...np, age: v })} />
              <Select label="Gender" req value={np.gender} onChange={(v) => setNp({ ...np, gender: v })} options={['Male', 'Female', 'Other']} />
              <div className="small muted" style={{ gridColumn: '1/-1' }}>Quick registration creates the UHID now. Full details (address, history, consent) can be completed later in Patient Registration.</div>
            </div>}
          </Card>
          <Card title="2 · Doctor" icon={I.Stethoscope}>
            <div className="grid g2">{docs.map((d) => <button key={d.id} className={`chip ${f.doctorId === d.id ? 'on' : ''}`} style={{ textAlign: 'left', padding: 10 }} onClick={() => setF({ ...f, doctorId: d.id })}>
              <b>{d.name}</b><div className="small muted">{d.speciality} · {d.room}</div><div className="small"><span className={d.waiting > 8 ? 'orange' : 'cyan'}>{d.waiting} waiting</span> · {d.seen} seen today</div></button>)}</div>
          </Card>
          <Card title="3 · Visit & payment" icon={I.IndianRupee}>
            <div className="grid g3">
              <Select label="Visit type" value={f.type} onChange={(v) => setF({ ...f, type: v })} options={TYPES} />
              <Input label="Consultation fee (₹)" type="number" value={f.fee === '' ? boot.prices.consultation : f.fee} onChange={(v) => setF({ ...f, fee: v })} />
              <Select label="Payment" value={f.payMode} onChange={(v) => setF({ ...f, payMode: v })} options={PAY} />
            </div>
            <label className="row small mt" style={{ gap: 8, cursor: 'pointer' }}><input type="checkbox" checked={f.priority} onChange={(e) => setF({ ...f, priority: e.target.checked })} />Priority (senior citizen / emergency / VIP) – called first</label>
            <div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary icon={I.Printer} disabled={!ready} onClick={issue}>Issue Token & Print</Btn></div>
          </Card>
        </div>
        <div className="col" style={{ gap: 14 }}>
          <Card title="Issued token" icon={I.Ticket} glow={!!issued}>
            {issued ? <div className="token-display" data-testid="issued">
              <div className="small muted">{issued.existing ? 'Already has an open token today' : 'Token issued'}</div>
              <div className="tok">{issued.visit.token}</div>
              <div><b>{issued.patient.name}</b> <span className="small muted">{issued.patient.id}</span></div>
              <div className="small">{issued.doctor.name} · {issued.doctor.room}</div>
              {!issued.existing && <div className="small mt">{issued.ahead === 0 ? 'Next for the doctor' : `${issued.ahead} ahead for this doctor`} · Fee {inr(issued.fee)} {issued.paid ? <Badge color="green">Paid</Badge> : <Badge color="yellow">To pay</Badge>}</div>}
              <div className="row mt" style={{ justifyContent: 'center' }}>
                <Btn sm icon={I.Printer} onClick={() => printSlip(issued, boot.settings.hospital)}>Reprint</Btn>
                <Btn sm icon={I.User} onClick={() => { setPatientId(issued.patient.id); nav('/patient360'); }}>Patient 360</Btn>
                <Btn sm primary icon={I.Plus} onClick={reset}>Next patient</Btn>
              </div>
            </div> : <Empty>The token appears here and the slip prints automatically.</Empty>}
          </Card>
          <Card title="Recent tokens (today)" icon={I.ListOrdered}>
            {todayTokens.length ? <table className="t"><tbody>{todayTokens.map((v) => <tr key={v.id}><td><Badge color="cyan">{v.token}</Badge></td><td className="small">{docs.find((d) => d.id === v.doctorId)?.name}</td><td><Badge s={v.stage}>{v.stage}</Badge></td><td className="small muted">{fmtTime(v.createdAt)}</td></tr>)}</tbody></table> : <Empty>No tokens yet today</Empty>}
          </Card>
          <Card title="How the token flows" icon={I.Workflow}>
            <Finding level="info">Token → Vision Screening → Refraction (if needed) → Doctor → Diagnostics / Pharmacy → Billing.</Finding>
            <Finding level="info">Each room presses <b>Call Next</b> in Call Queue; the TV screen shows the number and announces it.</Finding>
          </Card>
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ Call Queue (each room / station) */
export function CallQueue() {
  const { user, run, setPatientId } = useApp(); const nav = useNavigate(); const now = useNow(15000);
  const [all, reload] = useApi('/queue/stations', { interval: 15000 });
  const [ann, setAnn] = useState(loadAnnounce);
  const def = user.role === 'doctor' && user.doctorId ? user.doctorId : user.role === 'optometrist' ? 'REF' : user.role === 'nurse' ? 'SCR' : user.role === 'lab' ? 'DIA' : user.role === 'pharmacist' ? 'PHA' : user.role === 'cashier' ? 'BIL' : 'SCR';
  const [sid, setSid] = useState(() => localStorage.getItem('callStation') || def);
  if (!all) return <Loading />;
  const st = all.find((s) => s.id === sid) || all[0];
  const pick = (id) => { setSid(id); localStorage.setItem('callStation', id); };
  const speakIf = (v) => { if (v && ann.here && v.call && !v.call.done) callOut(v.token, v.call.room, ann); return v; };
  const act = (v, a, msg) => run(() => api.post(`/queue/${v.id}/${a}`, { station: st.id }), msg).then((r) => { if (a === 'call' || a === 'recall') speakIf(r); reload(); });
  const cur = st.serving[0];
  return (
    <>
      <PageHead icon={I.Megaphone} title="Call Queue" sub="Pick your room, press Call Next – the token shows on the TV and is announced">
        <Btn icon={I.Ticket} onClick={() => nav('/frontdesk')}>Token Counter</Btn>
        <Btn icon={I.Tv} onClick={() => window.open('/display', '_blank')}>Open TV Display</Btn>
      </PageHead>
      <div className="row wrap mb" style={{ gap: 6 }}>{all.map((s) => <button key={s.id} className={`chip ${s.id === st.id ? 'on' : ''}`} onClick={() => pick(s.id)}>{s.name}<span className="small muted"> · {s.room}</span> <Badge color={s.waiting.length ? 'cyan' : 'gray'}>{s.waiting.length}</Badge></button>)}</div>
      <div className="grid" style={{ gridTemplateColumns: '1fr 1.5fr' }}>
        <Card title={<>Now serving · {st.room}</>} icon={I.Volume2} glow>
          <div className="token-display" data-testid="serving">
            {cur ? <>
              <div className="tok">{cur.token}</div>
              <div className="click" onClick={() => { setPatientId(cur.patientId); nav('/patient360'); }}><b>{cur.name}</b> <span className="small muted">{cur.patientId}</span></div>
              <div className="small muted">Called {fmtTime(cur.call.at)}{cur.call.count > 1 ? ` · called ${cur.call.count}×` : ''}</div>
              <div className="row mt" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
                <Btn sm icon={I.RotateCcw} onClick={() => act(cur, 'recall', `Re-called ${cur.token}`)}>Recall</Btn>
                <Btn sm icon={I.UserX} onClick={() => act(cur, 'skip', `${cur.token} skipped`)}>Not here (Skip)</Btn>
                <Btn sm icon={I.CheckCircle2} onClick={() => act(cur, 'done', `${cur.token} sent to next step`)}>Done → next step</Btn>
              </div>
            </> : <div className="muted" style={{ padding: 20 }}>No one called yet</div>}
          </div>
          <Btn primary icon={I.BellRing} style={{ width: '100%', marginTop: 12, justifyContent: 'center', fontSize: 17, padding: 14 }} disabled={!st.waiting.length}
            onClick={() => run(() => api.post('/queue/next', { station: st.id }), (v) => `Calling ${v.token} to ${st.room}`).then((v) => { speakIf(v); reload(); })}>Call Next{st.waiting[0] ? ` (${st.waiting[0].token})` : ''}</Btn>
          <div className="small muted mt">Clinical pages (Screening, Refraction, Consultation…) also move the token on automatically when the work is saved as complete.</div>
          <div className="mt" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
            <label className="row small mb" style={{ gap: 8, cursor: 'pointer' }}><input type="checkbox" checked={ann.here} onChange={(e) => { const n = { ...ann, here: e.target.checked }; saveAnnounce(n); setAnn(n); }} /><I.Volume2 size={15} /><b>Announce on this computer</b> <span className="muted">(female voice, when no TV)</span></label>
            {ann.here && <VoiceSettings value={ann} onChange={setAnn} />}
          </div>
        </Card>
        <Card title={<>Waiting for {st.name} <span className="muted small">({st.waiting.length})</span></>} icon={I.Users}>
          {st.waiting.length ? <table className="t"><thead><tr><th>#</th><th>Token</th><th>Patient</th><th>Type</th><th>Waiting</th><th></th></tr></thead><tbody>
            {st.waiting.map((v, i) => <tr key={v.id}><td className="muted">{i + 1}</td><td><Badge color="cyan">{v.token}</Badge>{v.priority === 'VIP' && <Badge color="yellow">Priority</Badge>}</td>
              <td className="click" onClick={() => { setPatientId(v.patientId); nav('/patient360'); }}>{v.name}</td><td className="small">{v.type}</td>
              <td className={minsSince(v.since, now) > 30 ? 'red' : ''}>{minsSince(v.since, now)} min</td>
              <td><div className="row" style={{ gap: 4 }}><Btn sm icon={I.Volume2} onClick={() => act(v, 'call', `Calling ${v.token}`)}>Call</Btn><button className="icon-btn" title="Toggle priority" onClick={() => act(v, 'priority', 'Priority updated')}><I.Star size={15} /></button></div></td></tr>)}
          </tbody></table> : <Empty>No one waiting here</Empty>}
          {st.skipped.length > 0 && <><div className="small muted mt mb">Skipped (not present)</div>
            <div className="row wrap" style={{ gap: 6 }}>{st.skipped.map((v) => <span key={v.id} className="chip">{v.token} · {v.name} <a style={{ cursor: 'pointer' }} onClick={() => act(v, 'restore', `${v.token} back in queue`)}>Restore</a></span>)}</div></>}
        </Card>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ TV display (public, no login, no names) */

export function TokenDisplay() {
  const [d, setD] = useState(null); const [now, setNow] = useState(Date.now()); const [sound, setSound] = useState(false);
  const [ann, setAnn] = useState(loadAnnounce); const [gear, setGear] = useState(false);
  const seen = useRef(null);
  useEffect(() => {
    const load = () => fetch('/api/display').then((r) => r.json()).then(setD).catch(() => {});
    load(); const a = setInterval(load, 4000); const b = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(a); clearInterval(b); };
  }, []);
  useEffect(() => {
    if (!d) return; const key = d.calls.map((c) => `${c.token}@${c.at}`).join('|');
    if (seen.current !== null && key !== seen.current && d.calls[0] && sound) { const c = d.calls[0]; callOut(c.token, c.room, ann); }
    seen.current = key;
  }, [d, sound, ann]);
  if (!d) return <div className="tvd"><div className="tvd-label">Loading…</div></div>;
  const last = d.calls[0];
  return (
    <div className="tvd" onClick={() => { if (!sound) { setSound(true); callOut('', '', { ...ann, lang: 'none' }); } }}>
      <div className="tvd-head"><div><b>{d.hospital}</b><span>JESA EyeCare · Outpatient Tokens</span></div><div className="tvd-clock">{new Date(now).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}<small>{new Date(now).toLocaleDateString('en-GB', { weekday: 'long', day: '2-digit', month: 'short' })}</small></div></div>
      <div className="tvd-body">
        <div className="tvd-now"><div className="tvd-label">NOW CALLING</div>{last ? <><div className="tvd-token" key={last.at}>{last.token}</div><div className="tvd-room"><I.DoorOpen /> {last.room}</div></> : <div className="tvd-token dim">—</div>}
          {d.calls.length > 1 && <div className="tvd-recent">{d.calls.slice(1, 6).map((c) => <span key={c.at}>{c.token}<small>{c.room}</small></span>)}</div>}</div>
        <div className="tvd-side">
          <div className="tvd-label">ROOMS</div>
          <div className="tvd-rooms">{d.rooms.map((r) => <div key={r.id} className="tvd-roomcard"><span>{r.room}</span><b>{r.now || '—'}</b><small>{r.waiting} waiting</small></div>)}</div>
          <div className="tvd-label" style={{ marginTop: 18 }}>PLEASE BE READY</div>
          <div className="tvd-next">{d.next.length ? d.next.map((w) => <span key={w.token + w.room} className={w.priority ? 'pri' : ''}>{w.token}<small>{w.room}</small></span>) : <em>No one waiting</em>}</div>
        </div>
      </div>
      {!sound && <div className="tvd-tap"><I.Volume2 /> Tap anywhere to turn on announcements</div>}
      <button className="tvd-gear" title="Voice settings" onClick={(e) => { e.stopPropagation(); setGear(!gear); }}><I.Settings2 /></button>
      {gear && <div className="tvd-panel" onClick={(e) => e.stopPropagation()}><div className="row between mb"><b>Announcement voice</b><button className="icon-btn" onClick={() => setGear(false)}><I.X size={16} /></button></div><VoiceSettings value={ann} onChange={setAnn} /></div>}
    </div>
  );
}
