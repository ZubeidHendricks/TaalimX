# TaalimX API contract (web, Android, iOS)

Base URL: `API_URL` (local dev `http://localhost:4000`; Android emulator `http://10.0.2.2:4000`).
All authenticated calls send `Authorization: Bearer <token>`. Errors are `{ "error": string, "code"?: string }`.
Money is sent as decimal strings (`"180.00"`) **always paired with a `currency`** (ISO 4217). Never sum amounts across currencies.

## Global: currencies and timezones
TaalimX is used worldwide (e.g. a teacher in Cairo teaching a child in Sydney).
- **Times:** the API stores and returns UTC ISO instants. Clients always display them in the **device's timezone** (never a fixed zone). Send the device's IANA zone (`Intl.DateTimeFormat().resolvedOptions().timeZone`, `TimeZone.getDefault().id`, `TimeZone.current.identifier`) as `timezone` on register/login, and `PUT /api/auth/timezone { timezone }` when it changes. `user.timezone` is returned by login/register/me. Emails and WhatsApp use it.
- **Teacher hours** are wall-clock windows in the **teacher's** zone (`timezone` on `GET/PUT /api/teachers/availability`; PUT accepts `timezone`). The availability editor shows that zone and lets the teacher change it (default: device zone).
- **Slots:** `GET /api/search/teachers/:id/availability?date=YYYY-MM-DD&tz=<viewer IANA zone>` treats `date` as the **viewer's** day; each slot has `start`, `end` (ISO), `label` (viewer HH:MM) and `teacherLabel` (teacher HH:MM). Response also has `timezone` (teacher) and `viewerTimezone`. Without `tz`, everything is in the teacher's zone (legacy).
- **Weekly lessons:** `weekday`/`start_time_local` are in the series' `timezone` (the teacher's). Display `next_class_at` (or `anchor_start` when nothing is upcoming) in the viewer's zone, e.g. "Wednesdays at 03:00". Local time can shift by an hour when either side changes daylight saving.
- **Currency:** each teacher prices in one currency (`teachers.currency`, returned on search/profile as `currency`). Classes, payments, earnings and payouts carry `currency`. `GET /api/search/currencies` → `[{ code, name, providers }]`. Teachers set it with `PUT /api/teachers/teaching-profile { currency, lessonPrice }` (affects new bookings only). Format with the platform formatter (`Intl.NumberFormat(locale, {style:'currency', currency})`, `NumberFormat.getCurrencyInstance` + `Currency.getInstance`, `.formatted(.currency(code:))`).
- **Providers per currency:** PayFast = ZAR only; PayPal = USD, GBP, EUR, AUD, CAD, NZD, SGD, MYR; Stripe = all supported. `GET /api/checkout/providers?currency=USD` filters. A booking on a saved card uses the parent's default card if it can pay in the teacher's currency, else their newest card that can; otherwise `400 NO_SAVED_CARD` ("Add a card that can pay in USD").
- **Teacher wallet:** `GET /api/teachers/wallet` → `{ currency, totals, otherCurrencies: [{currency, held, available, in_payout, paid_out}], earnings[] (each with currency), payouts[] (each with currency) }`.
- **Bank details (any country):** `PUT /api/teachers/payout-details { bankCountry (ISO-2), bankName, accountHolder, accountNumber (digits or IBAN), branchCode (required for ZA), swift?, accountType? }`.
- **WhatsApp numbers** must include the country code (`+61 412 345 678`).
- **Admin overview** returns `currency` (main), plus `moneyByCurrency[]`, `ledgerByCurrency[]`, `monthlyTrendByCurrency[]`.

## Auth
| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/api/auth/register` | `{ email, password (min 8), role: "parent"\|"teacher", firstName, lastName, phoneNumber }` | `201 { user: {id,email,role}, token }` |
| POST | `/api/auth/login` | `{ email, password }` | `{ user, token }` |
| GET | `/api/auth/me` | — | `{ user: {id,email,role,emailVerified}, profile }` |
| POST | `/api/auth/verify-email` | `{ token }` | `{ verified: true }` or `400 INVALID_TOKEN`. Link in email: `FRONTEND_URL/verify-email?token=…` |
| POST | `/api/auth/resend-verification` | (auth) | `{ sent: true }` (max 5 per 15 min) |
| POST | `/api/auth/forgot-password` | `{ email }` | always `200 { message }` (no account probing). Link: `FRONTEND_URL/reset-password?token=…` (valid 1h) |
| POST | `/api/auth/reset-password` | `{ token, password (min 8) }` | `200 { message }` or `400 INVALID_TOKEN`. Signs out every older session. |
| POST | `/api/auth/change-password` | `{ currentPassword, newPassword }` | `{ message, token }` — **replace the stored token** (older tokens stop working) |

Login/register responses include `user.emailVerified`. Unverified users can use the app; show a "confirm your email" banner with a resend button.
A `401` after a password change/reset means "sign in again".

## Class lifecycle
`scheduled` (booked, awaiting prepayment) → `confirmed` (paid, or card on file) → `completed` | `cancelled`.
`billing_mode`: `prepaid` | `pay_after` (card on file, charged when the teacher completes the class).
`delivery_mode`: `online` (LiveKit classroom) | `in_person`.

## Parent
| Method | Path | Notes |
|---|---|---|
| GET | `/api/parents/onboarding` | `{ completed, steps: { profile, children, paymentMethod }, studentCount }` |
| PUT | `/api/parents/profile` | `{ firstName, lastName, phoneNumber, address? }` |
| POST | `/api/parents/onboarding/complete` | needs ≥1 child |
| GET/POST | `/api/students` | POST `{ firstName, lastName, dateOfBirth (YYYY-MM-DD), schoolName?, grade?, arabicRecitationLevel: beginner\|intermediate\|advanced\|expert }` (see `backend/routes/students.js`) |
| GET | `/api/search/teachers?search=&subject=&sortBy=&page=&limit=` | `{ teachers: [...], pagination }` — approved teachers: `id, first_name, last_name, subjects[], bio, hourly_rate (=lesson price), lesson_duration_minutes, rating, total_classes, qualifications[]` |
| GET | `/api/search/teachers/:id` | public profile (no ID/bank data) |
| GET | `/api/search/teachers/:id/availability?date=YYYY-MM-DD` | `date` is the teacher's local (SA) date. → `{ date, timezone: "Africa/Johannesburg", durationMinutes, usingDefault, windows: [{start:"15:00",end:"19:00"}], slots: [{ start (ISO UTC), end, label: "15:00" }], bookedSlots }`. Book with a slot's `start`/`end`. **Always display times in `timezone`, not device time.** |
| GET | `/api/search/teachers/:id/weekly-availability` | `{ timezone, usingDefault, windows: [{ weekday 0=Sun, start, end }] }` for "usually available" on profiles |
| POST | `/api/classes` | `{ teacherId, studentId, subject, startTime, endTime (ISO), payment?: "card"\|"prepay", deliveryMode?: "online"\|"in_person" }` → `201 { ...class, paymentRequired: bool, savedCard: {brand,last4}\|null }`. With a saved card (and no `payment:"prepay"`) the class is `confirmed` immediately. **402 `OUTSTANDING_BALANCE`** if the parent has an unpaid after-class charge. **400 `NO_SAVED_CARD`** if `payment:"card"` without a card. **409 `OUTSIDE_AVAILABILITY`** / **409 `SLOT_TAKEN`** if the teacher can't take that time (refresh slots). Price is set by the server. |
| POST | `/api/classes/recurring` | Weekly lessons on the saved card. `{ teacherId, studentId, subject, startTime (first lesson, ISO = a slot start), weeks?: 2–52 (omit = until stopped), deliveryMode? }` → `201 { series, created, skipped: [{date, reason}], savedCard }`. Books the next `recurring_weeks_ahead` (default 4) weeks and keeps topping up. Errors: `400 NO_SAVED_CARD`, `402 OUTSTANDING_BALANCE`, `409 SLOT_TAKEN`/`OUTSIDE_AVAILABILITY`. |
| GET | `/api/classes/recurring` | parent's or teacher's series: `[{ id, subject, weekday, start_time_local "15:00", duration_minutes, timezone, starts_on, ends_on, status: active\|paused\|cancelled, teacher_name, student_name, next_class_at, upcoming_count }]` |
| POST | `/api/classes/recurring/:id/cancel` | `{ reason? }` → `{ cancelledClasses }` (future lessons cancelled, holds released) |
| POST | `/api/classes/recurring/:id/pause` / `/resume` | pause stops new lessons being added (booked ones stay) |
| GET | `/api/classes?status=` | parent's or teacher's classes |
| POST | `/api/classes/:id/cancel` | `{ reason? }` → `{ ...class, refundDue }` |

### Payments: prepay (one-off)
| Method | Path | Notes |
|---|---|---|
| GET | `/api/checkout/providers` | `[{ id: "payfast"\|"stripe"\|"paypal", label }]` |
| POST | `/api/checkout` | `{ classId, provider }` → `{ paymentId, amount, currency, provider, checkout }`. Also used to settle a failed pay-after charge. |
| POST | `/api/checkout/paypal/capture` | `{ orderId }` (PayPal returns `?token=<orderId>`) |
| GET | `/api/checkout/status/:classId` | `{ status, class_status, amount, payment_method }` — poll after checkout until `status == "completed"` (404 = not created yet, keep polling) |

**Checkout descriptor** (`checkout`, shared by prepay and save-card):
- `{ type: "redirect", url }` → open `url`.
- `{ type: "form", action, fields }` → HTTP POST `fields` (application/x-www-form-urlencoded) to `action` (PayFast). Native apps: load an auto-submitting HTML form in a WebView.
- Providers send the user back to `FRONTEND_URL/parent/payment-success?class_id=…&provider=…`, `…/parent/payment-cancelled…`, or for saved cards `FRONTEND_URL/parent/payment-methods?saved=…|cancelled=1` (or `/parent/onboarding?...`). Native apps intercept these URLs in the WebView, close it, then poll the API.

### Payments: card on file (Uber-style)
| Method | Path | Notes |
|---|---|---|
| GET | `/api/payment-methods/providers` | providers that can save a card |
| GET | `/api/payment-methods` | `[{ id, provider, brand, last4, expMonth, expYear, isDefault, status }]` |
| POST | `/api/payment-methods` | `{ provider: "payfast"\|"stripe", returnPath?: "/parent/payment-methods"\|"/parent/onboarding" }` → `201 { paymentMethodId, checkout }`. Card appears in the list once the provider confirms (poll the list). |
| POST | `/api/payment-methods/:id/default` | |
| DELETE | `/api/payment-methods/:id` | |
| GET | `/api/payment-methods/outstanding` | `{ items: [{ payment_id, amount, class_id, subject, start_time, teacher_name, last_charge_error }], total }` |
| POST | `/api/payment-methods/outstanding/:paymentId/retry` | charge default card → `{ status: "completed" }` or `402 { error }` |

## Online classroom (LiveKit)
| Method | Path | Notes |
|---|---|---|
| POST | `/api/classes/:id/join` | teacher or the student's parent. → `{ url, token, room, role, displayName, class: {id, subject, startTime, endTime, teacherName, studentName}, closesAt }`. Errors: `503` not configured, `409` (body includes `opensAt`, `closesAt`) not paid / outside window (`opensAt`, `closesAt` included) / in person. Window: 15 min before start → 30 min after end. Connect a LiveKit client to `url` with `token`. |
| GET | `/api/classes/:id/attendance` | `{ teacherMinutes, studentMinutes, teacherJoinedAt, studentJoinedAt, opensAt, closesAt, deliveryMode }` |

## Teacher
| Method | Path | Notes |
|---|---|---|
| GET | `/api/teachers/classes?status=` | |
| POST | `/api/classes/:id/complete` | only `confirmed`, after start. Online classes: **409 `ATTENDANCE_REQUIRED`** (with `attendance`) unless both sides spent ≥ `min_attendance_minutes` in the room. → `{ ...class, earning, charge: {status}\|null, payout }` |
| GET | `/api/teachers/wallet` | `{ totals: {held, available, in_payout, paid_out}, earnings[], payouts[], payoutMethod, hasBankDetails }` |
| GET/PUT | `/api/teachers/payout-details` | PUT `{ bankName, accountHolder, accountNumber, branchCode, accountType: cheque\|savings\|transmission }` |
| POST | `/api/teachers/stripe/connect` | `{ url }` |
| GET | `/api/teachers/profile` | own full profile incl. `lesson_price, lesson_duration_minutes, bio, subjects` (use to prefill) |
| PUT | `/api/teachers/teaching-profile` | `{ lessonPrice, lessonDurationMinutes: 30\|45\|60\|90, bio, subjects[] }` |
| GET | `/api/teachers/availability` | `{ timezone, usingDefault, windows: [{weekday, start:"HH:MM", end}], timeOff: [{id, starts_at, ends_at, reason}] }`. `usingDefault` = never set (platform default 08:00–20:00 daily applies) |
| PUT | `/api/teachers/availability` | `{ windows: [{ weekday 0–6 (0=Sun), start "HH:MM", end "HH:MM" }] }` (SA time; replaces all; no overlaps per day; `[]` = no hours) |
| POST | `/api/teachers/time-off` | `{ startsAt, endsAt (ISO), reason? }` → 201. `409 CLASSES_BOOKED` (with `classes`) if lessons are booked then |
| DELETE | `/api/teachers/time-off/:id` | |

## Notifications (all roles)
| Method | Path | Notes |
|---|---|---|
| GET | `/api/notifications?limit=&before=` | `{ items: [{ id, type, title, body, link, data, createdAt, readAt }], unread, nextBefore }`. `link` is a web path (`/parent/classes`, `/classroom/12`, …); apps map it to a screen. |
| GET | `/api/notifications/unread-count` | `{ unread }` (poll ~60s for the bell badge) |
| POST | `/api/notifications/:id/read` · `/api/notifications/read-all` | |
| GET/PUT | `/api/notifications/preferences` | `{ emailEnabled, whatsappEnabled, whatsappNumber, remindersEnabled, whatsappAvailable }`. PUT any subset; number accepts `082 123 4567` (normalised to `+27…`). |

Types: `class_booked, series_booked, series_cancelled, series_skipped, series_paused, class_cancelled, class_completed, class_reminder (24h and 1h before), charge_failed, payout_paid, teacher_approved, teacher_rejected, teacher_interviewed`.

## Admin (web only)
`/api/admin/overview`, `/teachers`, `/teachers/:id` (PATCH), `/teachers/:id/interviews`, `/interviews/:id`,
`/classes` (now includes `billing_mode, delivery_mode, teacher_minutes, student_minutes`),
`POST /classes/:id/complete { reason }` (override without attendance), `GET /classes/:id/attendance`,
`/payments`, `/payments/:id/mark-refunded`, `/payouts/*`, `/settings` (adds `require_attendance_for_completion`,
`min_attendance_minutes`, `hold_hours_before_class`, `max_charge_attempts`, `recurring_weeks_ahead`, `default_availability_start`, `default_availability_end` "HH:MM").
`PATCH /teachers/:id` accepts `reason` (sent to the teacher on rejection).
