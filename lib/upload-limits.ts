// Upload size limits shared by the API routes, the client-side pickers,
// and next.config.ts (proxy body buffer). Keep them in one place so the
// limits the UI promises are the limits the server can actually honor.

/** Largest single file accepted anywhere (library, project modal, chat). */
export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_FILE_SIZE_LABEL = '10 MB';

/** Most files the chat composer may send in one /api/upload request. */
export const MAX_FILES_PER_UPLOAD = 5;

/** Room for multipart boundaries, part headers, and small text fields. */
const MULTIPART_OVERHEAD_BYTES = 1024 * 1024; // 1 MB

/**
 * Largest request body a single-file upload (library / project modal) can
 * legitimately produce. Anything above this is rejected with 413 before
 * the body is parsed.
 */
export const MAX_SINGLE_FILE_REQUEST_BYTES = MAX_FILE_SIZE_BYTES + MULTIPART_OVERHEAD_BYTES;

/**
 * Largest request body any route can legitimately receive: a full chat
 * upload batch. next.config.ts sizes the proxy's body buffer to this, since
 * Next.js silently truncates bodies beyond that buffer when proxy.ts runs.
 */
export const MAX_REQUEST_BODY_BYTES =
  MAX_FILES_PER_UPLOAD * MAX_FILE_SIZE_BYTES + MULTIPART_OVERHEAD_BYTES;

/** "12.3 MB" style label for error messages. */
export function formatMegabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Reads the Content-Length header. Returns null when it is absent or not a
 * valid number (e.g. chunked bodies), so callers fall back to parsing.
 */
export function getContentLength(req: Request): number | null {
  const raw = req.headers.get('content-length');
  if (raw === null) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
