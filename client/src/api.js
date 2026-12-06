import { useCallback, useEffect, useRef, useState, createContext, useContext } from 'react';

export const getToken = () => localStorage.getItem('token');
export function logout() { localStorage.removeItem('token'); localStorage.removeItem('user'); es?.close(); window.location.href = '/'; }
async function request(method, url, body) {
  const t = getToken();
  const res = await fetch('/api' + url, { method, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (res.status === 401 && t && url !== '/auth/login') { logout(); throw new Error('Session expired – please sign in again'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}
export const api = {
  get: (u) => request('GET', u),
  post: (u, b) => request('POST', u, b || {}),
  patch: (u, b) => request('PATCH', u, b),
  del: (u) => request('DELETE', u),
};

// ---- realtime: one EventSource, many listeners ----
const listeners = new Set();
let es;
let live = false;
const liveListeners = new Set();
function ensureStream() {
  if (es) return;
  if (!getToken()) return;
  es = new EventSource('/api/events?token=' + encodeURIComponent(getToken()));
  // free the connection immediately on navigation/reload so it never blocks other requests
  window.addEventListener('pagehide', () => { es?.close(); es = null; }, { once: true });
  es.onopen = () => { live = true; liveListeners.forEach((f) => f(true)); };
  es.onerror = () => { live = false; liveListeners.forEach((f) => f(false)); };
  let t;
  es.onmessage = () => { clearTimeout(t); t = setTimeout(() => listeners.forEach((f) => f()), 120); };
}
export function useLive() {
  const [v, setV] = useState(live);
  useEffect(() => { ensureStream(); liveListeners.add(setV); return () => liveListeners.delete(setV); }, []);
  return v;
}

/** Fetches `path` and re-fetches automatically whenever the server reports a change. */
export function useApi(path, { interval } = {}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const pathRef = useRef(path);
  pathRef.current = path;
  const load = useCallback(() => {
    if (!path) return Promise.resolve();
    return api.get(path).then((d) => { if (pathRef.current === path) { setData(d); setError(null); } }).catch((e) => setError(e.message));
  }, [path]);
  useEffect(() => {
    if (!path) { setData(null); return; }
    ensureStream();
    load();
    listeners.add(load);
    const iv = interval ? setInterval(load, interval) : null;
    return () => { listeners.delete(load); if (iv) clearInterval(iv); };
  }, [load, path, interval]);
  return [data, load, error];
}

/** Ticks every `ms` so time-based values (wait times, clocks) stay current. */
export function useNow(ms = 30000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(i); }, [ms]);
  return now;
}

// ---- app context: bootstrap data, selected patient, toasts ----
export const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

// ---- formatters ----
export const inr = (n) => '₹' + Math.round(n || 0).toLocaleString('en-IN');
export const inrShort = (n) => (n >= 1e7 ? `₹${(n / 1e7).toFixed(2)} Cr` : n >= 1e5 ? `₹${(n / 1e5).toFixed(1)} L` : inr(n));
export const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '–');
export const fmtDate = (iso) => (iso ? new Date(iso.length === 10 ? iso + 'T00:00' : iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '–');
export const fmtDay = (iso) => (iso ? new Date(iso.length === 10 ? iso + 'T00:00' : iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '–');
export const minsSince = (iso, now = Date.now()) => Math.max(0, Math.round((now - new Date(iso)) / 60000));
export const ageOf = (dob) => (dob ? Math.floor((Date.now() - new Date(dob)) / 31557600000) : '–');
export const pct = (a, b) => (b ? Math.round(((a - b) / b) * 100) : a ? 100 : 0);
export const todayStr = () => new Date().toLocaleDateString('en-CA');
export const addDays = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA');
