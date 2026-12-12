# Test report

Executed on 12 December 2026 (IST) using Windows, Node.js 22.17.0, PostgreSQL 18.4, Vitest 5.1.2 and Playwright 1.61.0 with Chromium. API tests used a dedicated PostgreSQL test database. Browser tests used a separately seeded application database.

| Check                                   | Passed | Failed | Skipped |
| --------------------------------------- | -----: | -----: | ------: |
| Authentication API                      |     11 |      0 |       0 |
| Event API                               |     15 |      0 |       0 |
| Booking, cancellation and add-seats API |     27 |      0 |       0 |
| React booking component                 |      2 |      0 |       0 |
| Chromium end to end                     |      3 |      0 |       0 |
| **Total**                               | **58** |  **0** |   **0** |

`npm run check` passed formatting, ESLint, TypeScript, Vitest and the production builds for both workspaces. `npm run test:coverage` produced the coverage below, and `npm run test:e2e` passed the Chromium customer, admin and mobile scenarios. The six images in [docs/screenshots](screenshots/) were captured during browser verification.

## Database evidence

- Two concurrent four-seat requests against five seats produced one success and one rejection. One seat remained.
- Concurrent requests for two and three of five seats both succeeded. Zero seats remained.
- Simultaneous cancellation attempts restored stock once, returning one success and one conflict.
- Simultaneous seat addition and booking preserved both changes.
- A test constraint blocked the booking insert and verified that the seat decrement rolled back. A second constraint blocked restocking and verified that the booking remained confirmed. The API logged an expected error for each case.
- Booking totals remained exact for quantities and prices whose product exceeded JavaScript’s safe integer limit. Later event price changes left existing booking totals intact.

## Coverage

| Scope           |            Lines |       Branches |
| --------------- | ---------------: | -------------: |
| Backend source  | 90.95% (181/199) | 80.95% (68/84) |
| Frontend source |   5.93% (15/253) | 4.89% (13/266) |

These are Vitest V8 measurements. They include server bootstrap and frontend entry files. Playwright measures the user workflows separately from this coverage. Chrome-family verification used Chromium. Other browser engines and production hosting remain unverified.

The dependency audit reported zero vulnerabilities after updating Vitest and pinning patched Prisma tooling dependencies.

Follow-up verification passed a clean install, Prisma Client generation, formatting, lint, and both production builds from a temporary copy of the repository. The Chromium customer booking and cancellation flow also passed with the API on port 3987.

The first GitHub Actions run passed on commit `21db212`, including PostgreSQL migrations and seeding, formatting, lint, type checking, coverage tests, production builds, and Chromium end-to-end tests. [View the CI run and test artifacts](https://github.com/Zala0007/Incubyte-Asses/actions/runs/49027362246).

## Red–Green–Refactor checkpoints

| Increment         | Red commit and observed failure                                                           | Green commit |
| ----------------- | ----------------------------------------------------------------------------------------- | ------------ |
| Authentication    | `a144189` · 11 cases failed because the routes returned 404                               | `df68429`    |
| Events            | `8ed1f1a` · 15 cases failed before the event routes were added                            | `6a6f7e0`    |
| Booking lifecycle | `4d2814a` · 27 cases failed at missing booking, history, cancellation or add-seats routes | `c1414bd`    |
| Booking controls  | `4cb9c02` · both React cases failed because the controls had yet to render                | `48b98ab`    |

`38da1c4` combined the inventory row read with lock acquisition. The full 55-case Vitest suite passed after the refactor. The [CI workflow](../.github/workflows/ci.yml) runs verification from a fresh checkout on pushes and pull requests.
