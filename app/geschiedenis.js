// Geschiedenis per meetwaarde in drie lagen: de laatste minuut (elke meting),
// het laatste uur (gemiddelde per 10 seconden) en de laatste dag (gemiddelde per 4 minuten).
'use strict';
const fs = require('fs');
const path = require('path');

const LAGEN = { minuut: { stap: 0, duur: 60e3 }, uur: { stap: 10e3, duur: 3600e3 }, dag: { stap: 240e3, duur: 86400e3 } };

class Geschiedenis {
  constructor(bestand) {
    this.bestand = bestand;
    this.reeksen = new Map();   // sleutel -> { minuut: [[t, v]], uur: [...], dag: [...], open: {uur, dag} }
    this.laden();
  }

  reeks(sleutel) {
    let r = this.reeksen.get(sleutel);
    if (!r) { r = { minuut: [], uur: [], dag: [], open: {} }; this.reeksen.set(sleutel, r); }
    return r;
  }

  voegToe(sleutel, waarde, t = Date.now()) {
    if (waarde === null || waarde === undefined || !Number.isFinite(waarde)) return;
    const r = this.reeks(sleutel);
    r.minuut.push([t, waarde]);
    for (const laag of ['uur', 'dag']) {
      const { stap } = LAGEN[laag];
      const vak = Math.floor(t / stap) * stap;
      const open = r.open[laag];
      if (open && open.vak !== vak) r[laag].push([open.vak + stap / 2, open.som / open.aantal]);
      if (!open || open.vak !== vak) r.open[laag] = { vak, som: 0, aantal: 0 };
      r.open[laag].som += waarde;
      r.open[laag].aantal += 1;
    }
    this.opruimen(r, t);
  }

  opruimen(r, t) {
    for (const [laag, { duur }] of Object.entries(LAGEN)) {
      const lijst = r[laag];
      let weg = 0;
      while (weg < lijst.length && lijst[weg][0] < t - duur) weg++;
      if (weg) lijst.splice(0, weg);
    }
  }

  // Punten voor een grafiek; de laag die nog loopt telt mee als laatste punt.
  punten(sleutel, laag, t = Date.now()) {
    const r = this.reeksen.get(sleutel);
    if (!r || !LAGEN[laag]) return [];
    const lijst = r[laag].filter(([tijd]) => tijd >= t - LAGEN[laag].duur);
    const open = r.open[laag];
    if (open && open.aantal) lijst.push([Math.min(t, open.vak + LAGEN[laag].stap / 2), open.som / open.aantal]);
    return lijst.map(([tijd, v]) => [tijd, Math.round(v * 100) / 100]);
  }

  // Reeksen die een dag niets nieuws kregen (een verwijderde container) verdwijnen.
  vergeten(t = Date.now()) {
    for (const [sleutel, r] of this.reeksen) {
      const laatste = r.minuut.length ? r.minuut[r.minuut.length - 1][0] : r.open.dag ? r.open.dag.vak : 0;
      if (laatste < t - LAGEN.dag.duur) this.reeksen.delete(sleutel);
    }
  }

  // Uur en dag blijven bewaard bij een herstart; de minuut niet.
  bewaren() {
    if (!this.bestand) return;
    const data = {};
    for (const [sleutel, r] of this.reeksen) data[sleutel] = { uur: r.uur, dag: r.dag, open: r.open };
    const tijdelijk = `${this.bestand}.nieuw`;
    try {
      fs.mkdirSync(path.dirname(this.bestand), { recursive: true });
      fs.writeFileSync(tijdelijk, JSON.stringify(data));
      fs.renameSync(tijdelijk, this.bestand);
    } catch (e) { console.error(`Geschiedenis niet bewaard: ${e.message}`); }
  }

  laden() {
    if (!this.bestand) return;
    let data;
    try { data = JSON.parse(fs.readFileSync(this.bestand, 'utf8')); } catch { return; }
    for (const [sleutel, r] of Object.entries(data || {})) {
      if (!r || !Array.isArray(r.uur) || !Array.isArray(r.dag)) continue;
      this.reeksen.set(sleutel, { minuut: [], uur: r.uur, dag: r.dag, open: r.open || {} });
    }
    this.vergeten();
  }
}

// Eén meting van de hele server in de geschiedenis zetten.
function vastleggen(g, b) {
  const t = b.t;
  g.voegToe('cpu', b.cpu.gebruik, t);
  g.voegToe('iowait', b.cpu.iowait, t);
  g.voegToe('cpu-temp', b.cpu.temp, t);
  if (b.gpu) { g.voegToe('gpu', b.gpu.gebruik, t); g.voegToe('gpu-temp', b.gpu.temp, t); }
  if (b.geheugen) g.voegToe('ram', (100 * b.geheugen.gebruikt) / b.geheugen.totaal, t);
  g.voegToe('net-rx', b.netwerk.rx, t);
  g.voegToe('net-tx', b.netwerk.tx, t);
  for (const s of b.schijven) { g.voegToe(`schijf:${s.naam}:lezen`, s.lezen, t); g.voegToe(`schijf:${s.naam}:schrijven`, s.schrijven, t); }
  for (const c of b.containers) {
    g.voegToe(`c:${c.naam}:cpu`, c.cpu, t);
    g.voegToe(`c:${c.naam}:ram`, c.geheugen === null ? null : c.geheugen / 1e6, t);
    g.voegToe(`c:${c.naam}:rx`, c.rx, t);
    g.voegToe(`c:${c.naam}:tx`, c.tx, t);
  }
}

module.exports = { Geschiedenis, LAGEN, vastleggen };
