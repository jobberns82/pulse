// Containers en hun verbruik via de Docker-socket. Pulse vraagt alleen gegevens op, het verandert niets.
'use strict';
const http = require('http');

const SOCKET = process.env.PULSE_DOCKER || '/var/run/docker.sock';

function vraag(pad) {
  return new Promise((klaar, fout) => {
    const req = http.get({ socketPath: SOCKET, path: pad, timeout: 5000 }, (res) => {
      let tekst = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { tekst += d; });
      res.on('end', () => {
        if (res.statusCode !== 200) return fout(new Error(`Docker ${res.statusCode}`));
        try { klaar(JSON.parse(tekst)); } catch (e) { fout(e); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('Docker reageert niet')));
    req.on('error', fout);
  });
}

// Eén meting per container: tellers die Pulse zelf met de vorige vergelijkt.
function tellers(stats) {
  const cpu = stats.cpu_stats || {};
  const mem = stats.memory_stats || {};
  const extra = mem.stats || {};
  const cache = extra.inactive_file ?? extra.total_inactive_file ?? extra.cache ?? 0;
  let rx = null, tx = null;
  if (stats.networks) {
    rx = 0; tx = 0;
    for (const n of Object.values(stats.networks)) { rx += n.rx_bytes; tx += n.tx_bytes; }
  }
  let gelezen = 0, geschreven = 0;
  for (const r of (stats.blkio_stats && stats.blkio_stats.io_service_bytes_recursive) || []) {
    const op = String(r.op).toLowerCase();
    if (op === 'read') gelezen += r.value;
    if (op === 'write') geschreven += r.value;
  }
  return {
    cpu: cpu.cpu_usage ? cpu.cpu_usage.total_usage : 0,
    systeem: cpu.system_cpu_usage || 0,
    geheugen: mem.usage ? Math.max(0, mem.usage - cache) : 0,
    rx, tx, gelezen, geschreven,
  };
}

async function containers() {
  const lijst = await vraag('/containers/json?all=1');
  const uit = await Promise.all(lijst.map(async (c) => {
    const naam = (c.Names[0] || c.Id).replace(/^\//, '');
    const actief = c.State === 'running';
    const status = actief ? (/unhealthy/.test(c.Status) ? 'ongezond' : 'actief') : c.State === 'restarting' ? 'herstart' : 'gestopt';
    let t = null;
    if (actief) { try { t = tellers(await vraag(`/containers/${c.Id}/stats?stream=false&one-shot=true`)); } catch { /* volgende ronde */ } }
    return { naam, status, stack: (c.Labels || {})['com.docker.compose.project'] || null, tellers: t };
  }));
  return uit;
}

module.exports = { containers, tellers };
