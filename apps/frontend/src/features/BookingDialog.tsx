import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check } from "lucide-react";
import { Link } from "react-router-dom";
import { EventCover } from "../components/EventCover";
import { ErrorNotice, Modal } from "../components/ui";
import { errorText } from "../lib/api";
import { timeLabel } from "../lib/format";
import { useSession } from "../lib/session";
import type { Booking, TicketEvent } from "../types";
import { BookingForm } from "./BookingForm";

export function BookingConfirmation({ booking }: { booking: Booking }) {
  return (
    <div className="confirmation" role="status">
      <Check size={21} aria-hidden />
      <span>
        <strong>Booking confirmed.</strong> {booking.tickets}{" "}
        {booking.tickets === 1 ? "ticket" : "tickets"} for {booking.event.name}.
        <small>Your QR ticket and PDF are ready in My bookings.</small>
      </span>
      <Link to="/bookings">
        View booking <ArrowRight size={15} aria-hidden />
      </Link>
    </div>
  );
}

export function BookingDialog({
  event,
  close,
  onBooked,
}: {
  event: TicketEvent;
  close: () => void;
  onBooked: (booking: Booking) => void;
}) {
  const { call, session } = useSession();
  const cache = useQueryClient();
  const eventsKey = ["events", session?.user.id];
  const booking = useMutation({
    mutationFn: (tickets: number) =>
      call<Booking>("/events/" + event.id + "/book", {
        method: "POST",
        body: { tickets },
      }),
    onSuccess: (result) => {
      onBooked(result);
      void cache.invalidateQueries({
        queryKey: ["bookings", session?.user.id],
      });
    },
    onSettled: () => {
      void cache.invalidateQueries({ queryKey: eventsKey });
    },
  });

  return (
    <Modal title="Book tickets" close={close} busy={booking.isPending}>
      <div className="modal-event">
        <EventCover event={event} />
        <div>
          <strong>{event.name}</strong>
          <p>{timeLabel(event.startsAt)}</p>
          <p>{event.venue}</p>
        </div>
      </div>
      {booking.isError && <ErrorNotice>{errorText(booking.error)}</ErrorNotice>}
      <BookingForm
        event={event}
        pending={booking.isPending}
        onBook={booking.mutate}
      />
    </Modal>
  );
}
