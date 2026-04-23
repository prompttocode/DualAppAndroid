# DualApp

Android-first React Native shell for a virtualized multi-instance app runner.

## What is in this repo

- React Native 0.84 UI shell for managing cloned app instances
- Vendored BlackBox-based Android engine under [`android/virtualization/Bcore`](/Users/namdeptrai/Documents/react-native/DualApp/android/virtualization/Bcore)
- TurboModule bridge named `DualAppEngine`
- Local persistence for imported packages, clone metadata, diagnostics, and recent logs
- Deep-link route activity for launching a clone by `instanceId`

## Current workflow

1. Host apps are discovered from Android package manager.
2. APK paths can be imported manually, including directories that contain split APK files.
3. Each clone maps to a dedicated virtual user inside the engine.
4. The RN app can launch, delete, resync, and inspect clone instances.

## Main Android entrypoints

- [`MainApplication.kt`](/Users/namdeptrai/Documents/react-native/DualApp/android/app/src/main/java/com/dualapp/MainApplication.kt)
- [`DualAppBlackBoxDelegate.kt`](/Users/namdeptrai/Documents/react-native/DualApp/android/app/src/main/java/com/dualapp/dualappengine/DualAppBlackBoxDelegate.kt)
- [`DualAppEngineModule.kt`](/Users/namdeptrai/Documents/react-native/DualApp/android/app/src/main/java/com/dualapp/dualappengine/DualAppEngineModule.kt)
- [`DualAppEngineManager.kt`](/Users/namdeptrai/Documents/react-native/DualApp/android/app/src/main/java/com/dualapp/dualappengine/DualAppEngineManager.kt)
- [`NativeDualAppEngine.ts`](/Users/namdeptrai/Documents/react-native/DualApp/src/specs/NativeDualAppEngine.ts)

## Build notes

- The project uses JDK 17.
- Gradle codegen has been validated with `:app:generateCodegenArtifactsFromSchema`.
- In this environment, `node`, `npm`, and `npx` are not installed on `PATH`, so JS-side CLI checks could not be run here.
- The local Android SDK had a broken NDK 29 install, so the repo is pinned to the working local NDK `27.1.12297006` for verification. If you want to move back to NDK 29, reinstall that SDK component first.

## Known limitations

- Split APK import is stored and surfaced in diagnostics, but install currently falls back to the chosen base APK path.
- Google apps, banking apps, anti-cheat games, and Play Integrity-heavy apps are still best-effort only.
- iOS is intentionally out of scope for cloning and only shows an unsupported screen.
# DualAppAndroid
