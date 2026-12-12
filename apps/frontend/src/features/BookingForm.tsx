import type { TicketEvent } from "../types";

export interface BookingFormProps {
  event: TicketEvent;
  pending?: boolean;
  onBook: (tickets: number) => void;
}

export function BookingForm(_props: BookingFormProps) {
  return null;
}
