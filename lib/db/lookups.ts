import { eq } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { conversations, projects } from '@/lib/db/schema';

/*
 * ── Parent Lookups ───────────────────────────────────────────────
 * Create routes check that the parent row exists first, so a missing
 * project or conversation returns 404 instead of failing on the SQLite
 * foreign key with an HTTP 500 ("FOREIGN KEY constraint failed").
 */

export async function projectExists(id: string): Promise<boolean> {
  const row = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, id)).get();
  return row !== undefined;
}

export async function conversationExists(id: string): Promise<boolean> {
  const row = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(eq(conversations.id, id))
    .get();
  return row !== undefined;
}

export const projectNotFound = () => Response.json({ error: 'Project not found' }, { status: 404 });
export const conversationNotFound = () =>
  Response.json({ error: 'Conversation not found' }, { status: 404 });
