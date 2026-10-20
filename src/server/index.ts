import { createApp } from "./app.js";
import { createSessionStore } from "./data/session-store.js";

const port = Number(process.env.PORT ?? 3001);

try {
  const sessions = await createSessionStore({
    databaseUrl: process.env.DATABASE_URL,
    dataDir: process.env.SESSION_DATA_DIR ?? "./data/sessions"
  });
  const app = createApp(sessions);
  const server = app.listen(port, "0.0.0.0", () => {
    console.log(`Northstar 112 POC listening on http://0.0.0.0:${port}`);
  });
  const shutdown = () => {
    server.close((error) => {
      void sessions.close().then(() => {
        if (error) {
          console.error("HTTP shutdown failed:", error);
          process.exitCode = 1;
        }
      }).catch((closeError: unknown) => {
        console.error("Database shutdown failed:", closeError);
        process.exitCode = 1;
      });
    });
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
} catch (error) {
  console.error("Database initialization failed; server was not started:", error);
  process.exitCode = 1;
}
