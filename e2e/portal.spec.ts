import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import QRCode from "qrcode";

async function register(page: Page) {
  const email = randomUUID() + "@example.test";
  await page.goto("/register");
  await page.getByLabel("Full name").fill("Anika Joshi");
  await page.getByLabel("Email address").fill(email);
  await page
    .getByLabel("Password", { exact: true })
    .fill("e2e-testing-password");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByRole("heading", { name: "Upcoming events" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "After Hours Festival" }),
  ).toBeVisible();
  return email;
}

async function capture(page: Page, label: string, fullPage = false) {
  const selected = process.env.CAPTURE_SCREENSHOTS;
  if (selected !== "1" && !selected?.split(",").includes(label)) return;
  await mkdir("docs/screenshots", { recursive: true });
  await page.screenshot({
    path: "docs/screenshots/" + label + ".png",
    animations: "disabled",
    fullPage,
  });
}

test("customer filters the catalogue, books two seats and cancels", async ({
  page,
}) => {
  await register(page);
  await capture(page, "catalogue");
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByLabel("Event name").fill("After Hours");
  await page.getByLabel("Max price (₹)").fill("1500");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "After Hours Festival" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "The Design Assembly" }),
  ).toHaveCount(0);
  await capture(page, "search");

  await page
    .getByRole("button", { name: "Book tickets for After Hours Festival" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Book tickets" });
  await dialog.getByRole("button", { name: "Increase quantity" }).click();
  await expect(dialog.getByText("₹2,998")).toBeVisible();
  await capture(page, "booking");
  await dialog.getByRole("button", { name: "Confirm booking" }).click();
  await expect(page.getByText("Booking confirmed.")).toBeVisible();
  await page.getByRole("link", { name: "View booking" }).click();
  await expect(page.getByText("2 tickets")).toBeVisible();
  await expect(page.getByText("₹2,998")).toBeVisible();
  await capture(page, "my-bookings");
  await page.getByRole("button", { name: "View ticket" }).click();
  const ticket = page.getByRole("dialog", { name: "Digital ticket" });
  await expect(ticket.getByText("Anika Joshi")).toBeVisible();
  await expect(
    ticket.getByRole("img", { name: "Booking reference QR code" }),
  ).toBeVisible();
  await capture(page, "digital-ticket");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    ticket.getByRole("button", { name: "Download PDF" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(
    /^frontrow-ticket-[0-9a-f-]+\.pdf$/,
  );
  const pdf = await readFile(await download.path());
  expect(pdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  await page.keyboard.press("Escape");
  await expect(ticket).toHaveCount(0);
  await page
    .getByRole("button", { name: "Cancel booking", exact: true })
    .click();
  await page.getByRole("button", { name: "Confirm cancellation" }).click();
  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "View ticket" })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("button", { name: "Cancel booking", exact: true }),
  ).toHaveCount(0);
});

test("administrator manages events and sees a confirmed booking in analytics", async ({
  page,
}) => {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password)
    throw new Error(
      "Seed the E2E database and configure ADMIN_EMAIL and ADMIN_PASSWORD.",
    );
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Manage", exact: true }).click();
  await expect(
    page.getByRole("cell", { name: /^After Hours Festival AFTER-HOURS/ }),
  ).toBeVisible();
  await capture(page, "admin");
  await page.setViewportSize({ width: 390, height: 844 });
  const managementWidth = await page
    .locator(".admin-table-wrap")
    .evaluate((list) => list.scrollWidth - list.clientWidth);
  expect(managementWidth).toBe(0);
  await expect(
    page.getByRole("button", { name: "Edit After Hours Festival" }),
  ).toBeVisible();
  await capture(page, "admin-mobile", true);
  await page.setViewportSize({ width: 1440, height: 1040 });
  await page.getByRole("button", { name: "Add event", exact: true }).click();
  const eventName = "Craft Night " + randomUUID().slice(0, 6);
  const start = new Date();
  start.setDate(start.getDate() + 20);
  start.setHours(18, 0, 0, 0);
  const local = new Date(start.getTime() - start.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
  await page.getByLabel("Event name").fill(eventName);
  await page.getByLabel("Event code").fill("E2E-" + randomUUID().slice(0, 8));
  await page.getByLabel("Category").fill("Workshop");
  await page.getByLabel("Venue").fill("Riverfront Studio");
  await page.getByLabel("Local start time").fill(local);
  await page.getByLabel("Ticket price (₹)").fill("199.5");
  await page.getByLabel("Available seats").fill("2");
  await page
    .getByLabel("Cover photo")
    .setInputFiles("apps/frontend/public/images/concert.webp");
  await expect(page.getByAltText("Selected cover photo preview")).toBeVisible();
  await page.getByRole("button", { name: "Save event" }).click();
  const row = page.getByRole("row").filter({ hasText: eventName });
  await expect(row.getByRole("cell", { name: "2", exact: true })).toBeVisible();
  await expect(row.getByText("Upcoming", { exact: true })).toBeVisible();

  await row.getByRole("button", { name: "Edit " + eventName }).click();
  await page.getByLabel("Ticket price (₹)").fill("249.50");
  await page.getByRole("button", { name: "Save event" }).click();
  await expect(row.getByRole("cell", { name: "₹249.50" })).toBeVisible();

  await row.getByRole("button", { name: "Add seats to " + eventName }).click();
  await page.getByLabel("Seats to add").fill("3");
  await page.getByRole("button", { name: "Add seats", exact: true }).click();
  await expect(row.getByRole("cell", { name: "5", exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Discover", exact: true }).click();
  const card = page.getByRole("article").filter({ hasText: eventName });
  await expect(card.locator("img")).toHaveAttribute(
    "src",
    /\/api\/event-covers\//,
  );
  await expect
    .poll(() =>
      card
        .locator("img")
        .evaluate((image: HTMLImageElement) => image.naturalWidth),
    )
    .toBeGreaterThan(0);
  await card.getByRole("link", { name: eventName }).click();
  await expect(page.locator(".event-detail-art")).toHaveAttribute(
    "src",
    /\/api\/event-covers\//,
  );
  await page.getByRole("link", { name: "Discover", exact: true }).click();
  await page
    .getByRole("button", { name: "Book tickets for " + eventName })
    .click();
  await page
    .getByRole("dialog", { name: "Book tickets" })
    .getByRole("button", { name: "Confirm booking" })
    .click();
  await expect(page.getByText("Booking confirmed.")).toBeVisible();
  await page.getByRole("link", { name: "Manage", exact: true }).click();
  await page.getByRole("link", { name: "Booking analytics" }).click();
  await expect(
    page.getByRole("heading", { name: "Booking analytics" }),
  ).toBeVisible();
  await expect(page.getByText("Booking value", { exact: true })).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "Booking activity (UTC)" })
      .getByRole("row"),
  ).toHaveCount(15);
  const popularity = page.getByRole("region", { name: "Most popular events" });
  await expect(popularity.getByText(eventName)).toBeVisible();
  await capture(page, "analytics", true);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);

  await page.setViewportSize({ width: 1440, height: 1040 });
  await page.getByRole("link", { name: "My bookings" }).click();
  const booking = page.getByRole("article").filter({ hasText: eventName });
  await booking
    .getByRole("button", { name: "Cancel booking", exact: true })
    .click();
  await page.getByRole("button", { name: "Confirm cancellation" }).click();
  await expect(booking.getByText("Cancelled", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Manage", exact: true }).click();
  await row.getByRole("button", { name: "Delete " + eventName }).click();
  await page.getByRole("button", { name: "Delete event", exact: true }).click();
  await expect(row).toHaveCount(0);
});

test("a shared event link returns after sign-in and downloads a calendar file", async ({
  page,
}) => {
  const email = await register(page);
  await page.getByRole("link", { name: "After Hours Festival" }).click();
  const detail = page.getByRole("heading", {
    name: "After Hours Festival",
    level: 1,
  });
  await expect(detail).toBeVisible();
  const sharedUrl = page.url();
  await capture(page, "event-details");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.goto(sharedUrl);
  await expect(
    page.getByRole("heading", { name: "Welcome back." }),
  ).toBeVisible();
  await page.getByLabel("Email address").fill(email);
  await page
    .getByLabel("Password", { exact: true })
    .fill("e2e-testing-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(detail).toBeVisible();
  await expect(page).toHaveURL(sharedUrl);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Add to calendar" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(
    /^frontrow-event-[0-9a-f-]+\.ics$/,
  );
  const calendar = await readFile(await download.path(), "utf8");
  expect(calendar).toContain("BEGIN:VCALENDAR\r\n");
  expect(calendar).toContain("SUMMARY:After Hours Festival\r\n");
});

test("mobile navigation and catalogue fit the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await register(page);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await capture(page, "mobile");
  await page.getByRole("link", { name: "My bookings" }).click();
  await expect(page.getByText("Your bookings will appear here")).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("heading", { name: "Welcome back." }),
  ).toBeVisible();
});

test("a customer ticket admits its group exactly once at Gate Management", async ({
  page,
}) => {
  test.setTimeout(45_000);
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) throw new Error("Configure the seeded E2E admin.");
  async function signInAdmin() {
    await page.goto("/login");
    await page.getByLabel("Email address").fill(email!);
    await page.getByLabel("Password", { exact: true }).fill(password!);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(
      page.getByRole("link", { name: "Manage", exact: true }),
    ).toBeVisible();
    const token = await page.evaluate(
      () =>
        JSON.parse(sessionStorage.getItem("frontrow.session")!).token as string,
    );
    return { Authorization: "Bearer " + token };
  }
  const eventName = "Monsoon Session " + randomUUID().slice(0, 6);
  const created = await page.request.post("/api/events", {
    headers: await signInAdmin(),
    data: {
      name: eventName,
      code: "GATE-" + randomUUID().slice(0, 8),
      category: "Concert",
      venue: "Riverfront Hall",
      startsAt: new Date(Date.now() + 3_600_000).toISOString(),
      priceMinor: 90000,
      seatsAvailable: 10,
    },
  });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  await page.getByRole("button", { name: "Sign out" }).click();
  await register(page);
  await page
    .getByRole("button", { name: "Book tickets for " + eventName })
    .click();
  const booking = page.getByRole("dialog", { name: "Book tickets" });
  await booking.getByRole("button", { name: "Increase quantity" }).click();
  await booking.getByRole("button", { name: "Confirm booking" }).click();
  await page.getByRole("link", { name: "View booking" }).click();
  await page.getByRole("button", { name: "View ticket" }).click();
  const ticket = page.getByRole("dialog", { name: "Digital ticket" });
  await expect(ticket.getByAltText("Booking reference QR code")).toBeVisible();
  const qrCode = await ticket
    .getByAltText("Booking reference QR code")
    .getAttribute("src");
  if (!qrCode) throw new Error("The issued ticket has no QR image.");
  const reference = (
    await ticket.locator(".digital-ticket-code").innerText()
  ).trim();
  await ticket.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  const headers = await signInAdmin();
  const eventPath = "/api/events/" + id;
  expect(
    (
      await page.request.put(eventPath, {
        headers,
        data: { startsAt: new Date(Date.now() - 5_000).toISOString() },
      })
    ).ok(),
  ).toBeTruthy();
  try {
    await page.getByRole("link", { name: "Manage", exact: true }).click();
    await expect(
      page
        .getByRole("row")
        .filter({ hasText: eventName })
        .getByText("Started", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("link", { name: "Gate Management", exact: true })
      .click();
    await page.getByLabel("Find an event").fill(eventName);
    await page.getByLabel("Gate event").selectOption(id);
    await expect(page.getByRole("heading", { name: eventName })).toBeVisible();
    await capture(page, "gate-desktop", true);
    await page.evaluate(() => {
      Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
        configurable: true,
        value: () =>
          Promise.reject(
            new DOMException("Denied for browser test", "NotAllowedError"),
          ),
      });
    });
    await page.getByRole("button", { name: "Start camera" }).click();
    await expect(
      page.getByText(/camera access|camera is unavailable/i),
    ).toBeVisible();
    await page.getByLabel("Booking reference").fill(reference);
    await page.getByRole("button", { name: "Verify ticket" }).click();
    await expect(
      page.getByRole("heading", { name: "Valid ticket" }),
    ).toBeVisible();
    await capture(page, "gate-valid", true);
    await page
      .getByRole("button", { name: "Confirm admission for 2 attendees" })
      .click();
    await expect(
      page.getByRole("heading", { name: "Admission recorded" }),
    ).toBeVisible();
    await expect(
      page.getByRole("progressbar", { name: "Attendance progress" }),
    ).toHaveAttribute("value", "100");
    await capture(page, "gate-success", true);
    await page.getByRole("button", { name: "Verify next ticket" }).click();
    await expect(page.getByLabel("Booking reference")).toBeFocused();
    async function scanCameraFrame(image: string) {
      await page.evaluate((imageUrl) => {
        Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
          configurable: true,
          value: async () => {
            const qr = new Image();
            qr.src = imageUrl;
            await qr.decode();
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 320;
            const context = canvas.getContext("2d")!;
            const stream = canvas.captureStream(12);
            const track = stream.getVideoTracks()[0];
            const refresh = window.setInterval(() => {
              if (track.readyState === "ended") window.clearInterval(refresh);
              else context.drawImage(qr, 0, 0, 320, 320);
            }, 90);
            return stream;
          },
        });
      }, image);
      await page.getByRole("button", { name: "Start camera" }).click();
    }
    // This pattern reproduced the scanner failure in hosted Chromium.
    const regressionReference = "9af72b40-2e3a-490b-9f56-eddec6547cc8";
    const regressionImage = await QRCode.toDataURL(regressionReference, {
      errorCorrectionLevel: "M",
      margin: 4,
      width: 320,
    });
    await scanCameraFrame(regressionImage);
    await expect(
      page.getByRole("heading", { name: "Ticket not found" }),
    ).toBeVisible();
    await expect(page.getByLabel("Booking reference")).toHaveValue(
      regressionReference,
    );
    await scanCameraFrame(qrCode);
    await expect(
      page.getByRole("heading", { name: "Already checked in" }),
    ).toBeVisible();
    await capture(page, "gate-duplicate", true);
    for (const width of [768, 375]) {
      await page.setViewportSize({ width, height: 844 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
    await capture(page, "gate-mobile", true);
    expect(
      (await (await page.request.get(eventPath, { headers })).json()).event
        .seatsAvailable,
    ).toBe(8);
    await page.setViewportSize({ width: 1440, height: 1040 });
    await page.goto("/admin/analytics");
    await expect(
      page.getByRole("heading", { name: "Event attendance" }),
    ).toBeVisible();
    await capture(page, "gate-analytics", true);
  } finally {
    await page.request.delete(eventPath, { headers });
  }
});
