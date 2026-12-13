// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { AppRoutes } from "../src/App";
import { SessionProvider } from "../src/lib/session";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

it("selects an event, handles verification states and refreshes attendance after check-in", async () => {
  const event = {
    id: "event",
    name: "Monsoon Live",
    venue: "Riverfront",
    category: "Concert",
    state: "STARTED",
    startsAt: "2026-12-12T12:00:00Z",
  };
  const ticket = { bookingReference: "sample-ticket", event, tickets: 2 };
  let state = "INVALID_REFERENCE";
  let admitted = false;
  let finish: (() => void) | undefined;
  const respond = vi.fn(async (url: string) => {
    if (url === "/api/admin/gate/events") return Response.json([event]);
    if (url === "/api/admin/gate/events/event")
      return Response.json({
        event,
        attendance: {
          reserved: 2,
          admitted: admitted ? 2 : 0,
          remaining: admitted ? 0 : 2,
          rate: admitted ? 100 : 0,
        },
        recent: [],
      });
    if (url.endsWith("/verify")) return Response.json({ state, ...ticket });
    if (url.endsWith("/check-in")) {
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      admitted = true;
      return Response.json(
        {
          ...ticket,
          state: "ADMITTED",
          admission: { attendees: 2, checkedInAt: "2026-12-12T12:05:00Z" },
        },
        { status: 201 },
      );
    }
    return Response.json([]);
  });
  vi.stubGlobal("fetch", respond);
  sessionStorage.setItem(
    "frontrow.session",
    JSON.stringify({
      token: "admin-token",
      user: {
        id: "admin",
        name: "Gate staff",
        email: "admin@example.test",
        role: "ADMIN",
      },
    }),
  );
  const query = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  render(
    <QueryClientProvider client={query}>
      <MemoryRouter initialEntries={["/admin/gate"]}>
        <SessionProvider>
          <AppRoutes />
        </SessionProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  await screen.findByRole("option", { name: /Monsoon Live/ });
  await user.selectOptions(screen.getByLabelText("Gate event"), "event");
  await user.type(
    await screen.findByLabelText("Booking reference"),
    ticket.bookingReference,
  );
  for (const [next, title] of [
    ["INVALID_REFERENCE", "Ticket not found"],
    ["CANCELLED", "Booking cancelled"],
    ["ALREADY_CHECKED_IN", "Already checked in"],
    ["VALID", "Valid ticket"],
  ]) {
    state = next;
    await user.click(screen.getByRole("button", { name: "Verify ticket" }));
    expect(await screen.findByRole("heading", { name: title })).toBeTruthy();
  }
  await user.click(
    screen.getByRole("button", { name: "Confirm admission for 2 attendees" }),
  );
  expect(
    (
      (await screen.findByRole("button", {
        name: "Recording admission…",
      })) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  finish?.();
  expect(
    await screen.findByRole("heading", { name: "Admission recorded" }),
  ).toBeTruthy();
  expect(
    (
      await screen.findByRole("progressbar", { name: "Attendance progress" })
    ).getAttribute("value"),
  ).toBe("100");
});
