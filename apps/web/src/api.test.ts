import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const noteFailedRequest = vi.fn();
vi.mock("./sentry", () => ({ noteFailedRequest }));
const { api, ApiError, qs } = await import("./api");

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

/** The ApiError a call rejects with (fails the test if it resolves). */
async function failure(p: Promise<unknown>) {
  const e = await p.then(() => null, (x: unknown) => x);
  expect(e).toBeInstanceOf(ApiError);
  return e as InstanceType<typeof ApiError>;
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  noteFailedRequest.mockReset();
});

describe("api client", () => {
  it("sends JSON to /api with same-origin credentials and returns the body", async () => {
    fetchMock.mockResolvedValue(json(200, { ok: true }));
    expect(await api.post("/auth/login", { email: "a@b.c" })).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/auth/login");
    expect(init).toMatchObject({ method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" } });
    expect(JSON.parse(init.body)).toEqual({ email: "a@b.c" });
  });

  it("sends FormData as is, so the browser sets the multipart boundary", async () => {
    fetchMock.mockResolvedValue(json(201, { id: "d1" }));
    const form = new FormData();
    form.set("title", "Notes");
    await api.post("/documents", form);
    const init = fetchMock.mock.calls[0][1];
    expect(init.body).toBe(form);
    expect(init.headers).toBeUndefined();
  });

  it("turns a 4xx into an ApiError with the server's message and code, and no request id", async () => {
    fetchMock.mockResolvedValue(json(404, { error: { code: "NOT_FOUND", message: "Quiz not found" } }, { "x-request-id": "abcdef12-3456" }));
    const err = await failure(api.get("/quizzes/x"));
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 404, code: "NOT_FOUND", message: "Quiz not found", requestId: undefined });
    expect(noteFailedRequest).not.toHaveBeenCalled();
  });

  it("shows a short reference on 5xx errors and notes it for error reports", async () => {
    fetchMock.mockResolvedValue(json(500, { error: { code: "INTERNAL", message: "Something went wrong" } }, { "x-request-id": "8ac8a06b-0ca1-4f21" }));
    const err = await failure(api.get("/stats"));
    expect(err.message).toBe("Something went wrong (ref 8ac8a06b)");
    expect(err.requestId).toBe("8ac8a06b-0ca1-4f21");
    expect(noteFailedRequest).toHaveBeenCalledWith("8ac8a06b-0ca1-4f21");
  });

  it("copes with a non-JSON error page (for example from a proxy)", async () => {
    fetchMock.mockResolvedValue(new Response("<html>Bad gateway</html>", { status: 502, headers: { "content-type": "text/html" } }));
    const err = await failure(api.get("/stats"));
    expect(err).toMatchObject({ status: 502, message: "Request failed (502)" });
  });
});

describe("qs", () => {
  it("builds a query string and drops empty values", () => {
    expect(qs({ subjectId: "s1", status: undefined, q: "", grade: 7 })).toBe("?subjectId=s1&grade=7");
    expect(qs({ a: undefined })).toBe("");
    expect(qs({ search: "a&b=c" })).toBe("?search=a%26b%3Dc");
  });
});
