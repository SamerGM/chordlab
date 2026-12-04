import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.samer.chordlab',
  appName: 'Chord Lab',
  webDir: 'dist',
  android: {
    // lets the app talk to a plain-http server on your LAN during testing (https recommended)
    allowMixedContent: true,
  },
  server: { androidScheme: 'https' },
}

export default config
