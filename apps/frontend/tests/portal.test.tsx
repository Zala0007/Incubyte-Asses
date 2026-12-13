// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { AppRoutes } from "../src/App";
import { SessionProvider } from "../src/lib/session";
import type { Booking, Session, TicketEvent } from "../src/types";

const session: Session = {
  token: "customer-token",
  user: {
    id: "customer",
    name: "Aarav Shah",
    email: "aarav@example.test",
    role: "USER",
  },
};
const event: TicketEvent = {
  id: "concert",
  code: "LIVE",
  name: "After Hours",
  venue: "Riverfront",
  category: "Concert",
  startsAt: "2099-04-06T12:00:00Z",
  priceMinor: 149950,
  seatsAvailable: 2,
};
const booking: Booking = {
  id: "booking",
  userId: session.user.id,
  eventId: event.id,
  tickets: 2,
  unitPriceMinor: event.priceMinor,
  totalMinor: "299900",
  status: "CONFIRMED",
  bookedAt: "2026-12-12T12:00:00Z",
  cancelledAt: null,
  event,
};

const json = (body: unknown, status = 200) => Response.json(body, { status });
const error = (message: string, status: number) =>
  json({ error: { message } }, status);
type Route = (url: URL, options: RequestInit) => Response | Promise<Response>;

function openPortal(path: string, respond: Route, activeSession?: Session) {
  const user = userEvent.setup();
  if (activeSession)
    sessionStorage.setItem("frontrow.session", JSON.stringify(activeSession));
  const api = vi.fn((input: string, options: RequestInit) =>
    Promise.resolve(respond(new URL(input, "http://frontrow.test"), options)),
  );
  vi.stubGlobal("fetch", api);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <AppRoutes />
        </SessionProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { user, api };
}

// JSDOM presents the dialog element but doesn't implement the native open and close methods.
Object.defineProperties(HTMLDialogElement.prototype, {
  showModal: {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true;
    },
  },
  close: {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = false;
    },
  },
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

it("reveals and hides the password without changing its value", async () => {
  const { user } = openPortal("/login", () => json({}));
  const password = screen.getByLabelText("Password") as HTMLInputElement;
  await user.type(password, "a-private-password");
  await user.click(screen.getByRole("button", { name: "Show password" }));
  expect(password.type).toBe("text");
  expect(password.value).toBe("a-private-password");
  await user.click(screen.getByRole("button", { name: "Hide password" }));
  expect(password.type).toBe("password");
});

it("features the next bookable event from any category and links to its details", async () => {
  const { user } = openPortal(
    "/",
    (url) =>
      url.pathname.endsWith(event.id)
        ? json({ event, bookingState: "AVAILABLE", relatedEvents: [] })
        : json([{ ...event, category: "Workshop" }]),
    session,
  );
  await user.click(
    await screen.findByRole("link", { name: "View featured event" }),
  );
  expect(
    await screen.findByRole("heading", { name: event.name, level: 1 }),
  ).toBeTruthy();
});

it("filters the ticket wallet and keeps the full booking reference available", async () => {
  const history = [
    booking,
    {
      ...booking,
      id: "past-reference",
      event: {
        ...event,
        name: "Earlier show",
        startsAt: "2000-01-01T12:00:00Z",
      },
      admission: { checkedInAt: "2000-01-01T12:00:00Z" },
    },
    {
      ...booking,
      id: "cancelled-reference",
      event: { ...event, name: "Cancelled show" },
      status: "CANCELLED",
    },
  ];
  const { user } = openPortal("/bookings", () => json(history), session);
  await user.click(await screen.findByRole("button", { name: "Past" }));
  expect(screen.getByRole("heading", { name: "Earlier show" })).toBeTruthy();
  expect(screen.getByText("past-reference")).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Cancelled show" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Cancelled bookings" }));
  expect(screen.getByRole("heading", { name: "Cancelled show" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Earlier show" })).toBeNull();
});

it.each([
  { mode: "login", button: "Sign in" },
  { mode: "register", button: "Create account" },
])(
  "submits $mode, opens the catalogue and signs out",
  async ({ mode, button }) => {
    const { user, api } = openPortal("/" + mode, (url) =>
      url.pathname === "/api/auth/" + mode ? json(session) : json([event]),
    );
    if (mode === "register")
      await user.type(screen.getByLabelText("Full name"), session.user.name);
    await user.type(screen.getByLabelText("Email address"), session.user.email);
    await user.type(screen.getByLabelText("Password"), "correct-horse");
    await user.click(screen.getByRole("button", { name: button }));

    expect(
      await screen.findByRole("heading", { name: event.name }),
    ).toBeTruthy();
    expect(JSON.parse(api.mock.calls[0][1].body as string)).toEqual({
      email: session.user.email,
      password: "correct-horse",
      ...(mode === "register" && { name: session.user.name }),
    });
    expect(new Headers(api.mock.calls[1][1].headers).get("Authorization")).toBe(
      "Bearer customer-token",
    );

    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(
      await screen.findByRole("heading", { name: "Welcome back." }),
    ).toBeTruthy();
    expect(sessionStorage.getItem("frontrow.session")).toBeNull();
  },
);

it("shows a rejected login and keeps the visitor signed out", async () => {
  const { user } = openPortal("/login", () =>
    error("Invalid credentials.", 401),
  );
  await user.type(screen.getByLabelText("Email address"), session.user.email);
  await user.type(screen.getByLabelText("Password"), "wrong-password");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Invalid credentials.",
  );
  expect(sessionStorage.getItem("frontrow.session")).toBeNull();
});

it.each(["/bookings", "/admin"])(
  "redirects a signed-out visitor from %s before requesting data",
  async (path) => {
    const { api } = openPortal(path, () => json([]));
    expect(
      await screen.findByRole("heading", { name: "Welcome back." }),
    ).toBeTruthy();
    expect(api).not.toHaveBeenCalled();
  },
);

it("redirects a customer away from administrator controls", async () => {
  openPortal("/admin", () => json([event]), session);
  expect(await screen.findByRole("heading", { name: event.name })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Manage" })).toBeNull();
});

it("clears a session the server rejects as expired", async () => {
  openPortal("/bookings", () => error("Please sign in.", 401), session);
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Your session expired.",
  );
  expect(sessionStorage.getItem("frontrow.session")).toBeNull();
});

it("combines category, name, venue, date and price filters", async () => {
  const { user, api } = openPortal(
    "/",
    (url) => json(url.pathname.endsWith("/search") ? [] : [event]),
    session,
  );
  await screen.findByRole("heading", { name: event.name });
  await user.click(screen.getByRole("button", { name: "Concert" }));
  await user.click(screen.getByRole("button", { name: "Filters" }));
  await user.type(screen.getByLabelText("Event name"), "After");
  await user.type(screen.getByLabelText("Venue"), "River");
  await user.type(screen.getByLabelText("From date"), "2099-04-06");
  await user.type(screen.getByLabelText("Max price (₹)"), "1500");
  await user.click(screen.getByRole("button", { name: "Search", exact: true }));

  expect(await screen.findByText("No events match your filters")).toBeTruthy();
  const search = new URL(api.mock.lastCall![0], "http://frontrow.test");
  expect(Object.fromEntries(search.searchParams)).toEqual({
    name: "After",
    venue: "River",
    from: new Date("2099-04-06T00:00:00").toISOString(),
    maxPrice: "150000",
    category: "Concert",
  });
});

it("shows catalogue loading, error and empty states across a retry", async () => {
  let resolveFirst!: (response: Response) => void;
  const first = new Promise<Response>((resolve) => {
    resolveFirst = resolve;
  });
  let calls = 0;
  const { user } = openPortal(
    "/",
    () => (++calls === 1 ? first : json([])),
    session,
  );
  expect(screen.getByText("Loading events…")).toBeTruthy();
  resolveFirst(error("Temporarily unavailable.", 503));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Temporarily unavailable.",
  );
  await user.click(screen.getByRole("button", { name: "Try again" }));
  expect(
    await screen.findByRole("heading", { name: "No upcoming events" }),
  ).toBeTruthy();
});

it("confirms a two-seat booking and lets its owner cancel from history", async () => {
  let history = booking;
  const { user, api } = openPortal(
    "/",
    (url) => {
      if (url.pathname.endsWith("/book")) return json(booking, 201);
      if (url.pathname.endsWith("/cancel")) {
        history = { ...history, status: "CANCELLED" };
        return json(history);
      }
      if (url.pathname.endsWith("/me")) return json([history]);
      return json([event]);
    },
    session,
  );
  await user.click(
    await screen.findByRole("button", {
      name: "Book tickets for " + event.name,
    }),
  );
  const dialog = within(screen.getByRole("dialog", { name: "Book tickets" }));
  await user.click(dialog.getByRole("button", { name: "Increase quantity" }));
  await user.click(dialog.getByRole("button", { name: "Confirm booking" }));
  await user.click(await screen.findByRole("link", { name: "View booking" }));
  expect(await screen.findByText("₹2,999")).toBeTruthy();
  const request = api.mock.calls.find(([path]) => path.endsWith("/book"));
  expect(JSON.parse(request![1].body as string)).toEqual({ tickets: 2 });
  await user.click(
    screen.getByRole("button", { name: "Cancel booking", exact: true }),
  );
  await user.click(
    screen.getByRole("button", { name: "Confirm cancellation" }),
  );
  expect(await screen.findByText("Cancelled", { exact: true })).toBeTruthy();
  expect(
    screen.queryByRole("button", { name: "Cancel booking", exact: true }),
  ).toBeNull();
});

it("keeps the administrator's form open when a seat update fails", async () => {
  const admin: Session = {
    ...session,
    user: { ...session.user, role: "ADMIN" },
  };
  const { user, api } = openPortal(
    "/admin",
    (url) =>
      url.pathname.endsWith("/add-seats")
        ? error("Seat update was rejected.", 409)
        : json([event]),
    admin,
  );
  await user.click(
    await screen.findByRole("button", { name: "Add seats to " + event.name }),
  );
  const dialog = within(screen.getByRole("dialog", { name: "Add seats" }));
  await user.type(dialog.getByLabelText("Seats to add"), "3");
  await user.click(
    dialog.getByRole("button", { name: "Add seats", exact: true }),
  );
  expect((await dialog.findByRole("alert")).textContent).toContain(
    "Seat update was rejected.",
  );
  expect(JSON.parse(api.mock.lastCall![1].body as string)).toEqual({
    seats: 3,
  });
});

it("shows a previously started event in Manage and labels its status", async () => {
  const admin: Session = {
    ...session,
    user: { ...session.user, role: "ADMIN" },
  };
  const started = {
    ...event,
    id: "started",
    name: "Recover earlier event",
    startsAt: "2000-01-01T12:00:00Z",
  };
  openPortal(
    "/admin",
    (url) =>
      json(url.pathname === "/api/admin/events" ? [event, started] : [event]),
    admin,
  );
  const row = await screen.findByRole("row", { name: /Recover earlier event/ });
  expect(within(row).getByText("Started", { exact: true })).toBeTruthy();
  expect(
    within(row).getByRole("button", { name: "Edit Recover earlier event" }),
  ).toBeTruthy();
});
