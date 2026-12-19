// De hele app in de demostand: registreren, inloggen, live metingen en geschiedenis.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const POORT = 15650;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'pulse-data-'));

function vraag(methode, pad, { body, koekje, herkomst = `http://127.0.0.1:${POORT}` } = {}) {
  return new Promise((klaar, fout) => {
    const kop = { 'Content-Type': 'application/json' };
    if (koekje) kop.Cookie = koekje;
    if (methode === 'POST' && herkomst) kop.Origin = herkomst;
    const req = http.request({ host: '127.0.0.1', port: POORT, path: pad, method: methode, headers: kop }, (res) => {
      let t = '';
      res.on('data', (d) => { t += d; if (pad === '/api/live' && t.includes('\n\n')) { res.destroy(); klaar({ status: res.statusCode, tekst: t }); } });
      res.on('end', () => klaar({ status: res.statusCode, kop: res.headers, tekst: t, json: (() => { try { return JSON.parse(t); } catch { return null; } })() }));
    });
    req.on('error', fout);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

let app, log = '';
test.before(async () => {
  app = spawn(process.execPath, [path.join(__dirname, '../app/server.js')], { env: { ...process.env, PULSE_DEMO: '1', PULSE_PORT: POORT, PULSE_DATA: DATA } });
  app.stdout.on('data', (d) => { log += d; });
  for (let i = 0; i < 50 && !log.includes('luistert'); i++) await new Promise((r) => setTimeout(r, 100));
});
test.after(() => app.kill());

test('registreren, inloggen en metingen', async () => {
  const code = log.match(/Registratiecode: (\S+)/)[1];
  assert.strictEqual((await vraag('GET', '/api/live')).status, 401);
  assert.strictEqual((await vraag('GET', '/api/sessie')).json.nieuw, true);
  assert.strictEqual((await vraag('POST', '/api/registreren', { body: { gebruiker: 'job', wachtwoord: 'geheim123', code: '0000-0000' } })).status, 403);
  assert.strictEqual((await vraag('POST', '/api/registreren', { body: { gebruiker: 'job', wachtwoord: 'kort', code } })).status, 400);
  assert.strictEqual((await vraag('POST', '/api/registreren', { body: { gebruiker: 'job', wachtwoord: 'geheim123', code }, herkomst: 'http://kwaad.example' })).status, 403);
  const reg = await vraag('POST', '/api/registreren', { body: { gebruiker: 'job', wachtwoord: 'geheim123', code } });
  assert.strictEqual(reg.status, 200);
  assert.match(reg.kop['set-cookie'][0], /HttpOnly; SameSite=Strict/);
  assert.strictEqual((await vraag('POST', '/api/registreren', { body: { gebruiker: 'nog', wachtwoord: 'geheim123', code } })).status, 409);
  assert.ok(!fs.readFileSync(path.join(DATA, 'account.json'), 'utf8').includes('geheim123'));

  const login = await vraag('POST', '/api/login', { body: { gebruiker: 'Job', wachtwoord: 'geheim123' } });
  assert.strictEqual(login.status, 200);
  const koekje = login.kop['set-cookie'][0].split(';')[0];
  assert.strictEqual((await vraag('GET', '/api/sessie', { koekje })).json.gebruiker, 'job');

  await new Promise((r) => setTimeout(r, 2200));
  const live = await vraag('GET', '/api/live', { koekje });
  const beeld = JSON.parse(live.tekst.replace(/^data: /, ''));
  assert.ok(beeld.cpu.gebruik >= 0 && beeld.containers.length > 5 && beeld.schijven.length > 3);

  const g = await vraag('GET', '/api/geschiedenis?laag=dag&sleutels=cpu,net-rx', { koekje });
  assert.ok(g.json.cpu.length > 300 && g.json['net-rx'].length > 300);
  assert.strictEqual((await vraag('GET', '/api/geschiedenis?laag=week&sleutels=cpu', { koekje })).status, 400);

  await vraag('POST', '/api/logout', { koekje });
  assert.strictEqual((await vraag('GET', '/api/live', { koekje })).status, 401);
});

test('raden wordt afgeremd', async () => {
  for (let i = 0; i < 5; i++) await vraag('POST', '/api/login', { body: { gebruiker: 'job', wachtwoord: 'fout' } });
  assert.strictEqual((await vraag('POST', '/api/login', { body: { gebruiker: 'job', wachtwoord: 'geheim123' } })).status, 429);
});

test('geen bestanden buiten de webmap', async () => {
  assert.strictEqual((await vraag('GET', '/../server.js')).status, 404);
  assert.strictEqual((await vraag('GET', '/%2e%2e/server.js')).status, 404);
  const pagina = await vraag('GET', '/');
  assert.match(pagina.tekst, /Pulse/);
  assert.match(pagina.kop['content-security-policy'], /default-src 'self'/);
});
