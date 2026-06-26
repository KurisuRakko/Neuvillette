import type { IncomingMessage } from "node:http";
import { randomUUID } from "node:crypto";
import { parse as parseCookieHeader } from "cookie";
import type { FastifyReply, FastifyRequest } from "fastify";
import { jwtVerify, SignJWT, type JWTPayload } from "jose";
import type { AppConfig, SessionUser } from "./types.js";

export const SESSION_COOKIE = "neuvillette_session";
export const AUTH_STATE_COOKIE = "neuvillette_auth_state";

declare module "fastify" {
  interface FastifyRequest {
    user?: SessionUser;
    session?: AppSession;
  }
}

type SessionClaims = JWTPayload & {
  sid?: string;
  email?: string;
  name?: string;
  picture?: string;
};

type TransportClaims = JWTPayload & {
  sid?: string;
  purpose?: string;
};

type AuthStateClaims = JWTPayload & {
  purpose?: string;
  state?: string;
};

export type PriestessTokens = {
  accessToken: string;
  accessExpiresAt: number;
  refreshToken: string;
  refreshExpiresAt?: number;
  tokenType: string;
};

export type AppSession = {
  id: string;
  user: SessionUser;
  priestess?: PriestessTokens;
  createdAt: number;
  updatedAt: number;
};

const sessions = new Map<string, AppSession>();
const transportTokenPurpose = "bare-transport";
const authStatePurpose = "priestess-auth-state";
const authStateMaxAgeSeconds = 5 * 60;

function secretKey(config: AppConfig): Uint8Array {
  return new TextEncoder().encode(config.sessionSecret);
}

function cookieOptions(config: AppConfig, maxAge: number) {
  return {
    httpOnly: true,
    secure: config.secureCookies,
    sameSite: "lax" as const,
    path: "/",
    maxAge
  };
}

function authStateCookieOptions(config: AppConfig, maxAge: number) {
  return {
    ...cookieOptions(config, maxAge),
    path: "/auth"
  };
}

export async function signSessionUser(
  session: AppSession,
  config: AppConfig
): Promise<string> {
  return new SignJWT({
    sid: session.id,
    email: session.user.email,
    name: session.user.name,
    picture: session.user.picture
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(session.user.id)
    .setIssuedAt()
    .setExpirationTime(`${config.sessionMaxAgeSeconds}s`)
    .sign(secretKey(config));
}

export async function verifySessionToken(
  token: string | undefined,
  config: AppConfig
): Promise<AppSession | null> {
  if (!token) return null;

  try {
    const { payload } = await jwtVerify<SessionClaims>(token, secretKey(config));
    if (!payload.sub || typeof payload.sid !== "string") return null;

    const stored = sessions.get(payload.sid);
    if (stored) return stored;

    return null;
  } catch {
    return null;
  }
}

export async function signTransportToken(
  session: AppSession,
  config: AppConfig
): Promise<string> {
  return new SignJWT({
    sid: session.id,
    purpose: transportTokenPurpose
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(session.user.id)
    .setIssuedAt()
    .setExpirationTime(`${config.sessionMaxAgeSeconds}s`)
    .sign(secretKey(config));
}

async function signAuthState(state: string, config: AppConfig): Promise<string> {
  return new SignJWT({
    purpose: authStatePurpose,
    state
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(config.priestess.appId)
    .setIssuedAt()
    .setExpirationTime(`${authStateMaxAgeSeconds}s`)
    .sign(secretKey(config));
}

async function verifyAuthStateToken(
  token: string | undefined,
  expectedState: string,
  config: AppConfig
): Promise<boolean> {
  if (!token || !expectedState) return false;

  try {
    const { payload } = await jwtVerify<AuthStateClaims>(
      token,
      secretKey(config)
    );
    return (
      payload.purpose === authStatePurpose &&
      payload.sub === config.priestess.appId &&
      payload.state === expectedState
    );
  } catch {
    return false;
  }
}

export async function setAuthStateCookie(
  reply: FastifyReply,
  state: string,
  config: AppConfig
): Promise<void> {
  reply.setCookie(
    AUTH_STATE_COOKIE,
    await signAuthState(state, config),
    authStateCookieOptions(config, authStateMaxAgeSeconds)
  );
}

export async function consumeAuthStateCookie(
  request: FastifyRequest,
  reply: FastifyReply,
  expectedState: string,
  config: AppConfig
): Promise<boolean> {
  const valid = await verifyAuthStateToken(
    request.cookies[AUTH_STATE_COOKIE],
    expectedState,
    config
  );
  clearAuthStateCookie(reply, config);
  return valid;
}

export function clearAuthStateCookie(reply: FastifyReply, config: AppConfig): void {
  reply.clearCookie(AUTH_STATE_COOKIE, authStateCookieOptions(config, 0));
}

export async function verifyTransportToken(
  token: string | null | undefined,
  config: AppConfig
): Promise<AppSession | null> {
  if (!token) return null;

  try {
    const { payload } = await jwtVerify<TransportClaims>(
      token,
      secretKey(config)
    );
    if (
      payload.purpose !== transportTokenPurpose ||
      !payload.sub ||
      typeof payload.sid !== "string"
    ) {
      return null;
    }

    const stored = sessions.get(payload.sid);
    if (!stored || stored.user.id !== payload.sub) return null;
    return stored;
  } catch {
    return null;
  }
}

export async function setSessionCookie(
  reply: FastifyReply,
  session: AppSession,
  config: AppConfig
): Promise<void> {
  sessions.set(session.id, session);
  const token = await signSessionUser(session, config);
  reply.setCookie(
    SESSION_COOKIE,
    token,
    cookieOptions(config, config.sessionMaxAgeSeconds)
  );
}

export async function createSession(
  reply: FastifyReply,
  user: SessionUser,
  config: AppConfig,
  priestess?: PriestessTokens
): Promise<AppSession> {
  const now = Date.now();
  const session: AppSession = {
    id: randomUUID(),
    user,
    priestess,
    createdAt: now,
    updatedAt: now
  };

  await setSessionCookie(reply, session, config);
  return session;
}

export async function updateSession(
  reply: FastifyReply,
  session: AppSession,
  config: AppConfig
): Promise<void> {
  session.updatedAt = Date.now();
  await setSessionCookie(reply, session, config);
}

export function deleteSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

/**
 * 定期清理过期会话，防止内存无限增长。
 * 会话在 cookie maxAge 过期后可能仍留在 Map 中；
 * 此函数移除超过 maxAgeSeconds + 5 分钟宽限期的陈旧条目。
 */
export function startSessionCleanup(
  config: AppConfig,
  intervalMs = 60_000
): NodeJS.Timeout {
  const graceMs = 5 * 60 * 1000;
  const maxAgeMs = config.sessionMaxAgeSeconds * 1000;

  return setInterval(() => {
    const now = Date.now();
    for (const [id, session] of sessions) {
      if (now - session.updatedAt > maxAgeMs + graceMs) {
        sessions.delete(id);
      }
    }
  }, intervalMs).unref();
}

export function clearSessionCookies(reply: FastifyReply, config: AppConfig): void {
  reply.clearCookie(SESSION_COOKIE, cookieOptions(config, 0));
}

export async function readSessionFromRequest(
  request: FastifyRequest,
  config: AppConfig
): Promise<AppSession | null> {
  return verifySessionToken(request.cookies[SESSION_COOKIE], config);
}

export async function readUserFromRequest(
  request: FastifyRequest,
  config: AppConfig
): Promise<SessionUser | null> {
  return (await readSessionFromRequest(request, config))?.user || null;
}

export async function readSessionFromRawRequest(
  request: IncomingMessage,
  config: AppConfig
): Promise<AppSession | null> {
  const cookies = parseCookieHeader(request.headers.cookie || "");
  return verifySessionToken(cookies[SESSION_COOKIE], config);
}

export async function readUserFromRawRequest(
  request: IncomingMessage,
  config: AppConfig
): Promise<SessionUser | null> {
  return (await readSessionFromRawRequest(request, config))?.user || null;
}

export function buildRequireUser(config: AppConfig) {
  return async function requireUser(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    const session = await readSessionFromRequest(request, config);
    if (!session) {
      reply.status(401).send({ error: "authentication_required" });
      return;
    }

    request.session = session;
    request.user = session.user;
  };
}
