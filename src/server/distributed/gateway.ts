import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import type { IncomingHttpHeaders } from "node:http";
import { createServer } from "node:http";
import express from "express";
import helmet from "helmet";
import { apiRateLimit, serveClient } from "../http-boundary.js";
import { owner, type Component } from "./routing.js";

function endToEnd(headers: IncomingHttpHeaders) {
  const result = { ...headers };
  for (const header of ["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te",
    "trailer", "transfer-encoding", "upgrade", ...(headers.connection?.toLowerCase().split(/\s*,\s*/) ?? [])]) {
    delete result[header];
  }
  return result;
}

export function createGateway(upstreams: Record<Component, URL>) {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
  app.use((request, response, next) => {
    const target = request.url ?? "/";
    if (!target.startsWith("/") || target.startsWith("//")) {
      response.writeHead(400).end();
      return;
    }
    // The local gateway is the only proxy trusted by the private services.
    for (const name of Object.keys(request.headers)) {
      if (name.startsWith("x-forwarded-") || name === "forwarded") delete request.headers[name];
    }
    next();
  });
  app.get("/api/health/live", (_request, response) => {
    response.set("Cache-Control", "no-store").json({
      status: "ok", service: "northstar-112-poc", timestamp: new Date().toISOString()
    });
  });
  app.use("/api", apiRateLimit());
  app.use("/api", (request, response) => {
    const target = request.originalUrl;
    const component = owner(request.method, target.split("?", 1)[0]);
    const upstream = upstreams[component];
    const headers = endToEnd(request.headers);
    headers.host = upstream.host;
    headers["x-forwarded-for"] = request.socket.remoteAddress;
    const send = upstream.protocol === "https:" ? httpsRequest : httpRequest;
    const proxy = send(upstream, { method: request.method, path: target, headers, timeout: 120_000 }, result => {
      response.writeHead(result.statusCode ?? 502, endToEnd(result.headers));
      result.on("error", error => response.destroy(error));
      result.pipe(response);
    });
    proxy.on("timeout", () => proxy.destroy(new Error("Service request timed out.")));
    proxy.on("error", error => {
      console.error(`Gateway request to ${component} failed:`, error.message);
      if (response.headersSent) response.destroy(error);
      else response.writeHead(503, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "Retry-After": "1"
      }).end(JSON.stringify({ error: "The service is temporarily unavailable." }));
    });
    response.on("close", () => {
      if (!response.writableFinished) proxy.destroy();
    });
    request.on("error", error => proxy.destroy(error));
    request.pipe(proxy);
  });
  serveClient(app);
  return createServer(app);
}

export function gatewayConfiguration(env: NodeJS.ProcessEnv): Record<Component, URL> {
  const endpoint = (name: string) => {
    const url = new URL(env[name] ?? "");
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
        url.pathname !== "/" || url.search || url.hash) {
      throw new Error(`${name} must be an HTTP(S) service origin.`);
    }
    return url;
  };
  return {
    commands: endpoint("COMMANDS_URL"),
    queries: endpoint("QUERIES_URL"),
    providers: endpoint("PROVIDERS_URL")
  };
}
