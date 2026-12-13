import { useQuery } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowRight,
  CalendarDays,
  MapPin,
  Search,
  SlidersHorizontal,
  Ticket,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { EventCover } from "../components/EventCover";
import { Empty, ErrorNotice, Loading } from "../components/ui";
import { errorText } from "../lib/api";
import { money, parseRupees, timeLabel } from "../lib/format";
import { useSession } from "../lib/session";
import type { Booking, TicketEvent } from "../types";
import { BookingConfirmation, BookingDialog } from "./BookingDialog";

function EventCard({
  event,
  book,
}: {
  event: TicketEvent;
  book: (event: TicketEvent) => void;
}) {
  const started = Date.parse(event.startsAt) <= Date.now();
  const unavailable = started || event.seatsAvailable === 0;
  return (
    <article className="event-card">
      <div className="event-art">
        <EventCover event={event} loading="lazy" />
        <span className="category-label">{event.category}</span>
      </div>
      <div className="event-body">
        <p className="event-date">
          <CalendarDays size={15} aria-hidden /> {timeLabel(event.startsAt)}
        </p>
        <h3>
          <Link to={"/events/" + event.id}>{event.name}</Link>
        </h3>
        <p className="event-venue">
          <MapPin size={15} aria-hidden /> {event.venue}
        </p>
        <div className="event-bottom">
          <div className="price">
            <strong>
              {event.priceMinor ? money(event.priceMinor) : "Free"}
            </strong>
            <span>
              {started
                ? "Event started"
                : event.seatsAvailable === 0
                  ? "Sold out"
                  : event.seatsAvailable + " seats available"}
            </span>
          </div>
          <button
            className="button outline"
            disabled={unavailable}
            onClick={() => book(event)}
            aria-label={"Book tickets for " + event.name}
          >
            {unavailable ? (started ? "Started" : "Sold out") : "Book tickets"}{" "}
            {!unavailable && <ArrowRight size={15} aria-hidden />}
          </button>
        </div>
      </div>
    </article>
  );
}

export function Catalogue() {
  const { call, session } = useSession();
  const [query, setQuery] = useState<Record<string, string>>({});
  const [category, setCategory] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const [filterError, setFilterError] = useState("");
  const [selected, setSelected] = useState<TicketEvent | null>(null);
  const [confirmation, setConfirmation] = useState<Booking | null>(null);
  const base = ["events", session?.user.id];
  const events = useQuery({
    queryKey: base,
    queryFn: ({ signal }) => call<TicketEvent[]>("/events", { signal }),
  });

  const filters = new URLSearchParams(
    category ? { ...query, category } : query,
  ).toString();
  const search = useQuery({
    queryKey: [...base, "search", filters],
    queryFn: ({ signal }) =>
      call<TicketEvent[]>("/events/search?" + filters, { signal }),
    enabled: Boolean(filters),
  });
  const results = filters ? search : events;
  const featured = events.data?.find(
    (event) =>
      event.seatsAvailable > 0 && event.category.toLowerCase() === "concert",
  );
  const categories = [
    ...new Set(events.data?.map(({ category }) => category)),
  ].sort();
  const activeEvent =
    selected &&
    (events.data?.find((event) => event.id === selected.id) ?? selected);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const filters: Record<string, string> = {};
    setFilterError("");
    try {
      for (const field of ["name", "venue"] as const) {
        const term = String(values.get(field) ?? "").trim();
        if (term) filters[field] = term;
      }
      for (const field of ["minPrice", "maxPrice"] as const) {
        const value = String(values.get(field) ?? "");
        if (value) filters[field] = String(parseRupees(value));
      }
      for (const field of ["from", "to"] as const) {
        const value = String(values.get(field) ?? "");
        if (value)
          filters[field] = new Date(
            value + (field === "from" ? "T00:00:00" : "T23:59:59.999"),
          ).toISOString();
      }
      setQuery(filters);
    } catch (error) {
      setFilterError(
        error instanceof Error ? error.message : "Check your filters.",
      );
    }
  }

  function openBooking(event: TicketEvent) {
    setSelected(event);
    setConfirmation(null);
  }

  return (
    <main className="page-shell">
      <section className="hero">
        <div className="hero-content">
          <h1>
            Good nights
            <br />
            start here<span>.</span>
          </h1>
          <p>Find your next favourite live event.</p>
          <a className="button light" href="#events">
            Explore events <ArrowDown size={17} aria-hidden />
          </a>
        </div>
        {featured && (
          <button
            className="featured-event"
            onClick={() => openBooking(featured)}
          >
            <span className="featured-icon">
              <Ticket size={19} aria-hidden />
            </span>
            <span>
              <small>Featured event</small>
              <strong>{featured.name}</strong>
            </span>
            <ArrowRight size={17} aria-hidden />
          </button>
        )}
      </section>

      <form
        className="filter-box"
        onSubmit={applyFilters}
        onReset={() => {
          setQuery({});
          setCategory("");
          setFilterError("");
        }}
      >
        <div className="search-row">
          <label className="search-field">
            <Search size={20} aria-hidden />
            <span className="sr-only">Event name</span>
            <input name="name" placeholder="Search events" maxLength={120} />
          </label>
          <label className="search-field venue-field">
            <MapPin size={20} aria-hidden />
            <span className="sr-only">Venue</span>
            <input name="venue" placeholder="Any venue" maxLength={120} />
          </label>
          <button
            className="button outline"
            type="button"
            aria-expanded={advanced}
            aria-controls="advanced-filters"
            onClick={() => setAdvanced(!advanced)}
          >
            <SlidersHorizontal size={17} aria-hidden /> Filters
          </button>
          <button className="button primary">Search</button>
        </div>
        <div
          id="advanced-filters"
          className="advanced-filters"
          hidden={!advanced}
        >
          <label>
            From date
            <input type="date" name="from" />
          </label>
          <label>
            To date
            <input type="date" name="to" />
          </label>
          <label>
            Min price (₹)
            <input
              type="number"
              name="minPrice"
              min="0"
              step="0.01"
              placeholder="0"
            />
          </label>
          <label>
            Max price (₹)
            <input
              type="number"
              name="maxPrice"
              min="0"
              step="0.01"
              placeholder="Any"
            />
          </label>
          <button className="button text-button" type="reset">
            Clear filters
          </button>
        </div>
        {filterError && <ErrorNotice>{filterError}</ErrorNotice>}
      </form>

      <section id="events" className="catalogue" aria-labelledby="events-title">
        <div className="section-heading">
          <h2 id="events-title">Upcoming events</h2>
          {results.data && (
            <span role="status" className="results-count">
              {results.data.length}{" "}
              {results.data.length === 1 ? "event" : "events"}
            </span>
          )}
        </div>
        {categories.length > 0 && (
          <div className="categories" aria-label="Event categories">
            {["", ...categories].map((item) => (
              <button
                key={item}
                type="button"
                className="category-chip"
                aria-pressed={category === item}
                onClick={() => setCategory(item)}
              >
                {item || "All events"}
              </button>
            ))}
          </div>
        )}
        {confirmation && <BookingConfirmation booking={confirmation} />}
        {results.isPending && <Loading>Loading events…</Loading>}
        {results.isError && (
          <ErrorNotice>
            {errorText(results.error)}{" "}
            <button type="button" onClick={() => void results.refetch()}>
              Try again
            </button>
          </ErrorNotice>
        )}
        {results.data?.length === 0 && (
          <Empty
            title={
              filters ? "No events match your filters" : "No upcoming events"
            }
          >
            {filters
              ? "Try another name, venue or date range."
              : "Check back for new events soon."}
          </Empty>
        )}
        {results.data && results.data.length > 0 && (
          <div className="event-grid">
            {results.data.map((event) => (
              <EventCard key={event.id} event={event} book={openBooking} />
            ))}
          </div>
        )}
      </section>

      {activeEvent && (
        <BookingDialog
          key={activeEvent.id}
          event={activeEvent}
          close={() => setSelected(null)}
          onBooked={(result) => {
            setSelected(null);
            setConfirmation(result);
          }}
        />
      )}
    </main>
  );
}
