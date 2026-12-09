import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as I from 'lucide-react';
import { api, useApp } from '../api';
import { PageHead, Card, Badge, Btn, Finding, Loading, Modal, PatientBar, Seg } from '../components/ui';
import { usePatient } from './Patients';
import { useStageCandidates } from './Clinical';

/* ------------------------------------------------------------------ shared chart maths
   A Snellen letter for 6/6 is 5 arc-minutes tall at the test distance; 6/12 is twice that, and so on.
   Screen size comes from calibration: the user matches a bank card (85.6 mm wide) on the patient screen. */
const TAN5 = Math.tan(((5 / 60) * Math.PI) / 180);
export const LINES = [['6/60', 1], ['6/36', 2], ['6/24', 3], ['6/18', 4], ['6/12', 5], ['6/9', 5], ['6/6', 5], ['6/5', 5]];
const SLOAN = 'CDHKNORSVZ'.split(''); const DIGITS = '2345679'.split(''); const E_DIRS = ['R', 'D', 'L', 'U'];
const optoPx = (line, cal) => cal.distM * 1000 * TAN5 * (+line.split('/')[1] / 6) * cal.pxPerMm;
const NEAR = ['N36', 'N24', 'N18', 'N14', 'N12', 'N10', 'N8', 'N6', 'N5'];
const NEAR_TEXT = {
  en: ['Our eyes', 'The sun rises in the east', 'Eat fresh fruits and green vegetables', 'Please read this line slowly and clearly', 'Rest your eyes for a few minutes after reading', 'Regular eye check-ups help find problems early', 'Wear sunglasses outside and do not rub your eyes', 'Children should not sit too close to the television', 'Diabetes and high pressure can affect the back of the eye'],
  ta: ['நம் கண்கள்', 'சூரியன் கிழக்கில் உதிக்கிறது', 'தினமும் பழங்கள் சாப்பிடுங்கள்', 'இந்த வரியை மெதுவாக படியுங்கள்', 'படித்த பின் கண்களுக்கு ஓய்வு கொடுங்கள்', 'அடிக்கடி கண் பரிசோதனை செய்யுங்கள்', 'வெயிலில் கண்ணாடி அணியுங்கள், கண்களை தேய்க்காதீர்கள்', 'குழந்தைகள் தொலைக்காட்சிக்கு அருகில் உட்காரக் கூடாது', 'சர்க்கரை நோய் கண்ணின் பின்பகுதியை பாதிக்கலாம்'],
};
export const PLATES = [{ n: '12', demo: true, seed: 11 }, { n: '8', seed: 23 }, { n: '29', seed: 37 }, { n: '5', seed: 41 }, { n: '3', seed: 53 }, { n: '15', seed: 67 }, { n: '74', seed: 71 }, { n: '6', seed: 89 }];
const DEFAULT_CAL = { pxPerMm: 3.78, distM: 3, mirror: false };
const CH = 'jesa-eye-chart';
const loadCal = () => ({ ...DEFAULT_CAL, ...JSON.parse(localStorage.getItem('chartCal') || '{}') });
const pickLine = (n, set) => { const pool = [...set]; const out = []; while (out.length < n) { const c = pool[Math.floor(Math.random() * pool.length)]; if (set === E_DIRS || !out.includes(c)) out.push(c); } return out; };

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Pseudo-isochromatic dot plate drawn on a canvas: the number is made of orange/red dots inside olive/green dots of similar brightness. */
export function ColorPlate({ plate, size = 420 }) {
  const ref = useRef();
  useEffect(() => {
    const c = ref.current; if (!c) return; const dpr = window.devicePixelRatio || 1; c.width = size * dpr; c.height = size * dpr;
    const g = c.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, size, size);
    const m = document.createElement('canvas'); m.width = size; m.height = size; const mg = m.getContext('2d');
    mg.fillStyle = '#000'; mg.font = `900 ${size * (plate.n.length > 1 ? 0.52 : 0.6)}px 'Arial Black', Arial`; mg.textAlign = 'center'; mg.textBaseline = 'middle'; mg.fillText(plate.n, size / 2, size / 2 + size * 0.03);
    const mask = mg.getImageData(0, 0, size, size).data;
    const r = rng(plate.seed); const R = size / 2 - 2; const cx = size / 2; const dots = [];
    const fig = plate.demo ? ['#24418f', '#2f4fa3', '#1f3a80'] : ['#d9773d', '#e58a48', '#cf6a3b', '#e99a5a', '#d47f43'];
    const bg = plate.demo ? ['#d8cba8', '#cfc19c', '#e0d4b4'] : ['#9aaa4f', '#a6b45a', '#8d9f48', '#b2bb66', '#94a752'];
    const cell = 12; const grid = new Map(); const key = (x, y) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
    for (let i = 0; i < 26000 && dots.length < 2600; i++) {
      const rad = size * (0.007 + r() * (i < 6000 ? 0.016 : 0.009)); const ang = r() * Math.PI * 2; const dist = Math.sqrt(r()) * (R - rad);
      const x = cx + Math.cos(ang) * dist; const y = cx + Math.sin(ang) * dist;
      const gx = Math.floor(x / cell); const gy = Math.floor(y / cell); let hit = false;
      for (let ax = gx - 3; ax <= gx + 3 && !hit; ax++) for (let ay = gy - 3; ay <= gy + 3 && !hit; ay++) for (const d of grid.get(`${ax},${ay}`) || []) if ((d.x - x) ** 2 + (d.y - y) ** 2 < (d.r + rad + 1.2) ** 2) { hit = true; break; }
      if (hit) continue;
      const d = { x, y, r: rad }; dots.push(d); const k = key(x, y); grid.set(k, [...(grid.get(k) || []), d]);
      const inside = mask[(Math.floor(y) * size + Math.floor(x)) * 4 + 3] > 128;
      const pal = inside ? fig : bg; g.fillStyle = pal[Math.floor(r() * pal.length)];
      g.globalAlpha = 0.82 + r() * 0.18; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  }, [plate, size]);
  return <canvas ref={ref} style={{ width: size, height: size, borderRadius: '50%', background: '#f4efe3' }} />;
}

function Opto({ ch, type, px }) {
  if (type === 'E') {
    const rot = { R: 0, D: 90, L: 180, U: 270 }[ch];
    return <svg width={px} height={px} viewBox="0 0 5 5" style={{ transform: `rotate(${rot}deg)` }}><rect x="0" y="0" width="1" height="5" fill="#000" /><rect x="0" y="0" width="5" height="1" fill="#000" /><rect x="0" y="2" width="5" height="1" fill="#000" /><rect x="0" y="4" width="5" height="1" fill="#000" /></svg>;
  }
  return <span style={{ fontFamily: 'Arial, Helvetica, sans-serif', fontWeight: 700, fontSize: px / 0.716, lineHeight: `${px}px`, height: px, display: 'inline-block', color: '#000' }}>{ch}</span>;
}

function AmslerGrid({ sq, marks = [], onToggle, dark = true }) {
  return <div style={{ display: 'grid', gridTemplateColumns: `repeat(20, ${sq}px)`, border: `1px solid ${dark ? '#fff' : '#334155'}`, position: 'relative', background: dark ? '#000' : '#fff' }}>
    {Array.from({ length: 400 }, (_, i) => <div key={i} onClick={onToggle ? () => onToggle(i) : undefined} style={{ width: sq, height: sq, boxSizing: 'border-box', border: `0.5px solid ${dark ? '#e5e7eb' : '#94a3b8'}`, background: marks.includes(i) ? 'rgba(239,68,68,.65)' : undefined, cursor: onToggle ? 'pointer' : undefined }} />)}
    <div style={{ position: 'absolute', left: '50%', top: '50%', width: Math.max(4, sq * 0.6), height: Math.max(4, sq * 0.6), background: dark ? '#fff' : '#000', borderRadius: '50%', transform: 'translate(-50%,-50%)' }} />
  </div>;
}

function AstigDial({ size }) {
  const c = size / 2; const r = size * 0.42;
  return <svg width={size} height={size}>{Array.from({ length: 12 }, (_, h) => { const a = ((h + 1) * 30 - 90) * (Math.PI / 180); return <g key={h}>{[-1, 0, 1].map((o) => { const px = -Math.sin(a) * o * size * 0.012; const py = Math.cos(a) * o * size * 0.012; return <line key={o} x1={c + Math.cos(a) * r * 0.18 + px} y1={c + Math.sin(a) * r * 0.18 + py} x2={c + Math.cos(a) * r + px} y2={c + Math.sin(a) * r + py} stroke="#000" strokeWidth={size * 0.006} />; })}<text x={c + Math.cos(a) * (r + size * 0.04)} y={c + Math.sin(a) * (r + size * 0.04)} fontSize={size * 0.04} textAnchor="middle" dominantBaseline="middle" fontFamily="Arial" fontWeight="700">{h + 1}</text></g>; })}</svg>;
}

/* ------------------------------------------------------------------ patient screen (/chart) – no login, no patient details */
export function PatientChart() {
  const [s, setS] = useState(() => JSON.parse(localStorage.getItem('chartState') || 'null') || { test: 'idle', cal: loadCal() });
  const room = new URLSearchParams(window.location.search).get('room');
  useEffect(() => {
    const bc = new BroadcastChannel(CH); bc.onmessage = (e) => e.data?.state && setS(e.data.state); bc.postMessage({ hello: true });
    let iv; let last = '';
    if (room) iv = setInterval(() => fetch(`/api/chart-state?room=${encodeURIComponent(room)}`).then((r) => (r.ok ? r.json() : null)).then((x) => { if (x?.state && x.at !== last) { last = x.at; setS(x.state); } }).catch(() => {}), 600);
    return () => { bc.close(); clearInterval(iv); };
  }, [room]);
  const cal = { ...DEFAULT_CAL, ...(s.cal || {}) };
  const near = cal.pxPerMm; // px per mm, used for reading-distance tests
  let body;
  if (s.test === 'va' && s.chars) { const px = optoPx(s.line, cal); body = <div style={{ textAlign: 'center' }}><div style={{ display: 'flex', gap: px, justifyContent: 'center', transform: cal.mirror ? 'scaleX(-1)' : undefined }}>{s.chars.map((ch, i) => <Opto key={i} ch={ch} type={s.type} px={px} />)}</div><div style={{ position: 'fixed', right: 14, bottom: 10, color: '#94a3b8', font: '14px Arial' }}>{s.line}</div></div>; }
  else if (s.test === 'near') body = <div style={{ textAlign: 'left', maxWidth: '92vw' }}>{NEAR.map((n, i) => <div key={n} style={{ display: 'flex', gap: 14, alignItems: 'baseline', margin: '0.35em 0' }}><span style={{ font: '12px Arial', color: '#64748b', width: 34 }}>{n}</span><span style={{ fontFamily: s.lang === 'ta' ? 'Latha, Nirmala UI, Noto Sans Tamil, serif' : 'Times New Roman, serif', fontSize: +n.slice(1) * 0.3528 * near, color: '#000', whiteSpace: 'nowrap' }}>{NEAR_TEXT[s.lang || 'en'][i]}</span></div>)}</div>;
  else if (s.test === 'color') body = <ColorPlate plate={PLATES[s.plate] || PLATES[0]} size={Math.min(window.innerHeight, window.innerWidth) * 0.8} />;
  else if (s.test === 'amsler') body = <AmslerGrid sq={Math.max(6, 300 * Math.tan(Math.PI / 180) * near)} />;
  else if (s.test === 'astig') body = <AstigDial size={Math.min(window.innerHeight, window.innerWidth) * 0.86} />;
  else if (s.test === 'calibrate') body = <div style={{ textAlign: 'center', color: '#000', font: '20px Arial' }}><div style={{ width: 85.6 * cal.pxPerMm, height: 53.98 * cal.pxPerMm, border: '3px solid #0891b2', borderRadius: 3.2 * cal.pxPerMm, margin: '0 auto 18px', background: 'rgba(8,145,178,.08)' }} />Hold an ATM / bank card on this box. Change the size on the control screen until the card covers it exactly.</div>;
  else body = <div style={{ textAlign: 'center', color: '#0f172a', font: '600 3vw Arial' }}><I.Eye size={90} color="#0891b2" /><div>Please look at this screen</div><div style={{ font: '1.4vw Arial', color: '#64748b', marginTop: 8 }}>JESA EyeCare · Vision test</div></div>;
  return <div style={{ position: 'fixed', inset: 0, background: s.test === 'amsler' ? '#000' : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }} onDoubleClick={() => document.documentElement.requestFullscreen?.()} data-testid="chart">{body}</div>;
}

/* ------------------------------------------------------------------ control screen (/vision-tests) */
const TESTS = [['va', 'Distance Vision (VA)', I.Eye], ['near', 'Near Vision', I.BookOpen], ['color', 'Colour Vision', I.Palette], ['amsler', 'Amsler Grid', I.Grid3x3], ['astig', 'Astigmatism Dial', I.Sun]];
const EMPTY = { va: { unaided: {}, pinhole: {}, glasses: {} }, near: {}, color: null, amsler: {}, astig: {} };
const EYES = [{ key: 'od', label: 'Right eye (OD)' }, { key: 'os', label: 'Left eye (OS)' }];

export function VisionTests() {
  const [d, , setId] = usePatient(); const { run } = useApp(); const nav = useNavigate();
  const cands = useStageCandidates(['registration', 'screening', 'refraction']);
  const [test, setTest] = useState('va'); const [eye, setEye] = useState('od');
  const [cal, setCal] = useState(loadCal); const [calOpen, setCalOpen] = useState(false); const [share, setShare] = useState(false);
  const [res, setRes] = useState(EMPTY); const [saved, setSaved] = useState(null); const [ai, setAi] = useState(null);
  const [va, setVa] = useState({ type: 'letters', cond: 'unaided', idx: 0, chars: pickLine(1, SLOAN), marks: [null], best: null, done: false });
  const [lang, setLang] = useState('en'); const [plate, setPlate] = useState(0); const [answers, setAnswers] = useState([]); const [amsMarks, setAmsMarks] = useState([]);
  const room = useMemo(() => { let r = localStorage.getItem('chartRoom'); if (!r) { r = Math.random().toString(36).slice(2, 8).toUpperCase(); localStorage.setItem('chartRoom', r); } return r; }, []);
  const bc = useMemo(() => new BroadcastChannel(CH), []);
  const state = calOpen ? { test: 'calibrate', cal } : test === 'va' ? { test, cal, type: va.type, line: LINES[va.idx][0], chars: va.chars } : test === 'near' ? { test, cal, lang } : test === 'color' ? { test, cal, plate } : { test, cal };
  const stateKey = JSON.stringify(state);
  useEffect(() => { localStorage.setItem('chartState', stateKey); bc.postMessage({ state }); const t = setTimeout(() => api.post('/chart-state', { room, state }).catch(() => {}), 150); return () => clearTimeout(t); }, [stateKey]); // eslint-disable-line
  useEffect(() => { bc.onmessage = (e) => e.data?.hello && bc.postMessage({ state: JSON.parse(localStorage.getItem('chartState')) }); return () => { bc.onmessage = null; }; }, [bc]);
  useEffect(() => () => bc.close(), [bc]);
  useEffect(() => { setRes(EMPTY); setSaved(null); setAnswers([]); setPlate(0); setAmsMarks([]); }, [d?.patient.id]);
  const colorVision = res.color ? (res.color.correct >= res.color.total - 1 ? 'Normal' : 'Red-Green Deficiency') : '';
  const digital = { ...(Object.keys(res.near).length && { near: res.near }), ...(res.color && { color: res.color }), ...(Object.keys(res.amsler).length && { amsler: res.amsler }), ...(Object.keys(res.astig).length && { astig: res.astig }) };
  const payloadKey = JSON.stringify([res, colorVision]);
  useEffect(() => { const t = setTimeout(() => api.post('/ai/screening', { va: res.va, colorVision, digital, anterior: {} }).then(setAi).catch(() => {}), 300); return () => clearTimeout(t); }, [payloadKey]); // eslint-disable-line
  if (!d) return <Loading />;

  const saveCal = (c) => { setCal(c); localStorage.setItem('chartCal', JSON.stringify(c)); };
  const setVaLine = (idx) => setVa((v) => ({ ...v, idx, chars: pickLine(LINES[idx][1], v.type === 'E' ? E_DIRS : v.type === 'numbers' ? DIGITS : SLOAN), marks: Array(LINES[idx][1]).fill(null), done: false }));
  const restartVa = (patch = {}) => setVa((v) => { const n = { ...v, ...patch }; const set = n.type === 'E' ? E_DIRS : n.type === 'numbers' ? DIGITS : SLOAN; return { ...n, idx: 0, chars: pickLine(1, set), marks: [null], best: null, done: false }; });
  const recordVa = (value) => { setRes((r) => ({ ...r, va: { ...r.va, [va.cond]: { ...r.va[va.cond], [eye]: value } } })); setVa((v) => ({ ...v, done: true, best: value })); };
  const evalLine = () => {
    const n = LINES[va.idx][1]; const ok = va.marks.filter((m) => m === true).length; const pass = ok > n / 2;
    if (pass && va.idx < LINES.length - 1) { const best = LINES[va.idx][0]; setVaLine(va.idx + 1); setVa((v) => ({ ...v, best })); }
    else if (pass) recordVa(LINES[va.idx][0]);
    else if (va.best) recordVa(va.best);
    else setVa((v) => ({ ...v, done: 'low' }));
  };
  const answerPlate = (ok) => {
    const a = [...answers]; a[plate] = ok; setAnswers(a);
    if (plate < PLATES.length - 1) setPlate(plate + 1);
    else { const tested = PLATES.map((p, i) => ({ p, ok: a[i] })).filter((x) => !x.p.demo); const correct = tested.filter((x) => x.ok).length; setRes((r) => ({ ...r, color: { correct, total: tested.length, demoSeen: !!a[0], answers: PLATES.map((p, i) => ({ n: p.n, ok: !!a[i] })) } })); }
  };
  const save = async () => {
    const r = await run(() => api.post('/vision-tests', { patientId: d.patient.id, visitId: d.activeVisit?.id, va: res.va, colorVision: colorVision || undefined, digital }), 'Eye test results saved to today\'s screening');
    if (r) setSaved(r);
  };
  const vaDone = ['unaided', 'pinhole', 'glasses'].flatMap((k) => ['od', 'os'].map((e) => res.va[k][e] && `${k} ${e.toUpperCase()} ${res.va[k][e]}`)).filter(Boolean);
  const doneOf = { va: vaDone.length > 0, near: Object.keys(res.near).length > 0, color: !!res.color, amsler: Object.keys(res.amsler).length > 0, astig: Object.keys(res.astig).length > 0 };
  const chartUrl = `${window.location.origin}/chart?room=${room}`;

  return (
    <>
      <PageHead icon={I.MonitorSmartphone} title="Digital Eye Tests" sub="On-screen vision charts – control here, patient looks at the patient screen (TV / monitor / tablet)">
        <Btn primary icon={I.MonitorUp} onClick={() => window.open('/chart', 'eyechart', 'popup,width=1280,height=800')}>Open Patient Screen</Btn>
        <Btn icon={I.Smartphone} onClick={() => setShare(true)}>Use another device</Btn>
        <Btn icon={I.Ruler} onClick={() => setCalOpen(true)}>Calibrate ({cal.distM} m)</Btn>
      </PageHead>
      <PatientBar patient={d.patient} tags={[{ label: d.activeVisit ? `Token ${d.activeVisit.token}` : 'No active visit', color: d.activeVisit ? 'green' : 'gray' }]} extra={[['Age', d.patient.dob ? `${Math.floor((Date.now() - new Date(d.patient.dob)) / 31557600000)} yrs` : '–'], ['Test distance', `${cal.distM} m${cal.mirror ? ' (mirror)' : ''}`]]} onChange={setId} candidates={cands} />
      <div className="grid" style={{ gridTemplateColumns: '230px 1fr 340px' }}>
        <div className="col" style={{ gap: 14 }}>
          <Card title="Tests" icon={I.ListChecks}>{TESTS.map(([k, l, Ic]) => <div key={k} className={`wiz-step ${test === k ? 'on' : ''} ${doneOf[k] ? 'done' : ''}`} onClick={() => setTest(k)} data-test={k}><span className="num">{doneOf[k] ? <I.Check size={16} /> : <Ic size={16} />}</span><div><b>{l}</b></div></div>)}</Card>
          <Card title="Which eye?" icon={I.Eye}><Seg options={EYES.map((e) => ({ key: e.key, label: e.key.toUpperCase() }))} value={eye} onChange={setEye} /><div className="small muted mt">Patient covers the {eye === 'od' ? 'LEFT' : 'RIGHT'} eye with an occluder.</div></Card>
        </div>

        <Card title={TESTS.find((t) => t[0] === test)[1]} icon={TESTS.find((t) => t[0] === test)[2]}>
          {test === 'va' && <>
            <div className="row wrap mb" style={{ gap: 10 }}>
              <Seg options={[{ key: 'letters', label: 'Letters' }, { key: 'E', label: 'Tumbling E' }, { key: 'numbers', label: 'Numbers' }]} value={va.type} onChange={(t) => restartVa({ type: t })} />
              <Seg options={[{ key: 'unaided', label: 'Unaided' }, { key: 'pinhole', label: 'Pinhole' }, { key: 'glasses', label: 'With glasses' }]} value={va.cond} onChange={(c) => restartVa({ cond: c })} />
            </div>
            <div className="row wrap mb" style={{ gap: 4 }}>{LINES.map(([l], i) => <button key={l} className={`chip ${va.idx === i ? 'on' : ''}`} onClick={() => setVaLine(i)}>{l}</button>)}</div>
            <div className="small muted mb">Patient reads the line on the patient screen. Tap each letter: once = read correctly ✓, twice = wrong ✗.</div>
            <div className="row mb" style={{ gap: 10, justifyContent: 'center', background: '#fff', borderRadius: 10, padding: 14 }} data-testid="va-line">
              {va.chars.map((ch, i) => <button key={i} onClick={() => setVa((v) => { const m = [...v.marks]; m[i] = m[i] === null ? true : m[i] === true ? false : null; return { ...v, marks: m }; })} style={{ border: `3px solid ${va.marks[i] === true ? '#22c55e' : va.marks[i] === false ? '#ef4444' : '#cbd5e1'}`, borderRadius: 10, padding: 8, background: '#fff', cursor: 'pointer' }}><Opto ch={ch} type={va.type} px={46} /></button>)}
            </div>
            <div className="row wrap" style={{ gap: 8 }}>
              <Btn sm onClick={() => setVa((v) => ({ ...v, marks: v.marks.map(() => true) }))} icon={I.CheckCheck}>All correct</Btn>
              <Btn sm onClick={() => setVaLine(va.idx)} icon={I.Shuffle}>New letters</Btn>
              <Btn sm primary icon={I.ArrowRight} disabled={va.done === true} onClick={evalLine}>Check line ({va.marks.filter((m) => m === true).length}/{va.chars.length})</Btn>
            </div>
            {va.best && !va.done && <div className="small mt">Best line so far: <b>{va.best}</b></div>}
            {va.done === 'low' && <div className="mt"><Finding level="warn">Could not read the biggest line. Check at closer range:</Finding><div className="row" style={{ gap: 6 }}>{['CF', 'HM', 'PL', 'NPL'].map((x) => <Btn sm key={x} onClick={() => recordVa(x)}>{x}</Btn>)}</div><div className="small muted">CF = counts fingers · HM = sees hand movement · PL = perceives light · NPL = no light</div></div>}
            {va.done === true && <div className="alert-box mt"><h4><I.CheckCircle2 size={16} />{eye.toUpperCase()} {va.cond}: {va.best}</h4><div className="row mt" style={{ gap: 6 }}><Btn sm primary onClick={() => { setEye(eye === 'od' ? 'os' : 'od'); restartVa(); }}>Test {eye === 'od' ? 'left eye (OS)' : 'right eye (OD)'} →</Btn><Btn sm onClick={() => restartVa()}>Repeat</Btn></div></div>}
          </>}

          {test === 'near' && <>
            <div className="row between mb"><Seg options={[{ key: 'en', label: 'English' }, { key: 'ta', label: 'தமிழ்' }]} value={lang} onChange={setLang} /><span className="small muted">Patient holds the tablet / screen at 40 cm</span></div>
            <div className="small muted mb">Ask the patient to read down the chart. Tap the smallest line read without mistakes ({eye.toUpperCase()}).</div>
            <div className="col" style={{ gap: 4 }}>{NEAR.map((n, i) => <button key={n} className={`chip ${res.near[eye] === n ? 'on' : ''}`} style={{ textAlign: 'left' }} onClick={() => setRes((r) => ({ ...r, near: { ...r.near, [eye]: n } }))}><b style={{ width: 40, display: 'inline-block' }}>{n}</b> <span className="muted">{NEAR_TEXT[lang][i]}</span></button>)}</div>
          </>}

          {test === 'color' && (res.color ? <div>
            <Finding level={res.color.correct >= res.color.total - 1 ? 'ok' : 'warn'}>{res.color.correct} of {res.color.total} plates read correctly → {colorVision === 'Normal' ? 'Normal colour vision' : 'Possible red-green colour deficiency'}</Finding>
            {!res.color.demoSeen && <Finding level="high">Patient could not read the first (practice) plate – the result is not reliable (poor vision or not understanding).</Finding>}
            <div className="row wrap mt" style={{ gap: 6 }}>{res.color.answers.map((a, i) => <Badge key={i} color={a.ok ? 'green' : 'red'}>{i === 0 ? 'Practice' : `Plate ${i}`}: {a.n}</Badge>)}</div>
            <Btn sm icon={I.RotateCcw} style={{ marginTop: 10 }} onClick={() => { setRes((r) => ({ ...r, color: null })); setAnswers([]); setPlate(0); }}>Repeat test</Btn>
            <div className="small muted mt">These are JESA screening plates, not the printed Ishihara book. Confirm a failed result with standard plates.</div>
          </div> : <div className="row" style={{ gap: 18, alignItems: 'flex-start' }}>
            <ColorPlate plate={PLATES[plate]} size={220} />
            <div style={{ flex: 1 }}>
              <div className="small muted">{plate === 0 ? 'Practice plate (everyone should see it)' : `Plate ${plate} of ${PLATES.length - 1}`}</div>
              <div style={{ fontSize: 15 }} className="mt">Correct answer: <b className="cyan" style={{ fontSize: 26 }}>{PLATES[plate].n}</b></div>
              <div className="small muted mb">Ask "What number do you see?" – don't tell the answer.</div>
              <div className="row" style={{ gap: 8 }}><Btn primary icon={I.Check} onClick={() => answerPlate(true)}>Read correctly</Btn><Btn icon={I.X} onClick={() => answerPlate(false)}>Wrong / can't see</Btn></div>
              <div className="small mt">{PLATES.map((p, i) => <span key={i} style={{ marginRight: 6 }} className={answers[i] === true ? 'green' : answers[i] === false ? 'red' : 'muted'}>●</span>)}</div>
            </div>
          </div>)}

          {test === 'amsler' && <>
            <div className="small muted mb">Patient holds the screen at 30 cm, covers one eye and looks at the centre dot. Ask: "Are any lines wavy, bent, blurred or missing?" Tap those squares below.</div>
            <div className="row" style={{ gap: 18, alignItems: 'flex-start' }}>
              <AmslerGrid sq={14} dark={false} marks={amsMarks} onToggle={(i) => setAmsMarks((m) => (m.includes(i) ? m.filter((x) => x !== i) : [...m, i]))} />
              <div className="col" style={{ gap: 8 }}>
                <Btn primary icon={I.Check} onClick={() => { setRes((r) => ({ ...r, amsler: { ...r.amsler, [eye]: { normal: true, cells: [] } } })); setAmsMarks([]); }}>All lines straight ({eye.toUpperCase()})</Btn>
                <Btn icon={I.AlertTriangle} disabled={!amsMarks.length} onClick={() => { setRes((r) => ({ ...r, amsler: { ...r.amsler, [eye]: { normal: false, cells: amsMarks } } })); setAmsMarks([]); }}>Save {amsMarks.length} marked area{amsMarks.length === 1 ? '' : 's'} ({eye.toUpperCase()})</Btn>
                {['od', 'os'].map((e) => res.amsler[e] && <div key={e} className="small">{e.toUpperCase()}: {res.amsler[e].normal ? <span className="green">Normal</span> : <span className="red">{res.amsler[e].cells.length} area(s) abnormal</span>}</div>)}
              </div>
            </div>
          </>}

          {test === 'astig' && <>
            <div className="small muted mb">Patient looks at the clock dial (glasses off, one eye covered). Ask: "Do any lines look darker or sharper than the others?"</div>
            <div className="row" style={{ gap: 18, alignItems: 'flex-start' }}>
              <div style={{ background: '#fff', borderRadius: 12, padding: 6 }}><AstigDial size={220} /></div>
              <div className="col" style={{ gap: 8 }}>
                <Btn primary icon={I.Check} onClick={() => setRes((r) => ({ ...r, astig: { ...r.astig, [eye]: { equal: true } } }))}>All lines look the same</Btn>
                <div className="small muted">Darker lines (clock numbers):</div>
                <div className="grid g3" style={{ gap: 6 }}>{[1, 2, 3, 4, 5, 6].map((h) => <button key={h} className={`chip ${res.astig[eye]?.darker === `${h}–${h + 6}` ? 'on' : ''}`} onClick={() => setRes((r) => ({ ...r, astig: { ...r.astig, [eye]: { equal: false, darker: `${h}–${h + 6}`, axis: h * 30 } } }))}>{h}–{h + 6}</button>)}</div>
                {['od', 'os'].map((e) => res.astig[e] && <div key={e} className="small">{e.toUpperCase()}: {res.astig[e].equal ? <span className="green">No astigmatism seen</span> : <span className="orange">{res.astig[e].darker} darker · axis ≈ {res.astig[e].axis}°</span>}</div>)}
              </div>
            </div>
          </>}
        </Card>

        <div className="col" style={{ gap: 14 }}>
          <Card title="Results" icon={I.ClipboardList}>
            <table className="t"><tbody>
              <tr><td>Distance VA</td><td className="small">{vaDone.length ? vaDone.join(' · ') : '–'}</td></tr>
              <tr><td>Near</td><td className="small">{Object.entries(res.near).map(([e, n]) => `${e.toUpperCase()} ${n}`).join(' · ') || '–'}</td></tr>
              <tr><td>Colour</td><td className="small">{res.color ? `${res.color.correct}/${res.color.total} – ${colorVision}` : '–'}</td></tr>
              <tr><td>Amsler</td><td className="small">{Object.entries(res.amsler).map(([e, a]) => `${e.toUpperCase()} ${a.normal ? 'normal' : 'abnormal'}`).join(' · ') || '–'}</td></tr>
              <tr><td>Astigmatism</td><td className="small">{Object.entries(res.astig).map(([e, a]) => `${e.toUpperCase()} ${a.equal ? 'none' : a.axis + '°'}`).join(' · ') || '–'}</td></tr>
            </tbody></table>
            <div className="row mt" style={{ gap: 8 }}><Btn primary icon={I.Save} disabled={!Object.values(doneOf).some(Boolean)} onClick={save}>Save to Screening</Btn>{saved && <Btn icon={I.ArrowRight} onClick={() => nav('/screening')}>Open Screening</Btn>}</div>
            {saved && <div className="small green mt">Saved to today's screening{d.activeVisit ? ` (token ${d.activeVisit.token})` : ''}.</div>}
          </Card>
          <Card title="AI check (live)" icon="ai" glow>
            {ai && ai.findings.filter((f) => !/IOP|anterior segment/i.test(f.text)).length ? <>{ai.findings.filter((f) => !/IOP|anterior segment/i.test(f.text)).map((f, i) => <Finding key={i} level={f.level}>{f.text}</Finding>)}{ai.referrals.length > 0 && <div className="alert-box mt"><h4><I.Target size={16} />Suggestion</h4>{ai.triage}</div>}</> : <div className="small muted">Results are checked as soon as they are recorded.</div>}
          </Card>
          <Card title="Setup tips" icon={I.Info}>
            <div className="small">• Distance tests: patient sits <b>{cal.distM} m</b> from the patient screen{cal.mirror ? ' (via mirror)' : ''}.</div>
            <div className="small">• Near & Amsler: patient screen (tablet/laptop) held at 40 cm / 30 cm.</div>
            <div className="small">• Calibrate once per screen with a bank card – sizes are wrong without it.</div>
            <div className="small">• Double-click the patient screen for full screen.</div>
          </Card>
        </div>
      </div>

      {calOpen && <Modal title="Calibrate patient screen" icon={I.Ruler} onClose={() => setCalOpen(false)} width={640}>
        <div className="small muted mb">The patient screen now shows a box. Hold a bank / ATM card on it and move the slider until the card covers the box exactly. Do this on the screen the patient will look at.</div>
        <label className="field"><span>Box size ({Math.round(85.6 * cal.pxPerMm)} px wide)</span><input type="range" min="2" max="14" step="0.01" value={cal.pxPerMm} onChange={(e) => saveCal({ ...cal, pxPerMm: +e.target.value })} /></label>
        <div className="row mt" style={{ gap: 6 }}><Btn sm onClick={() => saveCal({ ...cal, pxPerMm: +(cal.pxPerMm - 0.02).toFixed(2) })}>− smaller</Btn><Btn sm onClick={() => saveCal({ ...cal, pxPerMm: +(cal.pxPerMm + 0.02).toFixed(2) })}>+ bigger</Btn></div>
        <div className="grid g2 mt">
          <label className="field"><span>Patient distance from screen</span><select className="inp" value={cal.distM} onChange={(e) => saveCal({ ...cal, distM: +e.target.value })}>{[2, 2.5, 3, 4, 5, 6].map((m) => <option key={m} value={m}>{m} m</option>)}</select></label>
          <label className="field"><span>Room uses a mirror?</span><select className="inp" value={cal.mirror ? 'yes' : 'no'} onChange={(e) => saveCal({ ...cal, mirror: e.target.value === 'yes' })}><option value="no">No – patient looks at the screen</option><option value="yes">Yes – letters shown reversed</option></select></label>
        </div>
        <div className="row mt" style={{ justifyContent: 'flex-end' }}><Btn primary onClick={() => setCalOpen(false)}>Done</Btn></div>
      </Modal>}
      {share && <Modal title="Show the chart on another device" icon={I.Smartphone} onClose={() => setShare(false)}>
        <div className="small mb">Open this link on the TV / tablet browser (no login needed – it shows only test letters, never patient details):</div>
        <div className="row" style={{ gap: 8 }}><input className="inp" readOnly value={chartUrl} onFocus={(e) => e.target.select()} /><Btn sm icon={I.Copy} onClick={() => navigator.clipboard?.writeText(chartUrl)}>Copy</Btn></div>
        <div className="small muted mt">Room code: <b>{room}</b>. Calibrate again on that device.</div>
      </Modal>}
    </>
  );
}
