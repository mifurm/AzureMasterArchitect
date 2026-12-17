import { fileURLToPath } from "node:url";
import express, { type Express } from "express";
import { rateLimit } from "express-rate-limit";

export function apiRateLimit() {
  const windowMs = Number(process.env.RATE_LIMIT_WINDOW_MS ?? 60_000);
  const limit = Number(process.env.RATE_LIMIT_MAX ?? 600);
  if (!Number.isFinite(windowMs) || windowMs <= 0) {
    throw new Error("RATE_LIMIT_WINDOW_MS must be a positive number when configured.");
  }
  if (!Number.isFinite(limit) || limit <= 0) {
    throw new Error("RATE_LIMIT_MAX must be a positive number when configured.");
  }
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    // Voice and database start retain their stricter endpoint-specific controls.
    skip: request => request.path === "/health" || request.path.startsWith("/voice/"),
    handler: (_request, response) => {
      response.status(429).json({ error: "Too many requests. Try again later." });
    }
  });
}

export function serveClient(app: Express) {
  const clientDirectory = fileURLToPath(new URL("../../client/", import.meta.url));
  app.use(express.static(clientDirectory));
  app.use((request, response, next) => {
    if (request.method === "GET" && !request.path.startsWith("/api/")) {
      response.sendFile("index.html", { root: clientDirectory });
    } else {
      next();
    }
  });
}
