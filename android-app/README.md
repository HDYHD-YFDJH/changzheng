# Touch Stream Android

This is a native Android WebView shell for the Touch Stream mobile client.
It opens the HTTPS GitHub Pages client at:

https://hdyhd-yfdjh.github.io/changzheng/touch-stream.html

## Build with Android Studio

1. Open this folder in Android Studio Hedgehog or newer.
2. Let Gradle sync and install Android SDK Platform 35 / Build Tools.
3. Run **app** on an Android 6.0+ device, or choose **Build > Build APK(s)**.
4. The debug APK is produced at `app/build/outputs/apk/debug/app-debug.apk`.

The app keeps JavaScript, DOM storage, WebRTC video playback, touch input, and
screen wake enabled. It blocks non-HTTPS navigation and does not grant camera or
microphone permissions because the Android side only receives the host stream and
sends touch events.

## Cross-network note

The app only wraps the existing web client. Reliable cross-network video still
depends on the web deployment's signaling and TURN configuration. This app does
not replace the Windows host bridge (vJoy/ViGEm), and no Steam game-input
success is implied.
