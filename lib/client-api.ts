export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(path, {
      ...options,
      credentials: "same-origin",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });

    const text = await response.text();
    let payload:
      | { ok: true; data: T }
      | { ok: false; error: string }
      | null = null;
    try {
      payload = JSON.parse(text) as
        | { ok: true; data: T }
        | { ok: false; error: string };
    } catch {
      throw new Error("The server did not answer. Please try again.");
    }

    if (!response.ok || !payload.ok) {
      throw new Error(
        "error" in payload ? payload.error : "Something went wrong.",
      );
    }
    return payload.data;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("This is taking too long. Please try again.");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
