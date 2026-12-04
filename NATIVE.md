# TRIBUTUM als native App (iOS & Android) mit Capacitor

Die Web-App ist nativ-fertig vorbereitet. Es gibt **zwei Repos**:
- `CitharaGray/TRIBUTUM-Apple` → iOS-App (App Store)
- `CitharaGray/TRIBUTUM-Android` → Android-App (Google Play)

Beide enthalten denselben App-Code (dieses Repo) plus das jeweilige native Projekt (`ios/` bzw. `android/`), erzeugt mit Capacitor.

## 1. Backend hosten (MISTRAL_API_KEY bleibt serverseitig!)

Der Key darf **niemals** in die App — sonst ist er auf jedem Handy auslesbar.
Das Backend (`src/server.ts`) wird gehostet, die Apps rufen es per HTTPS:

- **Render / Railway / Fly.io / eigener VPS**: Repo deployen, Umgebungsvariable `MISTRAL_API_KEY` setzen, `npm install && npm run build && npm start` (Port via `PORT`).
- Ergebnis-URL z. B. `https://tributum-api.onrender.com`
- In `public/config.js` der App eintragen: `window.TRIBUTUM_API_BASE = "https://tributum-api.onrender.com";`
- CORS: Für native Apps muss der Server `Access-Control-Allow-Origin: *` erlauben (see unten).

### CORS im Server aktivieren (für native Apps nötig)

In `src/server.ts` in `sendJson` bzw. im Response-Header ergänzen:

```ts
res.writeHead(status, {
  "Content-Type": "application/json; charset=utf-8",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
});
```

und OPTIONS-Requests mit 204 beantworten. (Alternativ: Die Apps als reine WebView ohne eigene Origin – dann entfällt CORS; sicherer ist aber das HTTPS-Backend.)

## 2. Native Projekte erzeugen (einmalig pro Plattform)

Voraussetzungen: Node ≥ 18, `npm install`.

```bash
npm run cap:sync          # web nach public/ kopieren + Bridge
npx cap add ios           # erzeugt ios/  (im Repo TRIBUTUM-Apple)
npx cap add android       # erzeugt android/ (im Repo TRIBUTUM-Android)
```

- `capacitor.config.ts`: `appId: "com.tributum.app"`, `webDir: "public"`
- Vor jedem Release: `npm run build && npx cap sync` (aktualisiert das Web-Bundle im nativen Projekt)

## 3. iOS (Repo TRIBUTUM-Apple)

- Mac mit **Xcode** und **Apple Developer Program** (99 $/Jahr) nötig
- `npx cap open ios` → Xcode-Projekt `ios/App/App.xcworkspace`
- In Xcode: Signing & Capabilities → Team wählen, Bundle-ID `com.tributum.app`
- Info.plist: `NSUserNotificationsUsageDescription` (lokale Benachrichtigungen), ggf. `NSSpeechRecognitionUsageDescription`
- Archivieren → App Store Connect → Review einreichen
- Push: `git push` des Repos; lokal in Xcode: Product → Archive → Distribute

## 4. Android (Repo TRIBUTUM-Android)

- **Google Play Developer Account** (25 $ einmalig) nötig
- `npx cap open android` → Android Studio
- `android/app/build.gradle`: `applicationId "com.tributum.app"`, Version festlegen
- Keystore anlegen, signiertes AAB: Build → Generate Signed Bundle (AAB) → Play Console hochladen
- Berechtigungen: `POST_NOTIFICATIONS` (Android 13+) wird vom Local-Notifications-Plugin deklariert

## 5. Features in der nativen App

- **Lokale Benachrichtigungen** (`@capacitor/local-notifications`): Wecker (täglich), stündlich im gewählten Zeitfenster, N zufällige Zeiten/Tag – werden vom Betriebssystem ausgelöst, auch wenn die App zu ist. Tippen auf die Benachrichtigung → App holt eine frische Huldigung vom Backend (Chime + Stimme).
- **Sprachausgabe** (`@capacitor/text-to-speech`): native Stimme mit Pitch/Rate je nach gewählter KI-Stimme.
- **Chime**: `public/assets/chime.mp3` wird mitgeliefert.
- Web/PWA-Verhalten bleibt erhalten (gleicher Code, Fallbacks auf Web Speech API + In-App-Timer).
