interface CalendarEvent {
  id: string;
  name: string;
  venue: string;
  startsAt: Date;
}

const utcDateTime = (date: Date) =>
  date.toISOString().replace(/[-:]|\.\d{3}/g, "");

function calendarText(value: string) {
  return value
    .replaceAll("\\", "\\\\")
    .replace(/\r\n|[\r\n]/g, "\\n")
    .replace(/[,;]/g, "\\$&")
    .replace(/\p{Cc}/gu, "");
}

function foldLine(line: string) {
  const parts: string[] = [];
  let current = "";
  let size = 0;
  for (const character of line) {
    const length = Buffer.byteLength(character);
    if (size + length > 75) {
      parts.push(current);
      current = " ";
      size = 1;
    }
    current += character;
    size += length;
  }
  return [...parts, current].join("\r\n");
}

export function renderCalendarEvent(event: CalendarEvent, now: Date) {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Frontrow//Events//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    "UID:" + event.id + "@frontrow",
    "DTSTAMP:" + utcDateTime(now),
    "DTSTART:" + utcDateTime(event.startsAt),
    "SUMMARY:" + calendarText(event.name),
    "LOCATION:" + calendarText(event.venue),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ]
    .map(foldLine)
    .join("\r\n");
}
