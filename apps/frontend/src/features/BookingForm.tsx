import { Minus, Plus, Ticket } from "lucide-react";
import { useState } from "react";
import { money } from "../lib/format";
import type { TicketEvent } from "../types";

export interface BookingFormProps {
  event: TicketEvent;
  pending?: boolean;
  onBook: (tickets: number) => void;
}

export function BookingForm({ event, pending, onBook }: BookingFormProps) {
  const [quantity, setQuantity] = useState(1);
  const tickets = Math.min(quantity, event.seatsAvailable);
  const total = BigInt(event.priceMinor) * BigInt(tickets);

  return (
    <form
      className="booking-form"
      onSubmit={(submission) => {
        submission.preventDefault();
        if (!pending && tickets > 0) onBook(tickets);
      }}
    >
      <div className="booking-line">
        <div className="flex items-center gap-3">
          <span className="ticket-icon">
            <Ticket size={21} aria-hidden />
          </span>
          <div>
            <strong>General admission</strong>
            <p>
              {money(event.priceMinor)} <span>per ticket</span>
            </p>
          </div>
        </div>
        <div className="stepper" aria-label="Ticket quantity">
          <button
            type="button"
            aria-label="Decrease quantity"
            disabled={pending || tickets <= 1}
            onClick={() => setQuantity(tickets - 1)}
          >
            <Minus size={16} />
          </button>
          <output aria-live="polite">{tickets}</output>
          <button
            type="button"
            aria-label="Increase quantity"
            disabled={pending || tickets >= event.seatsAvailable}
            onClick={() => setQuantity(tickets + 1)}
          >
            <Plus size={16} />
          </button>
        </div>
      </div>
      <div className="booking-total">
        <div>
          <strong>Booking total</strong>
          <p>
            {tickets} × {money(event.priceMinor)}
          </p>
        </div>
        <output aria-label="Booking total" aria-live="polite">
          {money(total)}
        </output>
      </div>
      <button className="button primary full" disabled={pending || tickets < 1}>
        {pending ? "Confirming…" : "Confirm booking"}
      </button>
      <p className="booking-help">
        {event.seatsAvailable} seats available · No online payment is collected.
      </p>
    </form>
  );
}
