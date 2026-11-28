/**
 * API Route: /api/upload
 * Methods: POST (multipart/form-data)
 *
 * Called by:
 *   - components/chat.tsx    (POST — upload files attached to a chat message)
 *
 * Handles file uploads for chat conversations. Accepts up to 5 files (10MB each).
 * Processing pipeline per file:
 *   1. Validate size (≤10MB) and MIME type (text, code, PDF, JSON, images)
 *   2. For images: store as base64 in `data` column for vision model forwarding
 *   3. For documents: extract text via lib/extract.ts into `extractedText` column
 *   4. Persist to `attachments` table with messageId=null (linked later by /api/chat)
 *
 * Partial success is allowed — individual file errors don't block other uploads.
 */
import { db } from '@/lib/db/client';
import { attachments, conversations } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { generateId } from 'ai';
import { z } from 'zod';
import { extractText } from '@/lib/extract';
import {
  MAX_FILE_SIZE_BYTES as MAX_FILE_SIZE,
  MAX_FILE_SIZE_LABEL,
  MAX_FILES_PER_UPLOAD as MAX_FILES,
  MAX_REQUEST_BODY_BYTES,
  formatMegabytes,
  getContentLength,
} from '@/lib/upload-limits';

import {
  IMAGE_EXTENSIONS,
  getExtension,
  isDocumentFile,
  isImageFile as isImage,
  safeImageMediaType,
} from '@/lib/file-types';
import { UPLOADS_DIR } from '@/lib/uploads';

import path from 'path';
import fs from 'fs';

// ── File Type Configuration ──────────────────────────────────────────────
// Size/count limits live in lib/upload-limits.ts (shared with next.config.ts).
// Accepted file types live in lib/file-types.ts (shared with lib/extract.ts
// and the composer file pickers), so what we accept is always what we can read.

const uploadFieldsSchema = z.object({
  conversationId: z.string().trim().min(1, 'conversationId is required').max(128),
});

// Images are stored as raw files in data/uploads/ for vision models;
// documents (PDF, text, code) are text-extracted.
function isAllowedFile(mediaType: string, filename: string): boolean {
  return isImage(filename, mediaType) || isDocumentFile(filename, mediaType);
}

const MIME_TO_IMAGE_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

function getSafeImageExtension(mediaType: string, filename: string): string {
  const rawExt = getExtension(filename);
  if (IMAGE_EXTENSIONS.has(rawExt)) return rawExt;
  return MIME_TO_IMAGE_EXT[mediaType] ?? '.png';
}

export async function POST(req: Request) {
  // Reject bodies larger than a full batch (MAX_FILES × MAX_FILE_SIZE) before
  // parsing; such a body can't be a valid upload and would arrive truncated.
  const contentLength = getContentLength(req);
  if (contentLength !== null && contentLength > MAX_REQUEST_BODY_BYTES) {
    return Response.json(
      {
        error: `Upload too large (${formatMegabytes(contentLength)}). Maximum is ${MAX_FILES} files of ${MAX_FILE_SIZE_LABEL} each.`,
      },
      { status: 413 },
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return Response.json(
      { error: 'Invalid or incomplete form data' },
      { status: 400 },
    );
  }
  const rawConversationId = formData.get('conversationId');
  const parsedFields = uploadFieldsSchema.safeParse({
    conversationId: typeof rawConversationId === 'string' ? rawConversationId : '',
  });

  if (!parsedFields.success) {
    return Response.json(
      { error: 'conversationId is required' },
      { status: 400 },
    );
  }
  const { conversationId } = parsedFields.data;

  // Verify conversation exists
  const convo = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(eq(conversations.id, conversationId))
    .get();

  if (!convo) {
    return Response.json(
      { error: 'Conversation not found' },
      { status: 404 },
    );
  }

  // Collect files from formData
  const files: File[] = [];
  for (const [key, value] of formData.entries()) {
    if (key === 'files' && value instanceof File) {
      files.push(value);
    }
  }

  if (files.length === 0) {
    return Response.json({ error: 'No files provided' }, { status: 400 });
  }

  if (files.length > MAX_FILES) {
    return Response.json(
      { error: `Maximum ${MAX_FILES} files per upload` },
      { status: 400 },
    );
  }

  // Process each file independently — partial success is OK
  const results: Array<{
    id: string;
    filename: string;
    mediaType: string;
    sizeBytes: number;
    extractedText: string | null;
    data: string | null;
    filePath: string | null;
    error: string | null;
  }> = [];

  const uploadsDir = UPLOADS_DIR;
  await fs.promises.mkdir(uploadsDir, { recursive: true });

  for (const file of files) {
    const id = generateId();
    const filename = file.name || 'unnamed';
    const mediaType = file.type || 'application/octet-stream';
    const sizeBytes = file.size;

    // Size check
    if (sizeBytes > MAX_FILE_SIZE) {
      results.push({
        id,
        filename,
        mediaType,
        sizeBytes,
        extractedText: null,
        data: null,
        filePath: null,
        error: `File too large (${formatMegabytes(sizeBytes)}). Maximum is ${MAX_FILE_SIZE_LABEL}.`,
      });
      continue;
    }

    // Type check
    if (!isAllowedFile(mediaType, filename)) {
      results.push({
        id,
        filename,
        mediaType,
        sizeBytes,
        extractedText: null,
        data: null,
        filePath: null,
        error: `Unsupported file type: ${mediaType}. Upload text, code, PDF, image, CSV, or JSON files.`,
      });
      continue;
    }

    try {
      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      if (isImage(filename, mediaType)) {
        // Option A: Write file to data/uploads/${id}${ext} with sanitized extension
        const ext = getSafeImageExtension(mediaType, filename);
        const diskPath = path.resolve(uploadsDir, `${id}${ext}`);
        if (!diskPath.startsWith(path.resolve(uploadsDir) + path.sep)) {
          throw new Error('Invalid upload destination path');
        }
        const relPath = path.join('data', 'uploads', `${id}${ext}`);
        await fs.promises.writeFile(diskPath, buffer);

        results.push({
          id,
          filename,
          // Store the type implied by the safe extension, not the browser's
          // claim, so the file is always served back as an image.
          mediaType: safeImageMediaType(filename, mediaType) ?? 'image/png',
          sizeBytes,
          extractedText: null,
          data: null,
          filePath: relPath,
          error: null,
        });
      } else {
        const { text, error } = await extractText(buffer, filename, mediaType);
        results.push({
          id,
          filename,
          mediaType,
          sizeBytes,
          extractedText: text,
          data: null,
          filePath: null,
          error,
        });
      }
    } catch (e) {
      results.push({
        id,
        filename,
        mediaType,
        sizeBytes,
        extractedText: null,
        data: null,
        filePath: null,
        error: 'An unexpected error occurred while processing this file.',
      });
    }
  }

  // Persist all results (including failures — we want to show errors in UI).
  // messageId is null until the message is sent and linked in /api/chat.
  for (const r of results) {
    await db.insert(attachments).values({
      id: r.id,
      messageId: null,
      conversationId,
      filename: r.filename,
      mediaType: r.mediaType,
      sizeBytes: r.sizeBytes,
      extractedText: r.extractedText,
      data: r.data,
      filePath: r.filePath,
      error: r.error,
      createdAt: new Date(),
    });
  }

  // Send back metadata only; the extracted text stays server-side for chat context.
  return Response.json({
    attachments: results.map(({ id, filename, mediaType, sizeBytes, error }) => ({
      id,
      filename,
      mediaType,
      sizeBytes,
      error,
    })),
  });
}
