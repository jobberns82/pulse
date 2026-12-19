// Uitlezen van de server zelf: /proc en /sys van de host (alleen lezen).
// De ontleedfuncties zijn los van het lezen, zodat ze met voorbeeldtekst te testen zijn.
'use strict';
const fs = require('fs');
const path = require('path');

const HOST = (process.env.PULSE_HOST || '/host').replace(/\/+$/, '');   // de hoofdmap van de server, alleen-lezen gekoppeld ('' = deze machine zelf)
const opServer = (p) => p === (HOST || '/') || p.startsWith(HOST + '/');
const serverPad = (p) => p.slice(HOST.length) || '/';

const lees = (bestand) => { try { return fs.readFileSync(bestand, 'utf8'); } catch { return null; } };
const getal = (bestand) => { const t = lees(bestand); const n = t === null ? NaN : Number(t.trim()); return Number.isFinite(n) ? n : null; };

// ---------- ontleden ----------

function cpuTijden(stat) {
  const regel = stat.split('\n').find((r) => r.startsWith('cpu '));
  const [user, nice, system, idle, iowait, irq, softirq, steal] = regel.trim().split(/\s+/).slice(1).map(Number);
  const totaal = user + nice + system + idle + iowait + irq + softirq + (steal || 0);
  return { totaal, rust: idle + iowait, iowait };
}

function cpuGebruik(vorig, nu) {
  const d = nu.totaal - vorig.totaal;
  if (d <= 0) return { cpu: 0, iowait: 0 };
  return { cpu: (100 * (d - (nu.rust - vorig.rust))) / d, iowait: (100 * (nu.iowait - vorig.iowait)) / d };
}

function geheugen(meminfo) {
  const kb = {};
  for (const r of meminfo.split('\n')) { const m = r.match(/^(\w+):\s+(\d+)/); if (m) kb[m[1]] = Number(m[2]) * 1024; }
  const totaal = kb.MemTotal, vrij = kb.MemAvailable ?? kb.MemFree;
  return { totaal, gebruikt: totaal - vrij, swapTotaal: kb.SwapTotal || 0, swap: (kb.SwapTotal || 0) - (kb.SwapFree || 0) };
}

function netwerkTellers(netdev) {
  const uit = {};
  for (const r of netdev.split('\n').slice(2)) {
    const m = r.match(/^\s*([^:]+):\s*(.*)$/);
    if (!m) continue;
    const v = m[2].trim().split(/\s+/).map(Number);
    uit[m[1]] = { rx: v[0], tx: v[8] };
  }
  return uit;
}

// De kaart van de standaardroute: dat is het verkeer van en naar de server.
function standaardKaart(route) {
  for (const r of route.split('\n').slice(1)) {
    const v = r.trim().split(/\s+/);
    if (v[1] === '00000000' && v[7] === '00000000') return v[0];
  }
  return null;
}

function schijfTellers(diskstats) {
  const uit = {};
  for (const r of diskstats.split('\n')) {
    const v = r.trim().split(/\s+/);
    if (v.length < 14) continue;
    uit[v[2]] = { gelezen: Number(v[5]) * 512, geschreven: Number(v[9]) * 512, bezig: Number(v[12]) };
  }
  return uit;
}

// Koppelpunten met hun apparaatnummer (major:minor).
function koppelingen(mountinfo) {
  return mountinfo.split('\n').filter(Boolean).map((r) => {
    const v = r.split(' ');
    const streep = v.indexOf('-');
    return { nummer: v[2], pad: v[4].replace(/\\040/g, ' '), soort: v[streep + 1] };
  });
}

// ---------- uitlezen ----------

const hele = (naam) => !/^(loop|ram|zram|sr|fd|nbd|md\d+p)/.test(naam) && fs.existsSync(`/sys/block/${naam}/device`);

// Welke hele schijf hoort bij een apparaatnummer (partitie of de schijf zelf).
function schijfVan(nummer) {
  try {
    const echt = fs.realpathSync(`/sys/dev/block/${nummer}`);
    const naam = path.basename(echt);
    if (fs.existsSync(`/sys/block/${naam}`)) return naam;
    return path.basename(path.dirname(echt));
  } catch { return null; }
}

function schijfInfo() {
  const lijst = [];
  let namen = [];
  try { namen = fs.readdirSync('/sys/block').filter(hele); } catch { /* geen /sys */ }
  const plekken = {};
  for (const k of koppelingen(lees('/proc/self/mountinfo') || '')) {
    if (!opServer(k.pad)) continue;
    const schijf = schijfVan(k.nummer);
    if (!schijf) continue;
    (plekken[schijf] ||= []).push(k.pad);
  }
  for (const naam of namen) {
    const grootte = (getal(`/sys/block/${naam}/size`) || 0) * 512;
    if (!grootte) continue;
    const paden = (plekken[naam] || []).sort((a, b) => a.length - b.length);
    let ruimte = null;
    for (const p of paden) {
      try { const s = fs.statfsSync(p); ruimte = { totaal: s.blocks * s.bsize, vrij: s.bavail * s.bsize }; break; } catch { /* volgende */ }
    }
    const hoofd = paden[0] ? serverPad(paden[0]) : null;
    const titel = hoofd === '/' ? 'Systeem' : hoofd ? path.basename(hoofd) : (lees(`/sys/block/${naam}/device/model`) || naam).trim();
    lijst.push({ naam, titel, grootte, ruimte });
  }
  return lijst;
}

function cpuTemperatuur() {
  let hwmon = [];
  try { hwmon = fs.readdirSync('/sys/class/hwmon'); } catch { return null; }
  for (const soort of ['k10temp', 'coretemp', 'zenpower', 'cpu_thermal']) {
    for (const h of hwmon) {
      if ((lees(`/sys/class/hwmon/${h}/name`) || '').trim() !== soort) continue;
      const t = getal(`/sys/class/hwmon/${h}/temp1_input`);
      if (t !== null) return t / 1000;
    }
  }
  return null;
}

// Alleen wat de videokaart zelf meldt (AMD en Intel via het stuurprogramma); anders geen GPU.
function gpu() {
  let kaarten = [];
  try { kaarten = fs.readdirSync('/sys/class/drm').filter((k) => /^card\d+$/.test(k)); } catch { return null; }
  for (const k of kaarten) {
    const d = `/sys/class/drm/${k}/device`;
    const bezig = getal(`${d}/gpu_busy_percent`);
    if (bezig === null) continue;
    let temp = null;
    try {
      const h = fs.readdirSync(`${d}/hwmon`)[0];
      const t = h && getal(`${d}/hwmon/${h}/temp1_input`);
      if (t) temp = t / 1000;
    } catch { /* geen sensor */ }
    return { gebruik: bezig, temp, vram: getal(`${d}/mem_info_vram_used`), vramTotaal: getal(`${d}/mem_info_vram_total`) };
  }
  return null;
}

function serverNaam() {
  return (lees(`${HOST}/etc/hostname`) || require('os').hostname()).trim();
}

function linkSnelheid(kaart) {
  const s = kaart && getal(`/sys/class/net/${kaart}/speed`);
  return s && s > 0 ? s : null;
}

function cpuNaam() {
  const m = (lees('/proc/cpuinfo') || '').match(/model name\s*:\s*(.+)/);
  return m ? m[1].trim() : null;
}

module.exports = {
  cpuTijden, cpuGebruik, geheugen, netwerkTellers, standaardKaart, schijfTellers, koppelingen,
  lees, schijfInfo, cpuTemperatuur, gpu, serverNaam, linkSnelheid, cpuNaam,
};
