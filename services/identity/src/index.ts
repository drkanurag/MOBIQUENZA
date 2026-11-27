import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import Fastify, { type FastifyRequest } from "fastify";
import { Pool } from "pg";

type TokenPayload = { sub: string; email: string; exp: number };
type AuthRequest = FastifyRequest & { user: TokenPayload };

const app = Fastify({ logger: true });
const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL })
  : new Pool();
const jwtSecret = process.env.JWT_SECRET ?? "";
if (Buffer.byteLength(jwtSecret) < 32) {
  throw new Error("JWT_SECRET must be configured with at least 32 bytes");
}

function hashPassword(password: string, salt = randomBytes(16).toString("hex")): Promise<string> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(`${salt}:${derivedKey.toString("hex")}`);
    });
  });
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex) return false;
  const actual = Buffer.from(await hashPassword(password, salt).then((value) => value.split(":")[1] ?? ""), "hex");
  const expected = Buffer.from(expectedHex, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function createToken(user: { id: string; email: string }): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({ sub: user.id, email: user.email, exp: Math.floor(Date.now() / 1000) + 60 * 60 * 12 }),
  ).toString("base64url");
  const content = `${header}.${payload}`;
  const signature = createHmac("sha256", jwtSecret).update(content).digest("base64url");
  return `${content}.${signature}`;
}

function authenticate(request: FastifyRequest, reply: { code: (status: number) => { send: (body: object) => unknown } }): boolean {
  const token = request.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) {
    reply.code(401).send({ error: "Authentication required" });
    return false;
  }

  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    reply.code(401).send({ error: "Invalid access token" });
    return false;
  }
  const [header, payload, signature] = parts as [string, string, string];

  const expected = createHmac("sha256", jwtSecret).update(`${header}.${payload}`).digest();
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    reply.code(401).send({ error: "Invalid access token" });
    return false;
  }

  try {
    const parsedHeader = JSON.parse(Buffer.from(header, "base64url").toString("utf8")) as { alg?: string };
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as TokenPayload;
    if (
      parsedHeader.alg !== "HS256" ||
      !parsed.sub ||
      !parsed.email ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= Math.floor(Date.now() / 1000)
    ) {
      reply.code(401).send({ error: "Expired access token" });
      return false;
    }
    (request as AuthRequest).user = parsed;
    return true;
  } catch {
    reply.code(401).send({ error: "Invalid access token" });
    return false;
  }
}

async function initializeDatabase(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS favorites (
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      phone_slug TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, phone_slug)
    );
  `);
}

app.get("/health", async () => {
  await pool.query("SELECT 1");
  return { status: "ok", service: "identity" };
});

app.post<{ Body: { email?: string; password?: string } }>("/auth/register", async (request, reply) => {
  const body = request.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return reply.code(400).send({ error: "Email and password are required" });
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return reply.code(400).send({ error: "Enter a valid email address" });
  }
  if (!password || password.length < 12 || password.length > 128) {
    return reply.code(400).send({ error: "Password must be between 12 and 128 characters" });
  }

  try {
    const passwordHash = await hashPassword(password);
    const result = await pool.query<{ id: string; email: string }>(
      "INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email",
      [email, passwordHash],
    );
    const user = result.rows[0];
    if (!user) throw new Error("User insert returned no row");
    return reply.code(201).send({ token: createToken(user), user });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
      return reply.code(409).send({ error: "An account with this email already exists" });
    }
    throw error;
  }
});

app.post<{ Body: { email?: string; password?: string } }>("/auth/login", async (request, reply) => {
  const body = request.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return reply.code(400).send({ error: "Email and password are required" });
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || email.length > 254 || !password || password.length > 128) {
    return reply.code(400).send({ error: "Enter a valid email address and a password of 128 characters or fewer" });
  }
  const result = await pool.query<{ id: string; email: string; password_hash: string }>(
    "SELECT id, email, password_hash FROM users WHERE email = $1",
    [email],
  );
  const user = result.rows[0];
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    return reply.code(401).send({ error: "Email or password is incorrect" });
  }
  return { token: createToken(user), user: { id: user.id, email: user.email } };
});

app.get("/auth/me", async (request, reply) => {
  if (!authenticate(request, reply)) return;
  return { user: (request as AuthRequest).user };
});

app.get("/auth/favorites", async (request, reply) => {
  if (!authenticate(request, reply)) return;
  const user = (request as AuthRequest).user;
  const result = await pool.query<{ phone_slug: string }>(
    "SELECT phone_slug FROM favorites WHERE user_id = $1 ORDER BY created_at DESC",
    [user.sub],
  );
  return { items: result.rows.map((row) => row.phone_slug) };
});

app.post<{ Params: { slug: string } }>("/auth/favorites/:slug", async (request, reply) => {
  if (!authenticate(request, reply)) return;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(request.params.slug)) {
    return reply.code(400).send({ error: "Invalid phone identifier" });
  }
  const user = (request as AuthRequest).user;
  await pool.query(
    "INSERT INTO favorites (user_id, phone_slug) VALUES ($1, $2) ON CONFLICT DO NOTHING",
    [user.sub, request.params.slug],
  );
  return reply.code(204).send();
});

app.delete<{ Params: { slug: string } }>("/auth/favorites/:slug", async (request, reply) => {
  if (!authenticate(request, reply)) return;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(request.params.slug)) {
    return reply.code(400).send({ error: "Invalid phone identifier" });
  }
  const user = (request as AuthRequest).user;
  await pool.query("DELETE FROM favorites WHERE user_id = $1 AND phone_slug = $2", [user.sub, request.params.slug]);
  return reply.code(204).send();
});

app.addHook("onClose", async () => pool.end());

await initializeDatabase();
await app.listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 4002) });
