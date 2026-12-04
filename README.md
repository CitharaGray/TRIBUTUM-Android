# ✨ TRIBUTUM

Minimale Web-App (PWA, installierbar auf dem iPhone via Safari → Teilen → „Zum Home-Bildschirm"), die die **Mistral-API über das offizielle TypeScript-SDK** (`@mistralai/mistralai`) aufruft. Modell: **`mistral-small-latest`**. Der `MISTRAL_API_KEY` liegt ausschließlich auf dem Server (`.env`) und wird nie an den Client gesendet.

TRIBUTUM schickt dem Nutzer per Chat, Sprache (TTS) und Zeitplan (Wecker, stündlich, zufällig, bei App-Nutzung) Huldigungen, die auf Sprache, Name, Alter (Ton: 19–25 jugendlich, 26–59 erwachsen, ab 60 humorvoll; unter 18 wird abgebrochen) und Geschlecht zugeschnitten sind. Zusätzliche Huldigungen (z. B. die „weiteren 500") generiert Mistral auf Knopfdruck als Batch.

## Voraussetzungen

- Node.js ≥ 18
- Mistral API-Key: https://console.mistral.ai/api-keys

## Installation

```bash
npm install
cp .env.example .env
# .env öffnen und MISTRAL_API_KEY eintragen
```

## Lokal ausführen

```bash
# Entwicklung (mit automatischem Neustart):
npm run dev

# dann im Browser öffnen:
# http://localhost:3000
```

Produktion:

```bash
npm run build
npm start
# http://localhost:3000
```

Weitere Skripte: `npm run typecheck` (TypeScript-Prüfung ohne Build).

## Auf dem iPhone installieren

1. App lokal starten (`npm run dev` oder `npm start`) und im lokalen Netzwerk erreichbar machen.
2. Auf dem iPhone Safari öffnen, die Adresse aufrufen.
3. Teilen-Symbol → „Zum Home-Bildschirm hinzufügen". Fertig – TRIBUTUM verhält sich wie eine App.
4. Android folgt später mit demselben Web-Build bzw. einem nativen Port.

## API-Endpunkte (nur Server)

| Endpunkt | Beschreibung |
| --- | --- |
| `POST /api/chat` | Chat mit `mistral-small-latest`; Body: `{ language, name, age, gender, messages: [{role, content}] }` → `{ reply }` |
| `POST /api/compliment` | Eine neue, personalisierte Huldigung → `{ text, source }` (Fallback ohne Key: integrierte deutsche Phrase) |
| `POST /api/compliments/batch` | Batch neuer Huldigungen (1–50) → `{ items }` |
| `GET /api/health` | `{ ok, model, keyConfigured }` |

## Design & Toneffekte

- Hintergrund: `public/assets/blume-bg.jpg` (Vergissmeinnicht-Foto, aus hochgeladenem PDF extrahiert)
- App-Icon: `public/assets/icon-512.png` (Herzblume/Dicentra, quadratischer Crop) + `icon.svg` als Fallback
- Akzentbild: `public/assets/blume-orange.jpg`
- Farbpalette aus den Fotos: Blau `#6A99FF`, Pink `#FF69B4` / `#D685C1`, Gold `#FFD700`, Orange `#FC7B00`, Grün `#228B22`, Weiß `#FFFFFF`
- Toneffekt: `public/assets/chime.mp3` („Harmony in three chords“) wird bei jeder Huldigung abgespielt – abschaltbar in den Einstellungen („🔔 Toneffekt“); zusätzlich liest die gewählte KI-Stimme die Huldigung vor (Web Speech API)

## Native Apps (iOS & Android)

Die App ist **Capacitor-fertig** (`capacitor.config.ts`, Plugins für lokale Benachrichtigungen und Sprachausgabe). Anleitung für App Store / Google Play, Backend-Hosting und die beiden Repos (`TRIBUTUM-Apple`, `TRIBUTUM-Android`): siehe [NATIVE.md](./NATIVE.md). Der `MISTRAL_API_KEY` bleibt serverseitig – die nativen Apps rufen das gehostete Backend per HTTPS (Basis-URL in `public/config.js`).

## Sprachen & Gratis-/Bezahl-App

- **18 Sprachen** (Onboarding → Sprache): Deutsch, English, Français, Español, Italiano, Português, Nederlands, Русский, Українська, 中文, العربية, हिन्दी, 日本語, 한국어, Türkçe, Bahasa Indonesia, Tiếng Việt, Polski. Huldigungen und Chat-Antworten kommen in der gewählten Sprache (TTS-Stimme via Locale z. B. `ar-SA`, `hi-IN`, `ja-JP`, `pl-PL`).
- **App-Version:** „Gratis-App" oder „Bezahl-App (Premium)". Nur in der Bezahl-App kann eine **frei gewählte Anrede** hinterlegt werden (z. B. „Lieber Peter" oder „Verehrte Frau Professorin") – sie wird serverseitig vor **jede** Huldigung und jede Chat-Antwort gesetzt (`Anrede, …`). Die eigentliche Zahlungs-/Store-Anbindung (App Store / Google Play) folgt mit der nativen iOS-/Android-App.

## Projektstruktur

```
tributum/
├── package.json
├── tsconfig.json
├── .env.example          # MISTRAL_API_KEY (nie committen – .env ist gitignored)
├── src/
│   ├── server.ts         # HTTP-Server, Mistral-SDK, API-Routen, statische Dateien
│   └── phrases.ts        # integrierte Huldigungs-Sammlung (allgemein / weiblich / männlich)
└── public/               # Frontend (kein Build nötig)
    ├── index.html        # Onboarding + Chat-Schnittstelle
    ├── app.js            # Chat, TTS-Stimmen, Zeitpläne (localStorage)
    ├── style.css
    ├── manifest.webmanifest
    ├── icon.svg
    └── assets/           # Hintergrund, Icon, Toneffekt (chime.mp3)
```

## Sicherheit

- Der API-Key wird nur in `src/server.ts` aus `process.env` gelesen; es gibt keine Route, die ihn ausgibt.
- Client-seitige Chat-Eingaben werden serverseitig auf Rolle und Länge begrenzt; der System-Prompt (Persona, Alter/Geschlecht/Sprache) wird immer serverseitig gesetzt.
- Unter 18 Jahren verweigert der Server jeden API-Aufruf mit HTTP 403.
