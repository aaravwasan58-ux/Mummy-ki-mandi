# Mummy Ki Mandi — Store Launch Kit

Your game is already configured with `capacitor.config.json`, a ready-to-host Privacy Policy at `/privacy.html`, and a square app icon in `src/assets/images/` (generated as `app_icon_*.jpg`).

Because creating Google Play / Apple Developer accounts, paying store fees, signing binaries, and running Xcode require your personal identity & computer, follow these final steps after clicking **Publish** and **GitHub** in AI Studio:

## 1. Wrap & Build Locally (After Exporting to GitHub)
Clone your exported repo and run:
```bash
npm install
npm run build
npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios
npx cap add android
npx cap add ios
npx cap sync
```

## 2. Lock Landscape Orientation
- **Android** (`android/app/src/main/AndroidManifest.xml`): add `android:screenOrientation="sensorLandscape"` on `<activity ...>`.
- **iOS** (`ios/App/App/Info.plist`): keep only `UIInterfaceOrientationLandscapeLeft` and `UIInterfaceOrientationLandscapeRight` under `UISupportedInterfaceOrientations`.

## 3. Generate Native Icons & Splash Screens
Convert the square icon artwork in `src/assets/images/` to `resources/icon.png` (1024×1024), then run:
```bash
npm install -D @capacitor/assets
npx capacitor-assets generate
```

## 4. Upload to the Stores
- **Google Play Store ($25 one-time)**
  - Run `npx cap open android` → Android Studio → **Build → Generate Signed App Bundle (`.aab`)**.
  - Upload to Google Play Console (new personal accounts must complete a 14-day closed test with 12 testers before production).
  - Under **Monetize → App pricing**, set it to **Paid** and choose your price (cannot switch Free → Paid later).
- **Apple App Store ($99/year, requires Mac + Xcode)**
  - Run `npx cap open ios` → Xcode → set your Signing Team & Bundle ID (`com.mummykimandi.game`).
  - **Product → Archive** → Distribute to **App Store Connect**.
  - Under **Pricing and Availability**, choose your **Paid** price tier.

## 5. Copy-Paste Store Listing Text
- **App Name**: `Mummy Ki Mandi`
- **Short Description (Play Store, ≤80 chars)**:
  `Bargain hard at a lively 3D Indian sabzi mandi, drive autos & visit kiryana shops!`
- **Full Description**:
  `Step into the shoes of India's sharpest bargain queen in Mummy Ki Mandi! Leave Sharma Niwas by auto-rickshaw, family car, or scooter and head straight into a bustling 3D street market complete with dynamic day-to-night lighting, rainstorms, post-rain puddles, and busy traffic. Haggle down 14 vendors and walk-in kiryana shopkeepers using smart offers, bluffing walk-aways for callbacks, and rival stall callouts—all built for smooth horizontal mobile play.`
- **Privacy Policy URL**: `https://<your-published-app-url>/privacy.html`
- **Support Email**: `aaravwasan58@gmail.com`
- **Suggested Category**: Games → Simulation / Casual
- **Suggested Age Rating**: Everyone / 4+ (no ads, no accounts, no personal data collected)
