# Architecture and decisions

A React and Tailwind SPA uses Vite for the development proxy and TanStack Query for server state. Express authenticates bearer sessions and validates requests with Zod. Prisma manages PostgreSQL tables and migrations. The API owns authorization, event eligibility, seat inventory and booking prices.

| Boundary        | Responsibility                                                                                                                               |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth            | Normalizes email, hashes passwords with bcrypt, and issues two-hour JWTs. Protected requests load the current user and role from PostgreSQL. |
| Events          | Lists and filters the upcoming catalogue. Admin-only writes enforce normalized event codes and preserve past and cancelled history.          |
| Bookings        | Books seats, reads the caller’s history, and processes owner cancellations.                                                                  |
| Event inventory | Serializes changes on the event row and checks the database’s integer capacity before admins change availability.                            |
| Portal          | Presents the catalogue, booking flow, customer history and admin workflows while refreshing authoritative API state after mutations.         |

## Inventory consistency

Every operation that changes an existing event’s seats, price, start time or deletion marker acquires a PostgreSQL row lock on that event. Booking checks the clock and stock after locking the row, decrements seats and records the booking in one transaction. Cancellation acquires the same lock, rereads the booking status, and restores seats in the transaction that marks it cancelled. If a write fails, both changes roll back. Different event rows can be updated independently.

An event can be deleted if it has started or has no confirmed bookings. Deletion sets a timestamp and retains the event row and code for booking history. Booking totals and the unit price are snapshots. Displayed event details, such as the venue, reflect subsequent edits. API clients can update availability as an absolute count using PUT or increment it using add-seats. The portal uses the dedicated Add seats form for inventory edits. Admins can add seats to past events by ID through the API, and customer booking remains limited to future events. The admin portal currently lists upcoming events.

## Exact money and dates

Prices use integer paise. Booking totals use PostgreSQL BIGINT and travel over JSON as decimal strings. The browser uses BigInt for display and preview. Event and booking timestamps retain millisecond precision in PostgreSQL and travel as ISO 8601 strings. The SPA formats times in the browser’s local zone. API date and price filters include both bounds. Upcoming and cancellable mean strictly before the start instant. Integration tests inject a clock for these boundaries.

## Session scope

The browser stores a short-lived bearer token in sessionStorage so a refresh can restore the active tab’s session. Signing out clears local session state. JWTs expire on the server after two hours. The application can be served same-origin behind a reverse proxy, and the API supports one configured frontend origin. No payment processing is included.

## Tickets and event links

The digital ticket uses the booking's existing UUID as its unique reference. Both ticket endpoints look up the booking by ID and authenticated owner and reject cancelled bookings. The API renders PDFs on demand and returns the historical booking price. The QR code holds only the booking reference. Frontrow has no admission verification mechanism, and a previously downloaded file cannot be recalled. The PDF uses embedded Latin, Devanagari, and Gujarati fonts for customer and event text.

The event details read and iCalendar export require a session. Event pages preserve the return path through sign-in and reuse the catalogue's booking dialog. The server controls booking availability and related events. Calendar files use an event-specific UID and a UTC start time.

## Analytics and readiness

Administrators read analytics from a PostgreSQL repeatable-read snapshot. Booking value sums historical totals for confirmed reservations. Occupancy uses confirmed seats plus current availability as capacity. Activity counts creations and cancellations separately over 14 UTC dates. Event management and analytics share the same admin authorization.

The readiness endpoint performs a simple PostgreSQL query without a session. The API can read a forwarded client address for authentication rate limits when configured for a trusted proxy topology. See the [deployment guide](deployment.md) for configuration.
