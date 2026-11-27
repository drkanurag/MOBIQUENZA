import cors from "@fastify/cors";
import Fastify from "fastify";

const app = Fastify({ logger: true, trustProxy: true });

const allowedOrigins = process.env.WEB_ORIGIN
  ?.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

await app.register(cors, {
  origin: allowedOrigins?.length ? allowedOrigins : ["http://localhost:5173"],
  methods: ["GET", "POST", "DELETE", "OPTIONS"],
});

app.get("/health", async () => ({ status: "ok", service: "api-gateway" }));

app.all("/api/*", async (request, reply) => {
  const queryIndex = request.url.indexOf("?");
  const pathname = queryIndex >= 0 ? request.url.slice(0, queryIndex) : request.url;
  const [service, ...pathParts] = pathname.slice("/api/".length).split("/");
  const serviceConfig: Record<string, { url: string; prefix: string } | undefined> = {
    catalog: { url: process.env.CATALOG_URL ?? "http://localhost:4001", prefix: "" },
    auth: { url: process.env.IDENTITY_URL ?? "http://localhost:4002", prefix: "auth" },
    offers: { url: process.env.OFFERS_URL ?? "http://localhost:4003", prefix: "offers" },
  };
  const route = service ? serviceConfig[service] : undefined;

  if (!route) {
    return reply.code(404).send({ error: "API route not found" });
  }

  const suffix = [route.prefix, ...pathParts].filter(Boolean).join("/");
  const query = queryIndex >= 0 ? request.url.slice(queryIndex) : "";
  const target = `${route.url}/${suffix}${query}`;
  const hasBody = request.method !== "GET" && request.method !== "HEAD" && request.body !== undefined;

  try {
    const response = await fetch(target, {
      method: request.method,
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
      headers: {
        ...(hasBody ? { "content-type": "application/json" } : {}),
        ...(request.headers.authorization
          ? { authorization: request.headers.authorization }
          : {}),
        "x-request-id": request.id,
      },
      ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
    });

    const contentType = response.headers.get("content-type");
    const location = response.headers.get("location");
    if (contentType) reply.header("content-type", contentType);
    if (location) reply.header("location", location);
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
