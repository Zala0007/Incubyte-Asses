# Frontrow

Frontrow takes live events from discovery to admission. Customers browse events, reserve seats, and get a QR ticket. Administrators publish events, manage inventory, and use **Frontrow Gate** to admit booking groups and track attendance.

[Open the live application](https://frontrow-zqy9.onrender.com) · [Watch the product demo](https://youtu.be/qokb31wBlGg) · [Project walkthrough PDF](https://drive.google.com/file/d/1wHe-rQ4ktqv1-DvY3OMNSKQcAAn7p6zU/view?usp=drive_link) · [Latest successful CI run](https://github.com/Zala0007/Incubyte-Asses/actions/runs/49121015157)

## Demo access

Register on the live site to try the customer experience. Reviewers can request a demo administrator account from the maintainer. The product video and screenshot walkthrough demonstrate Manage, Analytics, and Gate.

![Frontrow Discover shows a featured event, search and filters, and the upcoming event catalogue](docs/screenshots/catalogue.png)

## What you can do

### Discover, reserve, and carry your ticket

1. **Sign in or register.** A shared event link returns you to the event after sign-in. [Sign in](docs/screenshots/login.png) · [Registration](docs/screenshots/register.png)
2. **Find an event.** Combine name, venue, category, date, and price filters. Open an event to check availability, share its link, or export it to your calendar. [Filters](docs/screenshots/search.png) · [Event details](docs/screenshots/event-details.png)
3. **Reserve seats.** Choose a quantity and review the total before confirming. Frontrow records reservations without collecting online payments. [Booking dialog](docs/screenshots/booking.png)
4. **Manage your reservation.** My Bookings separates upcoming, past, and cancelled bookings. Eligible cancellations release the seats. Confirmed bookings give their owner a digital ticket and printable PDF. [My Bookings](docs/screenshots/my-bookings.png) · [Sample PDF](docs/screenshots/print-ticket.pdf)

![A Frontrow digital ticket showing the event, QR code, booking reference, and PDF download button](docs/screenshots/digital-ticket.png)

### Publish events and monitor activity

**Manage** lists upcoming and started events. Administrators can create events, edit details, preview and replace cover photos, add seats, and confirm deletions. **Booking analytics** reports reservations, cancellations, booking value, occupancy, popular events, and attendance using stored data. Booking value sums the historical totals of confirmed reservations. [Manage events](docs/screenshots/admin.png) · [Mobile Manage](docs/screenshots/admin-mobile.png) · [Analytics](docs/screenshots/analytics.png)

### Admit attendees with Frontrow Gate

Choose the event, scan the ticket QR code or paste the booking reference, and review the verification result. Once the event starts, confirm admission for the whole group. Gate records the operator and time, updates attendance, and flags a repeat scan as **Already checked in**. Camera scanning runs in the browser, and manual verification works without camera access. [Verified ticket](docs/screenshots/gate-valid.png) · [Recorded admission](docs/screenshots/gate-success.png) · [Duplicate check-in](docs/screenshots/gate-duplicate.png)

![Frontrow Gate with the selected event, attendance, camera scanner, and manual verification](docs/screenshots/gate-desktop.png)

The [screenshot walkthrough](docs/frontrow-walkthrough.pdf) follows these workflows from sign-in through admission. The [visual audit](docs/visual-audit.md) covers mobile layout, accessibility, reduced motion, and before-and-after examples.

## Why it’s built this way

React, Tailwind, Vite, and TanStack Query power the portal. The TypeScript Express API validates requests with Zod and persists data through Prisma and PostgreSQL.

| Decision                                                                    | What it protects                                                                                                                    |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Booking and cancellation lock the event row inside a PostgreSQL transaction | Concurrent reservations cannot oversell inventory, and failed writes roll back seat changes.                                        |
| Prices use integer paise, and booking totals are stored as snapshots        | Existing bookings retain their original totals when an event price changes.                                                         |
| Tickets use the booking’s opaque reference                                  | The QR code carries no customer details, and previously downloaded copies use the same reference.                                   |
| Admission has a unique record per booking                                   | Simultaneous check-ins can record only one admission. Attendance counts people by ticket quantity without decrementing seats again. |
| Ticket reads check ownership, and admin routes check roles                  | Customer tickets stay private, while publishing, analytics, and check-in require administrator access.                              |

Gate admits a complete booking group starting at the scheduled event time. Cancelled bookings stay in history and cannot generate a digital ticket. [Architecture and decisions](docs/architecture.md) · [OpenAPI reference](docs/openapi.yaml) · [Feature verification](docs/requirements.md)

## Run locally

Use Node.js 22.12 or later within the 22.x line, npm, and PostgreSQL. Create a development database named `frontrow` and a disposable test database named `frontrow_test`. The test suite clears records from the configured test database.

Copy [`.env.example`](.env.example) to `.env`. Set `DATABASE_URL`, `TEST_DATABASE_URL`, and a random `JWT_SECRET` of at least 32 characters. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` for the seed. The administrator password must be at least 12 characters and no more than 72 UTF-8 bytes.

```sh
npm run setup
npm run db:migrate
npm run db:migrate:test
npm run db:seed
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). The API defaults to port 3000. The development proxy and Playwright honor `PORT` when configured. Register for the customer flow, or sign in with the seeded administrator to open Manage and Gate. The seed inserts six example events and leaves existing event dates, inventory, and credentials intact on repeat runs.

## Verify and deploy

```sh
npm run check
npm run test:coverage
npx playwright install chromium
npm run test:e2e
```

`npm run check` runs formatting, lint, type checks, Vitest, and both production builds. The Chromium suite uses a seeded local application database and administrator credentials. The latest GitHub run passed **112 automated tests and five Chromium scenarios**. [CI workflow](.github/workflows/ci.yml) · [Test report](docs/test-report.md) · [Deployment guide](docs/deployment.md)

## Project provenance

OpenAI Codex helped implement and verify the application, including migrations, tests, portal, CI, Gate, and documentation. The portal artwork was generated with ImageGen. [Artwork record](docs/design-assets.md)
