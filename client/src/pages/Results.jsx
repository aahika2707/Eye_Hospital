import { useState } from 'react';
import * as I from 'lucide-react';
import { api, useApi, useApp, getToken } from '../api';
import { Modal, Btn, Finding, Loading } from '../components/ui';

/** Opens the machine report attached to a test (PDF / image) in a new tab. */
export async function openReport(diagId) {
  const w = window.open('', '_blank');
  const r = await fetch(`/api/diagnostics/${diagId}/report`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!r.ok) { w?.close(); alert('No report attached'); return; }
  const url = URL.createObjectURL(await r.blob());
  if (w) w.location.href = url; else window.open(url, '_blank');
}

const outside = (f, v) => v !== '' && v != null && f.type === 'number' && (+v < f.min || +v > f.max);

/** Technician types the values printed on the machine report; optional PDF / photo of the report is attached. */
export function ResultEntry({ test, onClose, onDone }) {
  const { run } = useApp();
  const [schema] = useApi('/diagnostic-schema');
  const [v, setV] = useState({ od: {}, os: {} });
  const [remarks, setRemarks] = useState('');
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState([]);
  if (!schema) return <Modal title={`${test.test} – enter results`} icon={I.ClipboardPen} onClose={onClose}><Loading /></Modal>;
  const fields = schema[test.test] || [{ key: 'summary', label: 'Finding', type: 'text', eyes: false }];
  const eyeF = fields.filter((f) => f.eyes); const oneF = fields.filter((f) => !f.eyes);
  const setE = (e, k, x) => { setErrors([]); setV((o) => ({ ...o, [e]: { ...o[e], [k]: x } })); };
  const pick = (ev) => {
    const f = ev.target.files[0]; if (!f) return;
    if (f.size > 5 * 1024 * 1024) { setErrors(['Report file is too large (max 5 MB)']); return; }
    const rd = new FileReader(); rd.onload = () => setFile({ name: f.name, data: rd.result }); rd.readAsDataURL(f);
  };
  const input = (f, val, on) => f.type === 'select'
    ? <select className="inp" value={val ?? ''} onChange={(e) => on(e.target.value)}><option value="">–</option>{f.options.map((o) => <option key={o}>{o}</option>)}</select>
    : f.type === 'text' ? <input className="inp" value={val ?? ''} onChange={(e) => on(e.target.value)} placeholder="As written on the report" />
      : <input className={`inp ${outside(f, val) ? 'bad-inp' : ''}`} type="number" step={f.step} min={f.min} max={f.max} value={val ?? ''} onChange={(e) => on(e.target.value)} />;
  const save = async (demo) => {
    const results = { ...v }; oneF.forEach((f) => { results[f.key] = v[f.key]; });
    try {
      await api.post(`/diagnostics/${test.id}/status`, demo ? { status: 'completed', demo: true } : { status: 'completed', results, report: file, remarks });
      run(async () => true, demo ? `${test.test} – DEMO values saved (not for real patients)` : `${test.test} results saved & AI-analysed`);
      onDone?.(); onClose();
    } catch (e) { setErrors([e.message]); }
  };
  return (
    <Modal title={`${test.test} – enter machine results`} icon={I.ClipboardPen} onClose={onClose} width={720}>
      <div className="small muted mb">Type the values exactly as printed on the machine report. Attach the report (PDF / photo) so the doctor can see the original.</div>
      {eyeF.length > 0 && <table className="t mb"><thead><tr><th>Parameter</th><th>OD (Right)</th><th>OS (Left)</th><th>Normal</th></tr></thead><tbody>
        {eyeF.map((f) => <tr key={f.key}><td>{f.label}{f.unit ? <span className="muted small"> ({f.unit})</span> : ''}</td>
          {['od', 'os'].map((e) => <td key={e}>{input(f, v[e][f.key], (x) => setE(e, f.key, x))}</td>)}<td className="small muted">{f.normal || ''}</td></tr>)}
      </tbody></table>}
      {oneF.length > 0 && <div className="grid g2 mb">{oneF.map((f) => <label key={f.key} className="field"><span>{f.label}{f.unit ? ` (${f.unit})` : ''}{f.normal ? <span className="muted"> · normal {f.normal}</span> : ''}</span>{input(f, v[f.key], (x) => { setErrors([]); setV((o) => ({ ...o, [f.key]: x })); })}</label>)}</div>}
      <label className="field mb"><span>Remarks (optional)</span><input className="inp" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Signal strength, artefacts, patient co-operation…" /></label>
      <div className="row mb" style={{ gap: 10 }}>
        <label className="btn sm" style={{ cursor: 'pointer' }}><I.Paperclip size={15} />{file ? 'Change report' : 'Attach report (PDF / image)'}<input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" style={{ display: 'none' }} onChange={pick} /></label>
        {file && <span className="small"><I.FileCheck2 size={14} className="green" /> {file.name} <a style={{ cursor: 'pointer' }} onClick={() => setFile(null)}>remove</a></span>}
      </div>
      {fields.some((f) => f.eyes ? ['od', 'os'].some((e) => outside(f, v[e][f.key])) : outside(f, v[f.key])) && <Finding level="warn">A value is outside the possible range – check for a typing mistake.</Finding>}
      {errors.map((x) => <Finding key={x} level="high">{x}</Finding>)}
      <div className="row between mt">
        <Btn ghost sm icon={I.FlaskConical} title="Fills random sample values – only for demos and training" onClick={() => save(true)}>Demo values (training only)</Btn>
        <div className="row"><Btn onClick={onClose}>Cancel</Btn><Btn primary icon={I.Check} onClick={() => save(false)}>Save results</Btn></div>
      </div>
    </Modal>
  );
}
