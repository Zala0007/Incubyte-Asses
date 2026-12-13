# Frontrow

Frontrow takes live events from discovery to admission. Customers can filter the catalogue, reserve seats, and download digital tickets. Administrators publish events, verify tickets at the entrance, and track reservations and attendance. PostgreSQL stores inventory, bookings, and admissions.

![Frontrow event catalogue](docs/screenshots/catalogue.png)

## Run locally

You need Node.js 22.12 or newer within the 22.x release line, npm and PostgreSQL. Create two databases, `frontrow` and `frontrow_test`, with an account that can apply migrations in each. The test suite clears data from the dedicated test database. Use the test URL only for a disposable database whose name ends in `_test`.

Copy `.env.example` to `.env`, then set the two database URLs, a random signing key of 32 or more characters, and an administrator email and password. The seed requires an administrator password of at least 12 characters and up to 72 UTF-8 bytes.

```sh
npm run setup
npm run db:migrate
npm run db:migrate:test
npm run db:seed
npm run dev
```

Open [the portal](http://127.0.0.1:5173). The API listens on port 3000 by default. If you set `PORT` in `.env`, the development proxy and Playwright use the same port. Register as a customer or sign in with the administrator credentials you set in `.env`. The seed inserts six example events and creates the administrator if needed. Re-running the seed keeps existing event dates, inventory and credentials.

## Explore the portal

| Workflow            | Frontrow in Chromium                                                                                                                    |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Sign in or register | [Sign in](docs/screenshots/login.png) · [Registration](docs/screenshots/register.png)                                                   |
| Discover events     | [Catalogue](docs/screenshots/catalogue.png) · [Search and filters](docs/screenshots/search.png) · [Mobile](docs/screenshots/mobile.png) |
| View an event       | [Details, sharing, and calendar export](docs/screenshots/event-details.png)                                                             |
| Reserve seats       | [Ticket quantity and booking total](docs/screenshots/booking.png)                                                                       |
| Manage reservations | [My bookings](docs/screenshots/my-bookings.png)                                                                                         |
| Present a ticket    | [Digital QR ticket](docs/screenshots/digital-ticket.png) · [Sample PDF](docs/screenshots/print-ticket.pdf)                              |
| Manage events       | [Admin table](docs/screenshots/admin.png) · [Mobile actions](docs/screenshots/admin-mobile.png)                                         |
| Review activity     | [Booking and attendance analytics](docs/screenshots/analytics.png)                                                                      |
| Admit a group       | [Gate Management](docs/screenshots/gate-desktop.png) · [Mobile Gate](docs/screenshots/gate-mobile.png)                                  |

The [visual audit](docs/visual-audit.md) records the before-and-after comparisons, responsive checks, and test results.

## Architecture

The npm workspace contains a React, Tailwind and Vite SPA and a strict TypeScript Express API with Prisma. Zod validates requests. Passwords use bcrypt and protected routes use two-hour bearer sessions. Booking and cancellation update stock inside a PostgreSQL transaction with a lock on the event row. Prices use integer paise, and booking totals are serialized as strings to retain exact values.

- [OpenAPI specification](docs/openapi.yaml) documents the API and readiness probe.
- [Architecture and decisions](docs/architecture.md) explains concurrency, deletion, money and time.
- [Feature verification](docs/requirements.md) maps product requirements to automated checks.
- [Test report](docs/test-report.md) records actual test results and coverage.

Manage lists both upcoming and started events so administrators can find and reschedule earlier events. Discover shows upcoming events. Frontrow records ticket reservations without processing payments.

Confirmed bookings have owner-only PDF downloads. Cancelled bookings remain in history and can no longer generate a PDF. Shared event links take visitors back to the event after sign-in.

## Frontrow Gate

1. Sign in as an administrator, open **Gate**, and select the event. The selector includes started and upcoming events.
2. Select **Start camera** and scan the customer's existing QR code. You can also paste the booking reference into **Booking reference** and select **Verify ticket**.
3. Once the event starts, confirm admission with the full group present. The screen shows the recorded check-in and refreshes attendance. A copied QR code returns **Already checked in** after the first confirmation.

Gate admits the entire reservation together. Admission starts at the event’s scheduled start time. The browser requests camera permission on demand and processes frames locally. Manual verification works without camera permission. The [architecture notes](docs/architecture.md#gate-admission) describe concurrency, data handling, and how attendance is calculated.

Browser captures show [the mobile gate](docs/screenshots/gate-mobile.png), [a valid ticket](docs/screenshots/gate-valid.png), [confirmed admission](docs/screenshots/gate-success.png), [a duplicate ticket](docs/screenshots/gate-duplicate.png), and [event attendance analytics](docs/screenshots/gate-analytics.png).

## Verify

```sh
npm test
npm run test:coverage
npm run check
npx playwright install chromium
npm run test:e2e
```

`npm run check` runs formatting, lint, type checking, Vitest and the production build. Playwright starts the local app and expects the seeded app database and admin credentials. Use a fresh seeded database for a repeatable browser run. The [CI workflow](.github/workflows/ci.yml) creates its own databases and runs both suites.

The commit history records the authentication, event, booking and ticket-control tests before their implementations. The Red commits are intentionally failing checkpoints and the Green commits restore passing behavior. See the [test report](docs/test-report.md) for the observed failures and results.

## Deploy

The [deployment guide](docs/deployment.md) covers PostgreSQL migrations, administrator bootstrapping, HTTPS, CORS, frontend routing, and the read-only smoke command.

## Project provenance

OpenAI Codex helped implement and verify the application, including the database migrations, tests, portal, CI and documentation. It assisted with Frontrow Gate’s verification rules, admission transactions, interface, camera integration and browser tests. The portal artwork was generated with ImageGen. The [artwork record](docs/design-assets.md) lists the prompts and asset locations.
