// Procedurally rendered ophthalmic images. Every image is drawn from the patient's measured values
// (C/D ratio, DR grade, CMT, RNFL quadrants, VF mean deviation, corneal cylinder/axis, lens grade).
import { useId } from 'react';

function prng(seed) { let s = 0; for (const ch of String(seed)) s = (s * 31 + ch.charCodeAt(0)) | 0; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; }

export function Fundus({ eye = 'OD', dr = 'none', cdr = 0.4, size = 180, seed = 'x', marks = false, style }) {
  const id = useId().replace(/:/g, '');
  const R = prng(seed + eye);
  const c = size / 2, r = size / 2 - 2;
  const discX = eye === 'OD' ? c + r * 0.42 : c - r * 0.42, discY = c - r * 0.04, dR = r * 0.11;
  const mac = { x: eye === 'OD' ? c - r * 0.12 : c + r * 0.12, y: c + r * 0.04 };
  const dir = eye === 'OD' ? -1 : 1;
  const vessels = [];
  [-1, 1].forEach((up) => [0.9, 0.55, 0.25].forEach((spread, k) => {
    const ex = discX + dir * r * (1.15 - k * 0.15), ey = discY + up * r * (0.25 + spread * 0.75);
    vessels.push({ d: `M${discX},${discY} C${discX + dir * r * 0.15},${discY + up * r * spread * 0.9} ${discX + dir * r * 0.6},${discY + up * r * (spread + 0.15)} ${ex},${ey}`, w: 2.6 - k * 0.6, col: k % 2 ? '#9b1c0c' : '#b9301a' });
  }));
  for (let i = 0; i < 6; i++) { const a = R() * Math.PI * 2; vessels.push({ d: `M${discX},${discY} q${Math.cos(a) * r * 0.3},${Math.sin(a) * r * 0.3} ${Math.cos(a) * r * 0.55},${Math.sin(a) * r * 0.45}`, w: 1, col: '#a5240f' }); }
  const rank = { none: 0, mild: 1, moderate: 2, severe: 3, pdr: 4 }[dr] || 0;
  const lesions = Array.from({ length: rank * 9 }, () => { const a = R() * Math.PI * 2, d = r * (0.12 + R() * 0.45); return { x: mac.x + Math.cos(a) * d, y: mac.y + Math.sin(a) * d * 0.8, ex: R() < 0.5, s: 1 + R() * 2.2 }; });
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={style}>
      <defs>
        <radialGradient id={`f${id}`} cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#f08a3a" /><stop offset="0.6" stopColor="#d4581c" /><stop offset="0.92" stopColor="#8f2a08" /><stop offset="1" stopColor="#2a0800" /></radialGradient>
        <radialGradient id={`d${id}`}><stop offset="0" stopColor="#fffbe0" /><stop offset="0.7" stopColor="#ffd36b" /><stop offset="1" stopColor="#f39a3a" /></radialGradient>
        <clipPath id={`c${id}`}><circle cx={c} cy={c} r={r} /></clipPath>
      </defs>
      <rect width={size} height={size} fill="#000" />
      <circle cx={c} cy={c} r={r} fill={`url(#f${id})`} />
      <g clipPath={`url(#c${id})`}>
        <circle cx={mac.x} cy={mac.y} r={r * 0.14} fill="#8c2c0c" opacity="0.5" />
        {vessels.map((v, i) => <path key={i} d={v.d} stroke={v.col} strokeWidth={v.w} fill="none" strokeLinecap="round" opacity="0.9" />)}
        <circle cx={discX} cy={discY} r={dR} fill={`url(#d${id})`} />
        <circle cx={discX} cy={discY} r={dR * Math.min(0.95, cdr)} fill="#fffdf2" opacity="0.95" />
        {lesions.map((l, i) => <circle key={i} cx={l.x} cy={l.y} r={l.s} fill={l.ex ? '#ffe46b' : '#5a0a00'} opacity="0.9" />)}
        {marks && rank > 0 && lesions.filter((_, i) => i % 6 === 0).slice(0, 3).map((l, i) => <rect key={i} x={l.x - 9} y={l.y - 9} width="18" height="18" fill="none" stroke="#facc15" strokeWidth="1.6" />)}
      </g>
    </svg>
  );
}

export function OctScan({ cmt = 260, width = 320, height = 110, seed = 'o', label, style }) {
  const R = prng(seed);
  const thick = Math.max(0, (cmt - 250) / 160);
  const W = width, H = height, mid = W / 2;
  const base = H * 0.55;
  const dip = H * (0.16 - thick * 0.22);
  const y = (x, off) => base + off - dip * Math.exp(-((x - mid) ** 2) / (2 * (W * 0.09) ** 2)) - Math.sin(x / W * Math.PI) * H * 0.12;
  const band = (off, h, col, op = 1) => { const pts = []; for (let x = 0; x <= W; x += 6) pts.push([x, y(x, off)]); const top = pts.map((p) => `${p[0]},${p[1]}`).join(' '); const bot = pts.reverse().map((p) => `${p[0]},${p[1] + h}`).join(' '); return <polygon points={`${top} ${bot}`} fill={col} opacity={op} />; };
  const cysts = thick > 0.3 ? Array.from({ length: Math.round(thick * 5) + 1 }, () => ({ x: mid + (R() - 0.5) * W * 0.25, w: 5 + R() * 9 })) : [];
  return (
    <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ display: 'block', background: '#000', ...style }}>
      {Array.from({ length: 90 }, (_, i) => <rect key={i} x={R() * W} y={R() * H} width="1.5" height="1.5" fill="#3b82f6" opacity={R() * 0.5} />)}
      {band(-16, 10, '#22c55e', 0.9)}{band(-6, 8, '#facc15', 0.85)}{band(2, 10, '#16a34a', 0.8)}{band(12, 5, '#ef4444', 0.85)}{band(17, 8, '#f97316', 0.7)}{band(25, 12, '#14532d', 0.7)}
      {cysts.map((c, i) => <ellipse key={i} cx={c.x} cy={y(c.x, -2)} rx={c.w} ry={c.w * 0.45} fill="#020617" />)}
      {label && <text x="8" y="16" fill="#fff" fontSize="12" fontWeight="600">{label}</text>}
    </svg>
  );
}

const thickColor = (v) => (v >= 100 ? '#22c55e' : v >= 85 ? '#84cc16' : v >= 75 ? '#facc15' : v >= 65 ? '#f97316' : '#ef4444');
export function RnflMap({ q, size = 120 }) {
  if (!q) return <svg width={size} height={size}><circle cx={size / 2} cy={size / 2} r={size / 2 - 2} fill="#111827" /></svg>;
  const c = size / 2, r = size / 2 - 2;
  const sectors = [['sup', -135, -45], ['nas', -45, 45], ['inf', 45, 135], ['temp', 135, 225]];
  const arc = (a0, a1, rr) => { const p = (a) => [c + rr * Math.cos((a * Math.PI) / 180), c + rr * Math.sin((a * Math.PI) / 180)]; const [x0, y0] = p(a0), [x1, y1] = p(a1); return `M${c},${c} L${x0},${y0} A${rr},${rr} 0 0 1 ${x1},${y1} Z`; };
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {sectors.map(([k, a0, a1]) => [0, 15, 30, 45, 60, 75].map((s) => <path key={k + s} d={arc(a0 + s, Math.min(a1, a0 + s + 15), r)} fill={thickColor(q[k] + (s % 30 === 0 ? 4 : -3))} />))}
      <circle cx={c} cy={c} r={r * 0.42} fill="none" stroke="#fbbf24" strokeWidth={r * 0.14} opacity="0.6" />
      <circle cx={c} cy={c} r={r * 0.3} fill="#7f1d1d" /><circle cx={c} cy={c} r={r * 0.18} fill="#0b0b0b" />
    </svg>
  );
}

export function VisualField({ md = -1, size = 120, seed = 'vf', eye = 'OD' }) {
  const R = prng(seed + eye); const n = 10, cell = (size - 4) / n, c = size / 2;
  const sev = Math.min(1, Math.max(0, -md / 10));
  const cells = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = 2 + i * cell, y = 2 + j * cell, cx = x + cell / 2 - c, cy = y + cell / 2 - c;
    if (Math.hypot(cx, cy) > c - 2) continue;
    const ang = Math.atan2(cy, cx), dist = Math.hypot(cx, cy) / c;
    const arcuate = cy < 0 && dist > 0.3 && dist < 0.85 && Math.abs(ang + Math.PI / 2) < 1.3 ? 1 : 0;
    const v = Math.min(1, arcuate * sev * 1.6 + R() * 0.25 + (dist > 0.85 ? sev * 0.5 : 0));
    cells.push(<rect key={`${i}-${j}`} x={x} y={y} width={cell - 0.6} height={cell - 0.6} fill={`rgb(${255 - v * 235},${255 - v * 235},${255 - v * 235})`} />);
  }
  return <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ background: '#f8fafc', borderRadius: 8 }}>{cells}<line x1={c} x2={c} y1="2" y2={size - 2} stroke="#475569" /><line y1={c} y2={c} x1="2" x2={size - 2} stroke="#475569" /></svg>;
}

export function TopoMap({ cyl = -0.8, axis = 180, size = 120 }) {
  const c = size / 2; const cols = ['#1e3a8a', '#2563eb', '#06b6d4', '#22c55e', '#a3e635', '#facc15', '#f97316', '#ef4444'];
  const e = 1 + Math.min(0.5, Math.abs(cyl) * 0.18);
  return <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}><circle cx={c} cy={c} r={c - 1} fill="#0b0b5a" />{cols.map((col, i) => { const rr = (c - 2) * (1 - i / cols.length); return <ellipse key={i} cx={c} cy={c} rx={rr} ry={rr / e} fill={col} transform={`rotate(${axis} ${c} ${c})`} />; })}</svg>;
}

export function EyePhoto({ grade = 2, size = 150, eye = 'OD' }) {
  const id = useId().replace(/:/g, '');
  const w = size * 1.35, h = size, cx = w / 2, cy = h / 2;
  const op = Math.min(0.85, 0.15 + grade * 0.18);
  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} style={{ display: 'block', background: '#1a0d08' }}>
      <defs>
        <radialGradient id={`s${id}`}><stop offset="0" stopColor="#f5e6dc" /><stop offset="1" stopColor="#b5786a" /></radialGradient>
        <radialGradient id={`i${id}`}><stop offset="0.45" stopColor="#3b2414" /><stop offset="0.8" stopColor="#6b4a2a" /><stop offset="1" stopColor="#2a180c" /></radialGradient>
        <radialGradient id={`l${id}`}><stop offset="0" stopColor={`rgba(235,220,170,${op})`} /><stop offset="0.7" stopColor={`rgba(190,180,150,${op * 0.8})`} /><stop offset="1" stopColor="rgba(20,20,20,0.9)" /></radialGradient>
      </defs>
      <ellipse cx={cx} cy={cy} rx={w * 0.48} ry={h * 0.42} fill={`url(#s${id})`} />
      <circle cx={cx} cy={cy} r={h * 0.36} fill={`url(#i${id})`} />
      <circle cx={cx} cy={cy} r={h * 0.2} fill="#050505" /><circle cx={cx} cy={cy} r={h * 0.2} fill={`url(#l${id})`} />
      <circle cx={cx - h * 0.08} cy={cy - h * 0.1} r={h * 0.03} fill="#fff" opacity="0.8" />
    </svg>
  );
}

export function UbmScan({ height = 100 }) {
  return <svg width="100%" height={height} viewBox="0 0 300 100" preserveAspectRatio="none" style={{ display: 'block', background: '#000' }}><path d="M10,90 Q150,-10 290,90" stroke="#d4d4d4" strokeWidth="5" fill="none" opacity="0.8" /><path d="M40,92 Q150,30 260,92" stroke="#a3a3a3" strokeWidth="3" fill="none" opacity="0.6" /><path d="M60,80 Q100,60 130,78 M170,78 Q200,60 240,80" stroke="#e5e5e5" strokeWidth="4" fill="none" /><rect x="0" y="0" width="300" height="100" fill="url(#none)" /></svg>;
}
