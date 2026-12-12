import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import cookie from "@fastify/cookie";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { Pool } from "pg";

type UserRole = "customer" | "editor" | "moderator" | "administrator";
type SessionUser = { id: string; email: string; role: UserRole; emailVerified: boolean; sessionId: string };
type AuthRequest = FastifyRequest & { user: SessionUser };

const SESSION_COOKIE = "mobiquenza_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const isProduction = process.env.NODE_ENV === "production";

const app = Fastify({ logger: true, trustProxy: true });
await app.register(cookie);

const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL })
  : new Pool();
const jwtSecret = process.env.JWT_SECRET ?? "";
if (Buffer.byteLength(jwtSecret) < 32) {
  throw new Error("JWT_SECRET must be configured with at least 32 bytes");
}

const authAttempts = new Map<string, { count: number; resetAt: number }>();
function checkAuthRateLimit(key: string, maxAttempts = 20, windowMs = 15 * 60_000): boolean {
  const now = Date.now();
  const entry = authAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    authAttempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxAttempts) return false;
  entry.count += 1;
  return true;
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

function hashToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).update(jwtSecret).digest("hex");
}

async function createSession(userId: string): Promise<string> {
  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(rawToken);
  await pool.query(
    `INSERT INTO user_sessions (user_id, token_hash, expires_at)
     VALUES ($1, $2, now() + ($3 || ' seconds')::interval)`,
    [userId, tokenHash, String(SESSION_TTL_SECONDS)],
  );
  return rawToken;
}

function setSessionCookie(reply: FastifyReply, rawToken: string): void {
  reply.setCookie(SESSION_COOKIE, rawToken, {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    path: "/",
  });
}

function extractSessionToken(request: FastifyRequest): string | null {
  const fromCookie = request.cookies?.[SESSION_COOKIE];
  if (typeof fromCookie === "string" && fromCookie.length > 0) return fromCookie;
  const fromHeader = request.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
  return fromHeader ?? null;
}

async function authenticate(request: FastifyRequest, reply: FastifyReply): Promise<boolean> {
  const rawToken = extractSessionToken(request);
  if (!rawToken) {
    reply.code(401).send({ error: "Authentication required" });
    return false;
  }

  const tokenHash = hashToken(rawToken);
  const res = await pool.query<{
    sessionId: string;
    id: string;
    email: string;
    role: UserRole;
    emailVerified: boolean;
  }>(
    `SELECT s.id AS "sessionId", u.id, u.email, u.role, u.email_verified AS "emailVerified"
     FROM user_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1
       AND s.revoked_at IS NULL
       AND s.expires_at > now()`,
    [tokenHash],
  );
  const row = res.rows[0];
  if (!row) {
    reply.code(401).send({ error: "Session expired or invalid" });
    return false;
  }

  pool.query("UPDATE user_sessions SET last_used_at = now() WHERE id = $1", [row.sessionId]).catch(() => undefined);
  (request as AuthRequest).user = row;
  return true;
}

async function initializeDatabase(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer',
      email_verified BOOLEAN NOT NULL DEFAULT false,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'customer';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
    UPDATE users SET role = 'customer' WHERE role = 'user';
    UPDATE users SET role = 'administrator' WHERE role = 'admin';
    ALTER TABLE users ALTER COLUMN role SET DEFAULT 'customer';
    ALTER TABLE users ADD CONSTRAINT users_role_check
      CHECK (role IN ('customer', 'editor', 'moderator', 'administrator'));
    CREATE TABLE IF NOT EXISTS user_sessions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      expires_at TIMESTAMPTZ NOT NULL,
      revoked_at TIMESTAMPTZ,
      last_used_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS user_sessions_user_idx ON user_sessions (user_id);
    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ
    );
    CREATE TABLE IF NOT EXISTS email_verification_tokens (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ
    );
    CREATE TABLE IF NOT EXISTS favorites (
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      phone_slug TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, phone_slug)
    );
    CREATE TABLE IF NOT EXISTS revoked_tokens (
      jti TEXT PRIMARY KEY,
      expires_at TIMESTAMPTZ NOT NULL
    );
    CREATE INDEX IF NOT EXISTS revoked_tokens_exp_idx ON revoked_tokens (expires_at);
    CREATE TABLE IF NOT EXISTS saved_comparisons (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      slugs JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS price_alerts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      phone_slug TEXT NOT NULL,
      target_price_inr INTEGER NOT NULL CHECK (target_price_inr > 0),
      active BOOLEAN NOT NULL DEFAULT true,
      unsubscribe_token TEXT NOT NULL DEFAULT gen_random_uuid()::text,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (user_id, phone_slug)
    );
    CREATE TABLE IF NOT EXISTS user_preferences (
      user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      preferred_brands JSONB NOT NULL DEFAULT '[]'::jsonb,
      preferred_budget_inr INTEGER,
      current_phone_slug TEXT,
      email_alerts_enabled BOOLEAN NOT NULL DEFAULT false,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS saved_news_articles (
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      article_slug TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, article_slug)
    );
    CREATE TABLE IF NOT EXISTS user_news_preferences (
      user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      preferred_categories JSONB NOT NULL DEFAULT '[]'::jsonb,
      preferred_topics JSONB NOT NULL DEFAULT '[]'::jsonb,
      digest_frequency TEXT NOT NULL DEFAULT 'none',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
}

app.get("/health", async () => {
  await pool.query("SELECT 1");
  return { status: "ok", service: "identity" };
});

app.post<{ Body: { email?: string; password?: string } }>("/auth/register", async (request, reply) => {
  if (!checkAuthRateLimit(`reg:${request.ip}`, 10, 15 * 60_000)) {
    return reply.code(429).send({ error: "Too many registration attempts. Try again later." });
  }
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
    const result = await pool.query<{ id: string; email: string; role: UserRole; emailVerified: boolean }>(
      "INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, role, email_verified AS \"emailVerified\"",
      [email, passwordHash],
    );
    const user = result.rows[0];
    if (!user) throw new Error("User insert returned no row");
    const sessionToken = await createSession(user.id);
    setSessionCookie(reply, sessionToken);
    return reply.code(201).send({ user });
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
  if (!checkAuthRateLimit(`login:${request.ip}:${email}`, 15, 15 * 60_000)) {
    return reply.code(429).send({ error: "Too many sign-in attempts. Please wait 15 minutes." });
  }
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || email.length > 254 || !password || password.length > 128) {
    return reply.code(400).send({ error: "Enter a valid email address and a password of 128 characters or fewer" });
  }
  const result = await pool.query<{
    id: string;
    email: string;
    password_hash: string;
    role: UserRole;
    emailVerified: boolean;
  }>(
    "SELECT id, email, password_hash, role, email_verified AS \"emailVerified\" FROM users WHERE email = $1",
    [email],
  );
  const user = result.rows[0];
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    return reply.code(401).send({ error: "Email or password is incorrect" });
  }
  const sessionToken = await createSession(user.id);
  setSessionCookie(reply, sessionToken);
  return { user: { id: user.id, email: user.email, role: user.role, emailVerified: user.emailVerified } };
});

app.get("/auth/me", async (request, reply) => {
  if (!(await authenticate(request, reply))) return;
  const u = (request as AuthRequest).user;
  reply.header("Cache-Control", "no-store");
  return { user: { id: u.id, email: u.email, role: u.role, emailVerified: u.emailVerified } };
});

app.post("/auth/logout", async (request, reply) => {
  const rawToken = extractSessionToken(request);
  if (rawToken) {
    await pool.query("UPDATE user_sessions SET revoked_at = now() WHERE token_hash = $1", [hashToken(rawToken)]);
  }
  clearSessionCookie(reply);
  return reply.code(204).send();
});

app.post("/auth/logout-all", async (request, reply) => {
  if (!(await authenticate(request, reply))) return;
  const user = (request as AuthRequest).user;
  await pool.query("UPDATE user_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL", [user.id]);
  clearSessionCookie(reply);
  return reply.code(204).send();
});

app.get("/auth/export", async (request, reply) => {
  if (!(await authenticate(request, reply))) return;
  const user = (request as AuthRequest).user;
  const [account, favs, comparisons, alerts] = await Promise.all([
    pool.query("SELECT id, email, role, email_verified AS \"emailVerified\", created_at AS \"createdAt\" FROM users WHERE id = $1", [user.id]),
    pool.query("SELECT phone_slug AS \"phoneSlug\", created_at AS \"createdAt\" FROM favorites WHERE user_id = $1 ORDER BY created_at DESC", [user.id]),
    pool.query("SELECT id, title, slugs, created_at AS \"createdAt\" FROM saved_comparisons WHERE user_id = $1 ORDER BY created_at DESC", [user.id]),
    pool.query("SELECT id, phone_slug AS \"phoneSlug\", target_price_inr AS \"targetPriceInr\", active, created_at AS \"createdAt\" FROM price_alerts WHERE user_id = $1 ORDER BY created_at DESC", [user.id]),
  ]);
  reply.header("Cache-Control", "no-store");
  return {
    account: account.rows[0] ?? null,
    favorites: favs.rows,
    savedComparisons: comparisons.rows,
    priceAlerts: alerts.rows,
  };
});

app.delete("/auth/account", async (request, reply) => {
  if (!(await authenticate(request, reply))) return;
  const user = (request as AuthRequest).user;
  await pool.query("UPDATE user_sessions SET revoked_at = now() WHERE user_id = $1", [user.id]);
  await pool.query("DELETE FROM users WHERE id = $1", [user.id]);
  clearSessionCookie(reply);
  return reply.code(204).send();
});

app.get("/auth/favorites", async (request, reply) => {
  if (!(await authenticate(request, reply))) return;
  const user = (request as AuthRequest).user;
  const result = await pool.query<{ phone_slug: string }>(
    "SELECT phone_slug FROM favorites WHERE user_id = $1 ORDER BY created_at DESC",
    [user.id],
  );
  return { items: result.rows.map((row) => row.phone_slug) };
});

app.post<{ Params: { slug: string } }>("/auth/favorites/:slug", async (request, reply) => {
  if (!(await authenticate(request, reply))) return;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(request.params.slug)) {
    return reply.code(400).send({ error: "Invalid phone identifier" });
  }
  const user = (request as AuthRequest).user;
  await pool.query(
    "INSERT INTO favorites (user_id, phone_slug) VALUES ($1, $2) ON CONFLICT DO NOTHING",
    [user.id, request.params.slug],
  );
  return reply.code(204).send();
});

app.delete<{ Params: { slug: string } }>("/auth/favorites/:slug", async (request, reply) => {
  if (!(await authenticate(request, reply))) return;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(request.params.slug)) {
    return reply.code(400).send({ error: "Invalid phone identifier" });
  }
  const user = (request as AuthRequest).user;
  await pool.query("DELETE FROM favorites WHERE user_id = $1 AND phone_slug = $2", [user.id, request.params.slug]);
  return reply.code(204).send();
});

app.get("/auth/comparisons", async (request, reply) => {
  if (!(await authenticate(request, reply))) return;
  const user = (request as AuthRequest).user;
  const res = await pool.query(
    "SELECT id, title, slugs, to_char(created_at, 'YYYY-MM-DD') AS \"createdAt\" FROM saved_comparisons WHERE user_id = $1 ORDER BY created_at DESC",
    [user.id],
  );
  return { items: res.rows };
});

app.post<{ Body: { title?: string; slugs?: string[] } }>("/auth/comparisons", async (request, reply) => {
  if (!(await authenticate(request, reply))) return;
  const user = (request as AuthRequest).user;
  const slugs = Array.isArray(request.body?.slugs) ? request.body.slugs.slice(0, 4) : [];
  if (slugs.length < 2) return reply.code(400).send({ error: "Select at least 2 phones to save a comparison." });
  const title = request.body?.title?.trim().slice(0, 120) || "Saved Comparison";
  const res = await pool.query(
    "INSERT INTO saved_comparisons (user_id, title, slugs) VALUES ($1, $2, $3::jsonb) RETURNING id, title, slugs",
    [user.id, title, JSON.stringify(slugs)],
  );
  return reply.code(201).send(res.rows[0]);
});

app.get("/auth/alerts", async (request, reply) => {
  if (!(await authenticate(request, reply))) return;
  const user = (request as AuthRequest).user;
  const res = await pool.query(
    `SELECT id, phone_slug AS "phoneSlug", target_price_inr AS "targetPriceInr", active,
            to_char(created_at, 'YYYY-MM-DD') AS "createdAt"
     FROM price_alerts WHERE user_id = $1 ORDER BY created_at DESC`,
    [user.id],
  );
  return { items: res.rows };
});

app.post<{ Body: { phoneSlug?: string; targetPriceInr?: number } }>("/auth/alerts", async (request, reply) => {
  if (!(await authenticate(request, reply))) return;
  const user = (request as AuthRequest).user;
  const slug = request.body?.phoneSlug?.trim() ?? "";
  const target = Number(request.body?.targetPriceInr);
  if (!slug || !Number.isInteger(target) || target < 1000) {
    return reply.code(400).send({ error: "Provide a valid phoneSlug and targetPriceInr (>= 1000)." });
  }
  const res = await pool.query(
    `INSERT INTO price_alerts (user_id, phone_slug, target_price_inr, active)
     VALUES ($1, $2, $3, true)
     ON CONFLICT (user_id, phone_slug) DO UPDATE SET target_price_inr = EXCLUDED.target_price_inr, active = true
     RETURNING id, phone_slug AS "phoneSlug", target_price_inr AS "targetPriceInr", active`,
    [user.id, slug, target],
  );
  return reply.code(201).send(res.rows[0]);
});

app.delete<{ Params: { id: string } }>("/auth/alerts/:id", async (request, reply) => {
  if (!(await authenticate(request, reply))) return;
  const user = (request as AuthRequest).user;
  await pool.query("DELETE FROM price_alerts WHERE id = $1 AND user_id = $2", [request.params.id, user.id]);
  return reply.code(204).send();
});

app.get("/auth/preferences", async (request, reply) => {
  if (!(await authenticate(request, reply))) return;
  const user = (request as AuthRequest).user;
  const res = await pool.query(
    `SELECT preferred_brands AS "preferredBrands", preferred_budget_inr AS "preferredBudgetInr",
            current_phone_slug AS "currentPhoneSlug", email_alerts_enabled AS "emailAlertsEnabled"
     FROM user_preferences WHERE user_id = $1`,
    [user.id],
  );
  return res.rows[0] ?? {
    preferredBrands: [],
    preferredBudgetInr: null,
    currentPhoneSlug: null,
    emailAlertsEnabled: false,
  };
});

app.put<{
  Body: {
    preferredBrands?: string[];
    preferredBudgetInr?: number | null;
    currentPhoneSlug?: string | null;
    emailAlertsEnabled?: boolean;
  };
}>("/auth/preferences", async (request, reply) => {
  if (!(await authenticate(request, reply))) return;
  const user = (request as AuthRequest).user;
  const brands = Array.isArray(request.body?.preferredBrands) ? request.body.preferredBrands.slice(0, 12) : [];
  const budget = request.body?.preferredBudgetInr ?? null;
  const currentPhone = request.body?.currentPhoneSlug ?? null;
  const emailAlerts = Boolean(request.body?.emailAlertsEnabled);
  await pool.query(
    `INSERT INTO user_preferences (user_id, preferred_brands, preferred_budget_inr, current_phone_slug, email_alerts_enabled, updated_at)
     VALUES ($1, $2::jsonb, $3, $4, $5, now())
     ON CONFLICT (user_id) DO UPDATE SET
       preferred_brands = EXCLUDED.preferred_brands,
       preferred_budget_inr = EXCLUDED.preferred_budget_inr,
       current_phone_slug = EXCLUDED.current_phone_slug,
       email_alerts_enabled = EXCLUDED.email_alerts_enabled,
       updated_at = now()`,
    [user.id, JSON.stringify(brands), budget, currentPhone, emailAlerts],
  );
  return { preferredBrands: brands, preferredBudgetInr: budget, currentPhoneSlug: currentPhone, emailAlertsEnabled: emailAlerts };
});

app.get("/auth/news/saved", async (request, reply) => {
  if (!(await authenticate(request, reply))) return;
  const user = (request as AuthRequest).user;
  const res = await pool.query<{ article_slug: string }>(
    "SELECT article_slug FROM saved_news_articles WHERE user_id = $1 ORDER BY created_at DESC",
    [user.id],
  );
  return { items: res.rows.map((r) => r.article_slug) };
});

app.post<{ Params: { slug: string } }>("/auth/news/saved/:slug", async (request, reply) => {
  if (!(await authenticate(request, reply))) return;
  const user = (request as AuthRequest).user;
  await pool.query(
    "INSERT INTO saved_news_articles (user_id, article_slug) VALUES ($1, $2) ON CONFLICT DO NOTHING",
    [user.id, request.params.slug],
  );
  return reply.code(204).send();
});

app.delete<{ Params: { slug: string } }>("/auth/news/saved/:slug", async (request, reply) => {
  if (!(await authenticate(request, reply))) return;
  const user = (request as AuthRequest).user;
  await pool.query("DELETE FROM saved_news_articles WHERE user_id = $1 AND article_slug = $2", [
    user.id,
    request.params.slug,
  ]);
  return reply.code(204).send();
});

app.delete<{ Params: { id: string } }>("/auth/comparisons/:id", async (request, reply) => {
  if (!(await authenticate(request, reply))) return;
  const user = (request as AuthRequest).user;
  await pool.query("DELETE FROM saved_comparisons WHERE id = $1 AND user_id = $2", [request.params.id, user.id]);
  return reply.code(204).send();
});

app.post<{ Body: { email?: string } }>("/auth/password/forgot", async (request, reply) => {
  if (!checkAuthRateLimit(`forgot:${request.ip}`, 10, 15 * 60_000)) {
    return reply.code(429).send({ error: "Too many password reset requests. Try again later." });
  }
  const email = typeof request.body?.email === "string" ? request.body.email.trim().toLowerCase() : "";
  if (email) {
    const userRes = await pool.query<{ id: string }>("SELECT id FROM users WHERE email = $1", [email]);
    const user = userRes.rows[0];
    if (user) {
      const rawToken = randomBytes(32).toString("base64url");
      const tokenHash = createHash("sha256").update(rawToken).digest("hex");
      await pool.query(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, now() + interval '30 minutes')`,
        [user.id, tokenHash],
      );
      // Delivery requires EMAIL_PROVIDER_API_KEY; never log rawToken.
    }
  }
  return {
    message: "If an account with that email exists, password recovery instructions have been queued.",
    emailDeliveryConfigured: Boolean(process.env.EMAIL_PROVIDER_API_KEY?.trim()),
  };
});

app.post<{ Body: { token?: string; newPassword?: string } }>("/auth/password/reset", async (request, reply) => {
  const rawToken = typeof request.body?.token === "string" ? request.body.token.trim() : "";
  const newPassword = typeof request.body?.newPassword === "string" ? request.body.newPassword : "";
  if (!rawToken || newPassword.length < 12 || newPassword.length > 128) {
    return reply.code(400).send({ error: "Provide a valid reset token and a new password (12-128 characters)." });
  }
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  const tokenRes = await pool.query<{ id: string; user_id: string }>(
    `SELECT id, user_id FROM password_reset_tokens
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()`,
    [tokenHash],
  );
  const record = tokenRes.rows[0];
  if (!record) {
    return reply.code(400).send({ error: "Reset token is invalid or expired." });
  }
  const passwordHash = await hashPassword(newPassword);
  await pool.query("UPDATE users SET password_hash = $1 WHERE id = $2", [passwordHash, record.user_id]);
  await pool.query("UPDATE password_reset_tokens SET used_at = now() WHERE id = $1", [record.id]);
  await pool.query("UPDATE user_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL", [record.user_id]);
  clearSessionCookie(reply);
  return { message: "Password updated and existing sessions revoked." };
});

app.post("/auth/email/verification/request", async (request, reply) => {
  if (!(await authenticate(request, reply))) return;
  const user = (request as AuthRequest).user;
  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  await pool.query(
    `INSERT INTO email_verification_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, now() + interval '24 hours')`,
    [user.id, tokenHash],
  );
  return {
    message: "Email verification request recorded.",
    emailDeliveryConfigured: Boolean(process.env.EMAIL_PROVIDER_API_KEY?.trim()),
  };
});

app.post<{ Body: { token?: string } }>("/auth/email/verification/confirm", async (request, reply) => {
  const rawToken = typeof request.body?.token === "string" ? request.body.token.trim() : "";
  if (!rawToken) {
    return reply.code(400).send({ error: "Verification token is required." });
  }
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  const res = await pool.query<{ id: string; user_id: string }>(
    `SELECT id, user_id FROM email_verification_tokens
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()`,
    [tokenHash],
  );
  const record = res.rows[0];
  if (!record) {
    return reply.code(400).send({ error: "Verification token is invalid or expired." });
  }
  await pool.query("UPDATE users SET email_verified = true WHERE id = $1", [record.user_id]);
  await pool.query("UPDATE email_verification_tokens SET used_at = now() WHERE id = $1", [record.id]);
  return { verified: true };
});

app.addHook("onClose", async () => pool.end());

await initializeDatabase();
await app.listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 4002) });
