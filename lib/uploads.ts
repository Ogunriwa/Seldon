import path from 'path';

/*
 * ── Upload Storage (server-only) ─────────────────────────────────
 * Image attachments live in data/uploads/. Every read or delete of a
 * stored `filePath` goes through resolveUploadPath, so a bad database
 * value can never point the server at a file outside that folder.
 */

export const UPLOADS_DIR = path.resolve(/*turbopackIgnore: true*/ process.cwd(), 'data', 'uploads');

/** Absolute path for a stored `filePath`, or null if it falls outside data/uploads/. */
export function resolveUploadPath(filePath: string): string | null {
  const abs = path.isAbsolute(filePath)
    ? path.resolve(filePath)
    : path.resolve(/*turbopackIgnore: true*/ process.cwd(), filePath);
  return abs.startsWith(UPLOADS_DIR + path.sep) ? abs : null;
}
