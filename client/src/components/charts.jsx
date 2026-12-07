import { useState } from 'react';

export const PALETTE = ['#22d3ee', '#a78bfa', '#facc15', '#22c55e', '#fb923c', '#f472b6', '#60a5fa', '#94a3b8'];

function niceMax(v) { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }

/** Multi-series line chart. series: [{name,color,values:number[]}], labels: string[] */
export function LineChart({ series, labels, height = 180, min, max, fmt = (v) => v, area, showDots = true, yTicks = 4, labelEvery }) {
  const [hover, setHover] = useState(null);
  const W = 600, H = height, pl = 40, pr = 12, pt = 12, pb = 26;
  const all = series.flatMap((s) => s.values).filter((v) => v != null);
  if (!all.length) return <div className="empty">No data</div>;
  const lo = min ?? Math.min(0, ...all);
  const hi = max ?? niceMax(Math.max(...all) * 1.08);
  const n = labels.length;
  const x = (i) => pl + (n <= 1 ? (W - pl - pr) / 2 : (i * (W - pl - pr)) / (n - 1));
  const y = (v) => pt + (H - pt - pb) * (1 - (v - lo) / (hi - lo || 1));
  const every = labelEvery || Math.max(1, Math.ceil(n / 7));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height }} onMouseLeave={() => setHover(null)}>
      {Array.from({ length: yTicks + 1 }, (_, i) => { const v = lo + ((hi - lo) * i) / yTicks; return <g key={i}><line x1={pl} x2={W - pr} y1={y(v)} y2={y(v)} stroke="rgba(148,163,184,0.12)" /><text x={pl - 6} y={y(v) + 4} fill="#8aa4bf" fontSize="11" textAnchor="end">{fmt(Math.round(v * 10) / 10)}</text></g>; })}
      {labels.map((l, i) => i % every === 0 || i === n - 1 ? <text key={i} x={x(i)} y={H - 6} fill="#8aa4bf" fontSize="11" textAnchor="middle">{l}</text> : null)}
      {series.map((s, si) => {
        const pts = s.values.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean);
        const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ');
        return (
          <g key={si}>
            {area && pts.length > 1 && <path d={`${d} L${pts.at(-1)[0]},${y(lo)} L${pts[0][0]},${y(lo)} Z`} fill={s.color} opacity="0.13" className="area-in" />}
            <path d={d} pathLength="1" className="line-draw" fill="none" stroke={s.color} strokeWidth="2.4" style={{ filter: `drop-shadow(0 0 4px ${s.color}88)` }} />
            {showDots && pts.length < 40 && pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="3.6" fill={s.color} />)}
          </g>
        );
      })}
      {labels.map((_, i) => <rect key={i} x={x(i) - (W - pl - pr) / n / 2} y={pt} width={(W - pl - pr) / Math.max(1, n)} height={H - pt - pb} fill="transparent" onMouseEnter={() => setHover(i)} />)}
      {hover != null && (
        <g pointerEvents="none">
          <line x1={x(hover)} x2={x(hover)} y1={pt} y2={H - pb} stroke="rgba(255,255,255,0.25)" strokeDasharray="3 3" />
          <rect x={Math.min(x(hover) + 8, W - 150)} y={pt} width="140" height={20 + series.length * 16} rx="6" fill="#0a1d33" stroke="rgba(34,211,238,0.4)" />
          <text x={Math.min(x(hover) + 16, W - 142)} y={pt + 15} fill="#fff" fontSize="12" fontWeight="600">{labels[hover]}</text>
          {series.map((s, si) => <text key={si} x={Math.min(x(hover) + 16, W - 142)} y={pt + 31 + si * 16} fill={s.color} fontSize="12">{s.name}: {s.values[hover] == null ? '–' : fmt(s.values[hover])}</text>)}
        </g>
      )}
    </svg>
  );
}

export function Legend({ items }) {
  return <div className="row wrap small" style={{ gap: 14 }}>{items.map((it) => <span key={it.name || it.label} className="row" style={{ gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: '50%', background: it.color }} />{it.name || it.label}{it.value != null && <b style={{ marginLeft: 4 }}>{it.value}</b>}</span>)}</div>;
}

/** Donut chart. data: [{label, value, color}] */
export function Donut({ data, size = 150, thickness = 18, center, sub }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const r = (size - thickness) / 2, c = 2 * Math.PI * r;
  let off = 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flex: 'none' }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(148,163,184,0.12)" strokeWidth={thickness} />
      {data.map((d, i) => { const len = (d.value / total) * c; const el = <circle key={i} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={d.color || PALETTE[i % PALETTE.length]} strokeWidth={thickness} strokeDasharray={`${Math.max(0, len - 2)} ${c}`} strokeDashoffset={-off} className="donut-seg" transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ filter: `drop-shadow(0 0 3px ${d.color || PALETTE[i]}66)` }}><title>{d.label}: {d.value}</title></circle>; off += len; return el; })}
      <text x="50%" y={sub ? '47%' : '53%'} textAnchor="middle" fill="var(--text)" fontSize={size / 6.5} fontWeight="700">{center}</text>
      {sub && <text x="50%" y="62%" textAnchor="middle" fill="var(--muted)" fontSize={size / 12}>{sub}</text>}
    </svg>
  );
}

/** Single-value ring (percentage). */
export function Ring({ value, size = 120, color = '#22d3ee', label, sub, thickness = 12 }) {
  return <Donut size={size} thickness={thickness} data={[{ value: Math.max(0, value), color }, { value: Math.max(0, 100 - value), color: 'rgba(148,163,184,0.12)' }]} center={label ?? `${Math.round(value)}%`} sub={sub} />;
}

/** Semi-circle gauge 0-100 */
export function Gauge({ value, label, sub, size = 200 }) {
  const r = size / 2 - 14, cx = size / 2, cy = size / 2 + 4;
  const arc = (a0, a1) => { const p = (a) => [cx + r * Math.cos(Math.PI * (1 - a)), cy - r * Math.sin(Math.PI * (1 - a))]; const [x0, y0] = p(a0), [x1, y1] = p(a1); return `M${x0},${y0} A${r},${r} 0 0 1 ${x1},${y1}`; };
  const v = Math.max(0, Math.min(100, value)) / 100;
  const nx = cx + (r - 18) * Math.cos(Math.PI * (1 - v)), ny = cy - (r - 18) * Math.sin(Math.PI * (1 - v));
  return (
    <svg width={size} height={size * 0.68} viewBox={`0 0 ${size} ${size * 0.68}`}>
      <defs><linearGradient id="gg" x1="0" x2="1"><stop offset="0" stopColor="#22c55e" /><stop offset="0.5" stopColor="#facc15" /><stop offset="1" stopColor="#f43f5e" /></linearGradient></defs>
      <path d={arc(0, 1)} stroke="rgba(148,163,184,0.15)" strokeWidth="16" fill="none" strokeLinecap="round" />
      <path d={arc(0, Math.max(0.01, v))} stroke="url(#gg)" strokeWidth="16" fill="none" strokeLinecap="round" />
      <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="var(--text)" strokeWidth="3" strokeLinecap="round" />
      <circle cx={cx} cy={cy} r="5" fill="var(--text)" />
      <text x={cx} y={cy - r / 2.6} textAnchor="middle" fill="var(--text)" fontSize="16" fontWeight="700">{label}</text>
      {sub && <text x={cx} y={cy - r / 2.6 + 18} textAnchor="middle" fill="var(--muted)" fontSize="13">{sub}</text>}
    </svg>
  );
}

/** Stacked bar chart. rows: [{label, ...keys}] */
export function StackedBars({ rows, keys, colors = PALETTE, height = 180 }) {
  const W = 600, H = height, pl = 30, pb = 22, pt = 8;
  const max = niceMax(Math.max(1, ...rows.map((r) => keys.reduce((s, k) => s + (r[k] || 0), 0))));
  const bw = (W - pl) / rows.length;
  const every = Math.max(1, Math.ceil(rows.length / 7));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height }}>
      {[0, 0.5, 1].map((f) => <g key={f}><line x1={pl} x2={W} y1={pt + (H - pt - pb) * (1 - f)} y2={pt + (H - pt - pb) * (1 - f)} stroke="rgba(148,163,184,0.12)" /><text x={pl - 5} y={pt + (H - pt - pb) * (1 - f) + 4} fill="#8aa4bf" fontSize="11" textAnchor="end">{Math.round(max * f)}</text></g>)}
      {rows.map((r, i) => { let acc = 0; return <g key={i}>{keys.map((k, ki) => { const v = r[k] || 0; const h = (v / max) * (H - pt - pb); const yy = H - pb - acc - h; acc += h; return v ? <rect key={k} x={pl + i * bw + bw * 0.18} y={yy} width={bw * 0.64} height={h} fill={colors[ki % colors.length]} rx="1.5"><title>{r.label} · {k}: {v}</title></rect> : null; })}{i % every === 0 && <text x={pl + i * bw + bw / 2} y={H - 6} fill="#8aa4bf" fontSize="11" textAnchor="middle">{r.short || r.label}</text>}</g>; })}
    </svg>
  );
}

/** Horizontal bar list */
export function HBars({ rows, color = '#22d3ee', fmt = (v) => v, colors }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return <div className="col" style={{ gap: 9 }}>{rows.map((r, i) => <div key={r.label} className="row" style={{ gap: 10 }}><span style={{ width: 150, fontSize: 14 }}>{r.label}</span><div className="progress" style={{ flex: 1, height: 10 }}><div style={{ width: `${(r.value / max) * 100}%`, background: colors ? colors[i % colors.length] : color, boxShadow: `0 0 8px ${colors ? colors[i % colors.length] : color}` }} /></div><span style={{ width: 90, textAlign: 'right', fontSize: 14 }}>{fmt(r.value)}</span></div>)}</div>;
}

/** Funnel */
export function Funnel({ rows }) {
  const colors = ['#0ea5e9', '#14b8a6', '#22c55e', '#a855f7', '#eab308', '#f97316'];
  return <div className="col" style={{ gap: 4, alignItems: 'center' }}>{rows.map((r, i) => <div key={r.label} className="row between" style={{ width: `${100 - i * (50 / rows.length)}%`, background: `linear-gradient(90deg, ${colors[i % colors.length]}cc, ${colors[i % colors.length]}88)`, borderRadius: 4, padding: '6px 14px', fontWeight: 600 }}><span>{r.label}</span><span>{r.value}</span></div>)}</div>;
}

export function Sparkline({ values, color = '#22c55e', w = 90, h = 30 }) {
  if (!values?.length) return null;
  const lo = Math.min(...values), hi = Math.max(...values);
  const pts = values.map((v, i) => `${(i * w) / Math.max(1, values.length - 1)},${h - 3 - ((v - lo) / (hi - lo || 1)) * (h - 6)}`).join(' ');
  return <svg width={w} height={h}><polyline points={pts} fill="none" stroke={color} strokeWidth="2" /></svg>;
}
