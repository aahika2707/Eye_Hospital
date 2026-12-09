// Token announcements with a female voice (browser speech synthesis – free, works offline on Windows/Edge).
// Settings live per computer in localStorage 'announce': { lang: 'en' | 'ta' | 'both', voiceEn, voiceTa, here }.

const FEMALE = /(female|neerja|heera|pallavi|swara|kalpana|zira|aria|jenny|sonia|libby|natasha|samantha|veena|lekha|susan|hazel|google us english|google uk english female)/i;
const MALE = /(\bmale|ravi|prabhat|valluvar|david|mark|guy|ryan|george|hemant|kumar|rishi|madhur|daniel|alex)/i;

export const loadAnnounce = () => ({ lang: 'en', voiceEn: '', voiceTa: '', here: false, ...JSON.parse(localStorage.getItem('announce') || '{}') });
export const saveAnnounce = (s) => localStorage.setItem('announce', JSON.stringify(s));

/** Voices for a language ('en' | 'ta'), female first. */
export function voicesFor(lang) {
  const all = window.speechSynthesis?.getVoices() || [];
  const score = (v) => (FEMALE.test(v.name) ? 10 : MALE.test(v.name) ? -10 : 0) + (/-IN$/i.test(v.lang) ? 3 : 0) + (/natural|online/i.test(v.name) ? 2 : 0);
  return all.filter((v) => v.lang.toLowerCase().startsWith(lang)).sort((a, b) => score(b) - score(a));
}
export const isFemale = (v) => FEMALE.test(v.name) && !/\bmale\b/i.test(v.name.replace(/female/i, ''));

/** Calls back once the browser has loaded its voice list (it loads late in Chrome/Edge). */
export function onVoices(cb) {
  if (!window.speechSynthesis) return () => {};
  cb(); const h = () => cb(); window.speechSynthesis.addEventListener('voiceschanged', h);
  return () => window.speechSynthesis.removeEventListener('voiceschanged', h);
}

export function chime() { try { const A = new (window.AudioContext || window.webkitAudioContext)(); [880, 660].forEach((fq, i) => { const o = A.createOscillator(); const g = A.createGain(); o.frequency.value = fq; o.connect(g); g.connect(A.destination); g.gain.setValueAtTime(0.25, A.currentTime + i * 0.35); g.gain.exponentialRampToValueAtTime(0.001, A.currentTime + i * 0.35 + 0.5); o.start(A.currentTime + i * 0.35); o.stop(A.currentTime + i * 0.35 + 0.55); }); } catch { /* audio blocked */ } }

function speakOne(text, lang, voiceName) {
  const list = voicesFor(lang); const v = list.find((x) => x.name === voiceName) || list[0];
  const u = new SpeechSynthesisUtterance(text);
  u.lang = v?.lang || (lang === 'ta' ? 'ta-IN' : 'en-IN'); if (v) u.voice = v;
  u.rate = 0.88; u.pitch = v && isFemale(v) ? 1 : 1.25; // no female voice installed → lift the pitch of the default one
  window.speechSynthesis.speak(u);
}

/** "A-095" → "A, 0, 9, 5" so it is read digit by digit. */
const spell = (tok) => String(tok).replace('-', '').split('').join(', ');

export function announce(token, room, s = loadAnnounce()) {
  try {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const tamil = (s.lang === 'ta' || s.lang === 'both') && voicesFor('ta').length > 0; // no Tamil voice installed → English only (an English voice garbles Tamil text)
    if (s.lang === 'en' || s.lang === 'both' || (s.lang === 'ta' && !tamil)) { speakOne(`Token number ${spell(token)}. Please go to ${room}.`, 'en', s.voiceEn); }
    if (tamil) { speakOne(`டோக்கன் எண் ${spell(token)}. ${room} க்கு செல்லவும்.`, 'ta', s.voiceTa); }
  } catch { /* no speech */ }
}
export function callOut(token, room, s) { chime(); setTimeout(() => announce(token, room, s), 900); }
