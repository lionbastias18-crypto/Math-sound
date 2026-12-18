const config = {
  appId: 'com.numerosmusica.studio',
  appName: 'Números matemáticas como música',
  webDir: 'dist',
  backgroundColor: '#090B10',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: '#090B10',
      showSpinner: false,
    },
  },
};

export default config;
