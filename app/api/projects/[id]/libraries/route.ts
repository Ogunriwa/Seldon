/**
 * API Route: /api/projects/[id]/libraries
 * Methods: GET, POST
 * 
 * Called by:
 *   - LibrariesTab (GET to list libraries, POST to upload/add files)
 *   - StartProjectModal (POST to upload attached files after project creation)
 * 
 * This route lists project library items and handles the ingestion of new resources,
 * differentiating between raw file uploads and direct payload submissions (like links).
 */

// ── Imports ─────────────────────────────────────────────────────────────────
import { db } from '@/lib/db/client';
import { libraries } from '@/lib/db/schema';
import { eq, desc } from 'drizzle-orm';
import { generateId } from 'ai';
import { z } from 'zod';
import { extractText } from '@/lib/extract';
import {
  MAX_FILE_SIZE_BYTES,
  MAX_FILE_SIZE_LABEL,
  MAX_SINGLE_FILE_REQUEST_BYTES,
  formatMegabytes,
  getContentLength,
} from '@/lib/upload-limits';

// ── GET: List Library Items ─────────────────────────────────────────────────
/* 
 * Fetches all library files/links/artifacts for the specified project. 
 * Can optionally filter by the 'type' query parameter.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: projectId } = await params;
  const url = new URL(req.url);
  const typeFilter = url.searchParams.get('type');

  const rows = await db
    .select()
    .from(libraries)
    .where(eq(libraries.projectId, projectId))
    .orderBy(desc(libraries.createdAt));

  const filtered = typeFilter
    ? rows.filter((r) => r.type === typeFilter)
    : rows;

  return Response.json({ files: filtered });
}

// ── POST: Add to Library ────────────────────────────────────────────────────
/* 
 * Entry point for adding resources to a project's library.
 * Branches into multipart form handling (for actual file uploads) and 
 * JSON payload handling (for text references, artifacts, or web links).
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: projectId } = await params;
  const contentType = req.headers.get('content-type') || '';

  const now = new Date();

  // ── Handling Multipart Form (File Uploads) ──
  // Check if multipart form upload or JSON (e.g. web link or text reference)
  if (contentType.includes('multipart/form-data')) {
    // Guard 1: reject oversized bodies from Content-Length BEFORE parsing.
    // This route takes one file per request, so a body far beyond one
    // file's limit can't be valid, and parsing it would only waste memory.
    const contentLength = getContentLength(req);
    if (contentLength !== null && contentLength > MAX_SINGLE_FILE_REQUEST_BYTES) {
      return Response.json(
        { error: `File exceeds the ${MAX_FILE_SIZE_LABEL} limit (${formatMegabytes(contentLength)})` },
        { status: 413 },
      );
    }

    // Guard 2: a malformed or truncated multipart body makes formData()
    // throw. Return 400 instead of letting it surface as an HTTP 500.
    let formData: FormData;
    try {
      formData = await req.formData();
    } catch (err) {
      console.error('Library upload: failed to parse form data:', err);
      return Response.json({ error: 'Invalid or incomplete file upload' }, { status: 400 });
    }
    const file = formData.get('file') as File | null;
    const type = (formData.get('type') as 'reference' | 'artifact' | 'weblink') || 'reference';
    const addedBy = (formData.get('addedBy') as string) || 'User';

    if (!file) {
      return Response.json({ error: 'No file provided' }, { status: 400 });
    }

    // Guard 3: exact per-file check (covers requests without Content-Length)
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return Response.json(
        { error: `File exceeds the ${MAX_FILE_SIZE_LABEL} limit (${formatMegabytes(file.size)})` },
        { status: 413 },
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    let extractedContent: string | null = null;

    try {
      const res = await extractText(buffer, file.name, file.type);
      extractedContent = res.text;
    } catch (e) {
      console.error('File extraction error:', e);
    }

    const fileId = generateId();
    await db.insert(libraries).values({
      id: fileId,
      projectId,
      filename: file.name,
      mediaType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
      extractedText: extractedContent,
      type,
      includeInContext: true,
      addedBy,
      createdAt: now,
      updatedAt: now,
    });

    return Response.json({
      id: fileId,
      filename: file.name,
      mediaType: file.type,
      sizeBytes: file.size,
      type,
      includeInContext: true,
      addedBy,
      createdAt: now,
    });
  }

  // ── Handling JSON Payload (Manual Text/Web Links) ──
  // JSON payload (e.g. web link or manual entry)
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const schema = z.object({
    filename: z.string().min(1),
    url: z.string().optional(),
    mediaType: z.string().optional(),
    type: z.enum(['reference', 'artifact', 'weblink']).optional(),
    content: z.string().optional(),
    addedBy: z.string().optional(),
    includeInContext: z.boolean().optional(),
  });

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }

  const fileId = generateId();
  await db.insert(libraries).values({
    id: fileId,
    projectId,
    filename: parsed.data.filename,
    url: parsed.data.url || null,
    mediaType: parsed.data.mediaType || (parsed.data.url ? 'text/uri-list' : 'text/plain'),
    sizeBytes: parsed.data.content ? Buffer.byteLength(parsed.data.content) : 0,
    extractedText: parsed.data.content || null,
    type: parsed.data.type || (parsed.data.url ? 'weblink' : 'reference'),
    includeInContext: parsed.data.includeInContext ?? true,
    addedBy: parsed.data.addedBy || 'User',
    createdAt: now,
    updatedAt: now,
  });

  return Response.json({
    id: fileId,
    ...parsed.data,
    createdAt: now,
  });
}
