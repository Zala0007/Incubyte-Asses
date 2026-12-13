import { useId } from "react";
import { timeLabel } from "../lib/format";

export interface Attendance {
  reserved: number;
  admitted: number;
  remaining: number;
  rate: number;
}

export interface AdmissionEntry {
  bookingReference: string;
  eventName: string;
  checkedInAt: string;
  attendees: number;
  administrator: { name: string };
}

export interface AttendanceReport {
  summary: Attendance;
  events: (Attendance & { eventId: string; eventName: string })[];
  recent: AdmissionEntry[];
}

const count = new Intl.NumberFormat("en-IN");

export function AttendanceOverview({ attendance }: { attendance: Attendance }) {
  return (
    <div className="gate-attendance">
      <dl className="gate-metrics">
        {(
          [
            ["Reserved tickets", attendance.reserved],
            ["Checked in", attendance.admitted],
            ["Remaining", attendance.remaining],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{count.format(value)}</dd>
          </div>
        ))}
      </dl>
      <div className="gate-progress-label">
        <span>Attendance</span>
        <strong>{attendance.rate}%</strong>
      </div>
      <progress
        aria-label="Attendance progress"
        max={100}
        value={attendance.rate}
      />
    </div>
  );
}

export function RecentAdmissions({
  entries,
  showEvent = false,
}: {
  entries: AdmissionEntry[];
  showEvent?: boolean;
}) {
  const heading = useId();
  return (
    <section className="gate-panel gate-recent" aria-labelledby={heading}>
      <h2 id={heading}>Recent check-ins</h2>
      {entries.length === 0 ? (
        <p className="gate-secondary">
          Admissions will appear here after confirmation.
        </p>
      ) : (
        <ul>
          {entries.map((entry) => (
            <li key={entry.bookingReference}>
              <div>
                {showEvent && <strong>{entry.eventName}</strong>}
                <span className="gate-reference">{entry.bookingReference}</span>
              </div>
              <span>
                {entry.attendees}{" "}
                {entry.attendees === 1 ? "attendee" : "attendees"}
              </span>
              <div className="gate-recent-time">
                <time dateTime={entry.checkedInAt}>
                  {timeLabel(entry.checkedInAt)}
                </time>
                <span>{entry.administrator.name}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
