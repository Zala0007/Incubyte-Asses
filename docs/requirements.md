# Feature verification

Frontrow’s core workflows cover event discovery, ticket booking and cancellation, and event administration.

| ID  | Requirement                                       | Implementation and verification                                                                                                              | Status               |
| --- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| A1  | Register, log in and protect routes               | [Authentication tests](../apps/backend/tests/auth.test.ts) verify JWTs, credentials, normalization and role-safe registration.               | Verified             |
| E1  | Create, edit and delete events                    | [Event API tests](../apps/backend/tests/events.test.ts) verify admin access, validation and unique event codes.                              | Verified             |
| E2  | List upcoming events and search                   | [Event API tests](../apps/backend/tests/events.test.ts) exercise combined filters, inclusive bounds, chronology and exclusions.              | Verified             |
| B1  | Book tickets and store totals                     | [Booking tests](../apps/backend/tests/bookings.test.ts) check quantities, capacity, exact totals, event start and rollback.                  | Verified             |
| B2  | Show booking history and allow owner cancellation | [Booking tests](../apps/backend/tests/bookings.test.ts) cover isolation, history, cutoff, inventory restoration and concurrent cancellation. | Verified             |
| B3  | Add seats as an admin                             | [Booking tests](../apps/backend/tests/bookings.test.ts) verify positive quantities, permissions and concurrent updates.                      | Verified             |
| UI  | React and Tailwind SPA                            | [Browser tests](../e2e/portal.spec.ts) exercise discovery, filters, booking, history, admin changes and mobile navigation.                   | Verified in Chromium |
| D1  | Git, README, screenshots and test report          | [Test report](test-report.md) links coverage, test runs, screenshots and Red–Green–Refactor checkpoints.                                     | Verified locally     |

The [architecture record](architecture.md) describes inventory locking, historical prices and deletion policies. The [OpenAPI contract](openapi.yaml) lists the 11 API operations.
