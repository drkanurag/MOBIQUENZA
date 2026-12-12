import cors from "@fastify/cors";
import Fastify from "fastify";

const app = Fastify({ logger: true, trustProxy: true });

const allowedOrigins = new Set(
  (process.env.WEB_ORIGIN ?? "http://localhost:5173,http://localhost:8080")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
);

await app.register(cors, {
  origin: [...allowedOrigins],
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  credentials: true,
});

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

app.addHook("preHandler", async (request, reply) => {
  if (safeMethods.has(request.method)) return;
  if (!request.headers.cookie) return;
  const origin = request.headers.origin;
  if (typeof origin !== "string" || !allowedOrigins.has(origin)) {
    return reply.code(403).send({ error: "Untrusted request origin" });
  }
});

app.get("/health", async () => ({ status: "ok", service: "api-gateway" }));

async function resolveSessionHeaders(
  cookieHeader: string | undefined,
  authHeader: string | undefined,
  identityUrl: string,
): Promise<Record<string, string>> {
  if (!cookieHeader && !authHeader) return {};
  try {
    const res = await fetch(`${identityUrl}/auth/me`, {
      method: "GET",
      signal: AbortSignal.timeout(2500),
      headers: {
        ...(cookieHeader ? { cookie: cookieHeader } : {}),
        ...(authHeader ? { authorization: authHeader } : {}),
      },
    });
    if (!res.ok) return {};
    const data = (await res.json()) as { user?: { id?: string; email?: string; role?: string } };
    if (!data.user?.id || !data.user?.role) return {};
    return {
      "x-user-id": data.user.id,
      "x-user-email": data.user.email ?? "",
      "x-user-role": data.user.role,
    };
  } catch {
    return {};
  }
}

app.all("/api/*", async (request, reply) => {
  const queryIndex = request.url.indexOf("?");
  const pathname = queryIndex >= 0 ? request.url.slice(0, queryIndex) : request.url;
  const [service, ...pathParts] = pathname.slice("/api/".length).split("/");
  const identityUrl = process.env.IDENTITY_URL ?? "http://localhost:4002";
  const serviceConfig: Record<string, { url: string; prefix: string } | undefined> = {
    catalog: { url: process.env.CATALOG_URL ?? "http://localhost:4001", prefix: "" },
    auth: { url: identityUrl, prefix: "auth" },
    offers: { url: process.env.OFFERS_URL ?? "http://localhost:4003", prefix: "offers" },
    news: { url: process.env.NEWS_URL ?? "http://localhost:4004", prefix: "news" },
  };
  const route = service ? serviceConfig[service] : undefined;

  if (!route) {
    return reply.code(404).send({ error: "API route not found" });
  }

  // Every backend exposes its health endpoint at /health, outside its API prefix.
  const isHealthCheck =
    (request.method === "GET" || request.method === "HEAD") &&
    pathParts.length === 1 &&
    pathParts[0] === "health";
  const suffix = isHealthCheck
    ? "health"
    : [route.prefix, ...pathParts].filter(Boolean).join("/");
  const query = queryIndex >= 0 ? request.url.slice(queryIndex) : "";
  const target = `${route.url}/${suffix}${query}`;
  const hasBody = request.method !== "GET" && request.method !== "HEAD" && request.body !== undefined;

  const cookieHeader = typeof request.headers.cookie === "string" ? request.headers.cookie : undefined;
  const authHeader = typeof request.headers.authorization === "string" ? request.headers.authorization : undefined;
  const adminKeyHeader = typeof request.headers["x-admin-key"] === "string" ? request.headers["x-admin-key"] : undefined;

  const internalSecret = process.env.INTERNAL_SERVICE_SECRET?.trim();
  const verifiedUserHeaders =
    service !== "auth" && (cookieHeader || authHeader)
      ? await resolveSessionHeaders(cookieHeader, authHeader, identityUrl)
      : {};

  try {
    const response = await fetch(target, {
      method: request.method,
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
      headers: {
        ...(hasBody ? { "content-type": "application/json" } : {}),
        ...(cookieHeader ? { cookie: cookieHeader } : {}),
        ...(authHeader ? { authorization: authHeader } : {}),
        ...(adminKeyHeader ? { "x-admin-key": adminKeyHeader } : {}),
        ...(internalSecret ? { "x-internal-secret": internalSecret } : {}),
        ...verifiedUserHeaders,
        "x-request-id": request.id,
      },
      ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
    });

    const contentType = response.headers.get("content-type");
    const location = response.headers.get("location");
    const cacheControl = response.headers.get("cache-control");
    const setCookies = response.headers.getSetCookie?.() ?? [];
    if (contentType) reply.header("content-type", contentType);
    if (location) reply.header("location", location);
    if (cacheControl) reply.header("cache-control", cacheControl);
    if (setCookies.length > 0) reply.header("set-cookie", setCookies);
    if (response.status === 204 || response.status === 304) {
      return reply.code(response.status).send();
    }
    const body = await response.text();
    return reply.code(response.status).send(body);
  } catch (error) {
    request.log.error({ err: error, service }, "Upstream service request failed");
    return reply.code(503).send({ error: "A backend service is temporarily unavailable" });
  }
});

const port = Number(process.env.PORT ?? 4000);
await app.listen({ host: "0.0.0.0", port });
