# Test report

Executed on 13 December 2026 (IST) using Windows, Node.js 22.17.0, PostgreSQL 18.4, Vitest 5.1.2 and Playwright 1.61.0 with Chromium. API tests used a dedicated PostgreSQL test database. Browser tests used a separately seeded application database.

| Check                                   |  Passed | Failed | Skipped |
| --------------------------------------- | ------: | -----: | ------: |
| Authentication API                      |      11 |      0 |       0 |
| Event API                               |      15 |      0 |       0 |
| Booking, cancellation and add-seats API |      27 |      0 |       0 |
| Digital ticket and PDF API              |       5 |      0 |       0 |
| Administrator analytics API             |       4 |      0 |       0 |
| Event details and calendar API          |       7 |      0 |       0 |
| Readiness and production bootstrap      |       4 |      0 |       0 |
| React components and portal flows       |      23 |      0 |       0 |
| Chromium end to end                     |       4 |      0 |       0 |
| **Total**                               | **100** |  **0** |   **0** |

`npm run check` passed formatting, ESLint, TypeScript, Vitest and the production builds for both workspaces. `npm run test:coverage` produced the coverage below. `npm run test:e2e` covered customer booking, PDF download and cancellation, administrator event management and analytics, shared event links and calendar downloads, and mobile navigation. The images in [docs/screenshots](screenshots/) were captured during browser verification.

`npm run smoke` passed against the compiled API and the built frontend on separate local origins. It checked readiness against PostgreSQL, direct event URL fallback, the catalogue sign-in requirement, authenticated catalogue access, and CORS preflight and origin restrictions.

## Database evidence

- Two concurrent four-seat requests against five seats produced one success and one rejection. One seat remained.
- Concurrent requests for two and three of five seats both succeeded. Zero seats remained.
- Simultaneous cancellation attempts restored stock once, returning one success and one conflict.
- Simultaneous seat addition and booking preserved both changes.
- A test constraint blocked the booking insert and verified that the seat decrement rolled back. A second constraint blocked restocking and verified that the booking remained confirmed. The API logged an expected error for each case.
- Booking totals remained exact for quantities and prices whose product exceeded JavaScript’s safe integer limit. Later event price changes left existing booking totals intact.

## Coverage

| Scope           |            Lines |         Branches |
| --------------- | ---------------: | ---------------: |
| Backend source  | 94.72% (305/322) |  80.87% (93/115) |
| Frontend source | 85.84% (285/332) | 74.25% (248/334) |
| All source      | 90.21% (590/654) | 75.94% (341/449) |

These are Vitest V8 measurements. They include server bootstrap and frontend entry files. Playwright measures the user workflows separately from this coverage. Chrome-family verification used Chromium. Other browser engines and production hosting remain unverified.

The latest published verification in this report passed on commit `2e16fe4` with 92 Vitest tests and four Chromium scenarios. The production-readiness changes reported above were verified locally. [View the GitHub Actions run and test artifacts](https://github.com/Zala0007/Incubyte-Asses/actions/runs/49032969598).

## Red–Green–Refactor checkpoints

| Increment         | Red commit and observed failure                                                           | Green commit |
| ----------------- | ----------------------------------------------------------------------------------------- | ------------ |
| Authentication    | `a144189` · 11 cases failed because the routes returned 404                               | `df68429`    |
| Events            | `8ed1f1a` · 15 cases failed before the event routes were added                            | `6a6f7e0`    |
| Booking lifecycle | `4d2814a` · 27 cases failed at missing booking, history, cancellation or add-seats routes | `c1414bd`    |
| Booking controls  | `4cb9c02` · both React cases failed because the controls had yet to render                | `48b98ab`    |
| Event details UI  | `efc766a` · four cases failed before the details page was available                       | `2e16fe4`    |

The production-readiness tests initially observed 404 responses for both readiness states, rate limiting shared across distinct proxy clients, and six demo events created by the admin-only bootstrap. All four cases passed after the implementation.

`38da1c4` combined the inventory row read with lock acquisition. The full 55-case Vitest suite passed after the refactor. The [CI workflow](../.github/workflows/ci.yml) runs verification from a fresh checkout on pushes and pull requests.
