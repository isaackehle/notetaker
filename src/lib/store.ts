import type { Note } from "../schemas/note";
import { sql } from "./db";

// Column names are snake_case in Postgres; map to the camelCase Note shape.
interface NoteRow {
  id: string;
  tenant_id: string;
  parent_id: string | null;
  title: string;
  content: string;
  tags: string[];
  author: string;
  created_at: Date | string;
  updated_at: Date | string;
}

function toNote(row: NoteRow): Note {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    parentId: row.parent_id,
    title: row.title,
    content: row.content,
    tags: row.tags,
    author: row.author,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function ping(): Promise<void> {
  await sql`select 1`;
}

export interface ListNotesParams {
  tenantId: string;
  tag?: string;
  parentId?: string;
  search?: string;
  author?: string;
  from?: string;
  to?: string;
  limit: number;
  offset: number;
}

export async function getNoteById(tenantId: string, id: string): Promise<Note | null> {
  const rows = await sql<NoteRow[]>`
    select * from notes
    where tenant_id = ${tenantId} and id = ${id}
  `;
  if (rows.length === 0) return null;
  return toNote(rows[0]);
}

export async function listNotes(params: ListNotesParams): Promise<Note[]> {
  const { tenantId, tag, parentId, search, author, from, to, limit, offset } = params;
  const rows = await sql<NoteRow[]>`
    select * from notes
    where tenant_id = ${tenantId}
      ${tag != null ? sql`and ${tag} = any(tags)` : sql``}
      ${parentId != null ? sql`and parent_id = ${parentId}` : sql``}
      ${author != null ? sql`and author = ${author}` : sql``}
      ${from != null ? sql`and created_at >= ${from}` : sql``}
      ${to != null ? sql`and created_at <= ${to}` : sql``}
      ${search != null ? sql`and (title ilike ${`%${search}%`} or content ilike ${`%${search}%`})` : sql``}
    order by created_at desc
    limit ${limit} offset ${offset}
  `;
  return rows.map(toNote);
}

export interface CreateNoteParams {
  tenantId: string;
  author: string;
  title: string;
  content: string;
  tags: string[];
  parentId?: string;
}

export async function createNote(params: CreateNoteParams): Promise<Note> {
  const [row] = await sql<NoteRow[]>`
    insert into notes (tenant_id, parent_id, title, content, tags, author)
    values (${params.tenantId}, ${params.parentId ?? null}, ${params.title}, ${params.content},
            ${params.tags}, ${params.author})
    returning *
  `;
  return toNote(row);
}

export interface UpsertNoteParams extends CreateNoteParams {
  id?: string;
}

/**
 * Upsert: id present = update that note (in this tenant), absent = create.
 * Single statement so the race between check and insert can't happen.
 */
export async function upsertNote(params: UpsertNoteParams): Promise<Note> {
  const rows = await sql<NoteRow[]>`
    insert into notes (id, tenant_id, parent_id, title, content, tags, author)
    values (
      coalesce(${params.id ?? null}, gen_random_uuid()),
      ${params.tenantId}, ${params.parentId ?? null}, ${params.title}, ${params.content},
      ${params.tags}, ${params.author}
    )
    on conflict (id) do update set
      title = excluded.title,
      content = excluded.content,
      tags = excluded.tags,
      parent_id = excluded.parent_id,
      updated_at = now()
    where notes.tenant_id = ${params.tenantId}
    returning *
  `;
  // The where clause rejects cross-tenant id collisions: zero rows means the
  // id belongs to another tenant (or vanished).
  if (rows.length === 0) throw new NotFoundError("Note");
  return toNote(rows[0]);
}

export interface UpdateNoteParams {
  tenantId: string;
  id: string;
  title?: string;
  content?: string;
  tags?: string[];
  // Tri-state: string sets, null removes, undefined leaves unchanged.
  parentId?: string | null;
}

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} not found`);
  }
}

export async function updateNote(params: UpdateNoteParams): Promise<Note> {
  const sets = [sql`updated_at = now()`];
  if (params.title !== undefined) sets.push(sql`title = ${params.title}`);
  if (params.content !== undefined) sets.push(sql`content = ${params.content}`);
  if (params.tags !== undefined) sets.push(sql`tags = ${params.tags}`);
  if (params.parentId !== undefined) {
    sets.push(sql`parent_id = ${params.parentId ?? null}`);
  }

  // Interleave fragments with ", " separators (postgres.js v4 has no join on
  // the Sql object; use the joined-fragment helper query).
  const setClause = sql`, `.join(sets);

  const rows = await sql<NoteRow[]>`
    update notes set ${setClause}
    where tenant_id = ${params.tenantId} and id = ${params.id}
    returning *
  `;
  if (rows.length === 0) throw new NotFoundError("Note");
  return toNote(rows[0]);
}

export async function deleteNote(tenantId: string, id: string): Promise<boolean> {
  // Detach children first so the hierarchy never dangles.
  await sql`
    update notes set parent_id = null, updated_at = now()
    where tenant_id = ${tenantId} and parent_id = ${id}
  `;
  const result = await sql`
    delete from notes
    where tenant_id = ${tenantId} and id = ${id}
  `;
  return result.count > 0;
}

export async function duplicateNote(tenantId: string, id: string, author: string): Promise<Note | null> {
  const source = await getNoteById(tenantId, id);
  if (!source) return null;
  return createNote({
    tenantId,
    author,
    title: `${source.title} (copy)`.slice(0, 200),
    content: source.content,
    tags: source.tags,
    // Duplicate keeps the same parent — it's a sibling, not a child.
    parentId: source.parentId ?? undefined,
  });
}

export async function listTeamMembers(tenantId: string): Promise<{ name: string; tenantId: string }[]> {
  // Team members registered via POST /register (migration 0003_auth.sql),
  // scoped to the requesting tenant via the team's tenant_id link.
  const rows = await sql<{ name: string; team_id: string }[]>`
    select tm.name, tm.team_id
    from team_members tm
    join teams t on t.id = tm.team_id
    where t.tenant_id = ${tenantId}
    order by tm.name
  `;
  return rows.map((row) => ({ name: row.name, tenantId: row.team_id }));
}
