import type { CapacitorConfig } from '@capacitor/cli'

// The Android app is this same web app, shipped inside the APK (works offline with no server).
const config: CapacitorConfig = {
  appId: 'app.signalline',
  appName: 'Signal Line',
  webDir: 'dist',
  android: {
    // the share relay is https; nothing else leaves the phone
    allowMixedContent: false,
  },
  plugins: {
    KeepAwake: {},
  },
}

export default config
