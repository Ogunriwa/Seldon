/*
 * ── Supported File Types ─────────────────────────────────────────
 * Single source of truth for which files Seldon accepts and can read.
 * Imported by BOTH server code (upload route, lib/extract.ts) and client
 * code (composer file pickers), so it must not import anything server-only
 * (no `path`, `fs`, or DB).
 */

export const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
export const IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

/** Extensions read as UTF-8 text, whatever MIME type the browser reports
 *  (browsers often send `application/octet-stream` for code files). */
export const TEXT_EXTENSIONS = new Set([
  '.txt', '.md', '.csv', '.json', '.log',
  '.py', '.ts', '.js', '.jsx', '.tsx', '.mjs', '.cjs',
  '.rs', '.go', '.java', '.c', '.cpp', '.h', '.hpp',
  '.rb', '.sh', '.bash', '.zsh', '.fish',
  '.yaml', '.yml', '.toml', '.xml', '.html', '.css', '.scss',
  '.sql', '.graphql', '.gql', '.prisma',
  '.env', '.ini', '.cfg', '.conf',
  '.swift', '.kt', '.kts', '.scala', '.r',
  '.lua', '.pl', '.pm', '.php', '.ex', '.exs',
  '.zig', '.nim', '.v', '.d', '.dart',
  '.dockerfile', '.makefile',
]);

/** Non-`text/*` MIME types that are still plain text. */
const TEXT_MIME_TYPES = new Set([
  'application/json',
  'application/xml',
  'application/xhtml+xml',
  'application/x-yaml',
  'application/x-sh',
  'application/javascript',
  'application/typescript',
  'application/x-httpd-php',
  'application/graphql',
  'application/ld+json',
  'application/sql',
  'application/x-perl',
  'application/x-python',
  'application/x-ruby',
  'application/toml',
]);

/** Lowercase extension including the dot (`'.go'`), or `''` if there is none. */
export function getExtension(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  return dot > -1 ? base.slice(dot).toLowerCase() : '';
}

export function isImageFile(filename: string, mediaType: string): boolean {
  return IMAGE_MIME_TYPES.has(mediaType) || IMAGE_EXTENSIONS.has(getExtension(filename));
}

const IMAGE_EXTENSION_TO_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

/**
 * The image MIME type to store and serve, decided by Seldon rather than the
 * browser: from the file's extension first, then a known image MIME type.
 * Returns null if neither is a supported image, so a file named `x.png` sent
 * as `text/html` is stored as `image/png`, never `text/html`.
 */
export function safeImageMediaType(filename: string, mediaType: string): string | null {
  return IMAGE_EXTENSION_TO_MIME[getExtension(filename)] ?? (IMAGE_MIME_TYPES.has(mediaType) ? mediaType : null);
}

export function isPdfFile(filename: string, mediaType: string): boolean {
  return mediaType === 'application/pdf' || getExtension(filename) === '.pdf';
}

export function isTextFile(filename: string, mediaType: string): boolean {
  return (
    mediaType.startsWith('text/') ||
    TEXT_MIME_TYPES.has(mediaType) ||
    TEXT_EXTENSIONS.has(getExtension(filename))
  );
}

/** A document whose text Seldon can extract (PDF or plain text/code). */
export function isDocumentFile(filename: string, mediaType: string): boolean {
  return isPdfFile(filename, mediaType) || isTextFile(filename, mediaType);
}

/** `accept` attribute values for `<input type="file">`. */
export const DOCUMENT_ACCEPT = ['.pdf', ...TEXT_EXTENSIONS].join(',');
export const IMAGE_ACCEPT = [...IMAGE_EXTENSIONS].join(',');
export const composerAccept = (visionSupported: boolean) =>
  visionSupported ? `${DOCUMENT_ACCEPT},${IMAGE_ACCEPT}` : DOCUMENT_ACCEPT;
