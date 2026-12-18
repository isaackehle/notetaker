// Vercel serverless entry. Hono's app.fetch is Web-standard (Request → Response),
// which maps 1:1 onto Vercel's function contract.
import { app } from "../src/server";

export default app;
