// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { AppRoutes } from "../src/App";
import { SessionProvider } from "../src/lib/session";
import type { Session, TicketEvent } from "../src/types";

const session: Session = {
  token: "customer-token",
  user: {
    id: "viewer",
    name: "Aarav Shah",
    email: "aarav@example.test",
    role: "USER",
  },
};
const event: TicketEvent = {
  id: "3ec574c4-8fca-4ef3-a901-d78e1fb2a15e",
  code: "FR-LIVE",
  name: "Riverfront Live",
  venue: "Riverfront Hall",
  category: "Concert",
  startsAt: "2099-04-06T12:00:00Z",
  priceMinor: 125050,
  seatsAvailable: 2,
};
const related: TicketEvent = { ...event, id: "support", name: "After Hours" };
const path = "/events/" + event.id;

function openPortal(
  initialPath: string,
  {
    signedIn = true,
    state = "AVAILABLE",
  }: { signedIn?: boolean; state?: "AVAILABLE" | "SOLD_OUT" | "STARTED" } = {},
) {
  const user = userEvent.setup();
  if (signedIn)
    sessionStorage.setItem("frontrow.session", JSON.stringify(session));
  const fetch = vi.fn(async (url: string, options: RequestInit) => {
    if (url.endsWith("/api/auth/login")) return Response.json(session);
    if (url.endsWith("/api/events")) return Response.json([event]);
    if (url.endsWith("/calendar.ics")) {
      return new Response("BEGIN:VCALENDAR", {
        headers: { "Content-Type": "text/calendar" },
      });
    }
    if (url.endsWith("/book")) {
      const { tickets } = JSON.parse(String(options.body));
      return Response.json({ id: "booking", tickets, event }, { status: 201 });
    }
    if (url.endsWith(path))
      return Response.json({
        event: {
          ...event,
          seatsAvailable: state === "SOLD_OUT" ? 0 : event.seatsAvailable,
        },
        bookingState: state,
        relatedEvents: [related],
      });
    throw new Error("Unexpected request " + url);
  });
  vi.stubGlobal("fetch", fetch);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialPath]}>
        <SessionProvider>
          <AppRoutes />
        </SessionProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { user, fetch };
}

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
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("opens details from the catalogue and offers booking, sharing, related events, and a calendar download", async () => {
  const { user, fetch } = openPortal("/");
  const downloads: string[] = [];
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = vi.fn(() => "blob:frontrow-calendar");
      static revokeObjectURL = vi.fn();
    },
  );
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push(this.download);
  });
  await screen.findByRole("heading", { name: event.name });
  await user.click(screen.getByRole("link", { name: event.name }));
  expect(
    await screen.findByRole("heading", { level: 1, name: event.name }),
  ).toBeTruthy();
  expect(screen.getByText(event.venue)).toBeTruthy();
  expect(screen.getByText("₹1,250.50")).toBeTruthy();
  expect(
    screen.getByRole("link", { name: related.name }).getAttribute("href"),
  ).toBe("/events/" + related.id);

  await user.click(screen.getByRole("button", { name: "Share event" }));
  expect(await navigator.clipboard.readText()).toBe(
    window.location.origin + path,
  );
  await user.click(screen.getByRole("button", { name: "Add to calendar" }));
  await waitFor(() =>
    expect(downloads).toEqual(["frontrow-event-" + event.id + ".ics"]),
  );
  const calendar = fetch.mock.calls.find(([url]) =>
    url.endsWith("/calendar.ics"),
  );
  expect(new Headers(calendar?.[1].headers).get("Authorization")).toBe(
    "Bearer " + session.token,
  );

  await user.click(screen.getByRole("button", { name: "Book tickets" }));
  const confirm = within(screen.getByRole("dialog", { name: "Book tickets" }));
  await user.click(confirm.getByRole("button", { name: "Increase quantity" }));
  await user.click(confirm.getByRole("button", { name: "Confirm booking" }));
  expect(await screen.findByText("Booking confirmed.")).toBeTruthy();
  const reservation = fetch.mock.calls.find(([url]) => url.endsWith("/book"));
  expect(JSON.parse(String(reservation?.[1].body))).toEqual({ tickets: 2 });
});

it("returns a visitor to the shared event after sign-in and keeps the details protected", async () => {
  const { user, fetch } = openPortal(path, { signedIn: false });
  expect(
    await screen.findByRole("heading", { name: "Welcome back." }),
  ).toBeTruthy();
  expect(fetch).not.toHaveBeenCalled();

  await user.type(screen.getByLabelText("Email address"), session.user.email);
  await user.type(screen.getByLabelText("Password"), "correct-horse");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  expect(
    await screen.findByRole("heading", { level: 1, name: event.name }),
  ).toBeTruthy();
});

it.each([
  { state: "SOLD_OUT", label: "Sold out" },
  { state: "STARTED", label: "Event already started" },
] as const)(
  "disables booking when the server reports $state",
  async ({ state, label }) => {
    openPortal(path, { state });
    expect(await screen.findByText(label)).toBeTruthy();
    expect(
      (
        screen.getByRole("button", {
          name: "Book tickets",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  },
);
