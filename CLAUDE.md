# Pulse: werkafspraken voor Claude

- Eigenaar: Job. Altijd Nederlands. Rustig, één kleine genummerde stap tegelijk bij handelingen op de server; wacht op "klaar"/"done".
- Job werkt zelf niet in deze repository: Claude doet alle wijzigingen, commits en versies.
- Wat het is: monitoringdashboard in de stijl van glassOS (glas, dezelfde kleuren, licht en donker), als eenvoudiger alternatief voor Beszel. Nadruk op overzicht, weinig tekst, rustig; past op schermen vanaf 12". Alleen inzicht: geen SMART, geen terminal, niets wijzigen.
- Onderdelen: meters CPU (temperatuur, iowait), GPU, RAM, netwerk (Mbit/s); schijven (lezen, schrijven, bezetting); containers (CPU, RAM, netwerk). Klik geeft geschiedenis: minuut, uur, dag.
- Opbouw: `app/` Node zonder extra pakketten (server.js, meten.js, docker.js, verzamelen.js, geschiedenis.js, toegang.js, demo.js) en `app/public/` (index.html, app.css, app.js, theme.js). Tests in `test/` (`node --test test/*.test.js`). Demostand met `PULSE_DEMO=1` voor schermafbeeldingen.
- Veiligheid: één account, registreren alleen met de registratiecode uit de log; scrypt, sessies als hash, HttpOnly/SameSite=Strict-koekje (Secure achter https), Origin-controle op elke POST, CSP zonder inline. Docker-socket en `/` van de host alleen-lezen.
- Nooit wachtwoorden, tokens of gebruikersdata in de repository (publiek).
- Image: GitHub Actions test, bouwt en publiceert `ghcr.io/jobberns82/pulse` (`latest` en versie) en maakt de release `vX.Y.Z` uit CHANGELOG.md.
- Na elke wijziging: versie ophogen in `VERSIE`, `app/server.js` (VERSIE) en alle `?v=` in `app/public/index.html`, sectie `## X.Y.Z (datum)` bovenaan CHANGELOG.md, testen, commit + push.
- Zichtbare wijzigingen eerst met een schermafbeelding laten zien (licht en donker) en pas pushen na "push". Bugfixes mogen direct.
