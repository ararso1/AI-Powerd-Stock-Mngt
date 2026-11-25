# Efnan Business Android package

The APK is a Chrome wrapper around `https://coffee.efnanbusinessplc.com`. The Next.js app and the API stay on the server. Rebuild this package only when the icon, name, start URL, or signing key changes. Every other product update ships by deploying the website.

This machine needs JDK 17 (`keytool` and `java` on PATH) and Node.js. Bubblewrap downloads the Android SDK on the first build.

## 1. Deploy the website first

The live site must already serve:

- `/manifest.webmanifest`
- `/sw.js`
- `/icons/icon-192.png`, `/icons/icon-512.png`, `/icons/icon-maskable-512.png`
- `/.well-known/assetlinks.json`

## 2. Create the signing key once

```powershell
cd android
.\create-signing-key.ps1
```

Copy the printed SHA-256 into `sha256_cert_fingerprints` in `stock-frontend/public/.well-known/assetlinks.json`, then deploy again. Back up `android.keystore` and `keystore.properties`. Losing them means a new app id and a reinstall on every phone.

## 3. Build

```powershell
cd android
npx @bubblewrap/cli build
```

The signed APK is written in this folder. `appVersionCode` in `twa-manifest.json` must increase for each Play upload.

## 4. Install for staff

Copy the APK to the phone, allow install from that source, and open it. Chrome must be installed. First confirm login, one photo upload, and one report on a real device.

Google Play is optional. The Play Console fee is $25 once. Use an AAB (`bubblewrap build` also produces one when Play signing is configured) for the store. Direct install does not need Play.

## 5. Later updates

- Website or API change: deploy the server. Phones pick it up on the next open. No new APK.
- Icon, name, or Android SDK bump: increase `appVersionCode`, run `bubblewrap build` with the same keystore, and send the new APK.
