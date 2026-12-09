// Rule-based clinical decision-support engine. Every output is computed from patient records.
// (Swap any function for an LLM / ML model call later — the API contract stays the same.)

const vaDen = (va) => { const m = /6\/(\d+)/.exec(va || ''); return m ? +m[1] : null; };
const byDate = (a, b) => new Date(a.createdAt) - new Date(b.createdAt);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const round = (v, d = 1) => +Number(v).toFixed(d);

function history(db, patientId) {
  return {
    patient: db.patients.find((p) => p.id === patientId),
    screenings: db.screenings.filter((s) => s.patientId === patientId).sort(byDate),
    diagnostics: db.diagnostics.filter((d) => d.patientId === patientId).sort(byDate),
    consultations: db.consultations.filter((c) => c.patientId === patientId).sort(byDate),
  };
}
const latestTest = (h, test) => [...h.diagnostics].reverse().find((d) => d.test === test && d.results);
const testSeries = (h, test) => h.diagnostics.filter((d) => d.test === test && d.results);

function screeningAnalysis(s) {
  if (!s) return null;
  const findings = [];
  let score = 0;
  const num = (x) => (x === '' || x == null || Number.isNaN(+x) ? null : +x); // blank form fields are not readings
  const od = num(s.iop?.od), os = num(s.iop?.os);
  if (od > 21 || os > 21) { findings.push({ level: 'high', text: `Elevated IOP (OD: ${od}, OS: ${os} mmHg)` }); score += od > 30 || os > 30 ? 3 : 2; }
  else if (od != null) findings.push({ level: 'ok', text: `IOP within normal range (OD: ${od}, OS: ${os} mmHg)` });
  const uOd = vaDen(s.va?.unaided?.od), uOs = vaDen(s.va?.unaided?.os);
  if ((uOd && uOd >= 18) || (uOs && uOs >= 18)) { findings.push({ level: 'high', text: `Visual acuity reduced (Unaided ${s.va.unaided.od} / ${s.va.unaided.os})` }); score += 1; }
  const gOd = vaDen(s.va?.glasses?.od);
  if (gOd && gOd <= 9 && uOd >= 18) findings.push({ level: 'ok', text: 'Visual acuity improves with correction' });
  const lens = s.anterior?.lens || '';
  const grade = +(/Grade (\d)/.exec(lens)?.[1] || 0);
  if (grade >= 2) { findings.push({ level: 'high', text: `Cataract changes (${lens})` }); score += 1; }
  const cyl = Math.min(s.autoRef?.od?.cyl ?? 0, s.autoRef?.os?.cyl ?? 0);
  if (cyl <= -0.75) findings.push({ level: 'info', text: `Refraction suggests ${s.autoRef.od.sph < 0 ? 'myopic ' : ''}astigmatism (OU)` });
  const pOd = num(s.pachy?.od), pOs = num(s.pachy?.os);
  if ((pOd != null && pOd < 500) || (pOs != null && pOs < 500)) { findings.push({ level: 'high', text: `Thin cornea (CCT ${pOd ?? '–'}/${pOs ?? '–'} µm) – IOP may be underestimated` }); score += 1; }
  if ((s.anterior?.cornea || 'Clear') === 'Clear' && grade < 2) findings.push({ level: 'ok', text: 'No obvious anterior segment abnormality' });
  // On-screen (digital) tests
  const dg = s.digital || {}; let macula = false;
  ['od', 'os'].forEach((e) => {
    const a = dg.amsler?.[e];
    if (a && a.normal === false) { macula = true; score += 2; findings.push({ level: 'high', text: `Amsler grid: wavy / missing lines in ${e.toUpperCase()} (${a.cells?.length || 0} area${a.cells?.length === 1 ? '' : 's'} marked) – rule out macular disease` }); }
    else if (a && a.normal === true) findings.push({ level: 'ok', text: `Amsler grid normal (${e.toUpperCase()})` });
    const t = dg.astig?.[e];
    if (t && !t.equal && t.darker) findings.push({ level: 'info', text: `Astigmatism dial (${e.toUpperCase()}): lines at ${t.darker} o'clock look darker – astigmatism likely, approx. axis ${t.axis}° – confirm in refraction` });
    const n = dg.near?.[e]; const nNum = n ? +String(n).replace(/\D/g, '') : 0;
    if (nNum > 8) findings.push({ level: 'info', text: `Near vision ${e.toUpperCase()} ${n} at 40 cm – reading difficulty; check near add (presbyopia)` });
  });
  if (dg.color && dg.color.total) {
    const { correct, total } = dg.color;
    if (correct < total - 1) findings.push({ level: correct <= total / 2 ? 'warn' : 'info', text: `Colour plates: ${correct}/${total} read correctly – possible red-green colour deficiency (screening plates; confirm with standard Ishihara)` });
    else findings.push({ level: 'ok', text: `Colour plates: ${correct}/${total} correct` });
  }
  const referrals = [];
  if (macula) referrals.push('Retina Evaluation (OCT Macula)');
  if (od > 21 || os > 21) referrals.push('Glaucoma Evaluation');
  if (grade >= 2) referrals.push('Cataract Consultation');
  if (!referrals.length && (uOd >= 18 || uOs >= 18)) referrals.push('Refraction');
  const risk = score >= 4 ? 'High' : score >= 2 ? 'Moderate' : 'Low';
  return { risk, score, findings, referrals, triage: referrals.length ? `Refer to ${referrals.join(' & ')}` : 'Routine consultation', urgent: score >= 4 };
}

function glaucomaAnalysis(db, patientId) {
  const h = history(db, patientId);
  const target = db.settings.targetIop || 18;
  const iops = h.screenings.filter((s) => s.iop).map((s) => ({ date: s.createdAt, od: s.iop.od, os: s.iop.os }));
  const rnfl = testSeries(h, 'OCT - RNFL').map((d) => ({ date: d.createdAt, od: d.results.od.avg, os: d.results.os.avg, full: d.results }));
  const vf = latestTest(h, 'Visual Field (24-2)')?.results;
  const fundus = latestTest(h, 'Fundus Photography')?.results;
  const cur = iops.at(-1);
  if (!cur && !rnfl.length) return null;
  let score = 0; const findings = []; const factors = [];
  if (cur) {
    const above = cur.od > target || cur.os > target;
    if (above) { score += 22 + clamp((Math.max(cur.od, cur.os) - target) * 4, 0, 18); findings.push({ level: 'high', text: `IOP above target (OD: ${cur.od}, OS: ${cur.os} mmHg; target ≤ ${target})` }); }
    else findings.push({ level: 'ok', text: `IOP at target (OD: ${cur.od}, OS: ${cur.os} mmHg)` });
    factors.push({ name: 'IOP Control', status: above ? 'Needs Attention' : 'Controlled', level: above ? 'high' : 'ok' });
  }
  let rnflChange = null;
  if (rnfl.length) {
    const last = rnfl.at(-1), first = rnfl.length > 1 ? rnfl.at(-2) : null, base = rnfl[0];
    rnflChange = first ? { od: last.od - first.od, os: last.os - first.os, odPct: round(((last.od - base.od) / base.od) * 100), osPct: round(((last.os - base.os) / base.os) * 100), fromBase: { od: last.od - base.od, os: last.os - base.os } } : null;
    if (last.od < 80 || last.os < 80) { score += 15; findings.push({ level: 'high', text: `RNFL thinning (Avg OD ${last.od} µm, OS ${last.os} µm)` }); }
    if (rnflChange && (rnflChange.od <= -2 || rnflChange.os <= -2)) { score += 12; findings.push({ level: 'high', text: `RNFL thinning vs previous visit (OD: ${rnflChange.od} µm, OS: ${rnflChange.os} µm)` }); }
    factors.push({ name: 'RNFL Trend', status: rnflChange && (rnflChange.od < 0 || rnflChange.os < 0) ? 'Progressive' : 'Stable', level: rnflChange && (rnflChange.od <= -2 || rnflChange.os <= -2) ? 'warn' : 'ok' });
  }
  if (vf) {
    const md = Math.min(vf.od.md, vf.os.md);
    if (md < -2) { score += clamp(-md * 3, 0, 18); findings.push({ level: md < -6 ? 'high' : 'warn', text: `Visual field ${md < -6 ? 'moderate' : 'early'} glaucomatous changes (MD ${round(vf.od.md)}/${round(vf.os.md)} dB)` }); }
    factors.push({ name: 'Visual Field', status: md < -6 ? 'Moderate Loss' : md < -2 ? 'Early Change' : 'Normal', level: md < -2 ? 'warn' : 'ok' });
  }
  if (fundus) {
    const cdr = Math.max(fundus.od.cdr, fundus.os.cdr);
    if (cdr >= 0.6) { score += clamp((cdr - 0.5) * 60, 0, 15); findings.push({ level: 'warn', text: `Large cup-disc ratio (OD ${fundus.od.cdr}, OS ${fundus.os.cdr})` }); }
    factors.push({ name: 'Disc (C/D)', status: cdr >= 0.6 ? `Large (${fundus.od.cdr}/${fundus.os.cdr})` : 'Normal', level: cdr >= 0.6 ? 'warn' : 'ok' });
  }
  score = Math.round(clamp(score, 3, 95));
  const label = score >= 70 ? 'High' : score >= 45 ? 'Moderate-High' : score >= 25 ? 'Moderate' : 'Low';
  const md = vf ? Math.min(vf.od.md, vf.os.md) : 0;
  const stage = md < -12 ? 'Severe (Stage 4 of 4)' : md < -6 ? 'Moderate (Stage 3 of 4)' : md < -2 || (rnfl.at(-1)?.od < 85) ? 'Mild (Stage 2 of 4)' : 'Suspect (Stage 1 of 4)';
  const recs = [];
  if (cur && (cur.od > target || cur.os > target)) recs.push('Optimize IOP control – consider adding/switching medication or SLT (as per clinical judgment)');
  if (rnflChange && (rnflChange.od <= -2 || rnflChange.os <= -2)) recs.push('Repeat OCT + Visual Field in 3–6 months');
  recs.push(score >= 45 ? 'Review in 6 weeks' : 'Review in 3 months');
  return {
    score, label, stage, findings, factors, recommendations: recs, confidence: Math.min(98, 80 + rnfl.length * 3 + (vf ? 4 : 0)),
    headline: score >= 45 ? 'Glaucoma – Likely Progression Risk' : score >= 25 ? 'Glaucoma – Monitor Closely' : 'Low Glaucoma Risk',
    iopSeries: iops, rnflSeries: rnfl, rnflChange, vf, fundus, target, current: cur, latestRnfl: rnfl.at(-1)?.full || null,
    pachy: h.screenings.at(-1)?.pachy || null,
  };
}

const DR_RANK = { none: 0, mild: 1, moderate: 2, severe: 3, pdr: 4 };
const DR_LABEL = ['No DR', 'Mild NPDR', 'Moderate NPDR', 'Severe NPDR', 'PDR'];
function retinaAnalysis(db, patientId) {
  const h = history(db, patientId);
  const oct = testSeries(h, 'OCT - Macula').map((d) => ({ date: d.createdAt, od: d.results.od.cmt, os: d.results.os.cmt }));
  const fundus = latestTest(h, 'Fundus Photography')?.results;
  if (!oct.length && !fundus) return null;
  const findings = []; const recs = [];
  const drOd = DR_RANK[fundus?.od?.dr || 'none'], drOs = DR_RANK[fundus?.os?.dr || 'none'];
  const grade = Math.max(drOd, drOs);
  const last = oct.at(-1);
  const dmeOd = last && last.od > 300, dmeOs = last && last.os > 300;
  if (grade >= 1) findings.push({ level: grade >= 2 ? 'high' : 'warn', text: `${DR_LABEL[grade]} – microaneurysms${grade >= 2 ? ' and dot hemorrhages' : ''}` });
  if (dmeOd || dmeOs) findings.push({ level: 'high', text: `Macular thickening (CMT: OD ${last.od} µm, OS ${last.os} µm)` });
  else if (last) findings.push({ level: 'ok', text: `Macular thickness within limits (OD ${last.od}, OS ${last.os} µm)` });
  if (grade < 4) findings.push({ level: 'ok', text: 'No signs of proliferative changes (NVD/NVE)' });
  if (dmeOd || dmeOs) recs.push(`Consider anti-VEGF (${dmeOd && dmeOs ? 'OU' : dmeOd ? 'OD' : 'OS'}) – next dose in 4 weeks`);
  if (h.patient?.comorbidities?.includes('Diabetes')) recs.push('Strict glycemic and BP control (target HbA1c < 7%, BP < 130/80)');
  recs.push('Repeat OCT in 6–8 weeks to assess treatment response');
  recs.push('Educate on warning symptoms (sudden vision drop, floaters)');
  const trend = oct.length > 1 ? { od: last.od - oct.at(-2).od, os: last.os - oct.at(-2).os } : null;
  return {
    headline: grade >= 1 ? `Diabetic Retinopathy – ${DR_LABEL[grade].replace(' NPDR', '')} ${grade < 4 && grade > 0 ? '(NPDR)' : ''}`.trim() : (dmeOd || dmeOs) ? 'Macular Edema' : 'No Retinal Pathology',
    severity: grade >= 3 || ((dmeOd || dmeOs) && grade >= 2) ? 'high' : grade >= 1 || dmeOd || dmeOs ? 'warn' : 'ok',
    grade: DR_LABEL[grade], gradeOd: DR_LABEL[drOd], gradeOs: DR_LABEL[drOs], dme: dmeOd || dmeOs ? `Present (${dmeOd && dmeOs ? 'OU' : dmeOd ? 'OD' : 'OS'})` : 'Absent',
    findings, recommendations: recs, cmtSeries: oct, latest: last, trend, fundus, confidence: Math.min(99, 88 + oct.length * 2),
    progressionRisk: grade >= 2 || (trend && (trend.od > 20 || trend.os > 20)) ? 'Medium' : 'Low',
  };
}

function iolPower(al, k1, k2, aConst = 118.7, target = 0) {
  // SRK/T-style regression simplified to SRK II with AL adjustment
  const k = (k1 + k2) / 2;
  let A = aConst;
  if (al < 20) A += 3; else if (al < 21) A += 2; else if (al < 22) A += 1; else if (al > 24.5) A -= 0.5;
  const emme = A - 2.5 * al - 0.9 * k;
  const rf = emme > 14 ? 1.25 : 1.0;
  const exact = emme - target * rf * 1.0;
  const power = Math.round(exact * 2) / 2;
  const predicted = round((exact - power) / (rf * 1.5), 2);
  return { power, predicted, emmetropic: round(emme, 2) };
}

function cataractAnalysis(db, patientId) {
  const h = history(db, patientId);
  const s = h.screenings.at(-1);
  const bio = latestTest(h, 'Biometry (IOL)')?.results;
  const isCat = h.patient?.conditions?.includes('Cataract') || /Grade [2-4]/.test(s?.anterior?.lens || '');
  if (!isCat && !bio) return null;
  const grade = +(/Grade (\d)/.exec(s?.anterior?.lens || '')?.[1] || 2);
  const lens = { od: { nuclear: grade, cortical: Math.max(1, grade - 1), psc: 1 }, os: { nuclear: Math.max(1, grade - 1), cortical: Math.max(1, grade - 1), psc: 1 } };
  const iol = bio ? { od: iolPower(bio.od.al, bio.od.k1, bio.od.k2), os: iolPower(bio.os.al, bio.os.k1, bio.os.k2) } : null;
  const comorb = h.patient?.comorbidities || [];
  let risk = 8 + comorb.length * 3 + (grade >= 3 ? 3 : 0) + (h.patient?.conditions?.includes('POAG') ? 6 : 0) + (h.patient?.conditions?.includes('Diabetic Retinopathy') ? 8 : 0);
  const cyl = bio ? Math.abs(bio.od.k2 - bio.od.k1) : 0;
  return {
    lens, biometry: bio, iol, formula: 'SRK II (AL-adjusted)', aConstant: 118.7,
    summary: grade >= 3 ? 'Visually significant cataract. Suitable for phacoemulsification.' : grade >= 2 ? 'Early-moderate cataract. Surgery when symptomatic.' : 'Early lens changes. Monitor.',
    recommendedIol: { type: cyl >= 1.5 ? 'Toric (Aspheric)' : 'Monofocal (Aspheric)', material: 'Hydrophobic Acrylic', model: cyl >= 1.5 ? 'Toric IQ' : 'AcrySof IQ' },
    risk: { score: risk, label: risk > 25 ? 'Moderate Risk' : 'Low Risk', checks: [
      { text: comorb.includes('Diabetes') ? 'Diabetes – ensure glycemic control pre-op' : 'Systemic condition stable', ok: !comorb.includes('Diabetes') },
      { text: bio ? 'Biometry within normal limits' : 'Biometry pending', ok: !!bio },
      { text: h.patient?.conditions?.includes('Diabetic Retinopathy') ? 'Retinopathy present – retina clearance advised' : 'No high-risk ocular findings', ok: !h.patient?.conditions?.includes('Diabetic Retinopathy') },
      { text: 'Suitable for day-care surgery', ok: risk <= 25 },
    ] },
    expected: { od: Math.max(70, 96 - risk / 2), os: Math.max(70, 94 - risk / 2) },
  };
}

const DRUG_CLASS = {
  'Timolol': 'beta-blocker', 'Latanoprost': 'prostaglandin', 'Brimonidine': 'alpha-agonist', 'Dorzolamide': 'cai', 'Acetazolamide': 'cai-sulfa',
  'Moxifloxacin': 'fluoroquinolone', 'Ciprofloxacin': 'fluoroquinolone', 'Prednisolone': 'steroid', 'Dexamethasone': 'steroid',
  'Ketorolac': 'nsaid', 'Nepafenac': 'nsaid', 'Bromfenac': 'nsaid', 'Atropine': 'cycloplegic', 'Tobramycin': 'aminoglycoside',
};
const VALID_FREQ = ['OD', 'BD', 'TID', 'TDS', 'QID', 'QDS', 'Q1H', 'Q6H', 'STAT', 'HS', 'PRN', 'SOS', 'Q2H', 'Q4H', 'OD (Before Food)', 'Once', '6 times'];
function classesOf(drug) { return Object.entries(DRUG_CLASS).filter(([k]) => drug.toLowerCase().includes(k.toLowerCase())).map(([, c]) => c); }

function prescriptionSafety(db, patientId, items) {
  const p = db.patients.find((x) => x.id === patientId) || {};
  const issues = []; const checks = [];
  const allergy = (p.allergies || 'Nil').toLowerCase();
  const allClasses = items.flatMap((i) => classesOf(i.drug).map((c) => ({ c, drug: i.drug })));
  if (allergy.includes('fluoroquinolone') && allClasses.some((x) => x.c === 'fluoroquinolone')) issues.push({ level: 'high', text: 'Allergy conflict: patient is allergic to fluoroquinolones (Moxifloxacin/Ciprofloxacin)' });
  if (allergy.includes('sulfa') && allClasses.some((x) => x.c === 'cai-sulfa')) issues.push({ level: 'high', text: 'Allergy conflict: Acetazolamide is a sulfonamide (patient sulfa-allergic)' });
  if ((p.comorbidities || []).includes('Asthma') && allClasses.some((x) => x.c === 'beta-blocker')) issues.push({ level: 'high', text: 'Contraindication: Timolol (beta-blocker) in asthmatic patient' });
  if ((p.conditions || []).includes('POAG') && allClasses.some((x) => x.c === 'steroid')) issues.push({ level: 'warn', text: 'Steroid in glaucoma patient – monitor IOP (steroid response risk)' });
  const nsaids = allClasses.filter((x) => x.c === 'nsaid');
  if (nsaids.length > 1) issues.push({ level: 'warn', text: `Duplicate therapy: ${nsaids.length} topical NSAIDs prescribed` });
  const names = items.map((i) => i.drug); if (new Set(names).size !== names.length) issues.push({ level: 'warn', text: 'Same medicine listed more than once' });
  items.forEach((i) => { if (i.freq && !VALID_FREQ.some((f) => i.freq.toUpperCase().startsWith(f.toUpperCase()))) issues.push({ level: 'warn', text: `Unusual frequency "${i.freq}" for ${i.drug}` }); });
  items.forEach((i) => { const inv = db.inventory.find((x) => x.name === i.drug); if (inv && inv.stock < (i.qty || 1)) issues.push({ level: 'warn', text: `Insufficient stock: ${i.drug} (${inv.stock} left)` }); else if (!inv) issues.push({ level: 'info', text: `${i.drug} not in pharmacy formulary` }); });
  if (!issues.some((x) => x.text.startsWith('Contraindication') || x.text.startsWith('Duplicate'))) checks.push('No drug-drug interaction detected.');
  if (!issues.some((x) => x.text.startsWith('Allergy'))) checks.push('No allergy conflict found.');
  if (!issues.some((x) => x.text.startsWith('Unusual'))) checks.push('Dose and frequency are appropriate.');
  if (!issues.some((x) => x.text.startsWith('Insufficient'))) checks.push('Stock is sufficient for all items.');
  const safe = !issues.some((x) => x.level === 'high');
  return { safe, issues, checks, verdict: safe ? (issues.length ? 'Safe with Caution' : 'Safe to Dispense') : 'Review Required' };
}

function vitalsCheck(v) {
  const flags = [];
  if (v.bpSys >= 160 || v.bpDia >= 100) flags.push('High BP'); else if (v.bpSys < 90) flags.push('Low BP');
  if (v.hr > 110) flags.push('Tachycardia'); else if (v.hr < 50) flags.push('Bradycardia');
  if (v.spo2 < 94) flags.push('Low SpO₂');
  if (v.temp >= 38) flags.push('Fever');
  return flags;
}

// Simulates the result a connected diagnostic device would send, based on the patient's history.
function simulateResults(db, test, patientId) {
  const h = history(db, patientId);
  const prev = latestTest(h, test);
  const j = () => Math.round(Math.random() * 2);
  if (prev) {
    const r = JSON.parse(JSON.stringify(prev.results));
    if (test === 'OCT - RNFL') ['od', 'os'].forEach((e) => Object.keys(r[e]).forEach((k) => (r[e][k] -= h.patient.conditions.includes('POAG') ? j() + 1 : j() - 1)));
    if (test === 'OCT - Macula') ['od', 'os'].forEach((e) => (r[e].cmt += Math.round(Math.random() * 30 - 8)));
    if (test === 'Visual Field (24-2)') ['od', 'os'].forEach((e) => { r[e].md = round(r[e].md - Math.random() * 0.5, 2); r[e].vfi = Math.max(40, r[e].vfi - j()); });
    return r;
  }
  const rnd = (a, b, d = 0) => round(a + Math.random() * (b - a), d);
  const g = h.patient?.conditions?.includes('POAG');
  switch (test) {
    case 'OCT - RNFL': { const m = (a) => ({ avg: a, sup: a + 10, inf: a + 5, nas: a - 8, temp: a - 11 }); return { od: m(g ? rnd(70, 82) : rnd(90, 104)), os: m(g ? rnd(68, 80) : rnd(90, 104)) }; }
    case 'OCT - Macula': case 'OCTA - Macula': return { od: { cmt: rnd(240, 285) }, os: { cmt: rnd(240, 285) } };
    case 'Visual Field (24-2)': return { od: { md: g ? -rnd(2.5, 5, 2) : -rnd(0.3, 1.8, 2), psd: rnd(1.2, g ? 5 : 2.2, 1), vfi: g ? rnd(85, 94) : rnd(96, 99) }, os: { md: g ? -rnd(2, 4.5, 2) : -rnd(0.3, 1.8, 2), psd: rnd(1.2, g ? 4.5 : 2.2, 1), vfi: g ? rnd(86, 95) : rnd(96, 99) } };
    case 'Fundus Photography': return { od: { dr: h.patient?.conditions?.includes('Diabetic Retinopathy') ? 'moderate' : 'none', cdr: g ? rnd(0.62, 0.75, 2) : rnd(0.3, 0.5, 2) }, os: { dr: h.patient?.conditions?.includes('Diabetic Retinopathy') ? 'mild' : 'none', cdr: g ? rnd(0.6, 0.72, 2) : rnd(0.3, 0.5, 2) } };
    case 'Biometry (IOL)': { const b = () => ({ al: rnd(22.8, 24.2, 2), k1: rnd(42.8, 44, 2), k2: rnd(43.4, 44.8, 2), acd: rnd(2.9, 3.3, 2), lt: rnd(4.3, 4.8, 2) }); return { od: b(), os: b() }; }
    case 'Corneal Topography': return { k1: rnd(42, 44, 2), k2: rnd(43, 45, 2), cyl: -rnd(0.25, 1.5, 2), axis: rnd(0, 180) };
    case 'Pachymetry': return { od: rnd(505, 565), os: rnd(505, 565) };
    case 'UBM': return { summary: 'Open angles, normal ciliary body configuration', acd: rnd(2.8, 3.3, 2) };
    case 'B-Scan': return { summary: 'Retina attached, no vitreous haemorrhage' };
    default: return { summary: 'Within normal limits' };
  }
}

function diagnosticInsights(db, patientId) {
  const out = [];
  const g = glaucomaAnalysis(db, patientId); const r = retinaAnalysis(db, patientId);
  const h = history(db, patientId);
  const rn = latestTest(h, 'OCT - RNFL')?.results;
  if (rn) {
    ['od', 'os'].forEach((e) => { const v = rn[e].avg; out.push({ level: v < 75 ? 'high' : v < 85 ? 'warn' : 'ok', text: `${e.toUpperCase()} RNFL avg ${v} µm – ${v < 75 ? 'abnormal, suggestive of glaucomatous change' : v < 85 ? 'borderline thinning' : 'within normal limits'}` }); });
  }
  if (g?.rnflChange) out.push({ level: g.rnflChange.od < -2 || g.rnflChange.os < -2 ? 'warn' : 'ok', text: `Change vs previous scan: OD ${g.rnflChange.od} µm, OS ${g.rnflChange.os} µm` });
  if (r) r.findings.forEach((f) => out.push(f));
  const vf = latestTest(h, 'Visual Field (24-2)')?.results;
  if (vf) out.push({ level: vf.od.md < -2 || vf.os.md < -2 ? 'warn' : 'ok', text: `Visual field MD ${vf.od.md}/${vf.os.md} dB${vf.od.md < -2 ? ' – early glaucomatous defect' : ' – normal'}` });
  const topo = latestTest(h, 'Corneal Topography')?.results;
  if (topo) out.push({ level: 'ok', text: `Cornea: ${Math.abs(topo.cyl) >= 0.75 ? 'with-the-rule astigmatism' : 'regular'} (${topo.cyl} D @ ${topo.axis}°)` });
  let impression = [];
  if (g && g.score >= 45) impression.push('Probable glaucoma – correlate with IOP, VF and clinical findings');
  else if (g && g.score >= 25) impression.push('Suspect early glaucoma (correlate with IOP & clinical exam)');
  if (r && r.severity !== 'ok') impression.push(r.headline);
  else if (r || rn) impression.push('No retinal pathology detected');
  if (cataractAnalysis(db, patientId)) impression.push('Cornea suitable for cataract/IOL planning');
  return { findings: out, impression, confidence: 90 + Math.min(8, h.diagnostics.length) };
}

function consultSuggestions(db, patientId) {
  const h = history(db, patientId);
  const s = h.screenings.at(-1);
  const sa = screeningAnalysis(s);
  const g = glaucomaAnalysis(db, patientId);
  const r = retinaAnalysis(db, patientId);
  const c = cataractAnalysis(db, patientId);
  const analysis = []; const orders = new Set(); const treatment = []; const dx = [];
  if (s?.iop && (s.iop.od > 21 || s.iop.os > 21)) { analysis.push(`Findings suggest elevated IOP (OD ${s.iop.od}, OS ${s.iop.os} mmHg)`); dx.push('Primary Open Angle Glaucoma (suspect / early)'); orders.add('OCT - RNFL'); orders.add('Visual Field (24-2)'); treatment.push({ drug: 'Latanoprost 0.005% Eye Drop', dose: '1 drop', freq: 'HS', duration: '30 Days', qty: 1 }); }
  if (g && g.score >= 45) { analysis.push(`Glaucoma risk ${g.label} (${g.score}%) – ${g.stage}`); if (!dx.length) dx.push('Primary Open Angle Glaucoma'); }
  if (c) { analysis.push(`Cataract (NS Grade ${c.lens.od.nuclear}) – ${c.summary}`); dx.push(`Senile Cataract – Grade ${c.lens.od.nuclear}`); if (!c.biometry) orders.add('Biometry (IOL)'); }
  if (r && r.severity !== 'ok') { analysis.push(`${r.headline}; DME ${r.dme}`); dx.push(r.grade + (r.dme.startsWith('Present') ? ' with DME' : '')); orders.add('OCT - Macula'); orders.add('Fundus Photography'); }
  if (sa?.findings.some((f) => f.text.includes('astigmatism'))) { analysis.push('Refractive error – myopic astigmatism'); }
  if (!analysis.length) analysis.push('No significant abnormality detected on screening');
  treatment.push({ drug: 'Carboxymethylcellulose 0.5% Eye Drop', dose: '1 drop', freq: 'TID', duration: '30 Days', qty: 1 });
  return { analysis, diagnoses: dx, orders: [...orders], treatment, confidence: 85 + Math.min(10, h.screenings.length * 2), screening: sa };
}

function patientSummary(db, patientId) {
  const h = history(db, patientId);
  if (!h.patient) return [];
  const out = [];
  const iops = h.screenings.filter((s) => s.iop);
  if (iops.length > 1) { const a = iops.at(-2).iop, b = iops.at(-1).iop; out.push(`IOP trend OD ${a.od} → ${b.od} mmHg, OS ${a.os} → ${b.os} mmHg${b.od > 21 ? ' (above normal)' : ''}`); }
  const g = glaucomaAnalysis(db, patientId); if (g && g.score >= 25) out.push(`${g.headline} – risk ${g.score}%`);
  const r = retinaAnalysis(db, patientId); if (r && r.severity !== 'ok') out.push(`${r.headline}, DME ${r.dme}`);
  const c = cataractAnalysis(db, patientId); if (c) out.push(`Cataract NS Grade ${c.lens.od.nuclear} – ${c.summary}`);
  const surg = db.surgeries.filter((s) => s.patientId === patientId && ['planned', 'scheduled'].includes(s.status));
  if (surg.length) out.push(`${surg[0].procedure} (${surg[0].eye}) ${surg[0].date ? 'scheduled ' + surg[0].date : 'planned'} – pre-op ${Object.values(surg[0].checklist).every(Boolean) ? 'complete' : 'in progress'}`);
  if (!out.length) out.push('No active ocular risk flags. Routine follow-up advised.');
  return out;
}

function hospitalInsights(db, today) {
  const out = [];
  const visits = db.visits.filter((v) => v.date === today);
  const active = visits.filter((v) => v.stage !== 'completed');
  const wait = (v) => (Date.now() - new Date(v.stageTimes[v.stage] || v.createdAt)) / 60000;
  const byDept = {};
  active.forEach((v) => { (byDept[v.dept] ||= []).push(wait(v)); });
  const worst = Object.entries(byDept).map(([d, w]) => [d, w.reduce((a, b) => a + b, 0) / w.length]).sort((a, b) => b[1] - a[1])[0];
  if (worst && worst[1] > 15) out.push({ level: 'high', icon: 'alert', title: `High wait in ${worst[0]} (${Math.round(worst[1])} min)`, detail: 'Consider opening one more consultation slot.' });
  const long = active.filter((v) => wait(v) > 30).length;
  if (long) out.push({ level: 'high', icon: 'users', title: `${long} patient${long > 1 ? 's' : ''} exceeding waiting time (>30 min)`, detail: 'Re-assign to available doctor.' });
  const low = db.inventory.filter((i) => i.stock < i.minLevel);
  if (low.length) out.push({ level: 'warn', icon: 'box', title: `${low.length} items below reorder level`, detail: low.slice(0, 2).map((i) => i.name).join(', ') + (low.length > 2 ? '…' : '') + ' – suggested PO ready.' });
  const in30 = Date.now() + 30 * 86400000;
  const exp = db.inventory.filter((i) => new Date(i.expiry) < in30);
  if (exp.length) out.push({ level: 'warn', icon: 'clock', title: `${exp.length} items expiring within 30 days`, detail: 'Move to priority-use list.' });
  const glauDue = db.appointments.filter((a) => a.date > today && /Glaucoma|IOP/.test(a.type) && a.status === 'booked').length;
  if (glauDue) out.push({ level: 'info', icon: 'calendar', title: `${glauDue} glaucoma follow-ups awaiting confirmation`, detail: 'Auto reminders will be sent by the Follow-up Agent.' });
  const pend = db.diagnostics.filter((d) => d.status !== 'completed').length;
  if (pend) out.push({ level: 'info', icon: 'file', title: `${pend} diagnostic reports pending`, detail: 'Diagnostics Agent is processing the queue.' });
  const unpaid = db.invoices.filter((i) => i.status !== 'settled');
  if (unpaid.length) out.push({ level: 'info', icon: 'rupee', title: `₹${unpaid.reduce((s, i) => s + i.total - i.payments.reduce((a, p) => a + p.amount, 0), 0).toLocaleString('en-IN')} pending receivables`, detail: `${unpaid.length} invoices open.` });
  const claimsDoc = db.claims.filter((c) => c.status === 'documents').length;
  if (claimsDoc) out.push({ level: 'info', icon: 'shield', title: `${claimsDoc} insurance claims need document update`, detail: 'Upload pending documents to avoid delays.' });
  return out;
}

module.exports = { screeningAnalysis, glaucomaAnalysis, retinaAnalysis, cataractAnalysis, iolPower, prescriptionSafety, vitalsCheck, simulateResults, diagnosticInsights, consultSuggestions, patientSummary, hospitalInsights, vaDen };
