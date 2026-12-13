import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CalendarDays, MapPin, Ticket } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { EventCover } from "../components/EventCover";
import { Empty, ErrorNotice, Loading, Modal } from "../components/ui";
import { errorText } from "../lib/api";
import { dateLabel, money, timeLabel } from "../lib/format";
import { useSession } from "../lib/session";
import type { Booking } from "../types";
import { TicketDialog } from "./TicketDialog";

export function BookingsPage() {
  const { call, session } = useSession();
  const cache = useQueryClient();
  const key = ["bookings", session?.user.id];
  const [selected, setSelected] = useState<Booking | null>(null);
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const data = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => call<Booking[]>("/bookings/me", { signal }),
  });
  const cancel = useMutation({
    mutationFn: (id: string) =>
      call<Booking>("/bookings/" + id + "/cancel", { method: "POST" }),
    onSuccess: (booking) => {
      cache.setQueryData<Booking[]>(key, (bookings) =>
        bookings?.map((item) => (item.id === booking.id ? booking : item)),
      );
      setNotice("Booking cancelled. Your seats have been returned.");
      setSelected(null);
      void cache.invalidateQueries({ queryKey: key });
      void cache.invalidateQueries({ queryKey: ["events", session?.user.id] });
    },
  });

  return (
    <main className="page-shell inner-page">
      <header className="page-intro">
        <h1>My bookings</h1>
        <p>View your tickets and booking history.</p>
      </header>
      {notice && (
        <div className="confirmation" role="status">
          {notice}
        </div>
      )}
      {data.isPending && <Loading>Loading your bookings…</Loading>}
      {data.isError && (
        <ErrorNotice>
          {errorText(data.error)}{" "}
          <button type="button" onClick={() => void data.refetch()}>
            Try again
          </button>
        </ErrorNotice>
      )}
      {data.data?.length === 0 && (
        <Empty title="Your bookings will appear here">
          <Link className="button primary" to="/">
            Explore events <ArrowRight size={16} aria-hidden />
          </Link>
        </Empty>
      )}
      <div className="booking-list">
        {data.data?.map((booking) => {
          const canCancel =
            booking.status === "CONFIRMED" &&
            !booking.admission &&
            Date.parse(booking.event.startsAt) > Date.now();
          return (
            <article className="booking-card" key={booking.id}>
              <EventCover event={booking.event} />
              <div className="booking-info">
                <span className={"status " + booking.status.toLowerCase()}>
                  {booking.status === "CANCELLED"
                    ? "Cancelled"
                    : booking.admission
                      ? "Admission recorded"
                      : "Ready for entry"}
                </span>
                <h2>{booking.event.name}</h2>
                <p>
                  <CalendarDays size={15} aria-hidden />{" "}
                  {timeLabel(booking.event.startsAt)}
                </p>
                <p>
                  <MapPin size={15} aria-hidden /> {booking.event.venue}
                </p>
              </div>
              <div className="booking-detail">
                <p>
                  <Ticket size={16} aria-hidden /> {booking.tickets}{" "}
                  {booking.tickets === 1 ? "ticket" : "tickets"}
                </p>
                <strong>{money(booking.totalMinor)}</strong>
                <span>Booked {dateLabel(booking.bookedAt)}</span>
                {booking.admission && (
                  <span>
                    Checked in {timeLabel(booking.admission.checkedInAt)}
                  </span>
                )}
                {booking.status === "CONFIRMED" && (
                  <div className="booking-actions">
                    <button
                      className="button primary"
                      onClick={() => setTicketId(booking.id)}
                    >
                      View ticket
                    </button>
                    {canCancel && (
                      <button
                        className="button outline danger-text"
                        onClick={() => {
                          cancel.reset();
                          setNotice("");
                          setSelected(booking);
                        }}
                      >
                        Cancel booking
                      </button>
                    )}
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {ticketId && (
        <TicketDialog bookingId={ticketId} close={() => setTicketId(null)} />
      )}
      {selected && (
        <Modal
          title="Cancel this booking?"
          busy={cancel.isPending}
          close={() => setSelected(null)}
        >
          <p className="modal-copy">
            Your {selected.tickets === 1 ? "ticket" : "tickets"} for{" "}
            <strong>{selected.event.name}</strong> will be released.
          </p>
          {cancel.isError && (
            <ErrorNotice>{errorText(cancel.error)}</ErrorNotice>
          )}
          <div className="modal-actions">
            <button
              className="button outline"
              disabled={cancel.isPending}
              onClick={() => setSelected(null)}
            >
              Keep booking
            </button>
            <button
              className="button primary"
              disabled={cancel.isPending}
              onClick={() => cancel.mutate(selected.id)}
            >
              {cancel.isPending ? "Cancelling…" : "Confirm cancellation"}
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}
