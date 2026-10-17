# TaalimX for Android

Native Android app (Kotlin, Jetpack Compose, Material 3) for parents and teachers.
It talks to the TaalimX API described in [`docs/api-contract.md`](../../docs/api-contract.md).
Admins use the web dashboard.

## What's in it
- **Parents:** sign up / sign in, onboarding (profile → children → optional saved card → done), find teachers,
  book a lesson (child, subject, date, free time slot, online or in person, *card after class* or *pay now*),
  my classes (pay, cancel, join the online classroom), saved cards (add / make default / remove), and settling
  unpaid after-class charges.
- **Teachers:** classes (upcoming / to complete / completed), mark complete (explains the classroom
  attendance rule if it isn't met), earnings wallet, payouts history, EFT bank details.
- **Online classroom:** LiveKit video for both roles: camera, microphone, flip camera, leave.
  The Join button only appears inside the window (15 min before → 30 min after the class); the server enforces it too.
- **Payments:** provider pages open in a WebView. PayFast's form-post checkout is submitted from an
  auto-posting HTML page. When the provider redirects to a TaalimX return URL
  (`/parent/payment-success`, `/parent/payment-cancelled`, `/parent/payment-methods`, `/parent/onboarding`)
  the app closes the WebView and polls the API (PayPal is captured server-side via `/api/checkout/paypal/capture`).

## Project layout
```
app/src/main/kotlin/za/co/taalimx/app/
  TaalimXApplication.kt, MainActivity.kt
  data/        AppContainer (manual DI), TokenStore (encrypted session), TaalimXRepository
  data/api/    Retrofit interface, OkHttp client, ApiException + apiCall()
  data/model/  @Serializable API models (lenient number parsing for Postgres decimals)
  ui/          AppNavigation (role routing, bottom bars), theme, common components
  ui/auth  ui/parent  ui/teacher  ui/payment  ui/classroom
  util/        ZAR formatting, dates, join window
```

## Requirements
- JDK 17+ (21 works), Android SDK with platform 35 and build-tools 35.
- The TaalimX backend running locally (`cd backend && npm run dev`, port 4000).

## Build & run
```bash
cd mobile/android
echo "sdk.dir=$HOME/Library/Android/sdk" > local.properties   # once; gitignored
./gradlew assembleDebug                                       # app/build/outputs/apk/debug/app-debug.apk
./gradlew installDebug                                        # onto a running emulator/device
```
Or open `mobile/android` in Android Studio and run the `app` configuration.

## Configuration
| Setting | Where | Default |
|---|---|---|
| API URL | `app/build.gradle.kts` → `API_URL` | debug `http://10.0.2.2:4000` (the emulator's alias for your Mac), release `https://api.taalimx.co.za` |
| Web URL (payment return paths) | `FRONTEND_URL` | matched by path only, so any host works |
| Cleartext HTTP | `src/debug/res/xml/network_security_config.xml` | debug builds only, `10.0.2.2` / `localhost` |

On a physical device, change the debug `API_URL` to your machine's LAN IP and add it to the debug network security config.

### Online classroom locally
Run `livekit-server --dev` and set `LIVEKIT_URL=ws://<your-mac-ip>:7880`, `LIVEKIT_API_KEY=devkey`,
`LIVEKIT_API_SECRET=secret` in `backend/.env`. The emulator can't reach `localhost` on your Mac, so use the IP
(or `ws://10.0.2.2:7880` for emulator-only testing).

## Demo accounts (after `npm run seed` in backend)
Password `Demo1234!`: `nadia.parent@demo.taalimx.local`, `zainab.parent@demo.taalimx.local` (saved card + unpaid lesson),
`shireen.parent@demo.taalimx.local` (onboarding not finished), `yusuf.teacher@demo.taalimx.local`.
