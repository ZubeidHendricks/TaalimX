# TaalimX for iOS

Native SwiftUI app (iOS 17+) for parents and teachers. It uses the same REST API as the web app; the contract lives in [`docs/api-contract.md`](../../docs/api-contract.md).

## Setup

```bash
brew install xcodegen            # once
cd mobile/ios
xcodegen generate                # creates TaalimX.xcodeproj from project.yml
open TaalimX.xcodeproj
```

`project.yml` is the source of truth. The generated `.xcodeproj` is git-ignored, so re-run `xcodegen generate` after you add files or change settings.

If Xcode isn't your selected developer directory, prefix command-line builds with `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer`:

```bash
xcodebuild -project TaalimX.xcodeproj -scheme TaalimX \
  -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
```

The only dependency is the [LiveKit Swift SDK](https://github.com/livekit/client-sdk-swift), pinned to 2.17.0 through Swift Package Manager. The first package resolve downloads the WebRTC binary and takes several minutes.

## Configuration

The API and web URLs are build settings in `project.yml`, injected into `Info.plist`:

| Config | `TAALIMX_API_URL` | `TAALIMX_WEB_URL` |
|---|---|---|
| Debug | `http://localhost:4000` | `http://localhost:3001` |
| Release | `https://api.taalimx.co.za` (placeholder) | `https://taalimx.co.za` (placeholder) |

App Transport Security allows plain HTTP only for `localhost`, so the Simulator can reach a local backend. A physical device needs an HTTPS API URL, for example an ngrok tunnel.

For signing, set your team under Signing & Capabilities, or add `DEVELOPMENT_TEAM` in `project.yml`.

## What's in the app

- **Auth:** sign in, register as a parent or teacher, and sign out. The token is stored in the Keychain, and the app routes by role. Admins are directed to the web dashboard.
- **Parents:**
  - onboarding: profile, children, optional saved card, finish
  - teacher search, sorting and profiles
  - booking: student, subject, time, online or in person, with a choice of "charge my saved card after the class" or "pay now"
  - my classes: pay now, join the online class, cancel
  - payments: saved cards (add, set default, remove) and unpaid lessons (retry the card or pay another way)
- **Teachers:** classes grouped as awaiting completion, upcoming, and done. "Mark complete" shows any attendance requirement and the charge or payout result. There are also an earnings wallet and a bank details form.
- **Online classroom:** LiveKit video with mic and camera toggles, camera flip and leave. Teachers and parents can join from 15 minutes before a class until 30 minutes after it ends.

### Payments in the app

Checkout and saving a card both use the provider's hosted pages inside a `WKWebView` sheet (`Features/Payments`):

- `redirect` descriptors (Stripe, PayPal) load the URL.
- `form` descriptors (PayFast) load a page that POSTs the signed fields automatically.
- When the provider redirects back to `/parent/payment-success`, `/parent/payment-cancelled`, `/parent/payment-methods` or `/parent/onboarding` (on any host), the sheet closes. The app then captures the PayPal order (`?token=`) and polls `/api/checkout/status/:classId` or the saved-card list until the provider's webhook has confirmed the payment.

## Layout

```
TaalimX/
  App/           entry point, role-based routing
  Core/          APIClient, Session, Keychain, Models, JSON (flexible numbers/dates), formatters
  Shared/        shared UI (badges, banners, loading/error states, stat tiles)
  Features/
    Auth/        sign in / register
    Parent/      onboarding, teacher browsing, booking, classes, payment methods, account
    Teacher/     classes, wallet, bank details, account
    Payments/    checkout web view, payment service, prepay and save-card flows
    Classroom/   LiveKit room
  Resources/     Info.plist, asset catalog
```

## Not yet done

- No app icon artwork yet; the asset slot is empty.
- No push notifications (class reminders, failed charges).
- Teacher pricing, profile and Stripe Connect are only on the web; the Account tab links there.
- No document upload for teacher onboarding.
