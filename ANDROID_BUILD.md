# Compilación Android APK — Números matemáticas como música

Este proyecto utiliza **una única base de código** (React + TypeScript + Vite + PWA) preparada con **Capacitor** para generar la aplicación Android instalable (`com.numerosmusica.studio`).

## Requisitos previos en tu equipo

- Node.js 20+ y npm
- Java JDK 21 (incluido en Android Studio 2026+)
- Android Studio con Android SDK 34+ y Command-line Tools

## 1. Generar la compilación web y el proyecto Android

```bash
npm install
npm run build
npx cap add android
npx cap sync android
```

## 2. Permisos recomendados en `android/app/src/main/AndroidManifest.xml`

Añade dentro de `<manifest>`:

```xml
<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />
<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />
<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />
<uses-permission android:name="android.permission.INTERNET" />
```

## 3. Icono y pantalla de inicio

Los iconos base están en `public/icon.svg`, `public/pwa-192x192.png`, `public/pwa-512x512.png` y `public/pwa-maskable-512x512.png`.  
Para generar automáticamente los recursos `mipmap-*` y el splash screen en Android:

```bash
npm install -D @capacitor/assets
npx capacitor-assets generate --android
```

## 4. Generar el APK de depuración

```bash
npx cap open android
```

En Android Studio: **Build → Build Bundle(s) / APK(s) → Build APK(s)**.  
O por línea de comandos:

```bash
cd android
./gradlew assembleDebug
```

El archivo instalable se creará en: `android/app/build/outputs/apk/debug/app-debug.apk`.

## 5. Generar el APK de lanzamiento firmado

1. Crea tu keystore una sola vez:
   ```bash
   keytool -genkey -v -keystore numerosmusica-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias numerosmusica
   ```
2. En Android Studio: **Build → Generate Signed Bundle / APK… → APK**.
3. Selecciona tu `.jks`, contraseña y alias, elige `release` y pulsa **Finish**.
4. El APK firmado quedará en `android/app/build/outputs/apk/release/app-release.apk`.

## Funcionalidades nativas conectadas

- Guardado real de exportaciones (WAV, MP3, OGG, vídeo y copias `.nmm.json`) en `Documentos/NumerosMusica/` mediante `@capacitor/filesystem`.
- Hoja nativa de compartir de Android mediante `@capacitor/share`.
- Importación de sonidos WAV/MP3/OGG/FLAC y SoundFonts SF2/SF3 desde el selector de archivos de Android.
- Funcionamiento 100 % offline gracias a IndexedDB y al Service Worker PWA.

## Limitación del entorno de creación web

En este entorno en la nube no está instalado el Android SDK ni Gradle, por lo que no se puede emitir el binario `.apk` firmado directamente aquí. La configuración de Capacitor (`capacitor.config.ts`), los iconos PNG/SVG y el código nativo `@capacitor/filesystem` / `@capacitor/share` están incluidos y listos para compilar el APK con los comandos anteriores.
