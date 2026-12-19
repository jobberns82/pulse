// Demostand (PULSE_DEMO=1): verzonnen, rustig golvende waarden voor schermafbeeldingen en tests.
'use strict';
const { vastleggen } = require('./geschiedenis');

function maakDemo(geschiedenis) {
  const golf = (t, periode, fase, laag, hoog) => laag + ((Math.sin(t / periode + fase) + 1) / 2) * (hoog - laag) + Math.random() * (hoog - laag) * 0.08;
  const schijven = [
    ['nvme0n1', 'Systeem', 512e9, 0.31], ['nvme1n1', 'Temp', 2e12, 0.62], ['sda', 'Media', 8e12, 0.84],
    ['sdb', 'Media 2', 8e12, 0.71], ['sdc', 'Data', 4e12, 0.55], ['sdd', 'Backup', 2e12, 0.4],
  ];
  const namen = ['jellyfin', 'snatch', 'sabnzbd', 'transmission', 'adguard', 'gate', 'files', 'mypad', 'homebridge',
    'scrypted', 'cockpit3', 'cloudflared', 'medit', 'rclone-web', 'pulse', 'watt', 'appdeck'];

  // De geschiedenis van een dag vullen, zodat de grafieken iets laten zien.
  function vullen() {
    const nu = Date.now();
    for (let t = nu - 86400e3; t < nu; t += 60e3) vastleggen(geschiedenis, beeld(t));
  }

  function beeld(t) {
    const cpu = golf(t, 9e5, 0, 6, 38);
    return {
      t, naam: 'thuisserver', uptime: 1036800 + (t % 86400e3) / 1000, load: [1.2, 0.9, 0.8],
      cpu: { gebruik: cpu, iowait: golf(t, 4e5, 1, 0.2, 3.5), temp: 38 + cpu * 0.5, naam: 'AMD Ryzen 5 5600G with Radeon Graphics' },
      gpu: { gebruik: golf(t, 7e5, 2, 0, 22), temp: 41, vram: 1.1e9, vramTotaal: 2.1e9 },
      geheugen: { totaal: 32e9, gebruikt: golf(t, 2e6, 3, 11e9, 15e9), swapTotaal: 2e9, swap: 0 },
      netwerk: { kaart: 'enp5s0', snelheid: 2500, rx: golf(t, 3e5, 4, 2, 180), tx: golf(t, 5e5, 5, 1, 24) },
      schijven: schijven.map(([naam, titel, grootte, bezet], i) => ({
        naam, titel, grootte, ruimte: { totaal: grootte, vrij: grootte * (1 - bezet) },
        lezen: golf(t, 2e5 + i * 3e4, i, 0, i === 2 ? 140 : 18), schrijven: golf(t, 3e5 + i * 2e4, i + 1, 0, i === 1 ? 95 : 6), bezig: golf(t, 2e5, i, 0, 40),
      })),
      containers: namen.map((naam, i) => ({
        naam, status: naam === 'appdeck' ? 'gestopt' : 'actief', stack: null,
        cpu: naam === 'appdeck' ? null : golf(t, 2e5 + i * 1e4, i, 0, i < 3 ? 18 : 2.5),
        geheugen: naam === 'appdeck' ? null : (60 + ((i * 137) % 900)) * 1e6,
        rx: naam === 'appdeck' ? null : golf(t, 3e5, i, 0, i < 4 ? 60 : 0.6), tx: naam === 'appdeck' ? null : golf(t, 4e5, i, 0, i < 4 ? 12 : 0.3),
        lezen: null, schrijven: null,
      })),
      docker: null,
    };
  }

  vullen();
  return { async meet() { const b = beeld(Date.now()); vastleggen(geschiedenis, b); return b; } };
}

module.exports = { maakDemo };
