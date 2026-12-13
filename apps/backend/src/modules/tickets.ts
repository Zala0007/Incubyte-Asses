import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import QRCode from "qrcode";
import { z } from "zod";
import { ApiError, read } from "../http.js";
import { renderTicketPdf, type TicketDetails } from "./ticket-pdf.js";

async function loadTicket(
  db: PrismaClient,
  id: string,
  userId: string,
): Promise<TicketDetails & { admission: { checkedInAt: Date } | null }> {
  const booking = await db.booking.findFirst({
    where: { id, userId },
    select: {
      id: true,
      tickets: true,
      totalMinor: true,
      status: true,
      admission: { select: { checkedInAt: true } },
      user: { select: { name: true } },
      event: { select: { name: true, venue: true, startsAt: true } },
    },
  });
  if (!booking)
    throw new ApiError(404, "TICKET_NOT_FOUND", "Ticket not found.");
  if (booking.status === "CANCELLED") {
    throw new ApiError(
      409,
      "TICKET_CANCELLED",
      "A cancelled booking no longer has a digital ticket.",
    );
  }
  return {
    bookingReference: booking.id,
    customerName: booking.user.name,
    event: booking.event,
    tickets: booking.tickets,
    totalMinor: booking.totalMinor.toString(),
    status: booking.status,
    admission: booking.admission,
  };
}

const referenceQr = (reference: string) =>
  QRCode.toBuffer(reference, {
    errorCorrectionLevel: "M",
    margin: 4,
    width: 320,
  });

export function ticketRoutes(db: PrismaClient) {
  const router = Router();
  router.get("/bookings/:id/ticket", async (req, res) => {
    const ticket = await loadTicket(
      db,
      read(z.uuid(), req.params.id),
      req.user!.id,
    );
    const qr = await referenceQr(ticket.bookingReference);
    res.json({
      ...ticket,
      qrCode: "data:image/png;base64," + qr.toString("base64"),
    });
  });

  router.get("/bookings/:id/ticket.pdf", async (req, res) => {
    const ticket = await loadTicket(
      db,
      read(z.uuid(), req.params.id),
      req.user!.id,
    );
    const qr = await referenceQr(ticket.bookingReference);
    const pdf = await renderTicketPdf(ticket, qr);
    res
      .attachment("frontrow-ticket-" + ticket.bookingReference + ".pdf")
      .send(pdf);
  });
  return router;
}
