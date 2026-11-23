# Building and shipping

Four workflows, in order of how quickly they get you running.

---

## 1. Expo Go — fastest

```bash
npx expo start
```

Scan the QR code with Expo Go. No build, instant reload.

**What works:** everything except remote push notifications.

**What does not:** push notifications are unavailable in Expo Go on Android from
SDK 53 onwards (an Expo platform change, not a limitation of this app). Local
notifications still work. The in-app notification inbox — the primary channel —
works fully, because it is written by database triggers.

Use Expo Go for day-to-day UI work. Switch to a development build when you need
to test push.

---

## 2. Development build — for push and native debugging

```bash
# Local, needs Android Studio
npx expo run:android

# Or in the cloud, no local SDK needed
npx eas-cli@latest build --profile development --platform android
```

A development build includes the same JS reloading as Expo Go, plus every
native module in `package.json`.

---

## 3. Android APK — a file people can install

This is the artefact to hand someone for testing. Two routes.

### A. Locally — free, no queue, no account

Needs Android Studio (or the command-line tools) and a JDK 17+.

```bash
# 1. Generate the native project (do this after any app.json change)
npx expo prebuild --platform android --clean

# 2. Build
cd android
./gradlew assembleRelease          # macOS / Linux
gradlew.bat assembleRelease        # Windows

# 3. Collect it
#    android/app/build/outputs/apk/release/app-release.apk
```

Install with `adb install app-release.apk`, or copy it to a phone and open it
(the device must allow installing from unknown sources).

> A release build needs a signing key. Without one, Gradle signs with the debug
> keystore — fine for testing, not for distribution. To create a real key:
>
> ```bash
> keytool -genkey -v -keystore waitwallet.keystore \
>   -alias waitwallet -keyalg RSA -keysize 2048 -validity 10000
> ```
>
> Then add it to `android/gradle.properties` and reference it in
> `android/app/build.gradle`. **Keep the keystore and its passwords out of
> git** — `.gitignore` already excludes `*.keystore`. Losing it means you can
> never update the app on Play.

### B. EAS Build — free tier, no local Android SDK

```bash
npm install -g eas-cli
eas login
eas build:configure
npm run build:apk          # eas build --platform android --profile preview
```

The `preview` profile in `eas.json` produces an **APK** (rather than an AAB),
which is what you want for direct install. EAS manages signing for you.

The free tier has a limited number of builds per month and uses a shared queue,
so waits can be long. `npm run build:apk-local` runs the same EAS profile on
your own machine, which skips the queue.

---

## 4. Play Store — AAB

```bash
npm run build:aab          # eas build --platform android --profile production
```

The `production` profile builds an **Android App Bundle**, which Play requires.
`autoIncrement` is on, so the version code rises with each build.

Before your first submission you will also need: a Play Console account
(one-off fee), a privacy policy URL, a store listing with screenshots, and a
completed data-safety form. Declare that the app collects an email address for
authentication and user-generated content.

---

## iOS

The configuration is in place — `ios.bundleIdentifier`, the photo and camera
usage strings, `supportsTablet`, and the `preview` profile builds for the
simulator.

**This has not been verified on an iOS device, and that is worth stating
plainly.** A real iOS build additionally requires:

- a Mac with Xcode 26.4+ (SDK 58's minimum), or EAS Build;
- an Apple Developer Program membership (paid annually — the one part of this
  project that is not free);
- a bundle identifier registered in your Apple account;
- provisioning profiles and certificates, which EAS can manage;
- App Store Connect setup, and App Review for public distribution.

```bash
eas build --platform ios --profile preview       # simulator build
eas build --platform ios --profile production    # App Store
```

Do not treat iOS as done until you have run it on hardware.

---

## After changing configuration

`app.json`, config plugins and native dependencies only take effect after a
rebuild:

```bash
npx expo prebuild --clean     # regenerate native projects
npx expo start --clear        # clear the Metro cache
```

`ios/` and `android/` are generated. Never edit them by hand — your changes are
lost on the next prebuild. Configure native behaviour through `app.json` and
config plugins instead.

---

## Environment variables in builds

`EXPO_PUBLIC_*` values are **inlined at bundle time**, not read at runtime. That
means:

- changing `.env` requires a restart (`--clear`) or a rebuild;
- the values are readable by anyone who unpacks the APK;
- `eas.json` sets `EXPO_PUBLIC_ENV` per profile, and other values should be set
  as EAS secrets or in the profile's `env` block.

Never put the Supabase service-role key in any of these.

---

## Pre-release checklist

```bash
npm run verify     # typecheck + lint + tests
npx expo-doctor    # dependency and config sanity
```

Then, against a disposable database:

```bash
node supabase/tests/rls-check.mjs
```

Also confirm by hand:

- [ ] Migrations applied in order on the target project
- [ ] `.env` points at the right project
- [ ] A fresh sign-up creates a profile
- [ ] Voting, blind voting, and changing a vote behave correctly
- [ ] A private group request is invisible to a non-member
- [ ] Images upload and display
- [ ] Dark mode looks right on the main screens
- [ ] App icon and splash render on a real device
