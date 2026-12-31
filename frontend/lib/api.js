export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/** Small first-party API client. The Next.js rewrite keeps cookies same-origin. */
export async function api(path, body, method) {
  const options = {
    method: method || (body !== undefined ? "POST" : "GET"),
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
  };
  if (body !== undefined) options.body = JSON.stringify(body);

  let response;
  try {
    response = await fetch(`/api/${path}`, options);
  } catch {
    throw new ApiError("The server is unavailable. Check your connection and try again.", 0);
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = Array.isArray(data.detail)
      ? data.detail.map((error) => {
          const location = error.loc?.slice(1).map((part) => (typeof part === "number" ? part + 1 : part)).join(" › ");
          return location ? `${location}: ${error.msg}` : error.msg;
        }).join("\n")
      : data.detail;
    throw new ApiError(detail || "Something went wrong. Please try again.", response.status);
  }
  return data;
}

export function errorMessage(error) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}
