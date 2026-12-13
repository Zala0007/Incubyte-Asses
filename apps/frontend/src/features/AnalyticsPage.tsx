import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import {
  AttendanceOverview,
  RecentAdmissions,
  type AttendanceReport,
} from "../components/Attendance";
import { ErrorNotice, Loading } from "../components/ui";
import { errorText } from "../lib/api";
import { money } from "../lib/format";
import { useSession } from "../lib/session";

type PopularEvent = { eventId: string; eventName: string; bookedSeats: number };
type Occupancy = PopularEvent & {
  availableSeats: number;
  capacity: number;
  occupancyPercent: number;
};
type ActivityDay = { date: string; bookings: number; cancellations: number };
interface BookingAnalytics {
  summary: {
    upcomingEvents: number;
    confirmedBookings: number;
    cancelledBookings: number;
    ticketsBooked: number;
    totalBookingValueMinor: string;
  };
  occupancy: Occupancy[];
  popularEvents: PopularEvent[];
  activity: ActivityDay[];
  attendance?: AttendanceReport;
}

const count = new Intl.NumberFormat("en-IN");
const dayLabel = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

function ActivityChart({ activity }: { activity: ActivityDay[] }) {
  const peak = activity.reduce(
    (top, day) => Math.max(top, day.bookings, day.cancellations),
    1,
  );
  return (
    <section className="analytics-panel" aria-labelledby="activity-title">
      <h2 id="activity-title">Booking activity (UTC)</h2>
      <table className="analytics-activity">
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Activity</th>
            <th scope="col">
              <span className="analytics-key bookings-bar" aria-hidden />{" "}
              Bookings
            </th>
            <th scope="col">
              <span className="analytics-key cancellations-bar" aria-hidden />{" "}
              Cancellations
            </th>
          </tr>
        </thead>
        <tbody>
          {activity.map((day) => (
            <tr key={day.date}>
              <th scope="row">
                <time dateTime={day.date}>
                  {dayLabel.format(new Date(day.date))}
                </time>
              </th>
              <td>
                <div className="analytics-bars" aria-hidden>
                  <span
                    className="bookings-bar"
                    style={{ width: (day.bookings / peak) * 100 + "%" }}
                  />
                  <span
                    className="cancellations-bar"
                    style={{ width: (day.cancellations / peak) * 100 + "%" }}
                  />
                </div>
              </td>
              <td>{count.format(day.bookings)}</td>
              <td>{count.format(day.cancellations)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function EventBreakdown({
  occupancy,
  popularEvents,
}: Pick<BookingAnalytics, "occupancy" | "popularEvents">) {
  return (
    <div className="analytics-breakdown">
      <section className="analytics-panel" aria-labelledby="occupancy-title">
        <h2 id="occupancy-title">Event occupancy</h2>
        {occupancy.length === 0 ? (
          <p>No upcoming events.</p>
        ) : (
          <ul className="analytics-event-list">
            {occupancy.map((event) => (
              <li key={event.eventId}>
                <div className="analytics-event-row">
                  <strong>{event.eventName}</strong>
                  <span>{event.occupancyPercent}%</span>
                </div>
                <progress
                  aria-label={event.eventName + " occupancy"}
                  max={100}
                  value={event.occupancyPercent}
                />
                <p>
                  {count.format(event.bookedSeats)} booked ·{" "}
                  {count.format(event.availableSeats)} available
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="analytics-panel" aria-labelledby="popularity-title">
        <h2 id="popularity-title">Most popular events</h2>
        {popularEvents.length === 0 ? (
          <p>No confirmed bookings yet.</p>
        ) : (
          <ol className="analytics-event-list analytics-ranked">
            {popularEvents.map((event) => (
              <li key={event.eventId}>
                <div className="analytics-event-row">
                  <strong>{event.eventName}</strong>
                  <span>{count.format(event.bookedSeats)} tickets</span>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

export function AnalyticsPage() {
  const { call, session } = useSession();
  const query = useQuery({
    queryKey: ["admin-analytics", session?.user.id],
    queryFn: ({ signal }) =>
      call<BookingAnalytics>("/admin/analytics", { signal }),
    staleTime: 0,
  });
  const data = query.data;
  const metrics = data
    ? [
        ["Upcoming events", count.format(data.summary.upcomingEvents)],
        ["Confirmed bookings", count.format(data.summary.confirmedBookings)],
        ["Cancelled bookings", count.format(data.summary.cancelledBookings)],
        ["Tickets booked", count.format(data.summary.ticketsBooked)],
        ["Booking value", money(data.summary.totalBookingValueMinor)],
      ]
    : [];

  return (
    <main className="page-shell inner-page">
      <header className="page-intro intro-actions">
        <div>
          <h1>Booking analytics</h1>
          <p>Booking activity and ticket availability across your events.</p>
        </div>
        <Link className="button outline" to="/admin">
          <ArrowLeft size={17} aria-hidden /> Manage events
        </Link>
      </header>
      {query.isPending && <Loading>Loading analytics…</Loading>}
      {query.isError && (
        <ErrorNotice>
          {errorText(query.error)}{" "}
          <button type="button" onClick={() => void query.refetch()}>
            Try again
          </button>
        </ErrorNotice>
      )}
      {data && (
        <>
          <dl className="analytics-metrics">
            {metrics.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {data.attendance && (
            <div className="analytics-breakdown gate-analytics">
              <section
                className="gate-panel"
                aria-labelledby="event-attendance"
              >
                <h2 id="event-attendance">Event attendance</h2>
                <AttendanceOverview attendance={data.attendance.summary} />
                {data.attendance.events.length === 0 ? (
                  <p className="gate-secondary">No confirmed reservations.</p>
                ) : (
                  <ul className="analytics-event-list">
                    {data.attendance.events.map((event) => (
                      <li key={event.eventId}>
                        <div className="analytics-event-row">
                          <strong>{event.eventName}</strong>
                          <span>{event.rate}%</span>
                        </div>
                        <progress
                          aria-label={event.eventName + " attendance"}
                          max={100}
                          value={event.rate}
                        />
                        <p>
                          {count.format(event.admitted)} checked in of{" "}
                          {count.format(event.reserved)} reserved
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <RecentAdmissions entries={data.attendance.recent} showEvent />
            </div>
          )}
          <EventBreakdown
            occupancy={data.occupancy}
            popularEvents={data.popularEvents}
          />
          <ActivityChart activity={data.activity} />
        </>
      )}
    </main>
  );
}
