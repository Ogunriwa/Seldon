import { describe, it, expect, afterEach } from 'vitest';
import { db } from '@/lib/db/client';
import { projects, libraries } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { generateId } from 'ai';
import { GET as getLibrary, POST as postLibrary } from '@/app/api/projects/[id]/libraries/route';
import { PATCH as patchLibraryFile } from '@/app/api/projects/[id]/libraries/[fileId]/route';

// Regression suite for audit A-2: the library route used to accept any file
// and save it with extractedText = null when it couldn't be read, so the file
// looked "included in context" while the model never saw it.

const BOUNDARY = '----SeldonLibraryBoundary';

function libraryUpload(projectId: string, filename: string, mediaType: string, content: string | Buffer) {
  const head = Buffer.from(
    `--${BOUNDARY}\r\n` +
      `Content-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
      `Content-Type: ${mediaType}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${BOUNDARY}--\r\n`);
  const body = Buffer.concat([head, Buffer.from(content), tail]);
  return postLibrary(
    new Request(`http://localhost:3000/api/projects/${projectId}/libraries`, {
      method: 'POST',
      headers: { 'content-type': `multipart/form-data; boundary=${BOUNDARY}` },
      body,
    }),
    { params: Promise.resolve({ id: projectId }) },
  );
}

describe('Library uploads only keep files Seldon can read', () => {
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
    await db.insert(projects).values({ id, name: 'Library Uploads Test', createdAt: now, updatedAt: now });
    return id;
  }

  const rowCount = async (projectId: string) =>
    (await db.select().from(libraries).where(eq(libraries.projectId, projectId))).length;

  it('rejects an unsupported document type with 415 and saves nothing', async () => {
    const projectId = await seedProject();
    const res = await libraryUpload(
      projectId,
      'report.docx',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'PK\u0003\u0004 not really a docx',
    );
    expect(res.status).toBe(415);
    expect((await res.json()).error).toMatch(/not a supported file type/);
    expect(await rowCount(projectId)).toBe(0);
  });

  it('rejects images, which library context cannot use, with 415', async () => {
    const projectId = await seedProject();
    const res = await libraryUpload(projectId, 'diagram.png', 'image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    expect(res.status).toBe(415);
    expect(await rowCount(projectId)).toBe(0);
  });

  it('rejects a damaged PDF with 422 and the extraction reason', async () => {
    const projectId = await seedProject();
    const res = await libraryUpload(projectId, 'broken.pdf', 'application/pdf', 'this is not a pdf');
    expect(res.status).toBe(422);
    expect((await res.json()).error).toMatch(/PDF/);
    expect(await rowCount(projectId)).toBe(0);
  });

  it('rejects a file with no readable text with 422', async () => {
    const projectId = await seedProject();
    const res = await libraryUpload(projectId, 'empty.txt', 'text/plain', '   \n  ');
    expect(res.status).toBe(422);
    expect((await res.json()).error).toMatch(/No readable text/);
    expect(await rowCount(projectId)).toBe(0);
  });

  it('accepts a code file sent as application/octet-stream and stores its text', async () => {
    const projectId = await seedProject();
    const res = await libraryUpload(projectId, 'main.go', 'application/octet-stream', 'package main // BLUE-HERON-42');
    expect(res.status).toBe(200);
    const rows = await db.select().from(libraries).where(eq(libraries.projectId, projectId));
    expect(rows).toHaveLength(1);
    expect(rows[0].extractedText).toContain('BLUE-HERON-42');
  });

  it('rejects renaming a library file to an empty name (A-13)', async () => {
    const projectId = await seedProject();
    await libraryUpload(projectId, 'notes.txt', 'text/plain', 'hello');
    const [row] = await db.select().from(libraries).where(eq(libraries.projectId, projectId));
    const patch = (filename: string) =>
      patchLibraryFile(
        new Request(`http://localhost:3000/api/projects/${projectId}/libraries/${row.id}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ filename }),
        }),
        { params: Promise.resolve({ id: projectId, fileId: row.id }) },
      );
    expect((await patch('   ')).status).toBe(400);
    expect((await patch('renamed.txt')).status).toBe(200);
    const [after] = await db.select().from(libraries).where(eq(libraries.id, row.id));
    expect(after.filename).toBe('renamed.txt');
  });

  it('lists library files as metadata only, without the extracted text (A-5)', async () => {
    const projectId = await seedProject();
    await libraryUpload(projectId, 'notes.txt', 'text/plain', 'x'.repeat(50_000));
    const res = await getLibrary(
      new Request(`http://localhost:3000/api/projects/${projectId}/libraries`),
      { params: Promise.resolve({ id: projectId }) },
    );
    const { files } = await res.json();
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ filename: 'notes.txt', includeInContext: true, sizeBytes: 50_000 });
    expect(files[0]).not.toHaveProperty('extractedText');
  });
});
