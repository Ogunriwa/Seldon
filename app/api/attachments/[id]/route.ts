import { db } from '@/lib/db/client';
import { attachments } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import fs from 'fs';
import { resolveUploadPath } from '@/lib/uploads';
import { safeImageMediaType } from '@/lib/file-types';

const attachmentIdSchema = z.string().trim().min(1).max(128);

/*
 * Only ever serve image types. The type comes from the stored file's safe
 * extension (or a known image MIME type), never from the browser's original
 * claim, and `nosniff` stops the browser from guessing a different type, so an
 * attachment can't be rendered as HTML or script on Seldon's own origin.
 */
function imageHeaders(contentType: string) {
  return {
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'public, max-age=31536000, immutable',
  };
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const rawParams = await params;
  const parsedId = attachmentIdSchema.safeParse(rawParams.id);
  if (!parsedId.success) {
    return new Response('Invalid attachment ID', { status: 400 });
  }
  const id = parsedId.data;

  const att = await db
    .select({
      mediaType: attachments.mediaType,
      data: attachments.data,
      filePath: attachments.filePath,
    })
    .from(attachments)
    .where(eq(attachments.id, id))
    .get();

  if (!att) {
    return new Response('Attachment not found', { status: 404 });
  }

  // 1. Preferred Option A: Stream directly from local disk with strict path containment
  if (att.filePath) {
    const absPath = resolveUploadPath(att.filePath);
    if (!absPath) {
      return new Response('Forbidden: Attachment path outside uploads directory', { status: 403 });
    }

    try {
      const buffer = await fs.promises.readFile(absPath);
      const contentType = safeImageMediaType(absPath, att.mediaType) ?? 'application/octet-stream';
      return new Response(buffer, { headers: imageHeaders(contentType) });
    } catch {
      return new Response('File not found on disk', { status: 404 });
    }
  }

  // 2. Fallback for historical rows stored as base64 in data column
  if (att.data) {
    const buffer = Buffer.from(att.data, 'base64');
    const contentType = safeImageMediaType('', att.mediaType) ?? 'application/octet-stream';
    return new Response(buffer, { headers: imageHeaders(contentType) });
  }

  return new Response('No image data found', { status: 404 });
}
