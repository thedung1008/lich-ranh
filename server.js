'use strict';
// Lịch rảnh tháng 12: server Node thuần, không cần cài thư viện khi lưu bằng file.
// Nếu đặt biến môi trường DATABASE_URL thì dữ liệu được lưu vào Postgres (cần gói "pg").

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'data.json');
const MAX_PEOPLE = 300;
const MAX_BODY = 10 * 1024;
const TOKEN_RE = /^[a-f0-9]{32,64}$/;
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

const INDEX_HTML = fs.readFileSync(path.join(__dirname, 'public', 'index.html'));

// ---------- kiểm tra dữ liệu ----------
function sanitizeName(s) {
  return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
}
function sanitizeDays(a) {
  if (!Array.isArray(a)) return [];
  const seen = new Set();
  for (const n of a) if (Number.isInteger(n) && n >= 1 && n <= 31) seen.add(n);
  return Array.from(seen).sort((x, y) => x - y);
}

// ---------- nơi lưu dữ liệu ----------
function fileStore(file) {
  return {
    label: 'file ' + file,
    async init() {
      try {
        const j = JSON.parse(fs.readFileSync(file, 'utf8'));
        return Array.isArray(j.people) ? j.people : [];
      } catch (e) {
        return [];
      }
    },
    async save(rec, all) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify({ people: all }));
      fs.renameSync(tmp, file);
    },
  };
}

function pgStore(url) {
  const { Pool } = require('pg');
  const needSsl = process.env.PGSSL === 'require' || /render\.com|neon\.tech|supabase\./.test(url);
  const pool = new Pool({ connectionString: url, ssl: needSsl ? { rejectUnauthorized: false } : false });
  return {
    label: 'Postgres',
    async init() {
      await pool.query(
        'create table if not exists avail (' +
          'token text primary key, pid text not null, name text not null default \'\', ' +
          'days jsonb not null default \'[]\'::jsonb, updated_at bigint not null)'
      );
      const r = await pool.query('select token, pid, name, days, updated_at from avail');
      return r.rows.map((x) => ({ token: x.token, pid: x.pid, name: x.name, days: x.days, updatedAt: Number(x.updated_at) }));
    },
    async save(rec) {
      await pool.query(
        'insert into avail (token, pid, name, days, updated_at) values ($1, $2, $3, $4::jsonb, $5) ' +
          'on conflict (token) do update set name = excluded.name, days = excluded.days, updated_at = excluded.updated_at',
        [rec.token, rec.pid, rec.name, JSON.stringify(rec.days), rec.updatedAt]
      );
    },
  };
}

const store = process.env.DATABASE_URL ? pgStore(process.env.DATABASE_URL) : fileStore(DATA_FILE);
const records = new Map(); // token -> { token, pid, name, days, updatedAt }
let chain = Promise.resolve();
function persist(rec) {
  const p = chain.then(() => store.save(rec, Array.from(records.values())));
  chain = p.catch(() => {});
  return p;
}

// ---------- HTTP ----------
function send(res, status, body, headers) {
  res.writeHead(status, Object.assign({ 'X-Content-Type-Options': 'nosniff' }, headers));
  res.end(body);
}
function sendJson(res, status, obj) {
  send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const pathname = new URL(req.url, 'http://localhost').pathname;

    if (pathname === '/healthz') return send(res, 200, 'ok', { 'Content-Type': 'text/plain' });

    if (pathname === '/' || pathname === '/index.html') {
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
      return send(res, 200, INDEX_HTML, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': CSP,
        'Cache-Control': 'no-cache',
      });
    }

    if (pathname === '/api/data') {
      if (req.method !== 'GET') return send(res, 405, 'Method not allowed', { Allow: 'GET' });
      const token = String(req.headers['x-token'] || '');
      const people = Array.from(records.values()).map((r) => ({ pid: r.pid, name: r.name, days: r.days }));
      const mine = TOKEN_RE.test(token) ? records.get(token) : null;
      return sendJson(res, 200, { people, me: mine ? mine.pid : null });
    }

    if (pathname === '/api/me') {
      if (req.method !== 'POST') return send(res, 405, 'Method not allowed', { Allow: 'POST' });
      let body;
      try {
        body = JSON.parse(await readBody(req));
      } catch (e) {
        if (e && e.status === 413) return sendJson(res, 413, { error: 'Dữ liệu quá lớn' });
        return sendJson(res, 400, { error: 'Dữ liệu không hợp lệ' });
      }
      if (!body || typeof body !== 'object') return sendJson(res, 400, { error: 'Dữ liệu không hợp lệ' });
      const token = typeof body.token === 'string' ? body.token : '';
      if (!TOKEN_RE.test(token)) return sendJson(res, 400, { error: 'Mã người dùng không hợp lệ' });
      const name = sanitizeName(body.name);
      if (!name) return sendJson(res, 400, { error: 'Cần nhập tên' });
      const days = sanitizeDays(body.days);

      let rec = records.get(token);
      if (!rec) {
        if (records.size >= MAX_PEOPLE) return sendJson(res, 429, { error: 'Đã đủ số người tối đa' });
        rec = { token, pid: crypto.randomBytes(6).toString('hex'), name, days, updatedAt: Date.now() };
      } else {
        rec = Object.assign({}, rec, { name, days, updatedAt: Date.now() });
      }
      records.set(token, rec);
      try {
        await persist(rec);
      } catch (e) {
        console.error('Không lưu được:', e);
        return sendJson(res, 500, { error: 'Không lưu được' });
      }
      return sendJson(res, 200, { ok: true, pid: rec.pid });
    }

    send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, 'Server error', { 'Content-Type': 'text/plain' });
  }
});

(async () => {
  const loaded = await store.init();
  for (const r of loaded) {
    if (!r || !TOKEN_RE.test(String(r.token))) continue;
    const name = sanitizeName(r.name);
    if (!name) continue;
    records.set(r.token, {
      token: r.token,
      pid: typeof r.pid === 'string' && r.pid ? r.pid : crypto.randomBytes(6).toString('hex'),
      name,
      days: sanitizeDays(r.days),
      updatedAt: Number(r.updatedAt) || Date.now(),
    });
  }
  server.listen(PORT, () => console.log('Lịch rảnh đang chạy ở cổng ' + PORT + ', lưu bằng ' + store.label + ', đã có ' + records.size + ' người.'));
})().catch((e) => {
  console.error('Không khởi động được:', e);
  process.exit(1);
});
