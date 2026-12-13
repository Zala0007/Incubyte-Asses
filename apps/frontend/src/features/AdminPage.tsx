import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Pencil, Plus, Trash2, UsersRound } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { AdminNavigation } from "../components/AdminNavigation";
import { EventCover } from "../components/EventCover";
import { Empty, ErrorNotice, Loading, Modal } from "../components/ui";
import { errorText } from "../lib/api";
import { encodeCoverPhoto } from "../lib/cover-photo";
import { money, parseRupees, timeLabel, toLocalDateTime } from "../lib/format";
import { useSession } from "../lib/session";
import type { TicketEvent } from "../types";

type Action =
  | { mode: "create" }
  | { mode: "edit" | "delete" | "seats"; event: TicketEvent };
const titles = {
  create: "Add an event",
  edit: "Edit event",
  delete: "Delete event?",
  seats: "Add seats",
};

function CoverField({ event }: { event?: TicketEvent }) {
  const [preview, setPreview] = useState<string>();
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  return (
    <div className="admin-cover-field">
      {preview ? (
        <img
          className="admin-cover-preview"
          src={preview}
          alt="Selected cover photo preview"
        />
      ) : (
        event?.coverPhotoKey && (
          <EventCover event={event} className="admin-cover-preview" />
        )
      )}
      <label>
        <span>
          <ImagePlus size={16} aria-hidden /> Cover photo (optional)
        </span>
        <input
          name="coverPhoto"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-describedby="admin-cover-formats"
          onChange={(change) => {
            const photo = change.currentTarget.files?.[0];
            setPreview(
              photo?.type.startsWith("image/")
                ? URL.createObjectURL(photo)
                : undefined,
            );
          }}
        />
      </label>
      <small id="admin-cover-formats">JPEG, PNG or WebP, up to 10 MB.</small>
      {event?.coverPhotoKey && !preview && (
        <label className="remove-cover">
          <input name="removeCover" type="checkbox" /> Remove current photo
        </label>
      )}
    </div>
  );
}

export function AdminPage() {
  const { call, session } = useSession();
  const cache = useQueryClient();
  const key = ["admin-events", session?.user.id];
  const [action, setAction] = useState<Action | null>(null);
  const [inputError, setInputError] = useState("");
  const [notice, setNotice] = useState("");
  const events = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => call<TicketEvent[]>("/admin/events", { signal }),
  });

  const save = useMutation({
    mutationFn: async ({
      action,
      body,
      cover,
    }: {
      action: Action;
      body?: object;
      cover?: File | null;
    }) => {
      if (cover !== undefined) {
        body = {
          ...body,
          coverPhoto: cover && (await encodeCoverPhoto(cover)),
        };
      }
      if (action.mode === "create")
        return call("/events", { method: "POST", body });
      const path = "/events/" + action.event.id;
      if (action.mode === "delete") return call(path, { method: "DELETE" });
      if (action.mode === "seats")
        return call(path + "/add-seats", { method: "POST", body });
      return call(path, { method: "PUT", body });
    },
    onSuccess: (_result, { action }) => {
      setAction(null);
      setNotice(
        {
          create: "Event added.",
          edit: "Event updated.",
          delete: "Event deleted.",
          seats: "Seats added.",
        }[action.mode],
      );
      void cache.invalidateQueries({ queryKey: key });
      void cache.invalidateQueries({
        queryKey: ["events", session?.user.id],
      });
      void cache.invalidateQueries({
        queryKey: ["bookings", session?.user.id],
      });
    },
  });

  function open(next: Action) {
    save.reset();
    setInputError("");
    setNotice("");
    setAction(next);
  }

  function submit(submission: FormEvent<HTMLFormElement>) {
    submission.preventDefault();
    if (!action || save.isPending) return;
    setInputError("");
    const form = new FormData(submission.currentTarget);
    const field = (key: string) => String(form.get(key) ?? "").trim();
    try {
      if (action.mode === "seats") {
        save.mutate({ action, body: { seats: Number(field("seats")) } });
      } else if (action.mode === "create" || action.mode === "edit") {
        const startsAt = field("startsAt");
        const previous = action.mode === "edit" ? action.event : undefined;
        const photo = form.get("coverPhoto");
        save.mutate({
          action,
          cover:
            photo instanceof File && photo.size
              ? photo
              : form.has("removeCover")
                ? null
                : undefined,
          body: {
            name: field("name"),
            code: field("code"),
            venue: field("venue"),
            category: field("category"),
            startsAt:
              previous && startsAt === toLocalDateTime(previous.startsAt)
                ? previous.startsAt
                : new Date(startsAt).toISOString(),
            priceMinor: parseRupees(field("price")),
            ...(action.mode === "create"
              ? { seatsAvailable: Number(field("seatsAvailable")) }
              : {}),
          },
        });
      }
    } catch (error) {
      setInputError(
        error instanceof Error ? error.message : "Review the event details.",
      );
    }
  }

  const current = action && "event" in action ? action.event : undefined;
  const earliestStart =
    action?.mode === "create"
      ? toLocalDateTime(new Date(Date.now() + 60_000).toISOString())
      : undefined;
  return (
    <main className="page-shell inner-page">
      <header className="page-intro intro-actions">
        <div>
          <h1>Manage events</h1>
          <p>Publish events and manage ticket availability.</p>
        </div>
        <div className="management-actions">
          <button
            className="button primary"
            onClick={() => open({ mode: "create" })}
          >
            <Plus size={18} aria-hidden /> Add event
          </button>
        </div>
      </header>
      <AdminNavigation />
      {notice && (
        <div className="confirmation" role="status">
          {notice}
        </div>
      )}
      {events.isPending && <Loading>Loading events…</Loading>}
      {events.isError && (
        <ErrorNotice>
          {errorText(events.error)}{" "}
          <button type="button" onClick={() => void events.refetch()}>
            Try again
          </button>
        </ErrorNotice>
      )}
      {events.data?.length === 0 && (
        <Empty title="No events yet">
          Use Add event to publish the first one.
        </Empty>
      )}
      {events.data && events.data.length > 0 && (
        <div className="admin-table-wrap">
          <table
            className="admin-table"
            role="table"
            aria-label="Published events"
          >
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col">Event</th>
                <th scope="col">Starts</th>
                <th scope="col">Price</th>
                <th scope="col">Seats</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {events.data.map((event) => {
                const started = Date.parse(event.startsAt) <= Date.now();
                return (
                  <tr key={event.id} role="row">
                    <td role="cell" className="admin-event-name">
                      <EventCover event={event} loading="lazy" />
                      <div>
                        <strong>{event.name}</strong>
                        <small>
                          {event.code} · {event.category}
                        </small>
                      </div>
                    </td>
                    <td role="cell" data-label="Starts">
                      <div className="admin-event-start">
                        <time dateTime={event.startsAt}>
                          {timeLabel(event.startsAt)}
                        </time>
                        <span
                          className={
                            started ? "status started" : "status confirmed"
                          }
                        >
                          {started ? "Started" : "Upcoming"}
                        </span>
                      </div>
                    </td>
                    <td role="cell" data-label="Price">
                      {money(event.priceMinor)}
                    </td>
                    <td role="cell" data-label="Available seats">
                      {event.seatsAvailable}
                    </td>
                    <td role="cell" className="admin-event-actions">
                      <div className="table-actions">
                        <button
                          className="icon-button"
                          aria-label={"Edit " + event.name}
                          title="Edit event"
                          onClick={() => open({ mode: "edit", event })}
                        >
                          <Pencil size={17} />
                          <span>Edit</span>
                        </button>
                        <button
                          className="icon-button"
                          aria-label={"Add seats to " + event.name}
                          title="Add seats"
                          onClick={() => open({ mode: "seats", event })}
                        >
                          <UsersRound size={18} />
                          <span>Add seats</span>
                        </button>
                        <button
                          className="icon-button danger-text"
                          aria-label={"Delete " + event.name}
                          title="Delete event"
                          onClick={() => open({ mode: "delete", event })}
                        >
                          <Trash2 size={17} />
                          <span>Delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {action && (
        <Modal
          title={titles[action.mode]}
          busy={save.isPending}
          close={() => setAction(null)}
        >
          {inputError && <ErrorNotice>{inputError}</ErrorNotice>}
          {save.isError && <ErrorNotice>{errorText(save.error)}</ErrorNotice>}
          {action.mode === "delete" ? (
            <>
              <p className="modal-copy">
                <strong>{action.event.name}</strong> will be removed from the
                event catalogue.
              </p>
              <div className="modal-actions">
                <button
                  className="button outline"
                  onClick={() => setAction(null)}
                  disabled={save.isPending}
                >
                  Keep event
                </button>
                <button
                  className="button primary"
                  disabled={save.isPending}
                  onClick={() => save.mutate({ action })}
                >
                  Delete event
                </button>
              </div>
            </>
          ) : (
            <form className="field-stack" onSubmit={submit}>
              {action.mode === "seats" ? (
                <>
                  <p className="modal-copy">
                    <strong>{action.event.name}</strong> ·{" "}
                    {action.event.seatsAvailable} seats currently available
                  </p>
                  <label>
                    Seats to add
                    <input
                      name="seats"
                      type="number"
                      min="1"
                      max="2147483647"
                      step="1"
                      required
                    />
                  </label>
                </>
              ) : (
                <div className="admin-form-grid">
                  <label>
                    Event name
                    <input
                      name="name"
                      required
                      maxLength={120}
                      defaultValue={current?.name}
                    />
                  </label>
                  <label>
                    Event code
                    <input
                      name="code"
                      required
                      pattern="[A-Za-z0-9][A-Za-z0-9\u002D]*"
                      maxLength={40}
                      defaultValue={current?.code}
                    />
                  </label>
                  <label>
                    Venue
                    <input
                      name="venue"
                      required
                      maxLength={120}
                      defaultValue={current?.venue}
                    />
                  </label>
                  <label>
                    Category
                    <input
                      name="category"
                      list="admin-categories"
                      required
                      maxLength={120}
                      defaultValue={current?.category}
                    />
                  </label>
                  <datalist id="admin-categories">
                    {[
                      "Concert",
                      "Conference",
                      "Sports",
                      "Theatre",
                      "Workshop",
                    ].map((category) => (
                      <option key={category} value={category} />
                    ))}
                  </datalist>
                  <label>
                    Local start time
                    <input
                      name="startsAt"
                      type="datetime-local"
                      required
                      min={earliestStart}
                      aria-describedby={
                        earliestStart ? "event-start-help" : undefined
                      }
                      defaultValue={
                        current && toLocalDateTime(current.startsAt)
                      }
                    />
                    {earliestStart && (
                      <small id="event-start-help">
                        Choose a future date and time to publish in Discover.
                      </small>
                    )}
                  </label>
                  <label>
                    Ticket price (₹)
                    <input
                      name="price"
                      type="number"
                      min="0"
                      step=".01"
                      required
                      defaultValue={
                        current
                          ? (current.priceMinor / 100).toFixed(2)
                          : undefined
                      }
                    />
                  </label>
                  {action.mode === "create" && (
                    <label>
                      Available seats
                      <input
                        name="seatsAvailable"
                        type="number"
                        min="0"
                        max="2147483647"
                        step="1"
                        required
                      />
                    </label>
                  )}
                  <CoverField event={current} />
                </div>
              )}
              <button className="button primary full" disabled={save.isPending}>
                {save.isPending
                  ? "Saving…"
                  : action.mode === "seats"
                    ? "Add seats"
                    : "Save event"}
              </button>
            </form>
          )}
        </Modal>
      )}
    </main>
  );
}
