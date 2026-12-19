// De drie lagen van de geschiedenis.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Geschiedenis } = require('../app/geschiedenis');

test('minuut, uur en dag', () => {
  const g = new Geschiedenis(null);
  const start = 1_000_000_000_000;
  for (let i = 0; i < 720; i++) g.voegToe('cpu', i % 2 ? 10 : 30, start + i * 5000);   // een uur, elke 5 s: twee metingen per vak van 10 s
  const nu = start + 719 * 5000;
  const minuut = g.punten('cpu', 'minuut', nu);
  assert.ok(minuut.length >= 12 && minuut.length <= 13);
  const uur = g.punten('cpu', 'uur', nu);
  assert.ok(uur.length > 300 && uur.length <= 361);
  assert.ok(uur.every(([, v]) => v === 20), 'gemiddelde per 10 seconden');
  assert.ok(g.punten('cpu', 'dag', nu).length >= 15);
  assert.deepStrictEqual(g.punten('onbekend', 'uur', nu), []);
});

test('lege of ongeldige waarden worden overgeslagen', () => {
  const g = new Geschiedenis(null);
  g.voegToe('x', null); g.voegToe('x', NaN); g.voegToe('x', undefined);
  assert.deepStrictEqual(g.punten('x', 'minuut'), []);
});

test('uur en dag blijven bewaard; oude reeksen verdwijnen', () => {
  const bestand = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pulse-')), 'g.json');
  const g = new Geschiedenis(bestand);
  const nu = Date.now();
  for (let i = 0; i < 60; i++) g.voegToe('ram', 50, nu - 600e3 + i * 10e3);
  g.voegToe('weg', 1, nu - 2 * 86400e3);
  g.bewaren();
  const h = new Geschiedenis(bestand);
  assert.ok(h.punten('ram', 'uur').length > 40);
  assert.deepStrictEqual(h.punten('ram', 'minuut'), []);
  assert.ok(!h.reeksen.has('weg'));
});
