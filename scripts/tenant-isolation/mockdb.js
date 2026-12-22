// Minimal fake PostgREST for tenant-isolation tests. No real data, no network.
const http = require('http');
const db = {
  users: [
    { id: 'u-admin', email: 'admin@vendor.test', name: 'Vendor Admin', role: 'admin', company: 'Vendor', plan: 'admin' },
    { id: 'u-ownA', email: 'owner@alpha.test', name: 'Alpha Owner', role: 'owner', company: 'Alpha Air', plan: 'beta' },
    { id: 'u-techA', email: 'tech@alpha.test', name: 'Alpha Tech', role: 'technician', company: 'Alpha Air', plan: 'beta' },
    { id: 'u-ownB', email: 'owner@bravo.test', name: 'Bravo Owner', role: 'owner', company: 'Bravo Heating', plan: 'beta' },
    { id: 'u-techB', email: 'tech@bravo.test', name: 'Bravo Tech', role: 'technician', company: 'Bravo Heating', plan: 'beta' },
  ],
  events: [],
};
let n = 0;
for (const [uid, tag] of [['u-techA', 'ALPHA'], ['u-techB', 'BRAVO']]) {
  for (const [type, payload] of [
    ['mike_ask', { q: `${tag}-SECRET-QUESTION` }], ['mike_answer', { a: `${tag}-SECRET-ANSWER` }],
    ['feedback', { text: `${tag}-SECRET-FEEDBACK` }], ['answer_flag', { q: `${tag}-FLAGQ`, a: `${tag}-FLAGA` }],
    ['usage', {}],
  ]) db.events.push({ id: 'e' + (++n), user_id: uid, type, payload, amount: null, created_at: new Date(Date.now() - n * 1000).toISOString() });
}
function match(row, params) {
  for (const [k, v] of params) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(k)) continue;
    const i = v.indexOf('.'); const op = v.slice(0, i); const val = v.slice(i + 1);
    const cell = row[k] == null ? null : String(row[k]);
    if (op === 'eq') { if (cell !== val) return false; }
    else if (op === 'neq') { if (cell === val) return false; }
    else if (op === 'in') { if (!val.replace(/^\(|\)$/g, '').split(',').includes(cell)) return false; }
    else if (op === 'gte') { if (!(cell >= val)) return false; }
    else if (op === 'ilike') { if (!cell || cell.toLowerCase() !== val.toLowerCase()) return false; }
    else return false; // unknown operator: match nothing
  }
  return true;
}
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const table = u.pathname.replace('/rest/v1/', '');
  let body = '';
  req.on('data', c => body += c);
  req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    if (u.pathname === '/__dump') return res.end(JSON.stringify(db));
    const rows = db[table];
    if (!rows) { res.statusCode = 404; return res.end('{"message":"no table"}'); }
    const params = [...u.searchParams.entries()];
    if (req.method === 'GET') return res.end(JSON.stringify(rows.filter(r => match(r, params))));
    if (req.method === 'PATCH') {
      const patch = JSON.parse(body || '{}'); const hit = rows.filter(r => match(r, params));
      hit.forEach(r => Object.assign(r, patch)); return res.end(JSON.stringify(hit));
    }
    if (req.method === 'POST') {
      const row = { id: 'x' + (++n), created_at: new Date().toISOString(), ...JSON.parse(body || '{}') };
      rows.push(row); res.statusCode = 201; return res.end(JSON.stringify([row]));
    }
    res.end('[]');
  });
}).listen(54999, '127.0.0.1', () => console.log('mockdb up'));
