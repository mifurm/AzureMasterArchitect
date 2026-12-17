export type Component = "commands" | "queries" | "providers";

export function owner(method: string, pathname: string): Component {
  const path = pathname.toLowerCase().replace(/\/$/, "");
  if (/^\/api\/(voice|speech|maps)(\/|$)/.test(path) ||
      /^\/api\/sessions\/[^/]+\/(local-foundry-review|fleet\/[^/]+\/route)$/.test(path)) {
    return "providers";
  }
  if ((method === "GET" || method === "HEAD") &&
      /^\/api\/(sessions|scenarios|analytics|fleet|evaluation|reporting)(\/|$)/.test(path)) {
    return "queries";
  }
  return "commands";
}
