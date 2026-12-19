// Elke 2 seconden één meting van de hele server: het actuele beeld plus de geschiedenis.
'use strict';
const m = require('./meten');
const docker = require('./docker');
const { vastleggen } = require('./geschiedenis');

const STAP = 2000;

function maakVerzamelaar(geschiedenis) {
  let vorig = null;          // tellers van de vorige ronde, om snelheden uit te rekenen
  let schijven = [];         // schijfgegevens, eens per minuut ververst (ruimte verandert langzaam)
  let schijvenTijd = 0;
  const vast = { naam: m.serverNaam(), cpuNaam: m.cpuNaam() };

  async function meet() {
    const t = Date.now();
    const stat = m.lees('/proc/stat');
    const tijden = stat ? m.cpuTijden(stat) : null;
    const meminfo = m.lees('/proc/meminfo');
    const kaart = m.standaardKaart(m.lees('/proc/net/route') || '') || null;
    const net = m.netwerkTellers(m.lees('/proc/net/dev') || '');
    const disk = m.schijfTellers(m.lees('/proc/diskstats') || '');
    if (t - schijvenTijd > 60e3) { schijven = m.schijfInfo(); schijvenTijd = t; }
    let lijst = [];
    let dockerFout = null;
    try { lijst = await docker.containers(); } catch (e) { dockerFout = e.message; }

    const nu = { t, tijden, net: kaart ? net[kaart] : null, disk, containers: Object.fromEntries(lijst.filter((c) => c.tellers).map((c) => [c.naam, c.tellers])) };
    const sec = vorig ? (t - vorig.t) / 1000 : 0;
    const per = (a, b) => (sec > 0 && a !== null && b !== null && a !== undefined && b !== undefined ? Math.max(0, (a - b) / sec) : null);
    const mbit = (bytes) => (bytes === null ? null : (bytes * 8) / 1e6);
    const mb = (bytes) => (bytes === null ? null : bytes / 1e6);

    const cpu = vorig && tijden && vorig.tijden ? m.cpuGebruik(vorig.tijden, tijden) : null;
    const geheugen = meminfo ? m.geheugen(meminfo) : null;
    const gpu = m.gpu();
    const load = (m.lees('/proc/loadavg') || '').split(' ').slice(0, 3).map(Number);
    const uptime = Number((m.lees('/proc/uptime') || '0').split(' ')[0]);

    const beeld = {
      t, naam: vast.naam, uptime, load,
      cpu: { gebruik: cpu ? cpu.cpu : null, iowait: cpu ? cpu.iowait : null, temp: m.cpuTemperatuur(), naam: vast.cpuNaam },
      gpu,
      geheugen,
      netwerk: { kaart, snelheid: m.linkSnelheid(kaart), rx: nu.net && vorig && vorig.net ? mbit(per(nu.net.rx, vorig.net.rx)) : null, tx: nu.net && vorig && vorig.net ? mbit(per(nu.net.tx, vorig.net.tx)) : null },
      schijven: schijven.map((s) => {
        const a = disk[s.naam], b = vorig && vorig.disk[s.naam];
        const bezig = a && b ? per(a.bezig, b.bezig) : null;   // milliseconden bezig per seconde
        return { ...s, lezen: a && b ? mb(per(a.gelezen, b.gelezen)) : null, schrijven: a && b ? mb(per(a.geschreven, b.geschreven)) : null,
          bezig: bezig === null ? null : Math.min(100, bezig / 10) };
      }),
      containers: lijst.map((c) => {
        const a = c.tellers, b = vorig && vorig.containers[c.naam];
        const cpuC = a && b && a.systeem > b.systeem ? (100 * Math.max(0, a.cpu - b.cpu)) / (a.systeem - b.systeem) : null;
        return {
          naam: c.naam, status: c.status, stack: c.stack,
          cpu: cpuC, geheugen: a ? a.geheugen : null,
          rx: a && b ? mbit(per(a.rx, b.rx)) : null, tx: a && b ? mbit(per(a.tx, b.tx)) : null,
          lezen: a && b ? mb(per(a.gelezen, b.gelezen)) : null, schrijven: a && b ? mb(per(a.geschreven, b.geschreven)) : null,
        };
      }),
      docker: dockerFout,
    };
    vorig = nu;
    vastleggen(geschiedenis, beeld);
    return beeld;
  }

  return { meet, STAP };
}

module.exports = { maakVerzamelaar, STAP };
