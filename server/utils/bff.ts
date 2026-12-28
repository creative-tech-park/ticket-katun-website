import type { H3Event } from 'h3'

/**
 * Backend-for-frontend helpers. The browser never sees an API token: login responses carry
 * `auth.token`, which we move into an HttpOnly cookie and strip from the JSON. Every /api/v1 call
 * from the browser goes through this server, which attaches the token as a Bearer header.
 */
export const SESSION_COOKIE = 'tk_session'
export const ADMIN_COOKIE = 'tk_session_admin'
/** Random id of this browser, set when somebody gives a phone number on a ticket page. */
export const DEVICE_COOKIE = 'tk_dev'

const FORWARD_REQ = ['content-type', 'x-organization-id', 'x-order-token', 'x-queue-token', 'accept-language', 'user-agent', 'x-request-id']
const FORWARD_RES = ['content-type', 'content-disposition', 'cache-control', 'x-request-id', 'retry-after', 'x-robots-tag']

export function apiOrigin(): string {
  const c = useRuntimeConfig()
  return (c.apiInternal || c.public.apiBase).replace(/\/$/, '')
}

/** Client IP: a configured trusted header (e.g. cf-connecting-ip behind Cloudflare), else the socket. */
export function clientIp(event: H3Event): string {
  const trusted = String(useRuntimeConfig().trustIpHeader || '').toLowerCase()
  if (trusted) {
    const v = getHeader(event, trusted)
    if (v) return v.split(',')[0]!.trim()
  }
  const socket = event.node.req.socket?.remoteAddress
  if (socket) return socket.replace(/^::ffff:/, '')
  // Internal SSR call (no socket): the original request's forwarded address.
  return (getHeader(event, 'x-forwarded-for') || '').split(',')[0]!.trim() || '127.0.0.1'
}

export function secureCookies(event: H3Event): boolean {
  const proto = getHeader(event, 'x-forwarded-proto') || ''
  return proto === 'https' || String(useRuntimeConfig().public.siteUrl).startsWith('https://')
}

export function setSession(event: H3Event, name: string, token: string, expiresAt?: string) {
  const maxAge = expiresAt ? Math.max(60, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)) : 60 * 60 * 12
  setCookie(event, name, token, { httpOnly: true, sameSite: 'lax', secure: secureCookies(event), path: '/', maxAge })
  // Non-secret hint so the page knows a session exists without probing /auth/me (no token inside).
  if (name === SESSION_COOKIE) setCookie(event, 'tk_in', '1', { httpOnly: false, sameSite: 'lax', secure: secureCookies(event), path: '/', maxAge })
}

export function dropSession(event: H3Event, name: string) {
  deleteCookie(event, name, { httpOnly: true, sameSite: 'lax', secure: secureCookies(event), path: '/' })
  if (name === SESSION_COOKIE) deleteCookie(event, 'tk_in', { path: '/' })
}

export function upstreamHeaders(event: H3Event): Record<string, string> {
  const h: Record<string, string> = { accept: 'application/json' }
  for (const k of FORWARD_REQ) {
    const v = getHeader(event, k)
    if (v) h[k] = v
  }
  // Gate/seller PWA sends its own device-bound token; browsers use the session cookie.
  const auth = getHeader(event, 'authorization')
  const token = getCookie(event, SESSION_COOKIE)
  if (auth) h.authorization = auth
  else if (token) h.authorization = 'Bearer ' + token
  h['x-forwarded-for'] = clientIp(event)
  h['x-forwarded-proto'] = secureCookies(event) ? 'https' : 'http'
  // Ticket pages: which browser this is, so a phone number is asked for once per device.
  const device = getCookie(event, DEVICE_COOKIE)
  if (device && /\/public\/verify/.test(event.path)) h['x-tk-device'] = device
  // Visitor IP for the API's rate limits, signed with the shared secret (ignored by the API without it).
  const secret = String(useRuntimeConfig().bffSecret || '')
  if (secret) {
    h['x-tk-bff'] = secret
    h['x-tk-client-ip'] = clientIp(event)
  }
  return h
}

export function copyResponseHeaders(event: H3Event, res: Response) {
  for (const k of FORWARD_RES) {
    const v = res.headers.get(k)
    if (v) setResponseHeader(event, k, v)
  }
}

// ---- Tiny in-process cache for public GETs (event pages, listings, search) ----------------------

interface Entry { at: number; status: number; body: string; type: string }
const cache = new Map<string, Entry>()
const FRESH_MS = 20_000
const STALE_MS = 120_000
const MAX = 800
async function fetchEntry(url: string, headers: Record<string, string>): Promise<Entry> {
  const res = await fetch(url, { headers })
  const entry = { at: Date.now(), status: res.status, body: await res.text(), type: res.headers.get('content-type') || 'application/json' }
  if (res.status === 200) {
    if (cache.size >= MAX) cache.delete(cache.keys().next().value!)
    cache.set(url, entry)
  }
  return entry
}

/**
 * Stale-while-revalidate: fresh for 20 s, served stale up to 2 min while refreshing.
 *
 * Only finished entries (plain strings) are shared between requests. On Cloudflare Workers a request
 * must never await a fetch started by another request, and background work must be handed to
 * waitUntil or it is cancelled when the response is sent (that left a dead shared promise behind and
 * every later request for the same URL failed with 500).
 */
export async function cachedPublicGet(url: string, headers: Record<string, string>, waitUntil?: (p: Promise<unknown>) => void): Promise<Entry> {
  const hit = cache.get(url)
  const age = hit ? Date.now() - hit.at : Infinity
  if (hit && age < FRESH_MS) return hit
  if (hit && age < STALE_MS) {
    const refresh = fetchEntry(url, headers).catch(() => hit)
    if (waitUntil) waitUntil(refresh)
    return hit
  }
  try {
    return await fetchEntry(url, headers)
  } catch {
    if (hit) return hit
    return { at: Date.now(), status: 502, body: JSON.stringify({ error: { code: 'UPSTREAM_DOWN', message: 'The service is not reachable. Try again in a moment.', details: {} } }), type: 'application/json' }
  }
}
