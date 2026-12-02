# Mobile build and release

## 1. Pipelines (GitHub Actions)

| Workflow | Trigger | Output |
| --- | --- | --- |
| `android-apk.yml` | push to `build-apk` (mobile changes) or manual | `flutter analyze`, unit tests, release APK; GitHub release `apk-build-<run>`; build number = run number |
| `ios.yml` | push to `build-apk` or manual | macOS runner, `flutter build ios --release --no-codesign`; unsigned `Runner.app` artifact (proves the iOS build compiles) |
| `mobile-white-label.yml` | manual, per client | Branded APK + AAB with the client's name, package id, API address, deep-link host and (optionally) the client's signing key |

Every build passes `--dart-define=API_BASE_URL=…` and `--dart-define=APP_BUILD=<run number>`; the app compares its
build with **Control Center → Settings → Mobile app versions** (minimum = force update, latest = offer update).

## 2. Android signing (Play Store)

1. Create an upload key once: `keytool -genkey -v -keystore stateown-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload`.
2. GitHub → repository → Settings → Secrets → Actions: `ANDROID_KEYSTORE_BASE64` (`base64 -w0 stateown-upload.jks`),
   `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
3. The next `android-apk.yml` run signs with it (the log says "Release keystore configured"). Without the secrets builds
   are debug-signed and only suitable for side-loading.
4. Play Console: create the app with id `com.recrm.real_estate_crm`, enable Play App Signing, upload the AAB
   (`flutter build appbundle`, or the white-label workflow which also produces an AAB).

Keystores and passwords live only in GitHub secrets / the owner's password manager — never in the repository.

## 3. iOS (App Store)

Needs an Apple Developer account (owner). Steps once the account exists:
1. Xcode → Runner → Signing & Capabilities: team, bundle id (e.g. `com.stateown.app`), Push Notifications,
   Associated Domains `applinks:dalliqo.naiqlabs.com` (portal links); upload the APNs key to Firebase.
2. Add `GoogleService-Info.plist` (Firebase) to `ios/Runner`.
3. Signed build: `flutter build ipa --release --dart-define=API_BASE_URL=https://dalliqo.naiqlabs.com --dart-define=APP_BUILD=<n>`,
   upload with Transporter or `xcrun altool`; TestFlight → review → release.
4. To automate in CI, add the App Store Connect API key and certificates as secrets and extend `ios.yml` with
   `flutter build ipa` + `xcrun altool --upload-app` (kept unsigned today because no Apple credentials exist).

## 4. White-label apps

Two levels:

| Level | How | When |
| --- | --- | --- |
| **Runtime branding** (shared "Stateown" app) | White-label plan → brand colour, logo, name, sign-in texts applied after sign-in (and on the tenant's portal/web) | Default for every white-label tenant |
| **Separate store app** | Run `mobile-white-label.yml` with the client's app name, unique package id, API address (their custom domain), deep-link host and signing-secret prefix | When the contract includes a separately published app |

Per-client checklist for a separate store app:
1. Unique package id (never reuse) and app name; app icon set (replace `android/app/src/main/res/mipmap-*` in a
   client branch or add an icon step — icons are not yet parameterised).
2. Client signing key stored as `<PREFIX>_KEYSTORE_BASE64`, `<PREFIX>_KEYSTORE_PASSWORD`, `<PREFIX>_KEY_ALIAS`,
   `<PREFIX>_KEY_PASSWORD` secrets.
3. Store listing under the client's (or Stateown's) developer account; privacy policy URL; screenshots.
4. Firebase: add the package id to the Firebase project (or the client's own) and supply `google-services.json` for
   branded push.
5. Record the variant (client, package id, build numbers, store links) in the client's tenant notes in the
   Control Center.

## 5. Release checklist

1. `flutter analyze` + tests green (workflow).
2. Bump `version:` in `mobile/pubspec.yaml` for store releases (build number comes from CI).
3. Set **latest build** in the Control Center when the build is published; raise **minimum build** only for
   breaking API changes.
4. Smoke test on a real device: sign in, sync, create a lead offline then online, upload a photo, receive a push.
