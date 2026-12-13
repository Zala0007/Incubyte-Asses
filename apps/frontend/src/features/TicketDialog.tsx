import { useMutation, useQuery } from "@tanstack/react-query";
import { Download, Ticket } from "lucide-react";
import { EventCover } from "../components/EventCover";
import { ErrorNotice, Loading, Modal } from "../components/ui";
import { errorText } from "../lib/api";
import { saveDownload } from "../lib/download";
import { money, timeLabel } from "../lib/format";
import { useSession } from "../lib/session";
import type { TicketEvent } from "../types";

interface DigitalTicket {
  bookingReference: string;
  customerName: string;
  event: Pick<TicketEvent, "name" | "venue" | "startsAt">;
  tickets: number;
  totalMinor: string;
  status: "CONFIRMED";
  admission?: { checkedInAt: string } | null;
  qrCode: string;
}

export function TicketDialog({
  bookingId,
  event,
  close,
}: {
  bookingId: string;
  event?: TicketEvent;
  close: () => void;
}) {
  const { call, session } = useSession();
  const path = "/bookings/" + bookingId + "/ticket";
  const ticket = useQuery({
    queryKey: ["booking-ticket", session?.user.id, bookingId],
    queryFn: ({ signal }) => call<DigitalTicket>(path, { signal }),
    staleTime: 0,
    gcTime: 0,
  });
  const download = useMutation({
    mutationFn: (reference: string) =>
      call<Blob>(path + ".pdf", { responseType: "pdf" }).then((file) =>
        saveDownload(file, "frontrow-ticket-" + reference + ".pdf"),
      ),
  });
  const data = ticket.isSuccess ? ticket.data : null;

  return (
    <Modal title="Digital ticket" close={close} busy={download.isPending}>
      {ticket.isPending && <Loading>Loading your ticket…</Loading>}
      {ticket.isError && <ErrorNotice>{errorText(ticket.error)}</ErrorNotice>}
      {data && (
        <>
          <div className="digital-ticket">
            <header className="digital-ticket-header">
              <div>
                <span className="digital-ticket-brand">
                  <Ticket size={15} aria-hidden /> frontrow.
                </span>
                <h3>{data.event.name}</h3>
                <span className="status confirmed">
                  {data.admission ? "Admission recorded" : "Ready for entry"}
                </span>
              </div>
              {event && <EventCover event={event} />}
            </header>
            <dl className="digital-ticket-fields">
              <div>
                <dt>Venue</dt>
                <dd>{data.event.venue}</dd>
              </div>
              <div>
                <dt>Date and time</dt>
                <dd>{timeLabel(data.event.startsAt)}</dd>
              </div>
              <div>
                <dt>Customer</dt>
                <dd>{data.customerName}</dd>
              </div>
              <div>
                <dt>Tickets</dt>
                <dd>{data.tickets}</dd>
              </div>
              <div>
                <dt>Booking total</dt>
                <dd>{money(data.totalMinor)}</dd>
              </div>
            </dl>
            <div className="digital-ticket-reference">
              <img
                src={data.qrCode}
                width={104}
                height={104}
                alt="Booking reference QR code"
              />
              <div>
                <p>
                  <strong>Booking reference</strong>
                </p>
                <p className="digital-ticket-code">{data.bookingReference}</p>
                <p>
                  {data.admission
                    ? "Checked in " +
                      timeLabel(data.admission.checkedInAt) +
                      "."
                    : "Present this QR code at the gate. Each booking admits its group once."}
                </p>
              </div>
            </div>
          </div>
          {download.isError && (
            <ErrorNotice>{errorText(download.error)}</ErrorNotice>
          )}
          <div className="modal-actions">
            <button
              className="button primary"
              disabled={download.isPending}
              onClick={() => download.mutate(data.bookingReference)}
            >
              <Download size={17} aria-hidden />
              {download.isPending ? "Downloading…" : "Download PDF"}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
