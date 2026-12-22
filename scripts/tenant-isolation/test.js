// Two-company isolation test. Usage: node test.js <label> <expect: pass|leak|guard>
const jwt = require(process.env.REPO + '/node_modules/jsonwebtoken');
const BASE = 'http://127.0.0.1:3999', DB = 'http://127.0.0.1:54999';
const tok = (id, email) => jwt.sign({ id, email }, 'testsecret', { algorithm: 'HS256', expiresIn: '1h' });
const T = {
  admin: tok('u-admin', 'admin@vendor.test'), ownA: tok('u-ownA', 'owner@alpha.test'),
  techA: tok('u-techA', 'tech@alpha.test'), ownB: tok('u-ownB', 'owner@bravo.test'),
};
const call = async (who, method, path, body) => {
  const r = await fetch(BASE + path, { method, headers: { authorization: 'Bearer ' + T[who], 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); return { status: r.status, text };
};
const results = []; const check = (name, ok, detail) => { results.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  — ' + detail : '')); };
(async () => {
  for (const p of ['/api/admin/audit', '/api/admin/users', '/api/admin/events']) {
    const a = await call('ownA', 'GET', p);
    check(`owner A ${p} has no Bravo data`, a.status === 200 && !/bravo|u-techB|u-ownB/i.test(a.text), `status ${a.status}`);
    if (p !== '/api/admin/events') check(`owner A ${p} still shows Alpha data`, /alpha/i.test(a.text));
    else check(`owner A ${p} still shows Alpha events`, /u-techA/.test(a.text));
    const b = await call('ownB', 'GET', p);
    check(`owner B ${p} has no Alpha data`, b.status === 200 && !/alpha|u-techA|u-ownA/i.test(b.text), `status ${b.status}`);
    const t = await call('techA', 'GET', p);
    check(`plain tech ${p} is refused`, t.status === 403, `status ${t.status}`);
    const ad = await call('admin', 'GET', p);
    check(`vendor admin ${p} sees both`, ad.status === 200 && /alpha|u-techA/i.test(ad.text) && /bravo|u-techB/i.test(ad.text));
  }
  // Attack: owner A retypes their company to Bravo's, and tries to change role.
  await call('ownA', 'POST', '/api/auth/profile', { updates: { company: 'Bravo Heating', role: 'contractor', name: 'Alpha Owner' } });
  const dump = await (await fetch(DB + '/__dump')).json();
  const oa = dump.users.find(u => u.id === 'u-ownA');
  check('owner A cannot retype company to Bravo', oa.company === 'Alpha Air', `company now "${oa.company}"`);
  check('owner A role unchanged', oa.role === 'owner', `role now "${oa.role}"`);
  const after = await call('ownA', 'GET', '/api/admin/audit');
  check('after the attempt, owner A audit still has no Bravo data', after.status === 200 && !/bravo/i.test(after.text), `status ${after.status}`);
  // Normal tech can still edit their own company (existing behaviour preserved).
  await call('techA', 'POST', '/api/auth/profile', { updates: { company: '  Alpha Air  ' } });
  const d2 = await (await fetch(DB + '/__dump')).json();
  check('plain tech can still set own company (trimmed)', d2.users.find(u => u.id === 'u-techA').company === 'Alpha Air');
  const bad = results.filter(x => !x).length;
  console.log(`\n${process.argv[2]}: ${results.length - bad}/${results.length} passed`);
})();
