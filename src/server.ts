import { zValidator } from "@hono/zod-validator";
import { type Context, Hono, type Next } from "hono";
import { z } from "zod";
import { type AuthContext, normalizeName, registerUser, resolveContext } from "./lib/auth";
import { sql } from "./lib/db";
import * as store from "./lib/store";
import { registerSchema } from "./schemas/auth";
import {
  noteChildrenQuerySchema,
  noteCreateSchema,
  noteIdParamsSchema,
  noteListQuerySchema,
  noteSchema,
  noteUpdateSchema,
  noteUpsertSchema,
  type TeamMember,
} from "./schemas/note";

type Variables = {
  ctx: AuthContext;
};

type AppEnv = {
  Variables: Variables;
};

export const app = new Hono<AppEnv>();

// Health check — used to verify deployment + DB connectivity.
app.get("/health", async (c) => {
  try {
    await store.ping();
    return c.json({ ok: true, db: "up" });
  } catch {
    return c.json({ ok: false, db: "down" }, 503);
  }
});

// Resolve the tenant from the x-api-key credential for every /notes and
// /members request, then run the
// response contract check. Both middlewares must be registered before the
// routes: Hono only runs middleware that precedes the matched handler.
app.use("/notes/*", resolveCtx);
app.use("/notes", resolveCtx);
app.use("/members", resolveCtx);
app.use("/notes/*", validateNoteResponse);
app.use("/notes", validateNoteResponse);

async function resolveCtx(c: Context<AppEnv>, next: Next): Promise<Response | undefined> {
  const ctx = await resolveContext(c.req.raw.headers);
  if (ctx === null) {
    return c.json({ error: "Missing or unknown x-api-key" }, 401);
  }
  c.set("ctx", ctx);
  await next();
}

function getAuthor(headers: Headers): string {
  const raw = headers.get("x-author")?.trim();
  return normalizeName(raw === undefined || raw.length === 0 ? "anonymous" : raw);
}

const idParams = zValidator("param", noteIdParamsSchema);

// --- Auth -------------------------------------------------------------------

app.post("/register", zValidator("json", registerSchema), async (c) => {
  const body = c.req.valid("json");
  const result = await registerUser(body.teamName, body.userName);
  if (!result) {
    return c.json({ error: "Registration failed" }, 500);
  }
  return c.json(result, 201);
});

// --- Notes -------------------------------------------------------------------

app.post("/notes", zValidator("json", noteCreateSchema), async (c) => {
  const ctx = c.get("ctx");
  const body = c.req.valid("json");
  await assertParentInTenant(ctx.tenantId, body.parentId);
  const note = await store.createNote({
    tenantId: ctx.tenantId,
    author: getAuthor(c.req.raw.headers),
    title: body.title,
    content: body.content,
    tags: body.tags,
    parentId: body.parentId,
  });
  // On creation, walk the ancestor chain to reject cycles (A → B → A).
  if (body.parentId !== undefined) {
    await assertNoCycle(ctx.tenantId, note.id, body.parentId);
  }
  return c.json(note, 201);
});

app.put("/notes", zValidator("json", noteUpsertSchema), async (c) => {
  const ctx = c.get("ctx");
  const body = c.req.valid("json");
  await assertParentInTenant(ctx.tenantId, body.parentId);
  // Cycle guard for the update path of an upsert: a fresh insert has no
  // descendants, so only an explicit id can create a cycle.
  if (body.id !== undefined && body.parentId !== undefined) {
    await assertNoCycle(ctx.tenantId, body.id, body.parentId);
  }
  try {
    const note = await store.upsertNote({
      id: body.id,
      tenantId: ctx.tenantId,
      author: getAuthor(c.req.raw.headers),
      title: body.title,
      content: body.content,
      tags: body.tags,
      parentId: body.parentId,
    });
    return c.json(note);
  } catch (err) {
    if (err instanceof store.NotFoundError) return c.json({ error: "Note not found" }, 404);
    throw err;
  }
});

app.patch("/notes/:id", idParams, zValidator("json", noteUpdateSchema), async (c) => {
  const ctx = c.get("ctx");
  const { id } = c.req.valid("param");
  const body = c.req.valid("json");
  if (body.parentId !== undefined) {
    await assertParentInTenant(ctx.tenantId, body.parentId);
    if (body.parentId === id) {
      return c.json({ error: "A note cannot be its own parent" }, 422);
    }
    if (body.parentId !== null) {
      await assertNoCycle(ctx.tenantId, id, body.parentId);
    }
  }
  try {
    const note = await store.updateNote({
      tenantId: ctx.tenantId,
      id,
      title: body.title,
      content: body.content,
      tags: body.tags,
      parentId: body.parentId,
    });
    return c.json(note);
  } catch (err) {
    if (err instanceof store.NotFoundError) return c.json({ error: "Note not found" }, 404);
    throw err;
  }
});

app.delete("/notes/:id", idParams, async (c) => {
  const ctx = c.get("ctx");
  const { id } = c.req.valid("param");
  const deleted = await store.deleteNote(ctx.tenantId, id);
  if (!deleted) return c.json({ error: "Note not found" }, 404);
  return c.body(null, 204);
});

app.post("/notes/:id/duplicate", idParams, async (c) => {
  const ctx = c.get("ctx");
  const { id } = c.req.valid("param");
  const note = await store.duplicateNote(ctx.tenantId, id, getAuthor(c.req.raw.headers));
  if (!note) return c.json({ error: "Note not found" }, 404);
  return c.json(note, 201);
});

app.get("/notes/:id", idParams, async (c) => {
  const ctx = c.get("ctx");
  const { id } = c.req.valid("param");
  const note = await store.getNoteById(ctx.tenantId, id);
  if (!note) return c.json({ error: "Note not found" }, 404);
  return c.json(note);
});

// Dedicated child listing: the same rows as GET /notes?parentId=:id, but 404s
// when the note itself does not exist (instead of returning an empty list).
app.get("/notes/:id/children", idParams, zValidator("query", noteChildrenQuerySchema), async (c) => {
  const ctx = c.get("ctx");
  const { id } = c.req.valid("param");
  const parent = await store.getNoteById(ctx.tenantId, id);
  if (parent === null) return c.json({ error: "Note not found" }, 404);
  const query = c.req.valid("query");
  const children = await store.listNotes({
    tenantId: ctx.tenantId,
    parentId: id,
    limit: query.limit,
    offset: query.offset,
  });
  return c.json(children);
});

app.get("/notes", zValidator("query", noteListQuerySchema), async (c) => {
  const ctx = c.get("ctx");
  const query = c.req.valid("query");
  const author = query.author != null ? normalizeName(query.author) : undefined;
  const notes = await store.listNotes({
    tenantId: ctx.tenantId,
    tag: query.tag,
    parentId: query.parentId,
    search: query.search,
    author,
    from: query.from,
    to: query.to,
    limit: query.limit,
    offset: query.offset,
  });
  return c.json(notes);
});

// --- Members -----------------------------------------------------------------

app.get("/members", async (c) => {
  const ctx = c.get("ctx");
  const members = await store.listTeamMembers(ctx.tenantId);
  return c.json(members satisfies TeamMember[]);
});

// --- Response validation (dev-time contract check) ---------------------------
// Registered with the other middleware at the top of this file (see the
// ordering note there).

async function validateNoteResponse(c: Context<AppEnv>, next: Next): Promise<void> {
  await next();
  const contentType = c.res.headers.get("content-type");
  if (contentType === null || !contentType.includes("application/json")) return;
  const body: unknown = await c.res
    .clone()
    .json()
    .catch(() => null);
  if (typeof body === "object" && body !== null && "id" in body) {
    noteSchema.parse(body); // throws in dev if the store drifts from the schema
  }
}

// --- Helpers -----------------------------------------------------------------

async function assertParentInTenant(tenantId: string, parentId: string | null | undefined) {
  if (parentId == null) return;
  const parent = await store.getNoteById(tenantId, parentId);
  if (parent === null) {
    throw new ParentError();
  }
}

/**
 * Walk up the parent chain and reject if the candidate parent is a descendant
 * of the note — preventing cycles (A → B → A, or deeper).
 */
async function assertNoCycle(tenantId: string, noteId: string, candidateParentId: string): Promise<void> {
  if (candidateParentId === noteId) {
    throw new ParentError("A note cannot be its own parent");
  }
  let currentId: string | null = candidateParentId;
  while (currentId !== null) {
    const [row]: [{ parent_id: string | null } | undefined] = await sql`
      select parent_id from notes where id = ${currentId}::uuid and tenant_id = ${tenantId}::uuid
    `;
    if (row == null) break; // parent not in same tenant or doesn't exist
    if (row.parent_id === noteId) {
      throw new ParentError("parentId would create a cycle in the note hierarchy");
    }
    currentId = row.parent_id;
  }
}

class ParentError extends Error {
  constructor(message = "parentId must reference an existing note in the same tenant") {
    super(message);
  }
}

app.onError((err, c) => {
  if (err instanceof ParentError) {
    return c.json({ error: err.message }, 422);
  }
  if (err instanceof z.ZodError) {
    return c.json({ error: "Validation failed", issues: err.issues }, 400);
  }
  console.error(err);
  return c.json({ error: "Internal server error" }, 500);
});

app.notFound((c) => c.json({ error: "Not found" }, 404));
