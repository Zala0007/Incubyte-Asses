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
import type { Booking, Session } from "../src/types";

const reference = "c225973f-9b90-4b33-9e7c-22021dbc7404";
const session: Session = {
  token: "booking-owner-token",
  user: {
    id: "customer",
    name: "Aarav Shah",
    email: "aarav@example.test",
    role: "USER",
  },
};
const booking: Booking = {
  id: reference,
  userId: session.user.id,
  eventId: "riverfront-live",
  tickets: 2,
  unitPriceMinor: 125050,
  totalMinor: "250100",
  status: "CONFIRMED",
  bookedAt: "2026-12-12T12:00:00Z",
  cancelledAt: null,
  event: {
    id: "riverfront-live",
    code: "LIVE",
    name: "Riverfront Live",
    venue: "Riverfront Hall",
    category: "Concert",
    startsAt: "2099-04-06T12:00:00Z",
    priceMinor: 200000,
    seatsAvailable: 4,
  },
};
const ticketPath = "/api/bookings/" + reference + "/ticket";
const cancelledMessage = "A cancelled booking no longer has a digital ticket.";

function openBookings(
  status: Booking["status"] = "CONFIRMED",
  ticketResponseStatus = 200,
) {
  sessionStorage.setItem("frontrow.session", JSON.stringify(session));
  const fetch = vi.fn(async (path: string, options: RequestInit) => {
    expect(options.method).toBe("GET");
    if (path.endsWith("/bookings/me"))
      return Response.json([{ ...booking, status }]);
    if (path.endsWith(ticketPath + ".pdf")) {
      return new Response("%PDF-ticket", {
        headers: { "Content-Type": "application/pdf" },
      });
    }
    if (path.endsWith(ticketPath) && ticketResponseStatus === 409) {
      return Response.json(
        { error: { message: cancelledMessage } },
        { status: 409 },
      );
    }
    if (path.endsWith(ticketPath)) {
      return Response.json({
        bookingReference: reference,
        customerName: session.user.name,
        event: {
          name: booking.event.name,
          venue: booking.event.venue,
          startsAt: booking.event.startsAt,
        },
        tickets: booking.tickets,
        totalMinor: booking.totalMinor,
        status,
        qrCode: "data:image/png;base64,cXItY29kZQ==",
      });
    }
    throw new Error("Unexpected request " + path);
  });
  vi.stubGlobal("fetch", fetch);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/bookings"]}>
        <SessionProvider>
          <AppRoutes />
        </SessionProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { fetch, user: userEvent.setup() };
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

it("shows a confirmed ticket and downloads the PDF using the current session", async () => {
  const objectUrl = vi.fn(() => "blob:frontrow-ticket");
  const revoke = vi.fn();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = objectUrl;
      static revokeObjectURL = revoke;
    },
  );
  const downloads: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push(this.download);
  });

  const { user, fetch } = openBookings();
  await screen.findByRole("heading", { name: booking.event.name });
  await user.click(screen.getByRole("button", { name: "View ticket" }));
  const dialog = within(
    await screen.findByRole("dialog", { name: "Digital ticket" }),
  );
  expect(await dialog.findByText(session.user.name)).toBeTruthy();
  expect(dialog.getByText(booking.event.venue)).toBeTruthy();
  expect(dialog.getByText("₹2,501")).toBeTruthy();
  expect(dialog.getByText(reference)).toBeTruthy();
  expect(
    dialog.getByRole("img", { name: "Booking reference QR code" }),
  ).toBeTruthy();
  await user.click(dialog.getByRole("button", { name: "Download PDF" }));

  await waitFor(() =>
    expect(downloads).toEqual(["frontrow-ticket-" + reference + ".pdf"]),
  );
  const pdfRequest = fetch.mock.calls.find(([path]) =>
    path.endsWith(ticketPath + ".pdf"),
  );
  expect(new Headers(pdfRequest?.[1].headers).get("Authorization")).toBe(
    "Bearer " + session.token,
  );
  expect(objectUrl.mock.calls).toHaveLength(1);
});

it("shows an error and withholds the download if the booking just became cancelled", async () => {
  const { user } = openBookings("CONFIRMED", 409);
  await screen.findByRole("heading", { name: booking.event.name });
  await user.click(screen.getByRole("button", { name: "View ticket" }));
  const dialog = within(
    await screen.findByRole("dialog", { name: "Digital ticket" }),
  );
  expect((await dialog.findByRole("alert")).textContent).toContain(
    cancelledMessage,
  );
  expect(dialog.queryByRole("button", { name: "Download PDF" })).toBeNull();
});

it("keeps cancelled bookings in history without a ticket action", async () => {
  const { fetch } = openBookings("CANCELLED");
  expect(await screen.findByText("Cancelled", { exact: true })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "View ticket" })).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
});
