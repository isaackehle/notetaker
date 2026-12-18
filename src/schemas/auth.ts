import { z } from "zod";

const uuidSchema = z.uuid();

/** POST /register - create a new team member */
export const registerSchema = z.object({
  teamName: z.string().trim().min(1, "Team name is required").max(100),
  userName: z.string().trim().min(1, "User name is required").max(100),
});

/** Response schema for team member registration */
export const teamMemberResponseSchema = z.object({
  id: uuidSchema,
  teamId: uuidSchema,
  name: z.string(),
  teamName: z.string(),
  createdAt: z.iso.datetime(),
});

/** GET /teams - list all teams */
export const teamResponseSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  createdAt: z.iso.datetime(),
});

/** GET /teams/:id/members - list team members */
export const teamMembersListSchema = z.object({
  id: uuidSchema,
  teamId: uuidSchema,
  name: z.string(),
  teamName: z.string(),
  createdAt: z.iso.datetime(),
});

// Types
export type RegisterRequest = z.infer<typeof registerSchema>;
export type TeamMemberResponse = z.infer<typeof teamMemberResponseSchema>;
export type TeamResponse = z.infer<typeof teamResponseSchema>;
export type TeamMembersList = z.infer<typeof teamMembersListSchema>;
