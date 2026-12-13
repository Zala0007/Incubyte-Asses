import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CalendarDays, MapPin, QrCode, Ticket } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { EventCover } from "../components/EventCover";
import { Empty, ErrorNotice, Loading, Modal } from "../components/ui";
import { errorText } from "../lib/api";
import { dateLabel, money, timeLabel } from "../lib/format";
import { useSession } from "../lib/session";
import type { Booking } from "../types";
import { TicketDialog } from "./TicketDialog";

const bookingFilters = [
  "All bookings",
  "Upcoming",
  "Past",
  "Cancelled",
] as const;

export function BookingsPage() {
  const { call, session } = useSession();
  const cache = useQueryClient();
  const key = ["bookings", session?.user.id];
  const [selected, setSelected] = useState<Booking | null>(null);
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [filter, setFilter] =
    useState<(typeof bookingFilters)[number]>("All bookings");
  const data = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => call<Booking[]>("/bookings/me", { signal }),
  });
  const now = Date.now();
  const visible = data.data?.filter((booking) => {
    if (filter === "All bookings") return true;
    if (filter === "Cancelled") return booking.status === "CANCELLED";
    if (booking.status === "CANCELLED") return false;
    const past =
      Boolean(booking.admission) || Date.parse(booking.event.startsAt) <= now;
    return filter === "Past" ? past : !past;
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
      <header className="page-intro intro-actions wallet-intro">
        <div>
          <h1>My bookings</h1>
          <p>Your reservations, QR tickets and printable PDFs.</p>
        </div>
        {Boolean(data.data?.length) && (
          <Link className="button outline" to="/">
            Discover events <ArrowRight size={16} aria-hidden />
          </Link>
        )}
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
      {Boolean(data.data?.length) && (
        <div className="wallet-toolbar">
          <div className="categories" role="group" aria-label="Filter bookings">
            {bookingFilters.map((label) => (
              <button
                key={label}
                type="button"
                className="category-chip"
                aria-pressed={filter === label}
                onClick={() => setFilter(label)}
              >
                {label === "Cancelled" ? "Cancelled bookings" : label}
              </button>
            ))}
          </div>
          <span className="results-count" role="status">
            {visible?.length} {visible?.length === 1 ? "booking" : "bookings"}
          </span>
        </div>
      )}
      {Boolean(data.data?.length) && visible?.length === 0 && (
        <Empty title={"No " + filter.toLowerCase() + " bookings"}>
          <button
            type="button"
            className="button outline"
            onClick={() => setFilter("All bookings")}
          >
            Show all bookings
          </button>
        </Empty>
      )}
      <div className="booking-list">
        {visible?.map((booking) => {
          const started = Date.parse(booking.event.startsAt) <= now;
          const canCancel =
            booking.status === "CONFIRMED" && !booking.admission && !started;
          return (
            <article className="booking-card" key={booking.id}>
              <EventCover event={booking.event} />
              <div className="booking-info">
                <span
                  className={
                    "status " +
                    (started &&
                    !booking.admission &&
                    booking.status === "CONFIRMED"
                      ? "started"
                      : booking.status.toLowerCase())
                  }
                >
                  {booking.status === "CANCELLED"
                    ? "Cancelled"
                    : booking.admission
                      ? "Admission recorded"
                      : started
                        ? "Past event"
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
                <p className="wallet-reference">
                  <span>Booking reference</span>
                  <code>{booking.id}</code>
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
                      <QrCode size={17} aria-hidden /> View ticket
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
        <TicketDialog
          bookingId={ticketId}
          event={data.data?.find((booking) => booking.id === ticketId)?.event}
          close={() => setTicketId(null)}
        />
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
