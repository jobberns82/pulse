// Pulse: rustig overzicht van de server en de containers. Alleen lezen; Node zonder extra pakketten.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { Geschiedenis, LAGEN } = require('./geschiedenis');
const { maakVerzamelaar, STAP } = require('./verzamelen');
const { maakDemo } = require('./demo');
const { maakToegang, SESSIEDUUR } = require('./toegang');

const VERSIE = '0.1.1';
const POORT = Number(process.env.PULSE_PORT || 5650);
const DATA = process.env.PULSE_DATA || '/data';
const DEMO = process.env.PULSE_DEMO === '1';
const PUBLIEK = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

const geschiedenis = new Geschiedenis(DEMO ? null : path.join(DATA, 'geschiedenis.json'));
const bron = DEMO ? maakDemo(geschiedenis) : maakVerzamelaar(geschiedenis);
const toegang = maakToegang(DATA);
const luisteraars = new Set();
let laatste = null;

async function ronde() {
  try {
    laatste = await bron.meet();
    const bericht = `data: ${JSON.stringify(laatste)}\n\n`;
    for (const res of luisteraars) res.write(bericht);
  } catch (e) { console.error(`Meting mislukt: ${e.message}`); }
  setTimeout(ronde, STAP);
}

const koekje = (req) => {
  const m = (req.headers.cookie || '').match(/(?:^|;\s*)pulse=([^;]+)/);
  return m ? m[1] : null;
};
const beveiligd = (req) => req.headers['x-forwarded-proto'] === 'https' || req.socket.encrypted;
const zetKoekje = (req, res, sleutel, duur) => res.setHeader('Set-Cookie',
  `pulse=${sleutel}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(duur / 1000)}${beveiligd(req) ? '; Secure' : ''}`);

function stuur(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

// Een POST komt alleen van de eigen pagina.
function eigenHerkomst(req) {
  const herkomst = req.headers.origin;
  if (!herkomst) return false;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  try { return new URL(herkomst).host === host; } catch { return false; }
}

function leesBody(req) {
  return new Promise((klaar, fout) => {
    let tekst = '';
    req.setEncoding('utf8');
    req.on('data', (d) => { tekst += d; if (tekst.length > 10e3) { req.destroy(); fout(new Error('Te groot')); } });
    req.on('end', () => { try { klaar(JSON.parse(tekst || '{}')); } catch { fout(Object.assign(new Error('Ongeldig verzoek'), { status: 400 })); } });
  });
}

function statisch(req, res, pad) {
  const doel = path.normalize(path.join(PUBLIEK, pad === '/' ? 'index.html' : pad));
  if (!doel.startsWith(PUBLIEK + path.sep)) { res.writeHead(404); return res.end(); }
  fs.readFile(doel, (fout, inhoud) => {
    if (fout) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(doel)] || 'application/octet-stream', 'Cache-Control': pad === '/' ? 'no-cache' : 'max-age=3600' });
    res.end(inhoud);
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'");
  const url = new URL(req.url, 'http://pulse');
  const pad = url.pathname;
  try {
    if (!pad.startsWith('/api/')) return statisch(req, res, pad);
    if (req.method === 'POST' && !eigenHerkomst(req)) return stuur(res, 403, { fout: 'Verzoek van een andere herkomst' });
    const gebruiker = toegang.gebruiker(koekje(req));

    if (pad === '/api/sessie') return stuur(res, 200, { gebruiker, nieuw: toegang.nodig(), versie: VERSIE });
    if (req.method === 'POST' && pad === '/api/registreren') {
      const b = await leesBody(req);
      zetKoekje(req, res, toegang.registreer(b.gebruiker, b.wachtwoord, b.code), SESSIEDUUR);
      return stuur(res, 200, { ok: true });
    }
    if (req.method === 'POST' && pad === '/api/login') {
      const b = await leesBody(req);
      zetKoekje(req, res, toegang.login(b.gebruiker, b.wachtwoord), SESSIEDUUR);
      return stuur(res, 200, { ok: true });
    }
    if (req.method === 'POST' && pad === '/api/logout') {
      toegang.logout(koekje(req));
      zetKoekje(req, res, '', 0);
      return stuur(res, 200, { ok: true });
    }
    if (!gebruiker) return stuur(res, 401, { fout: 'Niet ingelogd' });

    if (pad === '/api/live') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
      if (laatste) res.write(`data: ${JSON.stringify(laatste)}\n\n`);
      luisteraars.add(res);
      req.on('close', () => luisteraars.delete(res));
      return;
    }
    if (pad === '/api/geschiedenis') {
      const laag = url.searchParams.get('laag');
      if (!LAGEN[laag]) return stuur(res, 400, { fout: 'Onbekende periode' });
      const sleutels = (url.searchParams.get('sleutels') || '').split(',').filter(Boolean).slice(0, 4);
      return stuur(res, 200, Object.fromEntries(sleutels.map((s) => [s, geschiedenis.punten(s, laag)])));
    }
    return stuur(res, 404, { fout: 'Niet gevonden' });
  } catch (e) {
    return stuur(res, e.status || 500, { fout: e.status ? e.message : 'Er ging iets mis' });
  }
});

// Elke minuut bewaren, en bij het stoppen.
setInterval(() => { geschiedenis.vergeten(); geschiedenis.bewaren(); }, 60e3).unref();
for (const sein of ['SIGTERM', 'SIGINT']) process.on(sein, () => { geschiedenis.bewaren(); process.exit(0); });

server.listen(POORT, () => {
  console.log(`Pulse ${VERSIE} luistert op poort ${POORT}${DEMO ? ' (demostand)' : ''}`);
  ronde();
});
