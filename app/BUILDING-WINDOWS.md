# Building the Android app on Windows

Three Windows-specific problems block the first debug build. Each one has a fix that changes nothing system-wide.

1. **Paths longer than 260 characters.** The React Native codegen for libraries like `react-native-screens`
   and `react-native-gesture-handler` embeds the project path inside its object paths. Two things fix it:
   - keep the repo at a short path, such as `D:\mecha`;
   - build with **CMake 3.31.6**, whose `ninja` 1.12.1 handles long paths when Windows has `LongPathsEnabled = 1`.
     The SDK default, CMake 3.22.1, bundles `ninja` 1.10.2, which does not.

   ```powershell
   sdkmanager --install "cmake;3.31.6"
   ```

   Then point `android/local.properties` at it. `expo prebuild` deletes this file, so write it again after
   every prebuild, with `sdk.dir` and `cmake.dir`:

   ```properties
   sdk.dir=C\:\\Users\\<you>\\AppData\\Local\\Android\\Sdk
   cmake.dir=C\:\\Users\\<you>\\AppData\\Local\\Android\\Sdk\\cmake\\3.31.6
   ```

2. **`subst` drives break the build.** Node resolves a `subst` drive to its real path, so Gradle ends up with
   mixed roots. Build from a real short path instead.
3. **ccache from another toolchain.** Strawberry Perl puts `ccache` on `PATH`, and it fails to create its temp
   directory. Disable it for the build with `CCACHE_DISABLE=1`.

Debug build for a physical arm64 phone, using Android Studio's bundled JDK:

```powershell
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$env:CCACHE_DISABLE = '1'
npx expo prebuild -p android --no-install
cd android
.\gradlew.bat assembleDebug -PreactNativeArchitectures=arm64-v8a
.\gradlew.bat --stop
```

The APK lands in `android/app/build/outputs/apk/debug/app-debug.apk`. An emulator needs `x86_64` added to
`reactNativeArchitectures`.
