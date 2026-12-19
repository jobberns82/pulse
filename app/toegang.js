// Inloggen. Eén account, aangemaakt bij het eerste bezoek met een registratiecode uit de log.
// Wachtwoorden staan alleen als scrypt-hash in de datamap; sessies als hash van een willekeurige sleutel.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SESSIEDUUR = 30 * 86400e3;

function maakToegang(map) {
  const accountBestand = path.join(map, 'account.json');
  const sessieBestand = path.join(map, 'sessies.json');
  const leesJson = (b, standaard) => { try { return JSON.parse(fs.readFileSync(b, 'utf8')); } catch { return standaard; } };
  const schrijfJson = (b, data) => {
    fs.mkdirSync(map, { recursive: true });
    fs.writeFileSync(`${b}.nieuw`, JSON.stringify(data), { mode: 0o600 });
    fs.renameSync(`${b}.nieuw`, b);
  };
  const hash = (tekst) => crypto.createHash('sha256').update(tekst).digest('hex');

  let account = leesJson(accountBestand, null);
  let sessies = leesJson(sessieBestand, {});
  let mislukt = 0, wachtTot = 0;   // remt raden af, voor iedereen tegelijk (er is één account)

  // Zonder account: een registratiecode in de log, zodat alleen wie bij de server kan het account maakt.
  const code = account ? null : crypto.randomInt(0, 1e8).toString().padStart(8, '0').replace(/(\d{4})(\d{4})/, '$1-$2');
  if (code) console.log(`Pulse: nog geen account. Registratiecode: ${code}`);

  const wachtwoordHash = (wachtwoord, zout) => crypto.scryptSync(wachtwoord, zout, 64, { N: 16384 }).toString('hex');

  function controleer(gebruiker, wachtwoord) {
    if (typeof gebruiker !== 'string' || typeof wachtwoord !== 'string') return false;
    if (!account || gebruiker.trim().toLowerCase() !== account.gebruiker.toLowerCase()) { wachtwoordHash(wachtwoord, 'gelijk'); return false; }
    const goed = Buffer.from(account.hash, 'hex');
    return crypto.timingSafeEqual(goed, Buffer.from(wachtwoordHash(wachtwoord, account.zout), 'hex'));
  }

  function nieuweSessie() {
    const sleutel = crypto.randomBytes(32).toString('base64url');
    const nu = Date.now();
    for (const [h, s] of Object.entries(sessies)) if (s.tot < nu) delete sessies[h];
    sessies[hash(sleutel)] = { tot: nu + SESSIEDUUR };
    schrijfJson(sessieBestand, sessies);
    return sleutel;
  }

  return {
    nodig: () => !account,
    gebruiker(sleutel) {
      const s = sleutel && sessies[hash(sleutel)];
      return s && s.tot > Date.now() && account ? account.gebruiker : null;
    },
    registreer(gebruiker, wachtwoord, ingevuld) {
      if (account) throw Object.assign(new Error('Er is al een account'), { status: 409 });
      if (typeof ingevuld !== 'string' || ingevuld.replace(/\D/g, '') !== code.replace(/\D/g, '')) throw Object.assign(new Error('Onjuiste registratiecode'), { status: 403 });
      gebruiker = String(gebruiker || '').trim();
      if (!/^[\w.@-]{2,40}$/.test(gebruiker)) throw Object.assign(new Error('Kies een gebruikersnaam van 2 tot 40 tekens'), { status: 400 });
      if (typeof wachtwoord !== 'string' || wachtwoord.length < 8) throw Object.assign(new Error('Kies een wachtwoord van minstens 8 tekens'), { status: 400 });
      const zout = crypto.randomBytes(16).toString('hex');
      account = { gebruiker, zout, hash: wachtwoordHash(wachtwoord, zout) };
      schrijfJson(accountBestand, account);
      console.log(`Pulse: account ${gebruiker} aangemaakt`);
      return nieuweSessie();
    },
    login(gebruiker, wachtwoord) {
      if (Date.now() < wachtTot) throw Object.assign(new Error('Te veel pogingen, probeer het zo opnieuw'), { status: 429 });
      if (!controleer(gebruiker, wachtwoord)) {
        mislukt += 1;
        if (mislukt >= 5) wachtTot = Date.now() + Math.min(300e3, 15e3 * 2 ** (mislukt - 5));
        throw Object.assign(new Error('Onjuiste gebruikersnaam of wachtwoord'), { status: 401 });
      }
      mislukt = 0;
      return nieuweSessie();
    },
    logout(sleutel) {
      if (sleutel && sessies[hash(sleutel)]) { delete sessies[hash(sleutel)]; schrijfJson(sessieBestand, sessies); }
    },
  };
}

module.exports = { maakToegang, SESSIEDUUR };
