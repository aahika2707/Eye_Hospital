// What a technician types from each machine's report, with the range a real value can fall in.
// `normal` is shown as a hint next to the field; values outside [min, max] are rejected as typing mistakes.
const eyeNum = (key, label, unit, min, max, step, normal) => ({ key, label, unit, min, max, step, normal, eyes: true, type: 'number' });
const oneNum = (key, label, unit, min, max, step, normal) => ({ key, label, unit, min, max, step, normal, eyes: false, type: 'number' });

const SCHEMA = {
  'OCT - RNFL': [
    eyeNum('avg', 'Average RNFL', 'µm', 30, 160, 1, '80–110'),
    eyeNum('sup', 'Superior', 'µm', 30, 200, 1, '105–145'),
    eyeNum('inf', 'Inferior', 'µm', 30, 200, 1, '110–150'),
    eyeNum('nas', 'Nasal', 'µm', 20, 150, 1, '60–90'),
    eyeNum('temp', 'Temporal', 'µm', 20, 150, 1, '55–85'),
  ],
  'OCT - Macula': [eyeNum('cmt', 'Central macular thickness', 'µm', 120, 900, 1, '220–300')],
  'OCTA - Macula': [eyeNum('cmt', 'Central macular thickness', 'µm', 120, 900, 1, '220–300')],
  'Visual Field (24-2)': [
    eyeNum('md', 'Mean deviation (MD)', 'dB', -35, 5, 0.01, '0 to −2'),
    eyeNum('psd', 'Pattern SD (PSD)', 'dB', 0, 20, 0.01, '< 2'),
    eyeNum('vfi', 'VFI', '%', 0, 100, 1, '> 96'),
  ],
  'Fundus Photography': [
    eyeNum('cdr', 'Cup-disc ratio (C/D)', '', 0, 1, 0.01, '≤ 0.5'),
    { key: 'dr', label: 'Diabetic retinopathy', eyes: true, type: 'select', options: ['none', 'mild', 'moderate', 'severe', 'proliferative'], normal: 'none' },
  ],
  'Biometry (IOL)': [
    eyeNum('al', 'Axial length (AL)', 'mm', 18, 35, 0.01, '22–25'),
    eyeNum('k1', 'K1', 'D', 35, 55, 0.01, '42–45'),
    eyeNum('k2', 'K2', 'D', 35, 55, 0.01, '42–46'),
    eyeNum('acd', 'Anterior chamber depth', 'mm', 1.5, 5, 0.01, '2.8–3.6'),
    eyeNum('lt', 'Lens thickness', 'mm', 2.5, 6.5, 0.01, '3.5–5'),
  ],
  'Corneal Topography': [
    oneNum('k1', 'K1', 'D', 35, 55, 0.01, '42–45'),
    oneNum('k2', 'K2', 'D', 35, 55, 0.01, '42–46'),
    oneNum('cyl', 'Corneal cylinder', 'D', -10, 0, 0.01, '0 to −1'),
    oneNum('axis', 'Axis', '°', 0, 180, 1, ''),
  ],
  Pachymetry: [oneNum('od', 'OD central corneal thickness', 'µm', 350, 750, 1, '500–570'), oneNum('os', 'OS central corneal thickness', 'µm', 350, 750, 1, '500–570')],
  UBM: [{ key: 'summary', label: 'Finding', type: 'text', eyes: false }, oneNum('acd', 'Anterior chamber depth', 'mm', 1.5, 5, 0.01, '2.8–3.6')],
  'B-Scan': [{ key: 'summary', label: 'Finding', type: 'text', eyes: false }],
};
const schemaOf = (test) => SCHEMA[test] || [{ key: 'summary', label: 'Finding', type: 'text', eyes: false }];

/** Checks and converts what was typed. Returns { results } or { errors: [...] }. */
function clean(test, input) {
  const errors = []; const out = {};
  const one = (f, v, where) => {
    const name = `${where ? where.toUpperCase() + ' ' : ''}${f.label}`;
    if (f.type === 'text') { const t = String(v ?? '').trim(); if (!t) errors.push(`${name} is required`); return t.slice(0, 500); }
    if (f.type === 'select') { if (!f.options.includes(v)) errors.push(`${name}: choose a value`); return v; }
    if (v === '' || v == null || Number.isNaN(+v)) { errors.push(`${name} is required`); return null; }
    const n = +v; if (n < f.min || n > f.max) errors.push(`${name} ${n}${f.unit ? ' ' + f.unit : ''} is outside ${f.min}–${f.max} – please re-check the report`);
    return n;
  };
  for (const f of schemaOf(test)) {
    if (f.eyes) ['od', 'os'].forEach((e) => { out[e] = out[e] || {}; out[e][f.key] = one(f, input?.[e]?.[f.key], e); });
    else out[f.key] = one(f, input?.[f.key]);
  }
  return errors.length ? { errors } : { results: out };
}

module.exports = { SCHEMA, schemaOf, clean };
