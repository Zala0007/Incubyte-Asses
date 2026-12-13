# Test report

Executed on 13 December 2026 (IST) using Windows, Node.js 22.17.0, PostgreSQL 18.4, Vitest 5.1.2 and Playwright 1.61.0 with Chromium. API tests used a dedicated PostgreSQL test database. Browser tests used a separately seeded application database.

| Check                                   |  Passed | Failed | Skipped |
| --------------------------------------- | ------: | -----: | ------: |
| Authentication API                      |      11 |      0 |       0 |
| Event API and cover photos              |      17 |      0 |       0 |
| Booking, cancellation and add-seats API |      27 |      0 |       0 |
| Digital ticket and PDF API              |       5 |      0 |       0 |
| Administrator analytics API             |       4 |      0 |       0 |
| Event details and calendar API          |       7 |      0 |       0 |
| Readiness and production bootstrap      |       4 |      0 |       0 |
| Gate verification and admission API     |       6 |      0 |       0 |
| React components and portal flows       |      25 |      0 |       0 |
| Chromium end to end                     |       5 |      0 |       0 |
| **Total**                               | **111** |  **0** |   **0** |

Formatting, ESLint, TypeScript, 106 Vitest tests, and both production builds passed. `npm run test:coverage` produced the coverage below. The five Chromium scenarios covered customer bookings and PDF tickets, administrator event management and analytics, shared event links and calendars, mobile navigation, and the complete booking-to-admission journey. The Gate scenario exercised manual entry after a mocked permission denial, then decoded the actual issued ticket QR from a synthetic camera stream. It verified duplicate rejection, unchanged seat availability, and responsive layout at 375, 768, and 1440 pixels. Physical-camera verification remains pending. The images in [docs/screenshots](screenshots/) were captured during browser verification.

`npm run smoke` passed against the compiled API and the built frontend on separate local origins. It checked readiness against PostgreSQL, direct event URL fallback, the catalogue sign-in requirement, authenticated catalogue access, and CORS preflight and origin restrictions.

## Database evidence

- Two concurrent four-seat requests against five seats produced one success and one rejection. One seat remained.
- Concurrent requests for two and three of five seats both succeeded. Zero seats remained.
- Simultaneous cancellation attempts restored stock once, returning one success and one conflict.
- Simultaneous seat addition and booking preserved both changes.
- A test constraint blocked the booking insert and verified that the seat decrement rolled back. A second constraint blocked restocking and verified that the booking remained confirmed. The API logged an expected error for each case.
- Booking totals remained exact for quantities and prices whose product exceeded JavaScript’s safe integer limit. Later event price changes left existing booking totals intact.
- Two administrators simultaneously confirmed the same three-ticket booking. One admission was recorded with the correct operator and timestamp. The other request returned an already-checked-in result. Seats and the historical price remained unchanged.
- A PostgreSQL constraint rejected a check-in insert. The reservation remained valid and attendance stayed at zero.

## Coverage

| Scope           |            Lines |         Branches |
| --------------- | ---------------: | ---------------: |
| Backend source  | 95.33% (388/407) | 84.08% (132/157) |
| Frontend source | 80.74% (394/488) | 68.82% (362/526) |
| All source      | 87.37% (782/895) | 72.32% (494/683) |

These are Vitest V8 measurements. They include server bootstrap and frontend entry files. Playwright exercises browser behavior separately. Browser verification used Chromium.

The latest published verification passed on commit `c0a99bf` with 98 Vitest tests and four Chromium scenarios. [View the GitHub Actions run and test artifacts](https://github.com/Zala0007/Incubyte-Asses/actions/runs/49101238124).

## Red–Green–Refactor checkpoints

| Increment         | Red commit and observed failure                                                           | Green commit |
| ----------------- | ----------------------------------------------------------------------------------------- | ------------ |
| Authentication    | `a144189` · 11 cases failed because the routes returned 404                               | `df68429`    |
| Events            | `8ed1f1a` · 15 cases failed before the event routes were added                            | `6a6f7e0`    |
| Booking lifecycle | `4d2814a` · 27 cases failed at missing booking, history, cancellation or add-seats routes | `c1414bd`    |
| Booking controls  | `4cb9c02` · both React cases failed because the controls had yet to render                | `48b98ab`    |
| Event details UI  | `efc766a` · four cases failed before the details page was available                       | `2e16fe4`    |

The production-readiness tests initially observed 404 responses for both readiness states, rate limiting shared across distinct proxy clients, and six demo events created by the admin-only bootstrap. All four cases passed after the implementation.

The six Gate integration tests initially received missing-route responses, and the frontend Gate test could not find the event selector. All passed after the new endpoints and interface were implemented.

The first hosted Gate run passed the migration, API tests, and manual admission flow. Chromium timed out decoding one valid QR pattern. The trace provided the exact QR, which reproduced the failure locally. The browser regression now scans that pattern before scanning the issued ticket again, and the replacement decoder read all 64 ticket QR images in a separate local sample. [View the initial hosted run](https://github.com/Zala0007/Incubyte-Asses/actions/runs/49105271107).

`38da1c4` combined the inventory row read with lock acquisition. The full 55-case Vitest suite passed after the refactor. The [CI workflow](../.github/workflows/ci.yml) runs verification from a fresh checkout on pushes and pull requests.
