import { createRequire } from "node:module";
import { buffer } from "node:stream/consumers";
import PDFDocument from "pdfkit";

export interface TicketDetails {
  bookingReference: string;
  customerName: string;
  event: { name: string; venue: string; startsAt: Date };
  tickets: number;
  totalMinor: string;
  status: "CONFIRMED";
}

const require = createRequire(import.meta.url);
const fonts = {
  Latin:
    require.resolve("@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff"),
  Devanagari:
    require.resolve("@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-400-normal.woff"),
  Gujarati:
    require.resolve("@fontsource/noto-sans-gujarati/files/noto-sans-gujarati-gujarati-400-normal.woff"),
};
const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});
const numberFormatter = new Intl.NumberFormat("en-IN");
const ink = "#182638";
const muted = "#526271";
const green = "#08634c";

// Embed fonts for names and venues that mix Latin with the regional scripts.
function writeValue(
  doc: PDFKit.PDFDocument,
  value: string,
  x: number,
  y: number,
  width: number,
  size: number,
) {
  const parts =
    value
      .replace(/\s+/gu, " ")
      .match(
        /\p{Script_Extensions=Devanagari}+|\p{Script_Extensions=Gujarati}+|[^\p{Script_Extensions=Devanagari}\p{Script_Extensions=Gujarati}]+/gu,
      ) ?? [];
  doc.fontSize(size).fillColor(ink);
  parts.forEach((part, index) => {
    const font = /\p{Script_Extensions=Devanagari}/u.test(part)
      ? "Devanagari"
      : /\p{Script_Extensions=Gujarati}/u.test(part)
        ? "Gujarati"
        : "Latin";
    doc
      .font(font)
      .text(part, index === 0 ? x : undefined, index === 0 ? y : undefined, {
        width,
        continued: index < parts.length - 1,
      });
  });
}

function writeField(
  doc: PDFKit.PDFDocument,
  label: string,
  value: string,
  x: number,
  y: number,
  width: number,
) {
  doc.font("Helvetica-Bold").fontSize(9).fillColor(muted).text(label, x, y);
  writeValue(doc, value, x, y + 15, width, 14);
  return doc.y + 18;
}

export async function renderTicketPdf(
  ticket: TicketDetails,
  qr: Buffer,
): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    margin: 38,
    info: { Title: "Frontrow digital ticket" },
  });
  for (const [name, source] of Object.entries(fonts))
    doc.registerFont(name, source);
  const total = BigInt(ticket.totalMinor);
  const price =
    "INR " +
    numberFormatter.format(total / 100n) +
    "." +
    (total % 100n).toString().padStart(2, "0");

  doc
    .roundedRect(38, 38, 519, 94, 14)
    .lineWidth(1)
    .fillAndStroke("#faf3ed", "#dfd0c4");
  doc.roundedRect(60, 107, 43, 3, 1.5).fill("#a13024");
  doc
    .font("Helvetica-Bold")
    .fontSize(28)
    .fillColor(ink)
    .text("Frontrow", 60, 57);
  doc
    .font("Helvetica")
    .fontSize(11)
    .fillColor(muted)
    .text("DIGITAL EVENT TICKET", 62, 91);
  doc.roundedRect(439, 64, 96, 24, 12).fill("#d9f3e9");
  doc
    .font("Helvetica-Bold")
    .fontSize(9)
    .fillColor(green)
    .text(ticket.status, 439, 72, { width: 96, align: "center" });

  writeValue(doc, ticket.event.name, 60, 154, 468, 25);
  const start = doc.y + 25;
  let y = writeField(
    doc,
    "DATE AND TIME",
    dateFormatter.format(ticket.event.startsAt) + " IST",
    60,
    start,
    295,
  );
  y = writeField(doc, "VENUE", ticket.event.venue, 60, y, 295);
  y = writeField(doc, "CUSTOMER", ticket.customerName, 60, y, 295);

  doc.image(qr, 389, start - 9, { width: 125 });
  doc
    .font("Helvetica")
    .fontSize(8)
    .fillColor(muted)
    .text("Booking reference QR", 389, start + 117, {
      width: 125,
      align: "center",
    });
  y = Math.max(y, start + 143);
  doc
    .moveTo(60, y)
    .lineTo(535, y)
    .dash(3, { space: 3 })
    .strokeColor("#b6c3c9")
    .stroke()
    .undash();
  writeField(doc, "TICKETS", String(ticket.tickets), 60, y + 20, 150);
  writeField(doc, "BOOKING TOTAL", price, 310, y + 20, 225);
  y = writeField(
    doc,
    "BOOKING REFERENCE",
    ticket.bookingReference,
    60,
    y + 70,
    468,
  );
  doc
    .font("Helvetica")
    .fontSize(10)
    .fillColor(muted)
    .text(
      "Present this QR code at the gate. Each booking admits its group once.",
      60,
      y,
      { width: 468 },
    );

  const result = buffer(doc);
  doc.end();
  return result;
}
