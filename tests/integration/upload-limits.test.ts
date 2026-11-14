import { describe, it, expect, afterEach } from 'vitest';
import { db } from '@/lib/db/client';
import { projects, libraries } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { generateId } from 'ai';
import { POST as postLibrary } from '@/app/api/projects/[id]/libraries/route';
import { POST as postUpload } from '@/app/api/upload/route';
import {
  MAX_FILE_SIZE_BYTES,
  MAX_REQUEST_BODY_BYTES,
  MAX_SINGLE_FILE_REQUEST_BYTES,
} from '@/lib/upload-limits';

// Regression suite for oversized uploads. Next.js truncates request bodies
// beyond proxyClientMaxBodySize when proxy.ts runs; the truncated multipart
// body made req.formData() throw, so a large upload surfaced as HTTP 500.

const BOUNDARY = '----SeldonTestBoundary';

function multipartBody(filename: string, content: string, { truncated = false } = {}) {
  const head =
    `--${BOUNDARY}\r\n` +
    `Content-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
    `Content-Type: text/plain\r\n\r\n` +
    content;
  // A truncated body is missing the closing boundary, exactly what the
  // proxy buffer leaves behind when it cuts off a large upload.
  return truncated ? head : `${head}\r\n--${BOUNDARY}--\r\n`;
}

function libraryRequest(projectId: string, body: string, contentLength?: number) {
  const headers: Record<string, string> = {
    'content-type': `multipart/form-data; boundary=${BOUNDARY}`,
  };
  if (contentLength !== undefined) headers['content-length'] = String(contentLength);
  return new Request(`http://localhost:3000/api/projects/${projectId}/libraries`, {
    method: 'POST',
    headers,
    body,
  });
}

const routeParams = (id: string) => ({ params: Promise.resolve({ id }) });

describe('Upload size limits (libraries + upload routes)', () => {
  const createdProjectIds: string[] = [];

  afterEach(async () => {
    for (const id of createdProjectIds) {
      await db.delete(libraries).where(eq(libraries.projectId, id));
      await db.delete(projects).where(eq(projects.id, id));
    }
    createdProjectIds.length = 0;
  });

  async function seedProject() {
    const id = `test-proj-${generateId()}`;
    createdProjectIds.push(id);
    const now = new Date();
    await db.insert(projects).values({ id, name: 'Upload Limits Test', createdAt: now, updatedAt: now });
    return id;
  }

  it('keeps the single-file and batch limits consistent with each other', () => {
    expect(MAX_SINGLE_FILE_REQUEST_BYTES).toBeGreaterThan(MAX_FILE_SIZE_BYTES);
    expect(MAX_REQUEST_BODY_BYTES).toBeGreaterThanOrEqual(MAX_SINGLE_FILE_REQUEST_BYTES);
  });

  it('rejects a library upload with an oversized Content-Length with 413 before parsing', async () => {
    const projectId = await seedProject();
    const eightyMb = 80 * 1024 * 1024;
    const res = await postLibrary(
      libraryRequest(projectId, multipartBody('lecture_1.pdf', 'x'), eightyMb),
      routeParams(projectId),
    );
    expect(res.status).toBe(413);
    const json = await res.json();
    expect(json.error).toMatch(/10 MB limit/);
    expect(json.error).toMatch(/80\.0 MB/);
  });

  it('returns 400 (not 500) when the multipart body is truncated', async () => {
    const projectId = await seedProject();
    const res = await postLibrary(
      libraryRequest(projectId, multipartBody('cut-off.txt', 'partial content', { truncated: true })),
      routeParams(projectId),
    );
    expect(res.status).toBe(400);
    const rows = await db.select().from(libraries).where(eq(libraries.projectId, projectId));
    expect(rows).toHaveLength(0);
  });

  it('still accepts a normal small library upload', async () => {
    const projectId = await seedProject();
    const res = await postLibrary(
      libraryRequest(projectId, multipartBody('notes.txt', 'The codename is BLUE-HERON-42.')),
      routeParams(projectId),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.filename).toBe('notes.txt');
    const rows = await db.select().from(libraries).where(eq(libraries.projectId, projectId));
    expect(rows).toHaveLength(1);
    expect(rows[0].extractedText).toContain('BLUE-HERON-42');
  });

  it('rejects a chat upload batch larger than the batch limit with 413', async () => {
    const res = await postUpload(
      new Request('http://localhost:3000/api/upload', {
        method: 'POST',
        headers: {
          'content-type': `multipart/form-data; boundary=${BOUNDARY}`,
          'content-length': String(MAX_REQUEST_BODY_BYTES + 1),
        },
        body: multipartBody('big.txt', 'x'),
      }),
    );
    expect(res.status).toBe(413);
    expect((await res.json()).error).toMatch(/Upload too large/);
  });
});
