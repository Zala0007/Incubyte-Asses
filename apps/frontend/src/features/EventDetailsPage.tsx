import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CalendarPlus,
  Link2,
  MapPin,
  Ticket,
} from "lucide-react";
import { useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { EventCover } from "../components/EventCover";
import { ErrorNotice, Loading } from "../components/ui";
import { errorText } from "../lib/api";
import { saveDownload } from "../lib/download";
import { money, timeLabel } from "../lib/format";
import { useSession } from "../lib/session";
import type { Booking, TicketEvent } from "../types";
import { BookingConfirmation, BookingDialog } from "./BookingDialog";

interface EventDetailsData {
  event: TicketEvent;
  bookingState: "AVAILABLE" | "SOLD_OUT" | "STARTED";
  relatedEvents: TicketEvent[];
}

function EventDetails({ eventId }: { eventId: string }) {
  const { session, call } = useSession();
  const path = "/events/" + eventId;
  const [bookingOpen, setBookingOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<Booking | null>(null);
  const [share, setShare] = useState<
    { kind: "copied" } | { kind: "manual"; url: string } | null
  >(null);
  const query = useQuery({
    queryKey: ["events", session?.user.id, "detail", eventId],
    queryFn: ({ signal }) => call<EventDetailsData>(path, { signal }),
  });
  const calendar = useMutation({
    mutationFn: () =>
      call<Blob>(path + "/calendar.ics", { responseType: "calendar" }).then(
        (file) => saveDownload(file, "frontrow-event-" + eventId + ".ics"),
      ),
  });

  async function copyLink() {
    const url = new URL(path, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setShare({ kind: "copied" });
    } catch {
      setShare({ kind: "manual", url });
    }
  }

  const data = query.data;
  const state =
    data && Date.parse(data.event.startsAt) <= Date.now()
      ? "STARTED"
      : data?.bookingState;
  return (
    <main className="page-shell inner-page event-details-page">
      <Link className="button text-button" to="/">
        <ArrowLeft size={17} aria-hidden /> Discover events
      </Link>
      {query.isPending && <Loading>Loading event details…</Loading>}
      {query.isError && (
        <ErrorNotice>
          {errorText(query.error)}{" "}
          <button type="button" onClick={() => void query.refetch()}>
            Try again
          </button>
        </ErrorNotice>
      )}
      {confirmation && <BookingConfirmation booking={confirmation} />}
      {data && (
        <>
          <article className="event-detail">
            <EventCover event={data.event} className="event-detail-art" />
            <div className="event-detail-main">
              <div>
                <p className="event-detail-category">{data.event.category}</p>
                <h1>{data.event.name}</h1>
                <p className="event-date">
                  <CalendarDays size={18} aria-hidden />{" "}
                  <time dateTime={data.event.startsAt}>
                    {timeLabel(data.event.startsAt)}
                  </time>
                </p>
                <p className="event-venue">
                  <MapPin size={18} aria-hidden /> {data.event.venue}
                </p>
                <div className="event-detail-actions">
                  <button
                    className="button outline"
                    onClick={() => void copyLink()}
                  >
                    <Link2 size={17} aria-hidden /> Share event
                  </button>
                  <button
                    className="button outline"
                    onClick={() => calendar.mutate()}
                    disabled={calendar.isPending}
                  >
                    <CalendarPlus size={17} aria-hidden />{" "}
                    {calendar.isPending ? "Downloading…" : "Add to calendar"}
                  </button>
                </div>
                {share?.kind === "copied" && (
                  <p className="event-detail-feedback" role="status">
                    Event link copied.
                  </p>
                )}
                {share?.kind === "manual" && (
                  <label className="event-detail-share">
                    Event link
                    <input
                      readOnly
                      value={share.url}
                      onFocus={(event) => event.currentTarget.select()}
                    />
                  </label>
                )}
                {calendar.isError && (
                  <ErrorNotice>{errorText(calendar.error)}</ErrorNotice>
                )}
              </div>
              <section
                className="event-detail-booking"
                aria-label="Ticket availability"
              >
                <div className="reservation-label">
                  <Ticket size={18} aria-hidden /> General admission
                </div>
                <strong className="reservation-price">
                  {data.event.priceMinor
                    ? money(data.event.priceMinor)
                    : "Free"}
                </strong>
                <span className="reservation-unit">Per ticket</span>
                <p>
                  {state === "STARTED"
                    ? "Event already started"
                    : state === "SOLD_OUT"
                      ? "Sold out"
                      : data.event.seatsAvailable + " seats available"}
                </p>
                <button
                  className="button primary"
                  disabled={state !== "AVAILABLE"}
                  onClick={() => {
                    setConfirmation(null);
                    setBookingOpen(true);
                  }}
                >
                  Book tickets <ArrowRight size={16} aria-hidden />
                </button>
                {state === "AVAILABLE" && (
                  <small>Reserve seats and get your QR ticket and PDF.</small>
                )}
              </section>
            </div>
          </article>
          {data.relatedEvents.length > 0 && (
            <section
              className="related-events"
              aria-labelledby="related-events-title"
            >
              <div className="section-heading">
                <h2 id="related-events-title">Related upcoming events</h2>
              </div>
              <ul>
                {data.relatedEvents.map((event) => (
                  <li key={event.id}>
                    <Link to={"/events/" + event.id} aria-label={event.name}>
                      <EventCover event={event} loading="lazy" />
                      <div>
                        <strong>{event.name}</strong>
                        <span>{timeLabel(event.startsAt)}</span>
                      </div>
                      <ArrowRight size={18} aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {bookingOpen && (
            <BookingDialog
              event={data.event}
              close={() => setBookingOpen(false)}
              onBooked={(booking) => {
                setBookingOpen(false);
                setConfirmation(booking);
              }}
            />
          )}
        </>
      )}
    </main>
  );
}

export function EventDetailsPage() {
  const { eventId } = useParams();
  return eventId ? (
    <EventDetails key={eventId} eventId={eventId} />
  ) : (
    <Navigate to="/" replace />
  );
}
