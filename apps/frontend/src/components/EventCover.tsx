import { useState } from "react";
import { eventCoverUrl } from "../lib/api";
import { artwork } from "../lib/format";
import type { TicketEvent } from "../types";

export function EventCover({
  event,
  className,
  loading,
}: {
  event: Pick<TicketEvent, "category" | "coverPhotoKey">;
  className?: string;
  loading?: "lazy" | "eager";
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const key = event.coverPhotoKey;
  const custom = key && failed !== key;
  return (
    <img
      className={className}
      src={custom ? eventCoverUrl(key) : artwork(event.category)}
      alt=""
      loading={loading}
      onError={custom ? () => setFailed(key) : undefined}
    />
  );
}
