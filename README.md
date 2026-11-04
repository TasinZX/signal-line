# Signal Line — app

One web app, installable two ways:

- **PWA**: "Add to Home Screen" on Android, the install button in Chrome/Edge on a computer.
- **Android APK**: the same app wrapped with Capacitor (`android/` folder).

Modes: **I'm on this train** (phone, works offline) and **Watch a train** (computer, paired by QR code).
Sharing uses the free public relay ntfy.sh. Everything is locked with the pairing code on the phone first,
so the relay can't read it. No accounts, no backend, no API keys.

## Build the APK (pick one)

### A. GitHub, no software needed (free)
1. Create a free GitHub account and a new **private** repository.
2. On the repository page choose **Add file → Upload files** and drag in the project's contents (everything except `node_modules`, `dist` and `test/shots`). GitHub takes up to 100 files per upload, so drag the `android` folder in a second upload. Keep the folder names as they are.
   The `.github` folder is hidden on Mac/Windows. If it didn't upload: **Add file → Create new file**, type the name `.github/workflows/android.yml`, paste the contents of that file from this project, and commit.
3. Open the **Actions** tab → **Build Signal Line** → **Run workflow**.
4. After ~8 minutes, open the finished run and download **signal-line-apk**. Unzip it: `signal-line.apk`.

### B. On your computer
Needs Node.js 22, Android Studio (it brings the Android SDK and Java 21).
```
npm install
npm run android:sync      # builds the web app and copies it into android/
npx cap open android      # opens Android Studio
```
In Android Studio: wait for "Gradle sync" to finish → **Build → Build App Bundle(s)/APK(s) → Build APK(s)**.
The file appears in `android/app/build/outputs/apk/debug/app-debug.apk`.
Or from a terminal: `cd android && ./gradlew assembleDebug`.

## Install the APK on the phone (e.g. Samsung S21)
1. Send `signal-line.apk` to the phone (Google Drive, USB cable, or email to yourself).
2. Open it from **My Files → Downloads** (or the notification).
3. If asked, allow **Install unknown apps** for that app (Files/Chrome), then go back.
4. Tap **Install**, then **Open**. Allow **Location** ("While using the app").

## Put the PWA online (free) and install it
The `dist/` folder is the finished PWA. It must be served over https.
1. Go to app.netlify.com/drop and drop the `dist` folder (free, no card). You get a link like `https://xyz.netlify.app`.
2. Rebuild once with that link so the computer's QR code opens it on phones:
   `VITE_APP_URL=https://xyz.netlify.app npm run build`, then drop `dist` again.
3. **Android**: open the link in Chrome → menu ⋮ → **Add to Home screen** → **Install**.
   **Computer**: open the link in Chrome/Edge → the install icon in the address bar (or the **Install** button in the app header).
After the first visit everything works offline, including 3D and Bangla.

## Develop and test
```
npm install
npm run dev                     # http://localhost:5173
npm test                        # unit tests (timetable, tracking, codes, encryption)

# browser tests (Playwright + Chrome), with a local stand-in for the relay:
npm run relay:mock &            # http://localhost:8787
VITE_RELAY_URL=http://localhost:8787 npm run build && npm run preview &
cd test && python3 states.py    # every screen and state at 360/390/768/1366, EN + BN, layout checks
python3 e2e.py                  # install → pick train → live → share to PC → lost → recovery → stop
python3 qr.py                   # scanning the PC's QR code with the phone camera
python3 pwa.py                  # installable + full offline after first visit
python3 perf.py                 # frame rate with the CPU slowed 4x
```
Before releasing, rebuild **without** `VITE_RELAY_URL` (it then uses ntfy.sh).

## Files
- `src/core/` trip tracking, timetable, sharing, day/night, Bangla/English text
- `src/pages/` Home, train picker, live trip, watch (computer), pair
- `src/ui/` live view, top-view map, share sheet, QR, scanner
- `src/three/` 3D train view (loaded only when opened)
- `android/` Capacitor Android project; `scripts/android-assets.py` redraws its icons and splash
- `.github/workflows/android.yml` free cloud build of the APK
