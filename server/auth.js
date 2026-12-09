// Authentication & role-based access control.
// Users live in their own file (data/users.json) so "Reset Demo Data" never wipes staff accounts.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { AsyncLocalStorage } = require('async_hooks');

const FILE = path.join(__dirname, 'data', 'users.json');
const TOKEN_HOURS = 12;
const als = new AsyncLocalStorage();

const ROLES = {
  admin: 'Administrator',
  doctor: 'Doctor',
  nurse: 'Nurse',
  optometrist: 'Optometrist',
  lab: 'Lab / Diagnostics',
  cashier: 'Cashier / Billing',
  pharmacist: 'Pharmacist',
  frontdesk: 'Front Office',
};

// Who may change (POST/PATCH/DELETE) each area. Admin may change everything. Reads are open to every signed-in role.
const WRITE = {
  patients: ['frontdesk', 'doctor', 'nurse'],
  visits: ['frontdesk', 'nurse', 'doctor', 'optometrist'],
  appointments: ['frontdesk', 'doctor', 'nurse'],
  screenings: ['nurse', 'optometrist', 'doctor'],
  refractions: ['optometrist', 'doctor'],
  consultations: ['doctor'],
  diagnostics: ['lab', 'doctor'],
  prescriptions: ['doctor', 'pharmacist'],
  'prescriptions/dispense': ['pharmacist'],
  invoices: ['cashier'],
  claims: ['cashier'],
  surgeries: ['doctor', 'nurse'],
  admissions: ['nurse', 'doctor', 'cashier'],
  beds: ['nurse'],
  nursingTasks: ['nurse'],
  inventory: ['pharmacist'],
  purchaseOrders: ['pharmacist'],
  opticalOrders: ['optometrist', 'cashier'],
  messages: Object.keys(ROLES),
  ai: Object.keys(ROLES),
  queue: ['frontdesk', 'nurse', 'doctor', 'optometrist', 'lab', 'pharmacist', 'cashier'],
  frontdesk: ['frontdesk', 'nurse'],
  'vision-tests': ['nurse', 'optometrist', 'doctor'],
  'chart-state': ['nurse', 'optometrist', 'doctor'],
  doctors: [], settings: [], reset: [], agents: [], users: [], vendors: [],
};
const ADMIN_READ_ONLY = ['users'];

const DEMO = [
  ['admin', 'admin123', 'Admin – Hospital Manager', 'admin'],
  ['doctor', 'doctor123', 'Dr. Arjun Kumar', 'doctor', 'D1'],
  ['nurse', 'nurse123', 'Sr. Priya Nurse', 'nurse'],
  ['optom', 'optom123', 'Karthik Optometrist', 'optometrist'],
  ['lab', 'lab123', 'Ramesh Lab Technician', 'lab'],
  ['cashier', 'cashier123', 'Divya Cashier', 'cashier'],
  ['pharma', 'pharma123', 'Suresh Pharmacist', 'pharmacist'],
  ['front', 'front123', 'Anitha Front Office', 'frontdesk'],
];

let state = null;
function hash(pw, salt = crypto.randomBytes(16).toString('hex')) { return `${salt}:${crypto.scryptSync(pw, salt, 32).toString('hex')}`; }
function verify(pw, stored) { const [salt, h] = stored.split(':'); const a = Buffer.from(h, 'hex'); const b = crypto.scryptSync(pw, salt, 32); return a.length === b.length && crypto.timingSafeEqual(a, b); }
function save() { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(state, null, 1)); }
function load() {
  if (state) return state;
  if (fs.existsSync(FILE)) state = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  else {
    state = { secret: crypto.randomBytes(32).toString('hex'), users: DEMO.map(([username, pw, name, role, doctorId], i) => ({ id: 'U' + (i + 1), username, name, role, doctorId: doctorId || null, active: true, password: hash(pw), createdAt: new Date().toISOString() })) };
    save();
  }
  return state;
}
const publicUser = (u) => u && { id: u.id, username: u.username, name: u.name, role: u.role, roleLabel: ROLES[u.role], doctorId: u.doctorId, active: u.active, lastLogin: u.lastLogin || null };
const secret = () => process.env.AUTH_SECRET || load().secret;

function sign(user) {
  const body = Buffer.from(JSON.stringify({ uid: user.id, exp: Date.now() + TOKEN_HOURS * 3600e3 })).toString('base64url');
  return `${body}.${crypto.createHmac('sha256', secret()).update(body).digest('base64url')}`;
}
function decode(token) {
  if (!token) return null;
  const [body, sig] = String(token).split('.');
  if (!body || !sig) return null;
  const good = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  const p = JSON.parse(Buffer.from(body, 'base64url').toString());
  if (p.exp < Date.now()) return null;
  const u = load().users.find((x) => x.id === p.uid);
  return u && u.active ? u : null;
}

function canWrite(role, method, url) {
  if (role === 'admin') return true;
  const parts = url.replace(/^\/api\//, '').split('?')[0].split('/');
  const col = parts[0];
  if (col === 'prescriptions' && parts[2] === 'dispense') return WRITE['prescriptions/dispense'].includes(role);
  if (col === 'admissions' && method === 'PATCH' && role === 'cashier') return true; // billing clearance on discharge checklist
  return (WRITE[col] || []).includes(role);
}

// Express middleware: everything under /api needs a valid token except login.
function middleware(req, res, next) {
  if (!req.path.startsWith('/api/') || req.path === '/api/auth/login' || req.path === '/api/health' || (req.method === 'GET' && (req.path === '/api/display' || req.path === '/api/chart-state'))) return next();
  const h = req.headers.authorization || '';
  const user = decode(h.startsWith('Bearer ') ? h.slice(7) : req.query.token);
  if (!user) return res.status(401).json({ error: 'Please sign in' });
  if (req.method === 'GET' && ADMIN_READ_ONLY.includes(req.path.split('/')[2]) && user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  if (req.method !== 'GET' && !req.path.startsWith('/api/auth/') && !canWrite(user.role, req.method, req.path)) return res.status(403).json({ error: `Not allowed for ${ROLES[user.role]}` });
  req.user = user;
  als.run(user, next);
}
const currentUser = () => als.getStore() || null;

function routes(app) {
  const attempts = new Map();
  app.post('/api/auth/login', (req, res) => {
    const { username = '', password = '' } = req.body || {};
    const key = req.ip + '|' + username.toLowerCase();
    const a = attempts.get(key) || { n: 0, until: 0 };
    if (a.until > Date.now()) return res.status(429).json({ error: 'Too many attempts. Try again in a minute.' });
    const u = load().users.find((x) => x.username.toLowerCase() === String(username).toLowerCase().trim());
    if (!u || !verify(String(password), u.password)) { a.n++; if (a.n >= 5) { a.until = Date.now() + 60e3; a.n = 0; } attempts.set(key, a); return res.status(401).json({ error: 'Invalid username or password' }); }
    if (!u.active) return res.status(403).json({ error: 'Account disabled – contact admin' });
    attempts.delete(key); u.lastLogin = new Date().toISOString(); save();
    res.json({ token: sign(u), user: publicUser(u) });
  });
  app.get('/api/auth/me', (req, res) => res.json(publicUser(req.user)));
  app.post('/api/auth/password', (req, res) => {
    const { current, next: pw } = req.body || {};
    if (!verify(String(current || ''), req.user.password)) return res.status(400).json({ error: 'Current password is wrong' });
    if (!pw || pw.length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters' });
    req.user.password = hash(pw); save(); res.json({ ok: true });
  });
  // admin user management
  app.get('/api/users', (req, res) => res.json(load().users.map(publicUser)));
  app.post('/api/users', (req, res) => {
    const b = req.body || {}; const s = load();
    if (!b.username || !b.name || !ROLES[b.role]) return res.status(400).json({ error: 'Username, name and a valid role are required' });
    if (!b.password || b.password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
    if (s.users.some((u) => u.username.toLowerCase() === b.username.toLowerCase())) return res.status(409).json({ error: 'Username already exists' });
    const u = { id: 'U' + (Math.max(0, ...s.users.map((x) => +x.id.slice(1))) + 1), username: b.username.trim(), name: b.name.trim(), role: b.role, doctorId: b.doctorId || null, active: true, password: hash(b.password), createdAt: new Date().toISOString() };
    s.users.push(u); save(); res.status(201).json(publicUser(u));
  });
  app.patch('/api/users/:id', (req, res) => {
    const u = load().users.find((x) => x.id === req.params.id); if (!u) return res.status(404).json({ error: 'Not found' });
    const b = req.body || {};
    if (u.id === req.user.id && (b.active === false || (b.role && b.role !== 'admin'))) return res.status(400).json({ error: 'You cannot disable or demote your own account' });
    if (b.name) u.name = b.name; if (b.role && ROLES[b.role]) u.role = b.role; if (typeof b.active === 'boolean') u.active = b.active; if ('doctorId' in b) u.doctorId = b.doctorId;
    if (b.password) { if (b.password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' }); u.password = hash(b.password); }
    save(); res.json(publicUser(u));
  });
}

module.exports = { middleware, routes, currentUser, ROLES, WRITE, load };
