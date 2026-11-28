import { describe, it, expect } from 'vitest';
import { db } from '@/lib/db/client';
import { conversations, libraries, memories, projects } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { POST as postThread } from '@/app/api/projects/[id]/threads/route';
import { POST as postMemory } from '@/app/api/projects/[id]/memories/route';
import { POST as postLibrary } from '@/app/api/projects/[id]/libraries/route';
import { POST as postConversation } from '@/app/api/conversations/route';
import { POST as postChat } from '@/app/api/chat/route';

// Regression suite for audit A-6: create routes used to hit the SQLite
// foreign key when the parent row was missing and fail with HTTP 500
// (one leaked "FOREIGN KEY constraint failed" to the client).

const MISSING = 'does-not-exist';
const params = { params: Promise.resolve({ id: MISSING }) };
const json = (url: string, body: unknown) =>
  new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('Create routes return 404 when the parent is missing', () => {
  it('POST /api/projects/[id]/threads', async () => {
    const res = await postThread(json(`http://localhost:3000/api/projects/${MISSING}/threads`, { title: 'x', model: 'm' }), params);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Project not found' });
    expect(await db.select().from(conversations).where(eq(conversations.projectId, MISSING))).toHaveLength(0);
  });

  it('POST /api/projects/[id]/threads requires a model instead of falling back to a hardcoded one (A-7)', async () => {
    const id = `test-proj-${Date.now()}`;
    const now = new Date();
    await db.insert(projects).values({ id, name: 'A-7 Test', createdAt: now, updatedAt: now });
    try {
      const p = { params: Promise.resolve({ id }) };
      const missing = await postThread(json(`http://localhost:3000/api/projects/${id}/threads`, { title: 'x' }), p);
      expect(missing.status).toBe(400);
      expect(await db.select().from(conversations).where(eq(conversations.projectId, id))).toHaveLength(0);

      const ok = await postThread(json(`http://localhost:3000/api/projects/${id}/threads`, { title: 'x', model: 'gemma4:e4b' }), p);
      expect(ok.status).toBe(200);
      expect((await ok.json()).model).toBe('gemma4:e4b');
    } finally {
      await db.delete(projects).where(eq(projects.id, id)); // cascades to the thread
    }
  });

  it('POST /api/projects/[id]/threads turns a long first prompt into a title at a word boundary (A-11)', async () => {
    const id = `test-proj-${Date.now()}-a11`;
    const now = new Date();
    await db.insert(projects).values({ id, name: 'A-11 Test', createdAt: now, updatedAt: now });
    try {
      const prompt =
        'Explain how gradient descent works in neural networks, step by step, with a small worked example please';
      const res = await postThread(
        json(`http://localhost:3000/api/projects/${id}/threads`, { title: prompt, model: 'gemma4:e4b' }),
        { params: Promise.resolve({ id }) },
      );
      expect(res.status).toBe(200);
      const { title } = await res.json();
      expect(title).toBe('Explain how gradient descent works in neural');
      expect(prompt.startsWith(title)).toBe(true);
      expect(prompt[title.length]).toBe(' '); // ends on a whole word, not "…in ne"
    } finally {
      await db.delete(projects).where(eq(projects.id, id));
    }
  });

  it('POST /api/projects/[id]/memories', async () => {
    const res = await postMemory(json(`http://localhost:3000/api/projects/${MISSING}/memories`, { content: 'fact' }), params);
    expect(res.status).toBe(404);
    expect(await db.select().from(memories).where(eq(memories.projectId, MISSING))).toHaveLength(0);
  });

  it('POST /api/projects/[id]/libraries (JSON entry)', async () => {
    const res = await postLibrary(
      json(`http://localhost:3000/api/projects/${MISSING}/libraries`, { filename: 'note', content: 'text' }),
      params,
    );
    expect(res.status).toBe(404);
    expect(await db.select().from(libraries).where(eq(libraries.projectId, MISSING))).toHaveLength(0);
  });

  it('POST /api/conversations with an unknown projectId', async () => {
    const res = await postConversation(
      json('http://localhost:3000/api/conversations', { model: 'm', firstMessage: 'hi', projectId: MISSING }),
    );
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Project not found' });
  });

  it('POST /api/chat with an unknown conversationId, without leaking the database error', async () => {
    const res = await postChat(
      json('http://localhost:3000/api/chat', {
        model: 'm',
        conversationId: MISSING,
        messages: [{ id: 'a6-missing', role: 'user', parts: [{ type: 'text', text: 'hi' }] }],
      }),
    );
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body).toEqual({ error: 'Conversation not found' });
    expect(JSON.stringify(body)).not.toMatch(/FOREIGN KEY/);
  });
});
