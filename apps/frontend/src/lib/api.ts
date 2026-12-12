interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  token?: string;
  body?: object;
  signal?: AbortSignal;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function request<T>(
  path: string,
  { method = "GET", token, body, signal }: RequestOptions = {},
): Promise<T> {
  const headers = new Headers({ Accept: "application/json" });
  if (body) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", "Bearer " + token);
  const origin = import.meta.env.VITE_API_ORIGIN ?? "";
  const response = await fetch(origin + "/api" + path, {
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
    );
  }
  return response.status === 204
    ? (undefined as T)
    : ((await response.json()) as T);
}

export function errorText(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : "Could not connect. Check your connection and try again.";
}
