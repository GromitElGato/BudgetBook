# Budget Book (PWA)

Installeerbare budget-app. Frontend op GitHub Pages, backend in Google Apps Script, database in een Google Sheet.

## Bestanden
- `index.html`, `css/style.css`, `js/app.js`: de app (zelfde werking en vormgeving als de oorspronkelijke versie)
- `js/kleuren.js`: de kleuren van de categorieën
- `js/config.js`: de Web-app-URL van Apps Script(geen geheimen)
- `manifest.json`, `service-worker.js`, `icons/`: maken er een installeerbare app van
- `Code.gs` staat NIET op GitHub: die plak je in je Apps Script-project

## Beveiliging
Je logt in met een toegangscode. Alleen een versleutelde vorm daarvan staat in Apps Script; na 5 foute pogingen volgt 15 minuten blokkade. Gegevens worden nooit in de cache van de telefoon bewaard, enkel de statische app-bestanden.

## Wijzigingen publiceren
Open het bestand op GitHub, klik op het potlood (Edit), pas aan en kies "Commit changes". Na ongeveer 1 minuut staat het online. Verhoog bij een nieuwe versie het nummer in `service-worker.js` (`budget-static-v6` wordt `v7`).
