// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { BookingForm } from "../src/features/BookingForm";
import type { TicketEvent } from "../src/types";

const event: TicketEvent = {
  id: "ticket-event",
  code: "FR-1",
  name: "After Hours",
  venue: "Riverfront",
  category: "Concert",
  startsAt: "2035-04-06T12:00:00Z",
  priceMinor: 149950,
  seatsAvailable: 2,
};

afterEach(cleanup);

it("recalculates the exact price, limits the quantity to availability and confirms it", async () => {
  const onBook = vi.fn();
  const user = userEvent.setup();
  render(<BookingForm event={event} onBook={onBook} />);
  const increase = screen.getByRole("button", { name: "Increase quantity" });
  expect(screen.getAllByText("₹1,499.50")).toHaveLength(2);
  await user.click(increase);
  expect(screen.getByText("₹2,999")).toBeTruthy();
  expect((increase as HTMLButtonElement).disabled).toBe(true);
  await user.click(screen.getByRole("button", { name: "Confirm booking" }));
  expect(onBook).toHaveBeenCalledExactlyOnceWith(2);
});

it("prevents another submission while confirming", async () => {
  const onBook = vi.fn();
  const user = userEvent.setup();
  render(<BookingForm event={event} pending onBook={onBook} />);
  await user.click(screen.getByRole("button", { name: "Confirming…" }));
  expect(onBook).not.toHaveBeenCalled();
});
