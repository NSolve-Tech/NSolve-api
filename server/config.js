import dotenv from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");

dotenv.config({ path: resolve(projectDirectory, ".env") });

function readPositiveInteger(value, name, fallback) {
  const parsed = Number(value ?? fallback);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return parsed;
}

function readTrustProxy(value, isVercel) {
  if (value === undefined || value === "") return isVercel ? 1 : false;
  if (typeof value !== "string") {
    throw new Error("TRUST_PROXY must be false or a numeric proxy hop count.");
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === "false") return false;
  if (normalized === "true") {
    if (isVercel) return 1;
    throw new Error(
      "TRUST_PROXY=true is unsafe. Use a numeric proxy hop count for a known proxy topology.",
    );
  }
  if (!/^\d+$/.test(normalized)) {
    throw new Error("TRUST_PROXY must be false or a numeric proxy hop count.");
  }
  const hops = Number(normalized);
  if (!Number.isSafeInteger(hops)) {
    throw new Error("TRUST_PROXY must be a safe integer.");
  }
  return hops === 0 ? false : hops;
}

export function loadConfig(env = process.env) {
  const jwtSecret = env.JWT_SECRET;
  if (typeof jwtSecret !== "string" || Buffer.byteLength(jwtSecret) < 32) {
    throw new Error("JWT_SECRET must contain at least 32 bytes.");
  }

  const sameSite = (env.COOKIE_SAME_SITE ?? "Lax").toLowerCase();
  if (!["lax", "strict", "none"].includes(sameSite)) {
    throw new Error("COOKIE_SAME_SITE must be Lax, Strict, or None.");
  }

  const nodeEnv = env.NODE_ENV ?? "development";
  const seedValue = env.SEED_DEMO_DATA;
  if (seedValue !== undefined && seedValue !== "true" && seedValue !== "false") {
    throw new Error("SEED_DEMO_DATA must be true or false.");
  }
  const seedDemoData = seedValue === undefined
    ? nodeEnv !== "production"
    : seedValue === "true";
  if (env.COOKIE_SECURE !== undefined &&
      env.COOKIE_SECURE !== "true" && env.COOKIE_SECURE !== "false") {
    throw new Error("COOKIE_SECURE must be true or false.");
  }
  const secureCookie = env.COOKIE_SECURE
    ? env.COOKIE_SECURE === "true"
    : nodeEnv === "production";
  if (nodeEnv === "production" && !secureCookie) {
    throw new Error("COOKIE_SECURE must be true in production.");
  }
  if (sameSite === "none" && !secureCookie) {
    throw new Error("COOKIE_SAME_SITE=None requires COOKIE_SECURE=true.");
  }

  if (nodeEnv === "production" && !env.FRONTEND_ORIGINS) {
    throw new Error("FRONTEND_ORIGINS must be configured in production.");
  }

  const database = {
    host: env.DATABASE_HOST ?? "localhost",
    port: readPositiveInteger(env.DATABASE_PORT, "DATABASE_PORT", 5432),
    name: env.DATABASE_NAME ?? "nsolve",
    user: env.DATABASE_USER ?? "postgres",
    password: env.DATABASE_PASSWORD ?? "",
    url: env.DATABASE_URL,
    ssl: env.DATABASE_SSL === "true",
    max: readPositiveInteger(env.DATABASE_POOL_MAX, "DATABASE_POOL_MAX", 10),
  };
  if (database.url && !/^postgres(?:ql)?:\/\//i.test(database.url)) {
    throw new Error(
      "DATABASE_URL must be a PostgreSQL connection string; SQLite files are no longer supported.",
    );
  }
  if (!database.url && (!database.host || !database.name || !database.user)) {
    throw new Error("DATABASE_HOST, DATABASE_NAME, and DATABASE_USER are required.");
  }
  if (!database.url && !database.password) {
    throw new Error("Set DATABASE_PASSWORD or DATABASE_URL for PostgreSQL.");
  }
  if (nodeEnv === "production" && !database.url && !database.ssl) {
    throw new Error("Production PostgreSQL requires DATABASE_SSL=true.");
  }

  const port = readPositiveInteger(env.PORT, "PORT", 3001);
  const host = env.HOST ?? "0.0.0.0";
  const apiUrl = env.API_URL ?? `http://localhost:${port}`;
  const superAdminEmail = (env.SUPER_ADMIN_EMAIL ?? "").trim().toLowerCase();
  const schoolApplicationNotifyEmail =
    (env.SCHOOL_APPLICATION_NOTIFY_EMAIL ?? superAdminEmail).trim().toLowerCase();
  const emailFrom = (env.EMAIL_FROM ?? "").trim();
  const publicAppUrl = (env.PUBLIC_APP_URL ?? "").replace(/\/+$/, "");
  if (nodeEnv === "production" && !superAdminEmail) {
    throw new Error("SUPER_ADMIN_EMAIL must be configured in production.");
  }
  if (superAdminEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(superAdminEmail)) {
    throw new Error("SUPER_ADMIN_EMAIL must be a valid email address.");
  }
  if (schoolApplicationNotifyEmail &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(schoolApplicationNotifyEmail)) {
    throw new Error("SCHOOL_APPLICATION_NOTIFY_EMAIL must be a valid email address.");
  }
  if (env.RESEND_API_KEY && !emailFrom) {
    throw new Error("EMAIL_FROM must be configured when RESEND_API_KEY is set.");
  }
  if (publicAppUrl) {
    let parsedPublicAppUrl;
    try {
      parsedPublicAppUrl = new URL(publicAppUrl);
    } catch {
      throw new Error("PUBLIC_APP_URL must be an absolute URL.");
    }
    if (!["http:", "https:"].includes(parsedPublicAppUrl.protocol) ||
        parsedPublicAppUrl.origin !== publicAppUrl) {
      throw new Error("PUBLIC_APP_URL must contain only an origin.");
    }
  }
  if (nodeEnv === "production" &&
      (!env.RESEND_API_KEY || !emailFrom || !publicAppUrl)) {
    throw new Error("RESEND_API_KEY, EMAIL_FROM, and PUBLIC_APP_URL must be configured in production.");
  }
  const frontendOrigins = (env.FRONTEND_ORIGINS ?? "http://localhost:5173,http://localhost:5174")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (frontendOrigins.length === 0) {
    throw new Error("FRONTEND_ORIGINS must contain at least one origin.");
  }
  for (const origin of frontendOrigins) {
    let parsedOrigin;
    try {
      parsedOrigin = new URL(origin);
    } catch {
      throw new Error(`Invalid frontend origin: ${origin}`);
    }
    if (!["http:", "https:"].includes(parsedOrigin.protocol) || parsedOrigin.origin !== origin) {
      throw new Error(`FRONTEND_ORIGINS must contain origins without paths: ${origin}`);
    }
  }

  return {
    apiUrl,
    database,
    frontendOrigins,
    host,
    jwtExpiresInSeconds: readPositiveInteger(
      env.JWT_EXPIRES_IN_SECONDS,
      "JWT_EXPIRES_IN_SECONDS",
      14 * 24 * 60 * 60,
    ),
    jwtSecret,
    nodeEnv,
    seedDemoData,
    port,
    publicAppUrl,
    resendApiKey: env.RESEND_API_KEY ?? "",
    schoolApplicationNotifyEmail,
    schoolApplicationRateLimitMax: readPositiveInteger(
      env.SCHOOL_APPLICATION_RATE_LIMIT_MAX,
      "SCHOOL_APPLICATION_RATE_LIMIT_MAX",
      5,
    ),
    schoolApplicationRateLimitWindowMs: readPositiveInteger(
      env.SCHOOL_APPLICATION_RATE_LIMIT_WINDOW_MS,
      "SCHOOL_APPLICATION_RATE_LIMIT_WINDOW_MS",
      60 * 60 * 1000,
    ),
    secureCookie,
    superAdminEmail,
    emailFrom,
    cookieSameSite: sameSite[0].toUpperCase() + sameSite.slice(1),
    authRateLimitWindowMs: readPositiveInteger(
      env.AUTH_RATE_LIMIT_WINDOW_MS,
      "AUTH_RATE_LIMIT_WINDOW_MS",
      15 * 60 * 1000,
    ),
    authRateLimitMax: readPositiveInteger(
      env.AUTH_RATE_LIMIT_MAX,
      "AUTH_RATE_LIMIT_MAX",
      20,
    ),
    trustProxy: readTrustProxy(env.TRUST_PROXY, env.VERCEL === "1"),
  };
}
