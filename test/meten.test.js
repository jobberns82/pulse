// Ontleden van /proc-teksten.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const m = require('../app/meten');

test('CPU-gebruik en iowait uit /proc/stat', () => {
  const a = m.cpuTijden('cpu  100 0 100 700 100 0 0 0 0 0\ncpu0 1 2 3');
  const b = m.cpuTijden('cpu  200 0 200 1400 200 0 0 0 0 0\n');
  const g = m.cpuGebruik(a, b);
  assert.strictEqual(Math.round(g.cpu), 20);      // 200 van de 1000 bezig; iowait telt als niet bezig
  assert.strictEqual(Math.round(g.iowait), 10);
  assert.deepStrictEqual(m.cpuGebruik(b, b), { cpu: 0, iowait: 0 });
});

test('geheugen met MemAvailable', () => {
  const g = m.geheugen('MemTotal:       1000 kB\nMemFree:         100 kB\nMemAvailable:    400 kB\nSwapTotal: 50 kB\nSwapFree: 50 kB\n');
  assert.strictEqual(g.totaal, 1000 * 1024);
  assert.strictEqual(g.gebruikt, 600 * 1024);
  assert.strictEqual(g.swap, 0);
});

test('netwerk: tellers en de kaart van de standaardroute', () => {
  const dev = 'Inter-|   Receive\n face |bytes\n    lo: 10 1 0 0 0 0 0 0 10 1 0 0 0 0 0 0\nenp5s0: 5000 9 0 0 0 0 0 0 700 4 0 0 0 0 0 0\n';
  assert.deepStrictEqual(m.netwerkTellers(dev).enp5s0, { rx: 5000, tx: 700 });
  const route = 'Iface\tDestination\tGateway\tFlags\tRefCnt\tUse\tMetric\tMask\ndocker0\t000011AC\t00000000\t0001\t0\t0\t0\t0000FFFF\nenp5s0\t00000000\t0102A8C0\t0003\t0\t0\t100\t00000000\n';
  assert.strictEqual(m.standaardKaart(route), 'enp5s0');
});

test('schijftellers in bytes', () => {
  const d = m.schijfTellers('   8       0 sda 100 0 2000 50 30 0 4000 60 0 70 110 0 0 0 0\n   7       0 loop0 1 0 2 0 0 0 0 0 0 0 0 0 0 0 0\n');
  assert.deepStrictEqual(d.sda, { gelezen: 2000 * 512, geschreven: 4000 * 512, bezig: 70 });
});

test('koppelpunten met spaties in de naam', () => {
  const k = m.koppelingen('36 35 8:17 / /host/mnt/Media\\0402 rw,relatime shared:1 - ext4 /dev/sdb1 rw\n');
  assert.deepStrictEqual(k[0], { nummer: '8:17', pad: '/host/mnt/Media 2', soort: 'ext4' });
});
