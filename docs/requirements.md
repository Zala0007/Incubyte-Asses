# Assessment traceability

The assessment PDF defines the mandatory product and submission requirements. The FAQ and job description provide review and engineering context. The pasted engineering brief selects PostgreSQL and proposes the additional safeguards below.

| ID  | Requirement                                          | Acceptance evidence                                                                 | Status  |
| --- | ---------------------------------------------------- | ----------------------------------------------------------------------------------- | ------- |
| A1  | Registration, login and protected roles              | HTTP and database checks for normalization, password hashing and role enforcement   | Pending |
| E1  | Create, edit and delete events                       | Admin permissions and unique event codes on create and edit                         | Pending |
| E2  | Upcoming events and search                           | Combined filters, inclusive range boundaries, deterministic catalogue               | Pending |
| B1  | Book tickets and record total                        | Quantity validation, stock, event start time and exact historical totals            | Pending |
| B2  | Booking history and cancellation                     | Owner isolation, start time, inventory restoration and repeated request behavior    | Pending |
| B3  | Admin seat additions                                 | Positive integer validation, permission and inventory consistency                   | Pending |
| UI  | React and Tailwind SPA                               | Registration, discovery, booking, history and admin workflows                       | Pending |
| D1  | Git, README, screenshots, test report and AI history | Genuine TDD and attributable commits, real browser screenshots and original exports | Pending |

Transactional locking and soft deletion are engineering safeguards. Live deployment is optional in the assessment.
