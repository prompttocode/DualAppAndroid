# Clone App

Clone App is an Android utility that helps users manage additional app instances from a simple launcher. Users can pick an installed app from their device, add it to Clone App, and open the added instance from one place.

Clone App is an independent utility. It is not affiliated with, endorsed by, or sponsored by any third-party app developer, brand, platform, or service.

## Google Play Store Listing Draft

### App Name

Clone App

### Short Description

Create and manage separate app instances from a clean launcher.

### Full Description

Clone App helps you organize supported app instances in a simple private launcher.

Choose an installed app, add it to Clone App, and open the added instance whenever you need a separate app space. The home screen keeps your added apps easy to find, rename, refresh, or remove.

Key features:

- Add supported installed apps from your device
- Open added app instances from one clean launcher
- Rename added apps for easier organization
- Clear app-instance data when you want a fresh start
- Remove added apps from Clone App at any time

Important notes:

- Clone App is not an official app from any third-party app, brand, or platform.
- Clone App does not claim affiliation with any app shown in the app picker.
- Some apps may not support additional instances because of their own security, account, or device-integrity requirements.
- Clone App does not import APK files and does not install apps from unknown sources.
- Clone App does not sell or share your installed-app list for ads or analytics.

## Play Console Review Notes

Use this wording when Google Play asks why `QUERY_ALL_PACKAGES` is requested.

### Core Functionality

Clone App's core user-facing function is to let users choose an installed app on their device and manage an added app instance from a launcher-style interface. The installed-app list is required so users can search for and select the app they want to add.

### Why Broad App Visibility Is Needed

The app picker must show installed apps chosen by the user at runtime. A fixed `<queries>` list is not sufficient because Clone App does not know in advance which apps a user has installed or wants to add. Broad visibility is used only to display the local app picker and support user-initiated interoperability with installed apps.

### Data Use Statement

Installed-app inventory is used on device to display the app picker, create user-selected app entries, and keep those entries manageable inside Clone App. It is not sold, shared for advertising, or used for analytics monetization.

### Reviewer Instructions

1. Open Clone App.
2. Tap `Add App`.
3. Review the installed-app picker.
4. Select an app to add it to the Clone App launcher.
5. Open, rename, clear data, or remove the added app from the launcher.

### Demo Video Script

Record a short screen video showing:

1. Launching Clone App.
2. Tapping `Add App`.
3. Searching the installed-app list.
4. Adding one installed app.
5. Opening the added app entry from the Clone App home screen.

## Store Listing Safety Checklist

- Do not use third-party app names in the app title.
- Do not use third-party logos, icons, screenshots, or brand colors in the app icon or feature graphic.
- Do not write that Clone App is official, endorsed, partnered, or authorized by another app or service.
- Do not promise unsupported behavior such as unlimited clones, guaranteed account bypass, or compatibility with every app.
- Do not use words like `hack`, `mod`, `fake`, `bypass`, `avoid detection`, or `hide from system`.
- Use accurate screenshots that show Clone App's own UI, not another app's private screens or branding.
- Keep the description aligned with the app's real behavior after every update.

## Policy References

- Google Play requires sensitive permissions to be necessary for the app's promoted core functionality and limited to user-consented purposes: https://support.google.com/googleplay/android-developer/answer/9888170
- Google Play treats installed-app inventory as sensitive data and restricts `QUERY_ALL_PACKAGES` to core app functionality that needs broad app visibility for interoperability: https://support.google.com/googleplay/android-developer/answer/10158779
- Google Play prohibits misleading claims in title, icon, description, and screenshots: https://support.google.com/googleplay/android-developer/answer/9888077
- Google Play prohibits impersonating another app, developer, company, or established entity: https://support.google.com/googleplay/android-developer/answer/9888374

## Current Implementation Notes

- Android-only React Native app.
- App name is configured as `Clone App`.
- APK import and unknown-source installation flows are intentionally removed from the Play-ready build.
- The app still requests `QUERY_ALL_PACKAGES`, so the Play Console Permissions Declaration Form must be completed when submitting a release.
- iOS is out of scope.
