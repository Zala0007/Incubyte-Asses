import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  CircleAlert,
  ClipboardCheck,
  DoorOpen,
  MapPin,
  ScanLine,
  Search,
  Ticket,
} from "lucide-react";
import { useDeferredValue, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AttendanceOverview,
  RecentAdmissions,
  type AdmissionEntry,
  type Attendance,
} from "../components/Attendance";
import { EventCover } from "../components/EventCover";
import { ErrorNotice } from "../components/ui";
import { ApiError, errorText } from "../lib/api";
import { timeLabel } from "../lib/format";
import { useSession } from "../lib/session";
import type { TicketEvent } from "../types";
import { GateCamera } from "./GateCamera";

type GateEvent = Pick<
  TicketEvent,
  "id" | "name" | "category" | "coverPhotoKey" | "venue" | "startsAt"
> & { state: "STARTED" | "UPCOMING" };
interface Overview {
  event: GateEvent;
  attendance: Attendance;
  recent: AdmissionEntry[];
}
const outcomes = {
  VALID: {
    title: "Valid ticket",
    text: "Confirm once the full group is at the entrance.",
    tone: "good",
  },
  ADMITTED: {
    title: "Admission recorded",
    text: "The group is checked in. You can verify the next ticket.",
    tone: "good",
  },
  ALREADY_CHECKED_IN: {
    title: "Already checked in",
    text: "This booking has already been used for entry.",
    tone: "wait",
  },
  EVENT_NOT_STARTED: {
    title: "Entry opens at the start",
    text: "This reservation is confirmed. Admission opens at the scheduled start time.",
    tone: "wait",
  },
  INVALID_REFERENCE: {
    title: "Ticket not found",
    text: "Scan the ticket again or check the booking reference.",
    tone: "bad",
  },
  CANCELLED: {
    title: "Booking cancelled",
    text: "This booking is no longer eligible for entry.",
    tone: "bad",
  },
  WRONG_EVENT: {
    title: "Ticket for a different event",
    text: "Check the event selected above and the event shown on the ticket.",
    tone: "bad",
  },
  EVENT_UNAVAILABLE: {
    title: "Event unavailable",
    text: "Admission is closed for this event.",
    tone: "bad",
  },
} as const;
type Result = {
  state: keyof typeof outcomes;
  bookingReference?: string;
  event?: Pick<GateEvent, "id" | "name">;
  tickets?: number;
  admission?: { checkedInAt: string } | null;
};

function GateWorkspace({
  event,
  overviewKey,
}: {
  event: GateEvent;
  overviewKey: readonly unknown[];
}) {
  const { call } = useSession();
  const cache = useQueryClient();
  const [reference, setReference] = useState("");
  const [result, setResult] = useState<Result>();
  const referenceInput = useRef<HTMLInputElement>(null);
  const resultPanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (result) resultPanel.current?.focus();
  }, [result]);
  const operation = useMutation({
    mutationFn: async ({
      kind,
      bookingReference,
    }: {
      kind: "verify" | "check-in";
      bookingReference: string;
    }) => {
      try {
        return await call<Result>("/admin/tickets/" + kind, {
          method: "POST",
          body: { bookingReference, eventId: event.id },
        });
      } catch (error) {
        if (
          error instanceof ApiError &&
          error.status === 409 &&
          error.details &&
          typeof error.details === "object" &&
          "state" in error.details
        )
          return error.details as Result;
        throw error;
      }
    },
    onSuccess: (result) => {
      setResult(result);
      if (
        result.state === "ADMITTED" ||
        result.state === "ALREADY_CHECKED_IN"
      ) {
        void cache.invalidateQueries({ queryKey: overviewKey });
        void cache.invalidateQueries({ queryKey: ["admin-analytics"] });
      }
    },
  });
  const busy = operation.isPending;
  const outcome = result && outcomes[result.state];
  const Icon =
    outcome?.tone === "good"
      ? CheckCircle2
      : outcome
        ? CircleAlert
        : ClipboardCheck;

  function verify(value: string) {
    if (!busy && value.trim()) {
      setResult(undefined);
      operation.mutate({ kind: "verify", bookingReference: value.trim() });
    }
  }

  return (
    <div className="gate-workspace">
      <section
        className="gate-panel gate-scanner"
        aria-labelledby="gate-scan-title"
      >
        <h2 id="gate-scan-title">
          <ScanLine size={21} aria-hidden /> Ticket scanner
        </h2>
        <GateCamera
          key={busy ? "busy" : "idle"}
          disabled={busy}
          onRead={(value) => {
            setReference(value);
            verify(value);
          }}
        />
        <form
          className="gate-manual"
          onSubmit={(e) => {
            e.preventDefault();
            verify(reference);
          }}
        >
          <label>
            Booking reference
            <input
              ref={referenceInput}
              value={reference}
              onChange={(e) => {
                setReference(e.target.value);
                setResult(undefined);
                operation.reset();
              }}
              maxLength={120}
              required
              disabled={busy}
              spellCheck={false}
              autoComplete="off"
              placeholder="Paste the reference from the ticket"
            />
          </label>
          <button
            className="button primary"
            disabled={busy || !reference.trim()}
          >
            {busy && operation.variables?.kind === "verify"
              ? "Verifying…"
              : "Verify ticket"}{" "}
            <ArrowRight size={16} aria-hidden />
          </button>
        </form>
      </section>
      <section
        className="gate-panel gate-result"
        aria-labelledby="gate-result-title"
        aria-busy={busy}
      >
        <h2 id="gate-result-title">Verification result</h2>
        <div
          ref={resultPanel}
          tabIndex={-1}
          className={"gate-outcome " + (outcome?.tone ?? "idle")}
          key={result?.state ?? "idle"}
          aria-live="polite"
        >
          <span className="gate-outcome-icon">
            <Icon size={25} aria-hidden />
          </span>
          <h3>{outcome?.title ?? "Ready to verify"}</h3>
          <p>
            {outcome?.text ??
              "Scan a QR code or enter a booking reference to check a ticket."}
          </p>
          {result?.bookingReference && (
            <dl className="gate-ticket-info">
              <div>
                <dt>Event</dt>
                <dd>{result.event?.name}</dd>
              </div>
              <div>
                <dt>Group size</dt>
                <dd>
                  {result.tickets}{" "}
                  {result.tickets === 1 ? "attendee" : "attendees"}
                </dd>
              </div>
              <div>
                <dt>Booking reference</dt>
                <dd className="gate-reference">{result.bookingReference}</dd>
              </div>
              {result.admission && (
                <div>
                  <dt>Check-in time</dt>
                  <dd>
                    <time dateTime={result.admission.checkedInAt}>
                      {timeLabel(result.admission.checkedInAt)}
                    </time>
                  </dd>
                </div>
              )}
            </dl>
          )}
        </div>
        {operation.isError && (
          <ErrorNotice>{errorText(operation.error)}</ErrorNotice>
        )}
        {result?.state === "ADMITTED" && (
          <button
            type="button"
            className="button outline"
            onClick={() => {
              setReference("");
              setResult(undefined);
              operation.reset();
              referenceInput.current?.focus();
            }}
          >
            Verify next ticket <ArrowRight size={16} aria-hidden />
          </button>
        )}
        {result?.state === "VALID" && result.bookingReference && (
          <button
            className="button primary gate-confirm"
            disabled={busy}
            onClick={() =>
              operation.mutate({
                kind: "check-in",
                bookingReference: result.bookingReference!,
              })
            }
          >
            <DoorOpen size={18} aria-hidden />
            {busy
              ? "Recording admission…"
              : `Confirm admission for ${result.tickets} ${result.tickets === 1 ? "attendee" : "attendees"}`}
          </button>
        )}
      </section>
    </div>
  );
}

export function GatePage() {
  const { call, session } = useSession();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<GateEvent | null>(null);
  const term = useDeferredValue(search.trim());
  const key = ["gate", session?.user.id] as const;
  const options = useQuery({
    queryKey: [...key, "event-search", term],
    queryFn: ({ signal }) =>
      call<GateEvent[]>(
        "/admin/gate/events" +
          (term ? "?" + new URLSearchParams({ q: term }) : ""),
        { signal },
      ),
  });
  const overviewKey = [...key, "overview", selected?.id] as const;
  const overview = useQuery({
    queryKey: overviewKey,
    enabled: !!selected,
    queryFn: ({ signal }) =>
      call<Overview>("/admin/gate/events/" + selected?.id, { signal }),
    refetchInterval: 15_000,
  });
  const matches = options.data ?? [];
  const events =
    selected && !matches.some((row) => row.id === selected.id)
      ? [selected, ...matches]
      : matches;
  const event = overview.data?.event ?? selected;
  return (
    <main className="page-shell inner-page gate-page">
      <header className="page-intro intro-actions">
        <div>
          <h1>Gate Management</h1>
          <p>
            Verify tickets, admit groups, and track attendance at the entrance.
          </p>
        </div>
        <Link className="button outline" to="/admin/analytics">
          Booking analytics <ArrowRight size={16} aria-hidden />
        </Link>
      </header>
      <div className="gate-top">
        <section
          className="gate-panel gate-picker"
          aria-labelledby="gate-event-title"
        >
          <h2 id="gate-event-title">Event selection</h2>
          <label>
            Find an event
            <span className="gate-search">
              <Search size={17} aria-hidden />
              <input
                value={search}
                maxLength={120}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by event name"
              />
            </span>
          </label>
          <label>
            Gate event
            <select
              value={selected?.id ?? ""}
              onChange={(e) =>
                setSelected(
                  events.find((row) => row.id === e.target.value) ?? null,
                )
              }
            >
              <option value="">Choose an event</option>
              {events.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name} ·{" "}
                  {row.state === "STARTED" ? "Started" : "Upcoming"}
                </option>
              ))}
            </select>
          </label>
          {options.isPending && (
            <p className="gate-secondary" role="status">
              Loading events…
            </p>
          )}
          {options.isSuccess && matches.length === 0 && (
            <p className="gate-secondary">No events match this search.</p>
          )}
          {options.isError && (
            <ErrorNotice>
              {errorText(options.error)}{" "}
              <button type="button" onClick={() => void options.refetch()}>
                Try again
              </button>
            </ErrorNotice>
          )}
        </section>
        {event ? (
          <section
            className="gate-panel gate-event gate-enter"
            key={event.id}
            aria-label="Selected event"
          >
            <div className="gate-event-info">
              <div>
                <span
                  className={
                    "gate-event-status " +
                    (event.state === "STARTED" ? "started" : "")
                  }
                >
                  <span aria-hidden />
                  {event.state === "STARTED"
                    ? "Event started"
                    : "Upcoming event"}
                </span>
                <h2>{event.name}</h2>
                <p>
                  <CalendarClock size={15} aria-hidden />
                  <time dateTime={event.startsAt}>
                    {timeLabel(event.startsAt)}
                  </time>
                </p>
                <p>
                  <MapPin size={15} aria-hidden />
                  {event.venue}
                </p>
              </div>
              <EventCover event={event} />
            </div>
            {overview.data && (
              <AttendanceOverview attendance={overview.data.attendance} />
            )}
            {overview.isPending && (
              <div className="gate-skeleton" role="status">
                <span className="sr-only">Loading attendance…</span>
              </div>
            )}
            {overview.isError && (
              <ErrorNotice>
                {errorText(overview.error)}{" "}
                <button type="button" onClick={() => void overview.refetch()}>
                  Try again
                </button>
              </ErrorNotice>
            )}
          </section>
        ) : (
          <section className="gate-panel gate-choose">
            <Ticket size={28} aria-hidden />
            <h2>Select an event to open its gate</h2>
            <p>
              Started and upcoming events are available in the event selector.
            </p>
          </section>
        )}
      </div>
      {event && (
        <GateWorkspace key={event.id} event={event} overviewKey={overviewKey} />
      )}
      {overview.data && <RecentAdmissions entries={overview.data.recent} />}
    </main>
  );
}
