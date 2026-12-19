// Pulse: het dashboard. Het geheel wordt één keer opgebouwd; elke meting werkt alleen de waarden bij,
// zodat meters en balkjes vloeiend meebewegen.
const root = document.getElementById('root');

// ---------- hulpmiddelen ----------
function h(tag, props = {}, ...kinderen) {
  const el = tag.startsWith('svg:') ? document.createElementNS('http://www.w3.org/2000/svg', tag.slice(4)) : document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.setAttribute('class', v);
    else if (k === 'value') el.value = v;
    else if (k === 'style') el.style.cssText = v;   // via de stijl van het element, zodat de CSP geen inline stijl hoeft toe te staan
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kinderen.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const PADEN = {
  uit: 'M9 21H5V3h4M16 17l5-5-5-5M21 12H9', zon: 'M12 17a5 5 0 100-10 5 5 0 000 10zM12 1v2M12 21v2M4 4l2 2M18 18l2 2M1 12h2M21 12h2M4 20l2-2M18 6l2-2',
  maan: 'M21 13A9 9 0 1111 3a7 7 0 0010 10z', sluit: 'M6 6l12 12M18 6L6 18',
};
const icoon = (naam) => h('svg:svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, h('svg:path', { d: PADEN[naam] }));

async function api(pad, body) {
  const res = await fetch(pad, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.fout || 'Er ging iets mis'), { status: res.status });
  return data;
}

const nl = (v, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? '–' : v.toLocaleString('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d }));
const procent = (v) => (v === null || v === undefined ? null : Math.max(0, Math.min(100, v)));
const bytes = (b) => (b === null || b === undefined ? '–' : b >= 1e12 ? `${nl(b / 1e12)} TB` : b >= 1e9 ? `${nl(b / 1e9)} GB` : `${nl(b / 1e6, 0)} MB`);
const snel = (v) => nl(v, v !== null && v >= 100 ? 0 : 1);
const stand = (p) => (p >= 95 ? 'vol' : p >= 85 ? 'druk' : '');
function duur(sec) {
  const d = Math.floor(sec / 86400), u = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return d ? `${d} d ${u} u` : u ? `${u} u ${m} m` : `${m} m`;
}

function themaKnop() {
  const doos = h('div', { class: 'segment', role: 'group', 'aria-label': 'Thema' });
  const teken = () => doos.replaceChildren(...[['auto', 'Auto', 'Volg het systeem'], ['licht', null, 'Licht'], ['donker', null, 'Donker']].map(([w, tekst, label]) =>
    h('button', { type: 'button', title: label, 'aria-label': label, class: document.documentElement.dataset.keuze === w ? 'aan' : '', onclick: () => { window.zetThema(w); teken(); } },
      tekst || icoon(w === 'licht' ? 'zon' : 'maan'))));
  teken();
  return doos;
}

// Een getal dat vloeiend naar zijn nieuwe waarde loopt.
function telGetal(el, cijfers = 0) {
  let huidig = null, frame = null;
  return (doel) => {
    cancelAnimationFrame(frame);
    if (doel === null || doel === undefined || !Number.isFinite(doel)) { huidig = null; el.textContent = '–'; return; }
    if (huidig === null) { huidig = doel; el.textContent = nl(doel, cijfers); return; }
    const van = huidig, start = performance.now();
    const stap = (nu) => {
      const f = Math.min(1, (nu - start) / 800);
      huidig = van + (doel - van) * (1 - (1 - f) ** 3);
      el.textContent = nl(huidig, cijfers);
      if (f < 1) frame = requestAnimationFrame(stap);
    };
    frame = requestAnimationFrame(stap);
  };
}

// ---------- inloggen en registreren ----------
async function start() {
  let sessie;
  try { sessie = await api('/api/sessie'); } catch { root.replaceChildren(h('div', { class: 'login' }, 'Pulse is niet bereikbaar')); setTimeout(start, 3000); return; }
  if (sessie.gebruiker) dashboard(); else inloggen(sessie);
}

function inloggen(sessie) {
  const nieuw = sessie.nieuw;
  const gebruiker = h('input', { placeholder: 'Gebruikersnaam', autocomplete: 'username', required: true });
  const wachtwoord = h('input', { type: 'password', placeholder: 'Wachtwoord', autocomplete: nieuw ? 'new-password' : 'current-password', required: true });
  const code = nieuw ? h('input', { placeholder: 'Registratiecode (zie de log)', autocomplete: 'off', inputmode: 'numeric', required: true }) : null;
  const fout = h('div', { class: 'fout' });
  const verstuur = async (e) => {
    e.preventDefault();
    try {
      await api(nieuw ? '/api/registreren' : '/api/login', { gebruiker: gebruiker.value, wachtwoord: wachtwoord.value, code: code && code.value });
      start();
    } catch (err) { fout.textContent = err.message; wachtwoord.select(); }
  };
  root.replaceChildren(h('div', { class: 'login' },
    h('form', { class: 'glas', onsubmit: verstuur },
      h('div', { class: 'merk' }, h('img', { src: 'logo.svg', alt: '' }), 'Pulse'),
      gebruiker, wachtwoord, code, fout,
      h('button', { class: 'knop', type: 'submit' }, nieuw ? 'Account aanmaken' : 'Inloggen')),
    h('div', { class: 'onder' }, h('span', { class: 'klein zacht' }, `v${sessie.versie}`), themaKnop())));
  gebruiker.focus();
}

// ---------- onderdelen ----------
const BOOG = 0.75;   // de meter is driekwart cirkel

function ringMeter(titel, eenheid, openen) {
  const r = 60, omtrek = 2 * Math.PI * r, lengte = omtrek * BOOG;
  const waarde = h('svg:circle', { class: 'waarde', cx: 74, cy: 74, r, 'stroke-dasharray': `${lengte} ${omtrek}`, 'stroke-dashoffset': lengte });
  const getal = h('span', { class: 'nr' });
  const onder = h('span', { class: 'sub' });
  const feiten = h('div', { class: 'feiten' });
  const tel = telGetal(getal, 0);
  const el = h('section', { class: 'meter glas', onclick: openen, title: 'Geschiedenis' },
    h('div', { class: 'titel' }, titel),
    h('div', { class: 'ring' },
      h('svg:svg', { viewBox: '0 0 148 148' }, h('svg:circle', { class: 'baan', cx: 74, cy: 74, r, 'stroke-dasharray': `${lengte} ${omtrek}` }), waarde),
      h('div', { class: 'getal' }, h('b', {}, getal, h('small', {}, eenheid)), onder)),
    feiten);
  return {
    el,
    zet(p, sub, rijen) {
      const v = procent(p);
      waarde.setAttribute('stroke-dashoffset', lengte * (1 - (v || 0) / 100));
      waarde.setAttribute('class', `waarde ${v === null ? '' : stand(v)}`);
      tel(v);
      onder.textContent = sub || '';
      feiten.replaceChildren(...rijen.filter(Boolean).map(([label, w]) => h('span', {}, `${label} `, h('b', {}, w))));
    },
  };
}

// Een lijntje van de laatste minuut, getekend uit de live metingen.
function spoor(reeksen) {
  const svg = h('svg:svg', { class: 'spoor', viewBox: '0 0 300 52', preserveAspectRatio: 'none' });
  const paden = reeksen.map((kleur) => { const p = h('svg:path', { style: `stroke:${kleur}` }); svg.append(p); return p; });
  const data = reeksen.map(() => []);
  return {
    svg,
    voeg(waarden) {
      waarden.forEach((v, i) => { data[i].push(v ?? 0); if (data[i].length > 30) data[i].shift(); });
      const max = Math.max(1, ...data.flat());
      paden.forEach((p, i) => { const n = data[i].length; p.setAttribute('d', data[i].map((v, j) => `${j ? 'L' : 'M'}${300 - ((n - 1 - j) / 29) * 300},${50 - (v / max) * 46}`).join('')); });
    },
  };
}

function netMeter(openen) {
  const rx = h('b'), tx = h('b');
  const telRx = telGetal(rx, 1), telTx = telGetal(tx, 1);
  const lijn = spoor(['var(--rx)', 'var(--tx)']);
  const feiten = h('div', { class: 'feiten' });
  const el = h('section', { class: 'meter glas', onclick: openen, title: 'Geschiedenis' },
    h('div', { class: 'titel' }, 'Netwerk'),
    h('div', { class: 'net' },
      h('div', { class: 'paar' },
        h('div', { class: 'rx' }, h('b', {}, h('i', {}, '↓'), rx), h('span', {}, 'Mbit/s in')),
        h('div', { class: 'tx' }, h('b', {}, h('i', {}, '↑'), tx), h('span', {}, 'Mbit/s uit'))),
      lijn.svg),
    feiten);
  return {
    el,
    zet(n) {
      telRx(n.rx); telTx(n.tx);
      lijn.voeg([n.rx, n.tx]);
      feiten.replaceChildren(...[n.kaart && ['', n.kaart], n.snelheid && ['link', `${n.snelheid >= 1000 ? nl(n.snelheid / 1000, 1) + ' Gbit/s' : n.snelheid + ' Mbit/s'}`]]
        .filter(Boolean).map(([l, w]) => h('span', {}, l ? `${l} ` : '', h('b', {}, w))));
    },
  };
}

// Een balkje dat blijft staan en alleen van breedte verandert, zodat het vloeiend meebeweegt.
function maakBalk() {
  const vul = h('i'), tekst = h('span');
  return {
    el: h('div', { class: 'balk' }, h('div', { class: 'lat' }, vul), tekst),
    zet(p, label) {
      const v = procent(p);
      vul.style.width = `${v || 0}%`;
      vul.className = v === null ? '' : stand(v);
      tekst.textContent = label ?? (v === null ? '–' : `${nl(v, 0)}%`);
    },
  };
}

// Een lijst waarvan de rijen blijven staan, zodat balkjes vloeiend bewegen.
function vasteLijst(doos, maakRij) {
  const rijen = new Map();
  return (items, sleutel) => {
    const gezien = new Set();
    items.forEach((item) => {
      const k = sleutel(item);
      gezien.add(k);
      let rij = rijen.get(k);
      if (!rij) { rij = maakRij(item); rijen.set(k, rij); }
      rij.zet(item);
      doos.append(rij.el);
    });
    for (const [k, rij] of rijen) if (!gezien.has(k)) { rij.el.remove(); rijen.delete(k); }
  };
}

function schijfRij(s) {
  const naam = h('span', { class: 'naam kort' }), bezet = maakBalk(), lees = h('span', { class: 'r rx' }), schrijf = h('span', { class: 'r tx' });
  const el = h('div', { class: 'rij', onclick: () => geschiedenis(s.titel, [{ titel: 'Lezen en schrijven', eenheid: 'MB/s', reeksen: [
    { sleutel: `schijf:${s.naam}:lezen`, naam: 'Lezen', kleur: 'var(--rx)' }, { sleutel: `schijf:${s.naam}:schrijven`, naam: 'Schrijven', kleur: 'var(--tx)' }] }]) },
  naam, bezet.el, lees, schrijf);
  return {
    el,
    zet(s2) {
      naam.textContent = s2.titel;
      naam.title = `${s2.naam} · ${bytes(s2.grootte)}`;
      bezet.zet(s2.ruimte ? (100 * (s2.ruimte.totaal - s2.ruimte.vrij)) / s2.ruimte.totaal : null);
      bezet.el.title = s2.ruimte ? `${bytes(s2.ruimte.vrij)} vrij van ${bytes(s2.ruimte.totaal)}` : 'Niet aangekoppeld';
      lees.textContent = snel(s2.lezen);
      schrijf.textContent = snel(s2.schrijven);
    },
  };
}

function containerRij(c) {
  const stip = h('span'), naam = h('span', { class: 'naam kort' }), cpu = maakBalk(), ram = h('span', { class: 'r' }), rx = h('span', { class: 'r rx' }), tx = h('span', { class: 'r tx' });
  const el = h('div', { class: 'rij', onclick: () => geschiedenis(c.naam, [
    { titel: 'CPU', eenheid: '%', reeksen: [{ sleutel: `c:${c.naam}:cpu`, naam: 'CPU', kleur: 'var(--accent)' }] },
    { titel: 'Geheugen', eenheid: 'MB', reeksen: [{ sleutel: `c:${c.naam}:ram`, naam: 'Geheugen', kleur: 'var(--accent)' }] },
    { titel: 'Netwerk', eenheid: 'Mbit/s', reeksen: [{ sleutel: `c:${c.naam}:rx`, naam: 'In', kleur: 'var(--rx)' }, { sleutel: `c:${c.naam}:tx`, naam: 'Uit', kleur: 'var(--tx)' }] },
  ]) }, stip, naam, cpu.el, ram, rx, tx);
  return {
    el,
    zet(c2) {
      const aan = c2.status !== 'gestopt';
      el.classList.toggle('stil', !aan);
      stip.className = `stip ${c2.status}`;
      stip.title = { actief: 'Actief', gestopt: 'Gestopt', ongezond: 'Niet gezond', herstart: 'Herstart' }[c2.status];
      naam.textContent = c2.naam;
      cpu.zet(aan ? c2.cpu : null, aan ? `${nl(c2.cpu, 1)}%` : '');
      ram.textContent = aan ? bytes(c2.geheugen) : '';
      rx.textContent = aan && c2.rx !== null ? snel(c2.rx) : '';
      tx.textContent = aan && c2.tx !== null ? snel(c2.tx) : '';
    },
  };
}

// ---------- geschiedenis ----------
const LAGEN = [['minuut', 'Minuut', 60e3], ['uur', 'Uur', 3600e3], ['dag', 'Dag', 86400e3]];

function geschiedenis(titel, grafieken) {
  let laag = 'minuut';
  const keuze = h('div', { class: 'segment' });
  const inhoud = h('div');
  const venster = h('dialog', { onclose: () => { clearInterval(klok); venster.remove(); } },
    h('div', { class: 'boven' }, h('h3', {}, titel), keuze, h('button', { class: 'icoon', title: 'Sluiten', 'aria-label': 'Sluiten', onclick: () => venster.close() }, icoon('sluit'))),
    inhoud);
  venster.addEventListener('click', (e) => { if (e.target === venster) venster.close(); });
  const tekenKeuze = () => keuze.replaceChildren(...LAGEN.map(([w, tekst]) => h('button', { class: laag === w ? 'aan' : '', onclick: () => { laag = w; tekenKeuze(); laden(); } }, tekst)));
  async function laden() {
    const sleutels = grafieken.flatMap((g) => g.reeksen.map((r) => r.sleutel));
    let data;
    try { data = await api(`/api/geschiedenis?laag=${laag}&sleutels=${encodeURIComponent(sleutels.join(','))}`); } catch { return; }
    const hoogte = grafieken.length === 1 ? 260 : 150;
    inhoud.replaceChildren(...grafieken.map((g) => h('div', {},
      grafieken.length > 1 || g.reeksen.length > 1 ? h('div', { class: 'legenda' }, grafieken.length > 1 ? h('b', {}, g.titel) : null,
        g.reeksen.length > 1 ? g.reeksen.map((r) => h('span', {}, h('i', { style: `background:${r.kleur}` }), r.naam)) : null) : null,
      grafiek(g.reeksen.map((r) => ({ ...r, punten: data[r.sleutel] || [] })), g.eenheid, LAGEN.find(([w]) => w === laag)[2], hoogte))));
  }
  const klok = setInterval(() => { if (laag === 'minuut') laden(); }, 4000);
  tekenKeuze();
  laden();
  document.body.append(venster);
  venster.showModal();
}

function grafiek(reeksen, eenheid, spanne, hoogte) {
  const B = 700, L = 44, R = 8, T = 8, O = 22, w = B - L - R, hh = hoogte - T - O;
  const nu = Date.now(), van = nu - spanne;
  const alle = reeksen.flatMap((r) => r.punten.map((p) => p[1]));
  const ruw = Math.max(eenheid === '%' ? 5 : 0.5, ...alle);
  const stap = 10 ** Math.floor(Math.log10(ruw));
  const max = Math.ceil(ruw / stap) * stap;
  const x = (t) => L + ((t - van) / spanne) * w, y = (v) => T + hh - (v / max) * hh;
  const svg = h('svg:svg', { class: 'grafiek', viewBox: `0 0 ${B} ${hoogte}` });
  for (let i = 0; i <= 2; i++) {
    const v = (max * i) / 2;
    svg.append(h('svg:line', { class: 'hulp', x1: L, x2: B - R, y1: y(v), y2: y(v) }),
      h('svg:text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }, `${nl(v, v < 10 && v % 1 ? 1 : 0)}${i === 2 ? ` ${eenheid}` : ''}`));
  }
  const tijd = (t) => new Date(t).toLocaleTimeString('nl-NL', spanne <= 60e3 ? { hour: '2-digit', minute: '2-digit', second: '2-digit' } : { hour: '2-digit', minute: '2-digit' });
  [[van, 'start'], [van + spanne / 2, 'middle'], [nu, 'end']].forEach(([t, anker]) => svg.append(h('svg:text', { x: x(t), y: hoogte - 4, 'text-anchor': anker }, tijd(t))));
  const gat = spanne / 60;   // een onderbreking (de app stond uit) blijft een gat
  reeksen.forEach((r, i) => {
    if (!r.punten.length) return;
    let d = '', vlak = '', begin = null, vorige = null;
    for (const [t, v] of r.punten) {
      const nieuw = vorige === null || t - vorige > Math.max(gat, 9e3);
      if (nieuw && begin !== null) vlak += `L${x(vorige)},${y(0)}L${x(begin)},${y(0)}Z`;
      if (nieuw) { begin = t; d += `M${x(t)},${y(v)}`; vlak += `M${x(t)},${y(0)}L${x(t)},${y(v)}`; } else { d += `L${x(t)},${y(v)}`; vlak += `L${x(t)},${y(v)}`; }
      vorige = t;
    }
    vlak += `L${x(vorige)},${y(0)}L${x(begin)},${y(0)}Z`;
    if (reeksen.length === 1 || i === 0) svg.append(h('svg:path', { class: 'vlak', d: vlak, style: `fill:${r.kleur}` }));
    svg.append(h('svg:path', { class: 'lijn', d, style: `stroke:${r.kleur}` }));
  });
  if (!alle.length) svg.append(h('svg:text', { x: L + w / 2, y: T + hh / 2, 'text-anchor': 'middle' }, 'Nog geen metingen'));
  return svg;
}

// ---------- het dashboard ----------
function dashboard() {
  let bron = null;
  const host = h('span', { class: 'host' });
  const live = h('span', { class: 'live uit' });
  const cpu = ringMeter('CPU', '%', () => geschiedenis('CPU', [
    { titel: 'Gebruik', eenheid: '%', reeksen: [{ sleutel: 'cpu', naam: 'CPU', kleur: 'var(--accent)' }, { sleutel: 'iowait', naam: 'iowait', kleur: 'var(--amber)' }] },
    { titel: 'Temperatuur', eenheid: '°C', reeksen: [{ sleutel: 'cpu-temp', naam: 'Temperatuur', kleur: 'var(--tx)' }] }]));
  const gpu = ringMeter('GPU', '%', () => geschiedenis('GPU', [
    { titel: 'Gebruik', eenheid: '%', reeksen: [{ sleutel: 'gpu', naam: 'GPU', kleur: 'var(--accent)' }] },
    { titel: 'Temperatuur', eenheid: '°C', reeksen: [{ sleutel: 'gpu-temp', naam: 'Temperatuur', kleur: 'var(--tx)' }] }]));
  const ram = ringMeter('RAM', '%', () => geschiedenis('RAM', [{ titel: 'Geheugen', eenheid: '%', reeksen: [{ sleutel: 'ram', naam: 'RAM', kleur: 'var(--accent)' }] }]));
  const net = netMeter(() => geschiedenis('Netwerk', [{ titel: 'Netwerk', eenheid: 'Mbit/s', reeksen: [
    { sleutel: 'net-rx', naam: 'In', kleur: 'var(--rx)' }, { sleutel: 'net-tx', naam: 'Uit', kleur: 'var(--tx)' }] }]));

  const schijfDoos = h('div');
  const containerDoos = h('div');
  const aantal = h('span', { class: 'klein' });
  const melding = h('div');
  const schijven = vasteLijst(schijfDoos, schijfRij);
  const containers = vasteLijst(containerDoos, containerRij);

  root.replaceChildren(
    h('svg:svg', { class: 'verborgen', width: 0, height: 0 }, h('svg:defs', {},
      h('svg:linearGradient', { id: 'verloop', x1: 0, y1: 0, x2: 1, y2: 1 }, h('svg:stop', { offset: 0, 'stop-color': '#6fd3ff' }), h('svg:stop', { offset: 1, 'stop-color': '#6d5cff' })))),
    h('main', {},
      h('header', { class: 'kop' },
        h('div', { class: 'merk' }, h('img', { src: 'logo.svg', alt: '' }), 'Pulse'),
        h('span', { class: 'host' }, live, host),
        themaKnop(),
        h('button', { class: 'icoon', title: 'Uitloggen', 'aria-label': 'Uitloggen', onclick: async () => { bron.close(); await api('/api/logout', {}).catch(() => {}); start(); } }, icoon('uit'))),
      h('div', { class: 'meters' }, cpu.el, gpu.el, ram.el, net.el),
      melding,
      h('div', { class: 'lijsten' },
        h('section', { class: 'lijst schijven glas' }, h('h2', {}, 'Schijven'),
          h('div', { class: 'rij kopje' }, h('span'), h('span', {}, 'Bezet'), h('span', { class: 'r' }, '↓ MB/s'), h('span', { class: 'r' }, '↑ MB/s')), schijfDoos),
        h('section', { class: 'lijst containers glas' }, h('h2', {}, 'Containers', aantal),
          h('div', { class: 'rij kopje' }, h('span'), h('span'), h('span', {}, 'CPU'), h('span', { class: 'r' }, 'RAM'), h('span', { class: 'r' }, '↓ Mbit/s'), h('span', { class: 'r' }, '↑ Mbit/s')), containerDoos))));

  function teken(b) {
    host.replaceChildren(h('b', {}, b.naam), h('span', {}, ` · ${duur(b.uptime)} online · load ${nl(b.load[0], 2)}`));
    cpu.zet(b.cpu.gebruik, null, [b.cpu.temp !== null && ['', `${nl(b.cpu.temp, 0)} °C`], ['iowait', `${nl(b.cpu.iowait)}%`]]);
    if (b.gpu) gpu.zet(b.gpu.gebruik, null, [b.gpu.temp !== null && ['', `${nl(b.gpu.temp, 0)} °C`], b.gpu.vramTotaal && ['VRAM', `${bytes(b.gpu.vram)}`]]);
    else gpu.zet(null, 'geen gegevens', []);
    if (b.geheugen) ram.zet((100 * b.geheugen.gebruikt) / b.geheugen.totaal, null, [['', `${bytes(b.geheugen.gebruikt)} van ${bytes(b.geheugen.totaal)}`], b.geheugen.swap > 0 && ['swap', bytes(b.geheugen.swap)]]);
    net.zet(b.netwerk);
    schijven(b.schijven, (s) => s.naam);
    const lijst = [...b.containers].sort((a, c) => (a.status === 'gestopt') - (c.status === 'gestopt') || (c.cpu || 0) - (a.cpu || 0) || a.naam.localeCompare(c.naam));
    containers(lijst, (c) => c.naam);
    const actief = b.containers.filter((c) => c.status !== 'gestopt').length;
    aantal.textContent = `${actief} actief${b.containers.length > actief ? ` · ${b.containers.length - actief} gestopt` : ''}`;
    melding.replaceChildren(b.docker ? h('div', { class: 'glas melding' }, `Docker niet bereikbaar: ${b.docker}`) : '');
  }

  bron = new EventSource('/api/live');
  bron.onmessage = (e) => { live.className = 'live'; teken(JSON.parse(e.data)); };
  bron.onerror = async () => {
    live.className = 'live uit';
    try { const s = await api('/api/sessie'); if (!s.gebruiker) { bron.close(); start(); } } catch { /* opnieuw verbinden doet de browser zelf */ }
  };
  document.title = 'Pulse';
}

start();
