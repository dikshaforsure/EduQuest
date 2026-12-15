import { noteFailedRequest } from "./sentry";

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string, public requestId?: string) {
    // A server error shows its request id, so a teacher can quote it and we can find the request.
    super(requestId ? `${message} (ref ${requestId.slice(0, 8)})` : message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  const res = await fetch(`/api${url}`, {
    method,
    credentials: "same-origin",
    headers: body && !isForm ? { "Content-Type": "application/json" } : undefined,
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
  const data = res.headers.get("content-type")?.includes("json") ? await res.json() : null;
  if (!res.ok) {
    const requestId = res.status >= 500 ? (res.headers.get("x-request-id") ?? undefined) : undefined;
    if (requestId) noteFailedRequest(requestId);
    throw new ApiError(res.status, data?.error?.message ?? `Request failed (${res.status})`, data?.error?.code, requestId);
  }
  return data as T;
}

export const api = {
  get: <T>(url: string) => request<T>("GET", url),
  post: <T>(url: string, body?: unknown) => request<T>("POST", url, body ?? {}),
  patch: <T>(url: string, body: unknown) => request<T>("PATCH", url, body),
  del: <T>(url: string) => request<T>("DELETE", url),
};

export const qs = (params: Record<string, string | number | undefined>) => {
  const p = Object.entries(params).filter(([, v]) => v !== undefined && v !== "");
  return p.length ? `?${new URLSearchParams(p.map(([k, v]) => [k, String(v)]))}` : "";
};
