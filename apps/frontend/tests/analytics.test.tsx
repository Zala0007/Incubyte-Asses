// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { AppRoutes } from "../src/App";
import { SessionProvider } from "../src/lib/session";

const analytics = {
  summary: {
    upcomingEvents: 1,
    confirmedBookings: 2,
    cancelledBookings: 1,
    ticketsBooked: 4,
    totalBookingValueMinor: "350050",
  },
  occupancy: [
    {
      eventId: "riverfront",
      eventName: "Riverfront Live",
      bookedSeats: 4,
      availableSeats: 6,
      capacity: 10,
      occupancyPercent: 40,
    },
  ],
  popularEvents: [
    { eventId: "riverfront", eventName: "Riverfront Live", bookedSeats: 4 },
  ],
  activity: [{ date: "2035-04-05", bookings: 3, cancellations: 1 }],
};

function openPortal(
  path: string,
  role: "ADMIN" | "USER",
  response: () => Response | Promise<Response>,
) {
  sessionStorage.setItem(
    "frontrow.session",
    JSON.stringify({
      token: "test-token",
      user: {
        role,
        id: "user",
        name: "Aarav Shah",
        email: "aarav@example.test",
      },
    }),
  );
  const fetch = vi.fn(async (url: string) => {
    if (url.endsWith("/api/admin/analytics")) return response();
    if (url.endsWith("/api/events")) return Response.json([]);
    throw new Error("Unexpected request " + url);
  });
  vi.stubGlobal("fetch", fetch);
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
  return { fetch, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

it("lets administrators find analytics and renders the server totals, occupancy, ranking, and activity", async () => {
  const { user } = openPortal("/admin", "ADMIN", () =>
    Response.json(analytics),
  );
  await user.click(screen.getByRole("link", { name: "Booking analytics" }));
  expect(
    await screen.findByRole("heading", { name: "Booking analytics" }),
  ).toBeTruthy();
  expect(await screen.findByText("₹3,500.50")).toBeTruthy();
  expect(screen.getByText("Booking value")).toBeTruthy();
  expect(screen.queryByText(/revenue/i)).toBeNull();
  const occupancy = within(
    screen.getByRole("region", { name: "Event occupancy" }),
  );
  expect(occupancy.getByText("40%")).toBeTruthy();
  expect(occupancy.getByText("Riverfront Live")).toBeTruthy();
  const popular = within(
    screen.getByRole("region", { name: "Most popular events" }),
  );
  expect(popular.getByText("Riverfront Live")).toBeTruthy();
  const activity = within(
    screen.getByRole("region", { name: "Booking activity (UTC)" }),
  );
  expect(activity.getByText("Bookings", { exact: true })).toBeTruthy();
  expect(activity.getByText("Cancellations", { exact: true })).toBeTruthy();
});

it("keeps a customer out of analytics and never requests protected statistics", async () => {
  const { fetch } = openPortal("/admin/analytics", "USER", () =>
    Response.json(analytics),
  );
  expect(
    await screen.findByRole("heading", { name: "Upcoming events" }),
  ).toBeTruthy();
  expect(
    fetch.mock.calls.some(([url]) => url.endsWith("/api/admin/analytics")),
  ).toBe(false);
});

it("shows loading and errors, then renders an empty dashboard after retry", async () => {
  let finish!: (response: Response) => void;
  const first = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const empty = {
    summary: {
      upcomingEvents: 0,
      confirmedBookings: 0,
      cancelledBookings: 0,
      ticketsBooked: 0,
      totalBookingValueMinor: "0",
    },
    occupancy: [],
    popularEvents: [],
    activity: [{ date: "2035-04-05", bookings: 0, cancellations: 0 }],
  };
  let requests = 0;
  const { user } = openPortal("/admin/analytics", "ADMIN", () =>
    ++requests === 1 ? first : Response.json(empty),
  );
  expect(screen.getByText("Loading analytics…")).toBeTruthy();
  finish(
    Response.json(
      { error: { message: "Analytics are temporarily unavailable." } },
      { status: 503 },
    ),
  );
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Analytics are temporarily unavailable.",
  );
  await user.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No upcoming events.")).toBeTruthy();
  expect(screen.getByText("No confirmed bookings yet.")).toBeTruthy();
});
