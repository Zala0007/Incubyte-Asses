export interface User {
  id: string;
  name: string;
  email: string;
  role: "USER" | "ADMIN";
}

export interface Session {
  token: string;
  user: User;
}

export interface TicketEvent {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  priceMinor: number;
  seatsAvailable: number;
  coverPhotoKey?: string | null;
}

export interface Booking {
  id: string;
  userId: string;
  eventId: string;
  tickets: number;
  unitPriceMinor: number;
  totalMinor: string;
  status: "CONFIRMED" | "CANCELLED";
  bookedAt: string;
  cancelledAt: string | null;
  admission?: { checkedInAt: string } | null;
  event: TicketEvent;
}
