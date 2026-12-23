# Stempeluhr

Zeiterfassungs-App für iPhone und Web. Einfach Arbeitszeiten tracken, Überstunden verwalten und Urlaub planen — komplett offline, ohne Account, ohne Cloud.

**Live-App:** https://fc8dbm5zr6-bot.github.io/Stempeluhr-app/

## Features

- **Stempeluhr** — Start/Pause/Stopp mit fortlaufender Tageszeit
- **Zeitkonto** — automatische Überstundenberechnung ab dem ersten Tracking-Tag
- **Urlaubsverwaltung** — Urlaubstage planen, Resttage im Blick behalten
- **Freizeitausgleich** — Überstunden abfeiern als eigener Abwesenheitstyp
- **Zuschläge** — 1,25x / 1,5x / 2x für Wochenend- oder Nachtarbeit
- **Wochenübersicht** — tägliche Arbeitszeit mit +/- Differenz, Swipe-Navigation
- **Monatsübersicht** — Balkendiagramm pro KW, Soll/Ist-Vergleich
- **Feiertage** — gesetzliche Feiertage nach Bundesland (offline berechnet)
- **CSV Import/Export** — alle Daten in einer Datei, als Backup oder zur Migration
- **Monatliches Backup** — Erinnerung zum Sichern der Daten
- **Light & Dark Mode** — passt sich automatisch an das System-Theme an
- **Offline-fähig** — alle Daten lokal auf dem Gerät, kein Server nötig

## Installation

### Als Web-App (empfohlen)

1. https://fc8dbm5zr6-bot.github.io/Stempeluhr-app/ im Browser öffnen
2. **iPhone:** Safari → Teilen → "Zum Home-Bildschirm"
3. **Android:** Chrome → "Zum Startbildschirm hinzufügen"

### Android APK

1. [Neueste APK herunterladen](https://github.com/fc8dbm5zr6-bot/Stempeluhr-app/releases/latest)
2. APK auf dem Gerät öffnen → "Installation aus unbekannten Quellen" erlauben
3. Installieren — fertig

### Als native iOS-App

Voraussetzung: Mac mit Xcode, iPhone per USB verbunden.

```bash
git clone https://github.com/fc8dbm5zr6-bot/Stempeluhr-app.git
cd Stempeluhr-app
npm install
npm run build
npx cap sync ios
open ios/App/App.xcodeproj
# In Xcode: iPhone auswählen → ▶ drücken
```

## Daten per CSV importieren

Vorlage: [muster-import.csv](src/assets/muster-import.csv), auch in der App unter *Setup → Daten → Musterdatei für den Import*. Beispielzeilen vor dem Import durch eigene Daten ersetzen. Trennzeichen ist das Semikolon, die Kopfzeile muss erhalten bleiben.

| Typ | Datum | Start | Ende | Zuschlag |
|---|---|---|---|---|
| `Arbeit`, `Pause` | Tag | Uhrzeit | Uhrzeit | Faktor, z.B. `1.25` (optional) |
| `Urlaub`, `Krankheit`, `Freizeitausgleich`, `Elternzeit`, `Sonderurlaub`, `Feiertag` | erster Tag | leer oder `halb` | letzter Tag | – |
| `Korrektur` | Tag | – | – | Stunden, z.B. `-2.5` |
| `Teilzeit` | erster Tag | – | letzter Tag | Wochenstunden |

Datum als `2026-01-05` oder `05.01.2026`. Bereits vorhandene Einträge werden beim Import übersprungen.

## Tech-Stack

- React 19 + Vite
- Capacitor (native iOS-App)
- Dexie.js (IndexedDB)
- date-fns
- PWA mit Service Worker

## Datenschutz

Alle Daten werden ausschließlich lokal auf dem Gerät gespeichert (IndexedDB). Es werden keine Daten an Server übertragen. Kein Account, kein Tracking, keine Cookies.

## Lizenz

MIT
