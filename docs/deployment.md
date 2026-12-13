# Deploy Frontrow

Frontrow has a Node.js 22 application server, a static Vite build, and a PostgreSQL database. The public environment needs HTTPS for the site and for any separately hosted API.

## Database and API

1. Provision a PostgreSQL database and use the provider's TLS settings. Use its direct connection endpoint for migrations if it offers a separate pooler.
2. Install the locked dependencies and generate Prisma Client with `npm run setup`. Build the API with `npm run build -w @frontrow/api`.
3. Configure the API environment and apply migrations with `npm run db:migrate` before starting the new release. Run the migration from a single release job.
4. Run `npm run db:seed:admin` once with `ADMIN_EMAIL` and `ADMIN_PASSWORD` to create the administrator without demo events. The command leaves an existing administrator's password intact and refuses to promote an existing customer.
5. Start the API with `npm run start -w @frontrow/api`. Configure the host's readiness probe for `GET /health/ready`. It returns 200 while PostgreSQL responds and 503 when PostgreSQL is unavailable.

| Variable                        | Purpose                                                                                                                                                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                  | PostgreSQL URL for the environment. Store the credentials in the host's secret store.                                                                                                                        |
| `JWT_SECRET`                    | Random signing secret of at least 32 characters. Use a different value in each environment.                                                                                                                  |
| `PORT`                          | Listen port, normally supplied by the API host. The local default is 3000.                                                                                                                                   |
| `WEB_ORIGIN`                    | Exact public frontend origin without a path, for example `https://events.example.com`.                                                                                                                       |
| `TRUST_PROXY_HOPS`              | Number of trusted hops between the API and the visitor. The default is 0. Set it only when every request passes through that number of trusted proxies and the ingress replaces incoming forwarding headers. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | One-time administrator bootstrapping inputs. The password requires at least 12 characters and at most 72 UTF-8 bytes.                                                                                        |

Keep `TEST_DATABASE_URL` exclusive to disposable test databases. Integration tests remove records from the configured test database.

## Frontend and routing

- **One origin:** Leave `VITE_API_ORIGIN` unset at build time. Send `/api/*` and `/health/ready` through the reverse proxy to the API, and serve the frontend from the same host.
- **Separate origins:** Set `VITE_API_ORIGIN` to the public API origin before running `npm run build -w @frontrow/web`. Set `WEB_ORIGIN` on the API to the deployed frontend origin.
- Publish `apps/frontend/dist`. Serve real assets directly and return `index.html` for frontend routes such as `/events/<id>`. Apply that fallback after routing any API requests so API errors keep their status and response format.

## Verify the release

After setting the two public origins, run the read-only smoke checks:

```sh
SMOKE_WEB_ORIGIN=https://events.example.com \
SMOKE_API_ORIGIN=https://api.example.com \
npm run smoke
```

The script checks the frontend shell and deep-link fallback, API readiness, and that the catalogue requires authentication. It checks CORS when the origins differ. Supply both `SMOKE_EMAIL` and `SMOKE_PASSWORD` through the environment to also verify login and the authenticated catalogue. The script permits HTTP for localhost only.

For an end-to-end check in staging, use a disposable event and customer account to book and cancel seats, download a PDF, export a calendar file, and open the administrator analytics dashboard. Verify the restored seats after cancellation. For Gate, use a separate confirmed booking for a started event. Verify the reference, confirm admission, and verify that a second scan shows the existing check-in. Also check permission handling with an actual phone or webcam over HTTPS. Manual entry is available if the device cannot scan. Frontrow records booking value without charging payments.
