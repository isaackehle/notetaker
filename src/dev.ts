// Local dev entry: bun run dev
export {};

const port = Number(process.env.PORT ?? 3000);

const { app } = await import("./server");

const server = Bun.serve({
  port,
  fetch: app.fetch,
});

console.log(`Notetaker listening on http://localhost:${server.port}`);
