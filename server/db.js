const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, 'data', 'db.json');
let db = null;
let timer = null;

function write() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(db));
}

function load() {
  if (fs.existsSync(FILE)) {
    db = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } else {
    db = require('./seed')();
    write();
  }
  return db;
}

function save() {
  clearTimeout(timer);
  timer = setTimeout(write, 250);
}

function reset() {
  delete require.cache[require.resolve('./seed')];
  db = require('./seed')();
  write();
  return db;
}

function get() {
  return db || load();
}

function nextId(counter, prefix, pad = 0) {
  const d = get();
  d.counters[counter] = (d.counters[counter] || 0) + 1;
  return prefix + String(d.counters[counter]).padStart(pad, '0');
}

module.exports = { get, load, save, reset, nextId };
