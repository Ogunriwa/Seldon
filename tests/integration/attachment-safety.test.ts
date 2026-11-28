import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { db } from '@/lib/db/client';
import { attachments, conversations } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { generateId } from 'ai';
import { POST as postUpload } from '@/app/api/upload/route';
import { GET as getAttachment } from '@/app/api/attachments/[id]/route';
import { DELETE as deleteConversation } from '@/app/api/conversations/[id]/route';
import { UPLOADS_DIR, resolveUploadPath } from '@/lib/uploads';

// Regression suite for audit A-8: image attachments were stored and served
// with whatever Content-Type the browser claimed (so `x.png` sent as
// text/html came back as text/html), and the delete routes unlinked stored
// file paths without checking they stayed inside data/uploads/.

const BOUNDARY = '----SeldonAttachmentBoundary';
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const createdConvIds: string[] = [];
const createdFiles: string[] = [];

afterEach(async () => {
  for (const id of createdConvIds) await db.delete(conversations).where(eq(conversations.id, id));
  for (const f of createdFiles) await fs.promises.unlink(f).catch(() => {});
  createdConvIds.length = 0;
  createdFiles.length = 0;
});

async function seedConversation() {
  const id = `test-conv-${generateId()}`;
  createdConvIds.push(id);
  const now = new Date();
  await db.insert(conversations).values({ id, title: 'A-8 test', model: 'm', createdAt: now, updatedAt: now });
  return id;
}

const attachmentGet = (id: string) =>
  getAttachment(new Request(`http://localhost:3000/api/attachments/${id}`), { params: Promise.resolve({ id }) });

describe('resolveUploadPath', () => {
  it('only resolves paths inside data/uploads/', () => {
    expect(resolveUploadPath('data/uploads/abc.png')).toBe(path.join(UPLOADS_DIR, 'abc.png'));
    expect(resolveUploadPath('data/uploads/../app.db')).toBeNull();
    expect(resolveUploadPath('../../etc/passwd')).toBeNull();
    expect(resolveUploadPath('/etc/passwd')).toBeNull();
    expect(resolveUploadPath('data/uploads')).toBeNull();
  });
});

describe('Image attachment content type', () => {
  it('stores and serves an image disguised as text/html as image/png, with nosniff', async () => {
    const convId = await seedConversation();
    const body = Buffer.concat([
      Buffer.from(
        `--${BOUNDARY}\r\nContent-Disposition: form-data; name="conversationId"\r\n\r\n${convId}\r\n` +
          `--${BOUNDARY}\r\nContent-Disposition: form-data; name="files"; filename="x.png"\r\nContent-Type: text/html\r\n\r\n`,
      ),
      PNG_BYTES,
      Buffer.from(`\r\n--${BOUNDARY}--\r\n`),
    ]);
    const res = await postUpload(
      new Request('http://localhost:3000/api/upload', {
        method: 'POST',
        headers: { 'content-type': `multipart/form-data; boundary=${BOUNDARY}` },
        body,
      }),
    );
    expect(res.status).toBe(200);
    const [att] = (await res.json()).attachments;
    expect(att.mediaType).toBe('image/png');

    const [row] = await db.select().from(attachments).where(eq(attachments.id, att.id));
    expect(row.mediaType).toBe('image/png');
    createdFiles.push(resolveUploadPath(row.filePath!)!);

    const served = await attachmentGet(att.id);
    expect(served.status).toBe(200);
    expect(served.headers.get('content-type')).toBe('image/png');
    expect(served.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('serves a legacy row whose stored type is text/html by its safe file extension', async () => {
    const convId = await seedConversation();
    const id = `test-att-${generateId()}`;
    const diskPath = path.join(UPLOADS_DIR, `${id}.png`);
    await fs.promises.mkdir(UPLOADS_DIR, { recursive: true });
    await fs.promises.writeFile(diskPath, PNG_BYTES);
    createdFiles.push(diskPath);
    await db.insert(attachments).values({
      id,
      conversationId: convId,
      filename: 'x.png',
      mediaType: 'text/html',
      sizeBytes: PNG_BYTES.length,
      filePath: `data/uploads/${id}.png`,
      createdAt: new Date(),
    });

    const served = await attachmentGet(id);
    expect(served.headers.get('content-type')).toBe('image/png');
    expect(served.headers.get('x-content-type-options')).toBe('nosniff');
  });
});

describe('Conversation delete only removes files inside data/uploads/', () => {
  it('leaves a file outside data/uploads/ untouched even if a row points at it', async () => {
    const convId = await seedConversation();
    const outside = path.resolve(process.cwd(), 'data', `a8-outside-${generateId()}.txt`);
    await fs.promises.writeFile(outside, 'must survive');
    createdFiles.push(outside);
    await db.insert(attachments).values({
      id: `test-att-${generateId()}`,
      conversationId: convId,
      filename: 'evil.png',
      mediaType: 'image/png',
      sizeBytes: 1,
      filePath: path.relative(process.cwd(), outside),
      createdAt: new Date(),
    });

    const res = await deleteConversation(new Request(`http://localhost:3000/api/conversations/${convId}`), {
      params: Promise.resolve({ id: convId }),
    });
    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 50)); // unlinks run without await
    expect(fs.existsSync(outside)).toBe(true);
  });
});
