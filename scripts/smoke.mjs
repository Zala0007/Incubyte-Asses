import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

function requireCheck(condition, message) {
  if (!condition) throw new Error(message);
}

function readOrigin(value, name) {
  const url = new URL(value);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  requireCheck(
    url.protocol === "https:" || (loopback && url.protocol === "http:"),
    name + " must use HTTPS outside loopback.",
  );
  requireCheck(
    !url.username &&
      !url.password &&
      url.pathname === "/" &&
      !url.search &&
      !url.hash,
    name + " must contain only the site origin.",
  );
  return url.origin;
}

const send = (url, options) =>
  fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });

async function smoke() {
  const web = readOrigin(
    process.env.SMOKE_WEB_ORIGIN ?? "http://127.0.0.1:5173",
    "SMOKE_WEB_ORIGIN",
  );
  const api = readOrigin(
    process.env.SMOKE_API_ORIGIN ??
      "http://127.0.0.1:" + (process.env.PORT ?? "3000"),
    "SMOKE_API_ORIGIN",
  );
  const email = process.env.SMOKE_EMAIL;
  const password = process.env.SMOKE_PASSWORD;
  requireCheck(
    Boolean(email) === Boolean(password),
    "Set both SMOKE_EMAIL and SMOKE_PASSWORD for authenticated checks.",
  );

  for (const path of ["/", "/events/00000000-0000-4000-8000-000000000000"]) {
    const page = await send(web + path);
    requireCheck(
      page.ok && page.headers.get("content-type")?.includes("text/html"),
      "Expected the application HTML at " + path,
    );
    requireCheck(
      (await page.text()).includes('id="root"'),
      "The application shell is missing at " + path,
    );
  }
  console.log("Frontend shell and direct event-link fallback passed.");

  const health = await send(api + "/health/ready");
  requireCheck(
    health.ok && (await health.json()).status === "ready",
    "The API or PostgreSQL is unavailable.",
  );
  const protectedPage = await send(api + "/api/events", {
    headers: { Origin: web },
  });
  requireCheck(
    protectedPage.status === 401,
    "The catalogue must require authentication.",
  );
  console.log("Database readiness and API authentication passed.");

  if (api !== web) {
    const preflight = await send(api + "/api/events", {
      method: "OPTIONS",
      headers: {
        Origin: web,
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "authorization",
      },
    });
    requireCheck(
      preflight.ok &&
        preflight.headers.get("access-control-allow-origin") === web,
      "The frontend origin is not allowed by CORS.",
    );
    requireCheck(
      preflight.headers
        .get("access-control-allow-headers")
        ?.toLowerCase()
        .split(",")
        .map((name) => name.trim())
        .includes("authorization"),
      "CORS preflight did not allow the Authorization header.",
    );

    const unrelated =
      web === "https://unrelated.example.test"
        ? "https://other.example.test"
        : "https://unrelated.example.test";
    const response = await send(api + "/api/events", {
      headers: { Origin: unrelated },
    });
    const allowed = response.headers.get("access-control-allow-origin");
    requireCheck(
      allowed !== unrelated && allowed !== "*",
      "CORS allowed an unexpected origin.",
    );
    console.log("Cross-origin preflight and origin restrictions passed.");
  }

  if (email && password) {
    const login = await send(api + "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: web },
      body: JSON.stringify({ email, password }),
    });
    requireCheck(login.ok, "Smoke account login failed.");
    const { token } = await login.json();
    requireCheck(
      typeof token === "string" && token.length > 0,
      "The API did not return a session token.",
    );
    const authorization = { Authorization: "Bearer " + token, Origin: web };
    const catalogue = await send(api + "/api/events", {
      headers: authorization,
    });
    requireCheck(
      catalogue.ok && Array.isArray(await catalogue.json()),
      "Authenticated catalogue request failed.",
    );
    console.log("Smoke account login and authenticated catalogue passed.");
  }
}

try {
  await smoke();
} catch (error) {
  console.error("Smoke check failed: " + error.message);
  process.exitCode = 1;
}
