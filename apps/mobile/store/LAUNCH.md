# Launching Foodo Merchant

Checked 26 December 2026. Work from top to bottom.

## 1. Accounts (owner of the company)

- [ ] Enrol with **Kitchyn's D-U-N-S number** (decided 28 December 2026). The stores will show
      Kitchyn's registered legal name as the seller. Its name and address on the D-U-N-S
      record must match Kitchyn's CAC certificate exactly.
- [ ] Our policies name **OSpace Technologies Ltd** as the operator. Have the lawyer confirm how
      the two companies are connected, and add a line saying so to the policies, so a store
      reviewer who sees both names has an answer.
- [ ] Apple Developer Program, enrolled as an **Organization** with Kitchyn's D-U-N-S number.
- [ ] Google Play Console, **Organization** account with the same number.
- [ ] A working support@foodo.ng inbox. Reviewers and users write to it.

## 2. Keys and services

- [ ] **Firebase**: add an Android app with package `com.foodo.merchant`, then replace
      `google-services.json`. The current file is for `com.kitchyn.merchant`, and the
      Android build fails with it.
- [ ] Upload the Firebase (FCM v1) key to Expo, so Android alerts arrive.
- [ ] Expo project: keep `kitchyn-merchant` (users never see it) or create a Foodo one.
      Decide before the first store build. If it changes, update `slug` and `projectId`
      in `app.config.ts` together.
- [ ] Production variables in Expo: `EXPO_PUBLIC_SUPABASE_URL`,
      `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_API_BASE_URL=https://dashboard.foodo.ng`,
      `EXPO_PUBLIC_APP_ENV=production`, plus the Sentry DSN and PostHog key.
      The local `.env` points at a computer on the office network, so it can't be used.

## 3. Demo restaurant

- [ ] One restaurant with a menu, a few made-up customers and orders, and an owner sign-in.
      Reviewers need it, and so do the screenshots. Keep it out of the public store list.

## 4. Test on real devices

- [ ] `npx eas-cli build --profile preview --platform android`, and an iPhone through TestFlight.
- [ ] A new order rings with the app open, in the background and closed.
- [ ] Tapping the alert opens the order.
- [ ] Accept, prepare, dispatch and cancel an order.
- [ ] Aeroplane mode, then back: missed orders appear.
- [ ] Prices with commas, photo upload, dark mode, sign out and in.
- [ ] Tablet in landscape. Request account deletion with a spare account.

## 5. Build and submit

- [ ] `npx eas-cli build --profile production --platform all`
- [ ] Fill in both listings from `listing.md`.
- [ ] iPhone: TestFlight first, then review.
- [ ] Android: internal testing first (`eas.json` uploads a draft there), then production.

## Already in place

- Bundle ID and package `com.foodo.merchant`, light and dark mode, tablet layout.
- Expo SDK 54 builds with Xcode 26, which Apple requires. From April 2027 Apple will
  require the version 27 SDK, so plan an Expo upgrade before then.
- Android targets API 36.
- Account deletion in the app and on the web; privacy, terms and support pages are live.
- Only the permissions the app uses, Apple's privacy manifest and the encryption answer.
- Square iOS icon, Android adaptive icon, Play icon and banner.
