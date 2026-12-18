import { z } from "zod";

// --- Shared building blocks -------------------------------------------------

const titleSchema = z.string().trim().min(1, "Title is required").max(200);
const contentSchema = z.string().min(1, "Content is required");
const tagSchema = z.string().trim().min(1).max(50);
const uuidSchema = z.uuid();

// Multitenancy: `tenantId` is deliberately NOT accepted in any request body.
// It is resolved from the authenticated request (API key / JWT claim) and
// injected server-side, so a client can never write into another tenant.

// --- Request schemas --------------------------------------------------------

/** POST /notes — create. `tags` optional in, always present out. */
export const noteCreateSchema = z.object({
  title: titleSchema,
  content: contentSchema,
  tags: z.array(tagSchema).max(20).default([]),
  // File this note under a parent (same tenant). Absent = top level.
  // parentId must reference an existing note in the same tenant (enforced at storage).
  parentId: uuidSchema.optional(),
});

/** PUT /notes — upsert. `id` present = update that note; absent = create. */
export const noteUpsertSchema = z.object({
  id: uuidSchema.optional(),
  title: titleSchema,
  content: contentSchema,
  tags: z.array(tagSchema).max(20).default([]),
  parentId: uuidSchema.optional(),
});

/**
 * PATCH /notes/:id — partial update.
 * `parentId`: a uuid sets/changes the parent, `null` removes the parent,
 * absent leaves it unchanged. This one field covers add/change/remove parent
 * and (from the child's side) add/remove child.
 */
export const noteUpdateSchema = z
  .object({
    title: titleSchema.optional(),
    content: contentSchema.optional(),
    tags: z.array(tagSchema).max(20).optional(),
    parentId: uuidSchema.nullable().optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    error: "Provide at least one field to update",
  });

/** GET /notes — query params arrive as strings, so numbers are coerced. */
export const noteListQuerySchema = z.object({
  tag: tagSchema.optional(),
  parentId: uuidSchema.optional(),
  search: z.string().trim().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

/** Route params for /notes/:id (used by GET, PATCH, DELETE, duplicate). */
export const noteIdParamsSchema = z.object({
  id: uuidSchema,
});

// --- Response schema (the stored shape) -------------------------------------

export const noteSchema = z.object({
  id: uuidSchema,
  tenantId: uuidSchema, // injected server-side from auth context
  parentId: uuidSchema.nullable(),
  title: z.string(),
  content: z.string(),
  tags: z.array(tagSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

// --- Types ------------------------------------------------------------------

/** What the client sends to create. */
export type NoteCreate = z.input<typeof noteCreateSchema>;
/** What the client sends to upsert. */
export type NoteUpsert = z.input<typeof noteUpsertSchema>;
/** What the client sends for a patch (all optional, at least one required). */
export type NoteUpdate = z.input<typeof noteUpdateSchema>;
/** What the server returns / stores. */
export type Note = z.infer<typeof noteSchema>;
/** Parsed + coerced list query. */
export type NoteListQuery = z.input<typeof noteListQuerySchema>;
