interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  token?: string;
  body?: object;
  signal?: AbortSignal;
  responseType?: "pdf" | "calendar";
}

const fileTypes = {
  pdf: "application/pdf",
  calendar: "text/calendar",
} as const;
const apiOrigin = import.meta.env.VITE_API_ORIGIN ?? "";

export function eventCoverUrl(key: string) {
  return apiOrigin + "/api/event-covers/" + encodeURIComponent(key);
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export async function request<T>(
  path: string,
  { method = "GET", token, body, signal, responseType }: RequestOptions = {},
): Promise<T> {
  const headers = new Headers({
    Accept: responseType ? fileTypes[responseType] : "application/json",
  });
  if (body) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", "Bearer " + token);
  const response = await fetch(apiOrigin + "/api" + path, {
    method,
    headers,
    signal,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    throw new ApiError(
      response.status,
      detail?.error?.message ?? "The service is unavailable. Try again.",
      detail,
    );
  }
  if (responseType) return (await response.blob()) as T;
  return response.status === 204
    ? (undefined as T)
    : ((await response.json()) as T);
}

export function errorText(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : "Could not connect. Check your connection and try again.";
}
