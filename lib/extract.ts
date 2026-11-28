import { extractText as extractPdfText, getDocumentProxy } from 'unpdf';
// Which files count as PDF or text lives in lib/file-types.ts, shared with
// the upload route, so every file the route accepts can be extracted here.
import { isPdfFile, isTextFile } from '@/lib/file-types';

/*
 * ── Text Extraction Core ──────────────────────────────────────────
 * Main utility for extracting text from uploaded files/buffers.
 * Handles PDFs specifically via unpdf, falls back to utf-8 string 
 * conversion for known text/code types, or returns an error.
 */
export async function extractText(
  buffer: Buffer,
  filename: string,
  mediaType: string,
): Promise<{ text: string | null; error: string | null }> {
  // Handle PDF files
  if (isPdfFile(filename, mediaType)) {
    try {
      const doc = await getDocumentProxy(new Uint8Array(buffer));
      const { text } = await extractPdfText(doc, { mergePages: true });
      const result = Array.isArray(text) ? text.join('\n') : text;
      return { text: result, error: null };
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message.toLowerCase() : String(err);

      if (
        message.includes('password') ||
        message.includes('encrypted')
      ) {
        return {
          text: null,
          error: 'This PDF is password-protected',
        };
      }

      return {
        text: null,
        error: 'Could not read this PDF — the file may be damaged',
      };
    }
  }

  // Handle text-based files (plain text, code, JSON, XML, etc.)
  if (isTextFile(filename, mediaType)) {
    return { text: buffer.toString('utf-8'), error: null };
  }

  // Unsupported type
  return {
    text: null,
    error: `Unsupported file type: ${mediaType}`,
  };
}
