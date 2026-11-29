// Retention + IP-hash audit against a running `wrangler pages dev` with the LOCAL D1 database.
//   WRANGLER="npx --no-install wrangler" node scripts/test-purge.mjs      (run from the repo root)
// Backdates rows directly in the local DB, loads the admin queue (which triggers the purge), and checks the result.
import { execSync } from 'node:child_process';
const BASE = process.env.BASE || 'http://localhost:8788';
const W = process.env.WRANGLER || 'npx --no-install wrangler';
let pass = 0, fail = 0;
const ok = (n, c, x = '') => { (c ? pass++ : fail++); console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${c ? '' : '  ' + x}`); };
const sql = (q) => {
  const out = execSync(`${W} d1 execute psykter-community --local --json --command "${q.replace(/"/g, '\\"')}"`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return JSON.parse(out.slice(out.indexOf('[')))[0].results;
};
const iso = (days) => new Date(Date.now() - days * 86400e3).toISOString().replace(/\.\d+Z$/, 'Z');
const ins = (id, status, modDaysAgo) => `INSERT INTO experiences (id,status,title,story,category,consent_version,delete_code_hash,created_at,moderated_at) VALUES ('${id}','${status}','t','${'story '.repeat(20)}','other','x','h-${id}','${iso(modDaysAgo + 1)}',${modDaysAgo == null ? 'NULL' : `'${iso(modDaysAgo)}'`})`;

// Seed: old declined (purge), recent declined (keep), old approved (keep), old resolved report (purge),
// recent resolved report (keep), 40-day-old open report with a hash (hash cleared, report kept), expired rate-limit row.
sql(ins('aaaaaaaaaaaaaaa1', 'rejected', 100));
sql(ins('aaaaaaaaaaaaaaa2', 'rejected', 10));
sql(ins('aaaaaaaaaaaaaaa3', 'approved', 200));
sql(ins('aaaaaaaaaaaaaaa4', 'approved', 5));
sql(ins('aaaaaaaaaaaaaaa5', 'pending', 200)); // never reviewed, older than 180 days: purge
sql(ins('aaaaaaaaaaaaaaa6', 'pending', 100)); // never reviewed, younger than 180 days: keep
sql(`INSERT INTO reports (experience_id,reason,reporter_hash,status,created_at,resolved_at) VALUES ('aaaaaaaaaaaaaaa3','spam','deadbeef1','dismissed','${iso(120)}','${iso(100)}')`);
sql(`INSERT INTO reports (experience_id,reason,reporter_hash,status,created_at,resolved_at) VALUES ('aaaaaaaaaaaaaaa3','spam','deadbeef2','dismissed','${iso(20)}','${iso(10)}')`);
sql(`INSERT INTO reports (experience_id,reason,reporter_hash,status,created_at) VALUES ('aaaaaaaaaaaaaaa4','spam','deadbeef3','open','${iso(40)}')`);
sql(`INSERT INTO rate_limits (key,count,expires_at) VALUES ('sub-h:old:1',1,${Math.floor(Date.now() / 1000) - 3600})`);

const res = await fetch(BASE + '/api/admin/submissions?status=all');
const d = await res.json();
ok('admin load runs the purge', res.status === 200 && d.purged && typeof d.purged.posts_deleted === 'number', JSON.stringify(d.purged));
const ids = sql("SELECT id FROM experiences WHERE id LIKE 'aaaaaaaaaaaaaaa%'").map((r) => r.id).sort();
ok('declined post older than 90 days is purged', !ids.includes('aaaaaaaaaaaaaaa1'), ids.join());
ok('declined post younger than 90 days is kept', ids.includes('aaaaaaaaaaaaaaa2'));
ok('pending post never reviewed after 180 days is purged', !ids.includes('aaaaaaaaaaaaaaa5'), ids.join());
ok('pending post younger than 180 days is kept', ids.includes('aaaaaaaaaaaaaaa6'));
ok('approved posts are never purged by age', ids.includes('aaaaaaaaaaaaaaa3') && ids.includes('aaaaaaaaaaaaaaa4'));
const reps = sql("SELECT reporter_hash, status, created_at FROM reports WHERE experience_id LIKE 'aaaaaaaaaaaaaaa%'");
ok('resolved report older than 90 days is purged', !reps.some((r) => r.reporter_hash === 'deadbeef1'));
ok('recent resolved report is kept', reps.some((r) => r.reporter_hash === 'deadbeef2'));
const open = reps.find((r) => r.status === 'open');
ok('report hash older than 30 days is cleared but the open report is kept', open && open.reporter_hash === null, JSON.stringify(open));
ok('expired rate-limit rows are deleted', sql("SELECT key FROM rate_limits WHERE key='sub-h:old:1'").length === 0);

// --- audit: no raw IP address (dotted quad) anywhere in any table; visitor keys are hex hashes
const tables = ['experiences', 'reports', 'rate_limits', 'maintenance'];
const dump = tables.map((t) => JSON.stringify(sql(`SELECT * FROM ${t}`))).join('\n');
ok('no dotted-quad IP address appears in any table', !/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/.test(dump));
const keys = sql("SELECT key FROM rate_limits WHERE key LIKE 'sub-h:%' OR key LIKE 'rep-h:%' OR key LIKE 'del-h:%'").map((r) => r.key);
ok('rate-limit keys are 32-hex salted hashes', keys.length > 0 && keys.every((k) => /^[a-z]{3}-h:[0-9a-f]{32}:\d+$/.test(k)), keys.slice(0, 3).join());
const rh = sql("SELECT reporter_hash FROM reports WHERE reporter_hash IS NOT NULL AND reporter_hash NOT LIKE 'deadbeef%'").map((r) => r.reporter_hash);
ok('stored reporter hashes are 32-hex', rh.every((h) => /^[0-9a-f]{32}$/.test(h)), rh.slice(0, 2).join());
const dh = sql("SELECT delete_code_hash FROM experiences WHERE id NOT LIKE 'aaaaaaaaaaaaaaa%'").map((r) => r.delete_code_hash);
ok('delete codes are stored only as 64-hex SHA-256 hashes', dh.length > 0 && dh.every((h) => /^[0-9a-f]{64}$/.test(h)), dh.slice(0, 1).join());

// cleanup the seed rows
sql("DELETE FROM experiences WHERE id LIKE 'aaaaaaaaaaaaaaa%'");
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
