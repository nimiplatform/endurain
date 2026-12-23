import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const ENDURAIN_PROXY_PREFIX = '/_endurain_proxy';
export const ENDURAIN_USER_CONFIRMED_HEADER = 'x-endurain-user-confirmed';

const MAX_REDIRECT_HOPS = 3;
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'POST', 'PATCH', 'DELETE']);

const CREDENTIAL_REQUEST_HEADERS = ['authorization', 'cookie', 'x-api-key'] as const;
const METHOD_OVERRIDE_HEADERS = [
  'x-http-method-override',
  'x-http-method',
  'x-method-override',
] as const;
const METHOD_OVERRIDE_QUERY_KEYS = new Set(['_method', 'method']);

const FORWARDED_REQUEST_HEADERS = [
  'accept',
  'accept-language',
  'cache-control',
  'content-type',
  'idempotency-key',
  'if-match',
  'if-modified-since',
  'if-none-match',
] as const;

const CREDENTIAL_QUERY_KEYS = new Set([
  'access_token',
  'api_key',
  'apikey',
  'auth',
  'key',
  'password',
  'secret',
  'session',
  'token',
]);

const STRIPPED_RESPONSE_HEADERS = new Set([
  'clear-site-data',
  'connection',
  'content-security-policy',
  'content-security-policy-report-only',
  'keep-alive',
  'location',
  'proxy-authenticate',
  'proxy-authorization',
  'set-cookie',
  'set-cookie2',
  'strict-transport-security',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'x-frame-options',
]);

const BLOCKED_METADATA_HOSTS = new Set([
  '0.0.0.0',
  '100.100.100.200',
  '169.254.169.254',
  '169.254.170.2',
  '::',
  '[::]',
  '[::ffff:169.254.169.254]',
  '[::ffff:a9fe:a9fe]',
  '[::ffff:a9fe:aa02]',
  '[fd00:ec2::254]',
  'fd00:ec2::254',
  'instance-data',
  'metadata',
  'metadata.google.internal',
  'endurain.invalid',
]);

const ALLOWED_HEALTH_SUBPATHS = new Set(['weight', 'sleep', 'steps', 'water', 'targets']);

export type EndurainAuthMode = 'api-key' | 'bearer';

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function isBlockedHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  if (!normalized) return true;
  if (BLOCKED_METADATA_HOSTS.has(normalized)) return true;
  if (normalized.endsWith('.invalid')) return true;
  if (normalized.startsWith('169.254.')) return true;
  if (
    normalized.startsWith('[fe80:') ||
    normalized.startsWith('fe80:') ||
    normalized.startsWith('[::ffff:a9fe:')
  ) {
    return true;
  }
  return false;
}

async function writeFileAtomic(filePath: string, content: string): Promise<void> {
  const dir = path.dirname(filePath);
  await mkdir(dir, { mode: 0o700, recursive: true });
  const suffix = `${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  const tempPath = `${filePath}.tmp-${suffix}`;
  try {
    await writeFile(tempPath, content, { encoding: 'utf8', mode: 0o600 });
    await rename(tempPath, filePath);
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

export class EndurainProxyValidationError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'EndurainProxyValidationError';
    this.statusCode = statusCode;
  }
}

export interface EndurainSecretCipher {
  readonly isAvailable: () => boolean;
  readonly encrypt: (plaintext: string) => string;
  readonly decrypt: (ciphertext: string) => string;
}

export type EndurainReconnectReason =
  | 'legacy-plaintext-purged'
  | 'encryption-unavailable'
  | 'session-only-reconnect';

export interface EndurainReconnectHint {
  readonly serverUrl: string;
  readonly label: string;
  readonly authMode: EndurainAuthMode;
  readonly reason: EndurainReconnectReason;
}

export interface EndurainConnectionProfile {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly authMode: EndurainAuthMode;
  readonly credential: string;
  readonly label: string;
  readonly updatedAt: string;
  readonly sessionOnly: boolean;
}

export interface EndurainPublicConnectionProfile {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly authMode: EndurainAuthMode;
  readonly label: string;
  readonly hasCredential: true;
  readonly updatedAt: string;
  readonly sessionOnly: boolean;
}

export interface EndurainUserProfile {
  readonly id: string | number;
  readonly username: string;
  readonly name: string;
  readonly email?: string;
  readonly units?: string;
}

export interface EndurainConnectionTestResult {
  readonly ok: boolean;
  readonly statusCode: number;
  readonly serverUrl?: string;
  readonly serverOrigin?: string;
  readonly authMode?: EndurainAuthMode;
  readonly profile?: EndurainUserProfile;
  readonly error?: string;
}

export interface ParsedEndurainProxyTarget {
  readonly targetOrigin: string;
  readonly targetUrl: URL;
  readonly canonicalPathSegments: readonly string[];
  readonly canonicalPathname: string;
  readonly rawRestPathname: string;
}

export interface EndurainProxyHandlerOptions {
  readonly allowlist: EndurainOriginAllowlist;
  readonly activeServerUrl?: string | null;
  readonly getActiveAuthHeaders?: (origin: string) => Record<string, string> | null;
  readonly getActiveServerBasePath?: (origin: string) => string | null;
  readonly fetchImpl?: typeof fetch;
  readonly rendererOrigin: string;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
}

export function isEndurainProxyPathname(pathname: string): boolean {
  return pathname === ENDURAIN_PROXY_PREFIX || pathname.startsWith(`${ENDURAIN_PROXY_PREFIX}/`);
}

export function parseCanonicalPathSegments(rawPathname: string): readonly string[] {
  if (typeof rawPathname !== 'string' || hasControlChars(rawPathname)) {
    throw new EndurainProxyValidationError('Proxy target path contains control characters.', 400);
  }
  if (rawPathname.includes('\\')) {
    throw new EndurainProxyValidationError('Proxy target path contains forbidden characters.', 400);
  }
  const trimmedStart = rawPathname.startsWith('/') ? rawPathname.slice(1) : rawPathname;
  if (trimmedStart === '') return [];
  const rawSegments = trimmedStart.split('/');
  const canonical: string[] = [];
  for (let i = 0; i < rawSegments.length; i += 1) {
    const rawSegment = rawSegments[i] ?? '';
    if (rawSegment === '') {
      if (i === rawSegments.length - 1) continue;
      throw new EndurainProxyValidationError('Proxy target path contains empty segments.', 400);
    }
    if (/%2f|%5c|%00/iu.test(rawSegment)) {
      throw new EndurainProxyValidationError('Encoded separators or NUL bytes are forbidden.', 400);
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(rawSegment);
    } catch {
      throw new EndurainProxyValidationError('Invalid percent-encoding in target path.', 400);
    }
    if (
      decoded.includes('\0') ||
      hasControlChars(decoded) ||
      decoded.includes('/') ||
      decoded.includes('\\') ||
      decoded === '.' ||
      decoded === '..' ||
      /%2f|%5c|%00|%2e/iu.test(decoded)
    ) {
      throw new EndurainProxyValidationError('Path traversal or control characters are forbidden.', 400);
    }
    canonical.push(decoded);
  }
  return canonical;
}

function buildCanonicalPathname(segments: readonly string[]): string {
  if (segments.length === 0) return '/';
  return `/${segments.map((s) => encodeURIComponent(s)).join('/')}`;
}

export function validateEndurainServerOrigin(rawUrl: string): string {
  if (typeof rawUrl !== 'string') {
    throw new EndurainProxyValidationError('Endurain server URL must be a string.');
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || hasControlChars(trimmed)) {
    throw new EndurainProxyValidationError('Endurain server URL is empty or invalid.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new EndurainProxyValidationError('Endurain server URL must be a valid http:// or https:// URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new EndurainProxyValidationError('Only http:// and https:// Endurain URLs are allowed.');
  }
  if (parsed.username || parsed.password) {
    throw new EndurainProxyValidationError('Server URL must not embed credentials.');
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new EndurainProxyValidationError(`Host "${parsed.hostname}" is blocked by security policy.`, 403);
  }
  if (isEndurainProxyPathname(parsed.pathname)) {
    throw new EndurainProxyValidationError('Server URL cannot target the local proxy path.');
  }
  return parsed.origin;
}

export function normalizeEndurainServerUrl(rawUrl: string): string {
  const origin = validateEndurainServerOrigin(rawUrl);
  const parsed = new URL(rawUrl.trim());
  if (parsed.search || parsed.hash) {
    throw new EndurainProxyValidationError('Server URL must not contain query parameters or hash fragments.');
  }
  const canonicalSegments = parseCanonicalPathSegments(parsed.pathname);
  const subpath = canonicalSegments.length > 0 ? buildCanonicalPathname(canonicalSegments) : '';
  return `${origin}${subpath}`;
}

export function validateEndurainCredential(rawCredential: unknown): string {
  if (typeof rawCredential !== 'string') {
    throw new EndurainProxyValidationError('Endurain API key or access token is required.');
  }
  const trimmed = rawCredential.trim();
  if (!trimmed || trimmed.length > 4096 || hasControlChars(trimmed)) {
    throw new EndurainProxyValidationError('Credential must be non-empty and free of control characters.');
  }
  return trimmed;
}

export function toPublicConnectionProfile(
  profile: EndurainConnectionProfile,
): EndurainPublicConnectionProfile {
  return {
    serverUrl: profile.serverUrl,
    serverOrigin: profile.serverOrigin,
    authMode: profile.authMode,
    label: profile.label,
    hasCredential: true,
    updatedAt: profile.updatedAt,
    sessionOnly: profile.sessionOnly,
  };
}

export class EndurainOriginAllowlist {
  private readonly origins = new Set<string>();
  private readonly storageFilePath: string | null;

  constructor(storageFilePath: string | null = null, initialUrls: readonly string[] = []) {
    this.storageFilePath = storageFilePath;
    for (const rawUrl of initialUrls) {
      try {
        this.origins.add(validateEndurainServerOrigin(rawUrl));
      } catch {
        // Ignore invalid initial entries.
      }
    }
  }

  isAllowed(origin: string): boolean {
    try {
      return this.origins.has(validateEndurainServerOrigin(origin));
    } catch {
      return false;
    }
  }

  list(): readonly string[] {
    return [...this.origins].sort();
  }

  async load(): Promise<void> {
    if (!this.storageFilePath) return;
    try {
      const raw = await readFile(this.storageFilePath, 'utf8');
      const parsed = JSON.parse(raw) as { origins?: unknown };
      this.origins.clear();
      if (Array.isArray(parsed?.origins)) {
        for (const item of parsed.origins) {
          if (typeof item === 'string') {
            try {
              this.origins.add(validateEndurainServerOrigin(item));
            } catch {
              // Skip invalid entries.
            }
          }
        }
      }
    } catch {
      this.origins.clear();
    }
  }

  async syncOrigins(rawUrls: readonly string[]): Promise<readonly string[]> {
    const next = new Set<string>();
    for (const item of rawUrls) {
      if (typeof item === 'string' && item.trim()) {
        next.add(validateEndurainServerOrigin(item));
      }
    }
    this.origins.clear();
    for (const origin of next) this.origins.add(origin);
    await this.persist();
    return this.list();
  }

  async clear(): Promise<void> {
    this.origins.clear();
    if (this.storageFilePath) {
      await rm(this.storageFilePath, { force: true }).catch(() => undefined);
    }
  }

  private async persist(): Promise<void> {
    if (!this.storageFilePath) return;
    await writeFileAtomic(this.storageFilePath, `${JSON.stringify({ origins: this.list() }, null, 2)}\n`);
  }
}

interface StoredConnectionFilePayload {
  readonly serverUrl?: unknown;
  readonly serverOrigin?: unknown;
  readonly authMode?: unknown;
  readonly label?: unknown;
  readonly credential?: unknown;
  readonly credentialEncrypted?: unknown;
  readonly updatedAt?: unknown;
}

export class EndurainConnectionStore {
  private profile: EndurainConnectionProfile | null = null;
  private reconnectHint: EndurainReconnectHint | null = null;
  private readonly storageFilePath: string | null;
  private readonly allowlist: EndurainOriginAllowlist;
  private readonly cipher?: EndurainSecretCipher;

  constructor(
    storageFilePath: string | null,
    allowlist: EndurainOriginAllowlist,
    cipher?: EndurainSecretCipher,
  ) {
    this.storageFilePath = storageFilePath;
    this.allowlist = allowlist;
    this.cipher = cipher;
  }

  private async writeDiskPayload(payload: Record<string, unknown>): Promise<void> {
    if (!this.storageFilePath) return;
    await writeFileAtomic(this.storageFilePath, `${JSON.stringify(payload, null, 2)}\n`);
  }

  async load(): Promise<EndurainConnectionProfile | null> {
    if (!this.storageFilePath) {
      await this.allowlist.syncOrigins(this.profile ? [this.profile.serverOrigin] : []);
      return this.profile;
    }

    let raw: string;
    try {
      raw = await readFile(this.storageFilePath, 'utf8');
    } catch {
      this.profile = null;
      this.reconnectHint = null;
      await this.allowlist.syncOrigins([]);
      return null;
    }

    try {
      const parsed = JSON.parse(raw) as StoredConnectionFilePayload | null;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Invalid Endurain connection payload.');
      }
      const serverUrl = normalizeEndurainServerUrl(typeof parsed.serverUrl === 'string' ? parsed.serverUrl : '');
      const serverOrigin = new URL(serverUrl).origin;
      const authMode: EndurainAuthMode = parsed.authMode === 'bearer' ? 'bearer' : 'api-key';
      const rawLabel = typeof parsed.label === 'string' ? parsed.label.trim() : '';
      const label = rawLabel && !hasControlChars(rawLabel) ? rawLabel.slice(0, 80) : new URL(serverUrl).host;
      const updatedAt =
        typeof parsed.updatedAt === 'string' && parsed.updatedAt.trim()
          ? parsed.updatedAt.trim()
          : new Date().toISOString();

      const hasLegacyPlaintext = typeof parsed.credential === 'string' && parsed.credential.trim().length > 0;
      const hasEncryptedField =
        typeof parsed.credentialEncrypted === 'string' && parsed.credentialEncrypted.trim().length > 0;

      let credential: string | null = null;
      if (hasEncryptedField && this.cipher?.isAvailable()) {
        try {
          credential = validateEndurainCredential(
            this.cipher.decrypt((parsed.credentialEncrypted as string).trim()),
          );
        } catch {
          credential = null;
        }
      }

      if (credential) {
        if (hasLegacyPlaintext || 'credential' in parsed) {
          await this.writeDiskPayload({
            serverUrl,
            serverOrigin,
            authMode,
            label,
            credentialEncrypted: (parsed.credentialEncrypted as string).trim(),
            updatedAt,
          });
        }
        this.profile = { serverUrl, serverOrigin, authMode, credential, label, updatedAt, sessionOnly: false };
        this.reconnectHint = null;
        await this.allowlist.syncOrigins([serverOrigin]);
        return this.profile;
      }

      this.profile = null;
      if (hasLegacyPlaintext || 'credential' in parsed) {
        await this.writeDiskPayload({ serverUrl, serverOrigin, authMode, label, updatedAt });
        this.reconnectHint = { serverUrl, label, authMode, reason: 'legacy-plaintext-purged' };
      } else if (hasEncryptedField) {
        this.reconnectHint = { serverUrl, label, authMode, reason: 'encryption-unavailable' };
      } else {
        this.reconnectHint = { serverUrl, label, authMode, reason: 'session-only-reconnect' };
      }
      await this.allowlist.syncOrigins([]);
      return null;
    } catch {
      if (raw.includes('credential')) {
        await rm(this.storageFilePath, { force: true }).catch(() => undefined);
      }
      this.profile = null;
      this.reconnectHint = null;
      await this.allowlist.syncOrigins([]);
      return null;
    }
  }

  get(): EndurainConnectionProfile | null {
    return this.profile;
  }

  getPublicProfile(): EndurainPublicConnectionProfile | null {
    return this.profile ? toPublicConnectionProfile(this.profile) : null;
  }

  getReconnectHint(): EndurainReconnectHint | null {
    return this.reconnectHint;
  }

  getBasePathnameForOrigin(origin: string): string | null {
    if (!this.profile) return null;
    try {
      if (validateEndurainServerOrigin(origin) !== this.profile.serverOrigin) return null;
      return new URL(this.profile.serverUrl).pathname;
    } catch {
      return null;
    }
  }

  getAuthHeadersForOrigin(origin: string): Record<string, string> | null {
    if (!this.profile) return null;
    try {
      if (validateEndurainServerOrigin(origin) !== this.profile.serverOrigin) return null;
    } catch {
      return null;
    }
    return this.profile.authMode === 'bearer'
      ? { authorization: `Bearer ${this.profile.credential}` }
      : { 'x-api-key': this.profile.credential };
  }

  async save(input: {
    readonly serverUrl: string;
    readonly authMode: EndurainAuthMode;
    readonly credential: string;
    readonly label?: string;
  }): Promise<EndurainConnectionProfile> {
    const serverUrl = normalizeEndurainServerUrl(input.serverUrl);
    const serverOrigin = new URL(serverUrl).origin;
    const authMode: EndurainAuthMode = input.authMode === 'bearer' ? 'bearer' : 'api-key';
    const credential = validateEndurainCredential(input.credential);
    const rawLabel = typeof input.label === 'string' ? input.label.trim() : '';
    const label = rawLabel && !hasControlChars(rawLabel) ? rawLabel.slice(0, 80) : new URL(serverUrl).host;

    let encrypted: string | null = null;
    if (this.cipher?.isAvailable()) {
      try {
        const candidate = this.cipher.encrypt(credential);
        if (typeof candidate === 'string' && candidate.trim()) encrypted = candidate.trim();
      } catch {
        encrypted = null;
      }
    }
    const sessionOnly = encrypted === null;

    const next: EndurainConnectionProfile = {
      serverUrl,
      serverOrigin,
      authMode,
      credential,
      label,
      updatedAt: new Date().toISOString(),
      sessionOnly,
    };

    this.profile = next;
    this.reconnectHint = null;
    try {
      if (this.storageFilePath) {
        await this.writeDiskPayload({
          serverUrl: next.serverUrl,
          serverOrigin: next.serverOrigin,
          authMode: next.authMode,
          label: next.label,
          ...(encrypted ? { credentialEncrypted: encrypted } : {}),
          updatedAt: next.updatedAt,
        });
      }
      await this.allowlist.syncOrigins([serverOrigin]);
    } catch (error) {
      this.profile = null;
      await this.allowlist.clear().catch(() => undefined);
      throw error;
    }
    return next;
  }

  async clear(): Promise<void> {
    this.profile = null;
    this.reconnectHint = null;
    await this.allowlist.clear();
    if (this.storageFilePath) {
      await rm(this.storageFilePath, { force: true }).catch(() => undefined);
    }
  }
}

export function encodeEndurainProxyBaseUrl(rawServerUrl: string, proxyOrigin: string): string {
  const trimmed = rawServerUrl.trim();
  const normalizedProxyOrigin = new URL(proxyOrigin).origin;
  const existingPrefix = `${normalizedProxyOrigin}${ENDURAIN_PROXY_PREFIX}/`;
  if (trimmed.startsWith(existingPrefix)) return trimmed.replace(/\/+$/u, '');

  const normalizedServerUrl = normalizeEndurainServerUrl(trimmed);
  const parsed = new URL(normalizedServerUrl);
  const scheme = parsed.protocol === 'https:' ? 'https' : 'http';
  const hostSegment = parsed.hostname.includes(':') ? encodeURIComponent(parsed.host) : parsed.host;
  const cleanSubpath = parsed.pathname.replace(/\/+$/u, '');
  const subpath = cleanSubpath === '/' ? '' : cleanSubpath;
  return `${normalizedProxyOrigin}${ENDURAIN_PROXY_PREFIX}/${scheme}/${hostSegment}${subpath}`;
}

export function parseEndurainProxyRequestUrl(
  requestUrl: URL,
  activeServerUrl?: string | null,
): ParsedEndurainProxyTarget {
  if (hasControlChars(requestUrl.href)) {
    throw new EndurainProxyValidationError('Proxy request URL contains control characters.');
  }
  const prefixWithSlash = `${ENDURAIN_PROXY_PREFIX}/`;
  if (!requestUrl.pathname.startsWith(prefixWithSlash)) {
    throw new EndurainProxyValidationError('Invalid Endurain proxy path prefix.');
  }
  const remainder = requestUrl.pathname.slice(prefixWithSlash.length);

  if (remainder.startsWith('api/')) {
    if (!activeServerUrl) {
      throw new EndurainProxyValidationError('No Endurain server is currently configured.', 403);
    }
    const normalizedBase = normalizeEndurainServerUrl(activeServerUrl);
    const baseParsed = new URL(normalizedBase);
    const baseSegments = parseCanonicalPathSegments(baseParsed.pathname);
    const rawRestPathname = `/${remainder}`;
    const restSegments = parseCanonicalPathSegments(rawRestPathname);
    const canonicalPathSegments = [...baseSegments, ...restSegments];
    const canonicalPathname = buildCanonicalPathname(canonicalPathSegments);
    const targetUrl = new URL(baseParsed.origin);
    targetUrl.pathname = canonicalPathname;
    targetUrl.search = requestUrl.search;
    return {
      targetOrigin: baseParsed.origin,
      targetUrl,
      canonicalPathSegments,
      canonicalPathname,
      rawRestPathname:
        baseSegments.length > 0 ? `${buildCanonicalPathname(baseSegments)}${rawRestPathname}` : rawRestPathname,
    };
  }

  const segments = remainder.split('/');
  const schemeSegment = segments[0] ?? '';
  const rawHostSegment = segments[1] ?? '';
  if (schemeSegment !== 'http' && schemeSegment !== 'https') {
    throw new EndurainProxyValidationError('Proxy scheme segment must be http or https.');
  }
  if (!rawHostSegment) throw new EndurainProxyValidationError('Proxy host segment is missing.');
  let decodedHost: string;
  try {
    decodedHost = decodeURIComponent(rawHostSegment);
  } catch {
    throw new EndurainProxyValidationError('Proxy host segment has invalid percent-encoding.');
  }
  if (!decodedHost || hasControlChars(decodedHost) || /[\\/?#@\s]/u.test(decodedHost)) {
    throw new EndurainProxyValidationError('Proxy host segment contains forbidden characters.');
  }
  let candidateBase: URL;
  try {
    candidateBase = new URL(`${schemeSegment}://${decodedHost}`);
  } catch {
    throw new EndurainProxyValidationError('Proxy host is not a valid origin.');
  }
  if (candidateBase.host.toLowerCase() !== decodedHost.toLowerCase() || candidateBase.pathname !== '/') {
    throw new EndurainProxyValidationError('Proxy host failed canonical verification.');
  }

  const targetOrigin = validateEndurainServerOrigin(candidateBase.origin);
  const restSegments = segments.slice(2);
  const rawRestPathname = restSegments.length > 0 ? `/${restSegments.join('/')}` : '/';
  const canonicalPathSegments = parseCanonicalPathSegments(rawRestPathname);
  const canonicalPathname = buildCanonicalPathname(canonicalPathSegments);
  const targetUrl = new URL(targetOrigin);
  targetUrl.pathname = canonicalPathname;
  targetUrl.search = requestUrl.search;
  if (targetUrl.origin !== targetOrigin) {
    throw new EndurainProxyValidationError('Resolved target URL escaped target origin.', 403);
  }
  return { targetOrigin, targetUrl, canonicalPathSegments, canonicalPathname, rawRestPathname };
}

function assertNoMethodOverrideSmuggling(headers: Headers, url: URL): void {
  for (const headerName of METHOD_OVERRIDE_HEADERS) {
    if (headers.has(headerName)) {
      throw new EndurainProxyValidationError(`Method override header "${headerName}" is forbidden.`, 403);
    }
  }
  for (const key of url.searchParams.keys()) {
    if (METHOD_OVERRIDE_QUERY_KEYS.has(key.trim().toLowerCase())) {
      throw new EndurainProxyValidationError(`Method override query "${key}" is forbidden.`, 403);
    }
  }
}

/**
 * Enforces Endurain FastAPI v1 companion policy:
 * - Strictly allowlists athlete-owned `/api/v1/profile`, `/api/v1/activities*`, `/api/v1/gears*`,
 *   and `/api/v1/health/*` endpoints.
 * - Blocks administrative/account-security routes (`/api/v1/server-settings/*`, `/api/v1/users/*`,
 *   `/api/v1/profile/api-keys*`, `/api/v1/profile/password*`).
 * - Requires explicit confirmation header (`x-endurain-user-confirmed: true`) on all write/upload/delete operations.
 */
export function enforceEndurainApiPolicy(
  method: string,
  rawOrCanonicalPathname: string,
  headers: Headers,
  configuredBasePathname = '/',
): void {
  const normalizedMethod = method.toUpperCase();
  const segments = parseCanonicalPathSegments(rawOrCanonicalPathname);
  const baseSegments = parseCanonicalPathSegments(configuredBasePathname);

  const matchesBase =
    segments.length >= baseSegments.length && baseSegments.every((seg, i) => segments[i] === seg);
  if (!matchesBase) {
    throw new EndurainProxyValidationError('Request path is outside the configured Endurain server base path.', 403);
  }

  const rel = segments.slice(baseSegments.length);
  const [s0, s1, s2, s3, s4] = rel;

  if (s0 !== 'api' || s1 !== 'v1') {
    throw new EndurainProxyValidationError(
      `Only Endurain /api/v1/* endpoints are permitted; blocked "${buildCanonicalPathname(rel)}".`,
      403,
    );
  }

  if (normalizedMethod === 'GET' || normalizedMethod === 'HEAD') {
    const isProfile = rel.length === 3 && s2 === 'profile';
    const isActivitiesList = rel.length === 3 && s2 === 'activities';
    const isActivitiesSummary = rel.length === 4 && s2 === 'activities' && (s3 === 'summaries' || s3 === 'types');
    const isActivityRead = rel.length === 4 && s2 === 'activities' && Boolean(s3);
    const isActivitySub =
      rel.length === 5 &&
      s2 === 'activities' &&
      Boolean(s3) &&
      (s4 === 'streams' || s4 === 'export' || s4 === 'file' || s4 === 'laps');
    const isGears = s2 === 'gears' && (rel.length === 3 || rel.length === 4);
    const isHealthDaily = rel.length === 5 && s2 === 'health' && s3 === 'stats' && s4 === 'daily';
    const isHealthSub = rel.length === 4 && s2 === 'health' && Boolean(s3 && ALLOWED_HEALTH_SUBPATHS.has(s3));
    const isJobRead = rel.length === 4 && s2 === 'jobs' && Boolean(s3);

    if (
      isProfile ||
      isActivitiesList ||
      isActivitiesSummary ||
      isActivityRead ||
      isActivitySub ||
      isGears ||
      isHealthDaily ||
      isHealthSub ||
      isJobRead
    ) {
      return;
    }

    throw new EndurainProxyValidationError(
      `Endurain GET "${buildCanonicalPathname(rel)}" is blocked by companion security policy.`,
      403,
    );
  }

  const isUpload = normalizedMethod === 'POST' && rel.length === 4 && s2 === 'activities' && s3 === 'upload';
  const isEditActivity = normalizedMethod === 'PATCH' && rel.length === 4 && s2 === 'activities' && Boolean(s3);
  const isDeleteActivity = normalizedMethod === 'DELETE' && rel.length === 4 && s2 === 'activities' && Boolean(s3);
  const isCreateGear = normalizedMethod === 'POST' && rel.length === 3 && s2 === 'gears';
  const isEditGear = normalizedMethod === 'PATCH' && rel.length === 4 && s2 === 'gears' && Boolean(s3);

  if (isUpload || isEditActivity || isDeleteActivity || isCreateGear || isEditGear) {
    if (headers.get(ENDURAIN_USER_CONFIRMED_HEADER) !== 'true') {
      throw new EndurainProxyValidationError(
        'Mutating Endurain activity or gear operations require explicit user confirmation.',
        403,
      );
    }
    return;
  }

  throw new EndurainProxyValidationError(
    `Endurain ${normalizedMethod} "${buildCanonicalPathname(rel)}" is forbidden by companion security policy.`,
    403,
  );
}

function stripCrossOriginQueryCredentials(
  sourceUrl: URL,
  targetUrl: URL,
  activeSecrets: readonly string[],
): void {
  const keysToDelete = new Set<string>();
  for (const [key, value] of targetUrl.searchParams.entries()) {
    const lower = key.toLowerCase();
    const isKnown = CREDENTIAL_QUERY_KEYS.has(lower);
    const leaksSecret = activeSecrets.some((secret) => secret.length > 0 && value.includes(secret));
    const echoed = CREDENTIAL_QUERY_KEYS.has(lower) && sourceUrl.searchParams.getAll(key).includes(value);
    if (isKnown || leaksSecret || echoed) keysToDelete.add(key);
  }
  for (const key of keysToDelete) targetUrl.searchParams.delete(key);
}

export async function handleEndurainProxyRequest(
  request: Request,
  options: EndurainProxyHandlerOptions,
): Promise<Response> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const secFetchSite = request.headers.get('sec-fetch-site');
  const requestOrigin = request.headers.get('origin');
  if (secFetchSite === 'cross-site' || (requestOrigin !== null && requestOrigin !== options.rendererOrigin)) {
    return Response.json({ error: 'Cross-origin access to Endurain proxy is forbidden.' }, { status: 403 });
  }

  const method = request.method.toUpperCase();
  if (method === 'OPTIONS') return new Response(null, { status: 204 });
  if (!ALLOWED_METHODS.has(method)) {
    return Response.json({ error: `Unsupported HTTP method: ${method}` }, { status: 405 });
  }

  const requestUrl = new URL(request.url);
  try {
    assertNoMethodOverrideSmuggling(request.headers, requestUrl);
  } catch (error) {
    const status = error instanceof EndurainProxyValidationError ? error.statusCode : 403;
    return Response.json({ error: error instanceof Error ? error.message : 'Forbidden request.' }, { status });
  }

  let parsedTarget: ParsedEndurainProxyTarget;
  try {
    parsedTarget = parseEndurainProxyRequestUrl(requestUrl, options.activeServerUrl);
  } catch (error) {
    const status = error instanceof EndurainProxyValidationError ? error.statusCode : 400;
    return Response.json({ error: error instanceof Error ? error.message : 'Invalid proxy URL.' }, { status });
  }

  if (!options.allowlist.isAllowed(parsedTarget.targetOrigin)) {
    return Response.json({ error: 'Target Endurain host origin is not authorized.' }, { status: 403 });
  }

  let configuredBasePathname = '/';
  if (options.activeServerUrl !== undefined) {
    if (!options.activeServerUrl) {
      return Response.json({ error: 'No Endurain server is currently connected.' }, { status: 403 });
    }
    const parsedActive = new URL(normalizeEndurainServerUrl(options.activeServerUrl));
    if (parsedActive.origin !== parsedTarget.targetOrigin) {
      return Response.json({ error: 'Target origin does not match active Endurain server.' }, { status: 403 });
    }
    configuredBasePathname = parsedActive.pathname;
  } else if (options.getActiveServerBasePath) {
    const bp = options.getActiveServerBasePath(parsedTarget.targetOrigin);
    if (bp === null) {
      return Response.json({ error: 'Target origin does not match active Endurain server.' }, { status: 403 });
    }
    configuredBasePathname = bp;
  }

  const mainProcessAuthHeaders = options.getActiveAuthHeaders?.(parsedTarget.targetOrigin) ?? null;
  if (!mainProcessAuthHeaders) {
    return Response.json(
      { error: 'No active Endurain credentials available for this origin. Connect first.' },
      { status: 401 },
    );
  }

  try {
    enforceEndurainApiPolicy(method, parsedTarget.rawRestPathname, request.headers, configuredBasePathname);
  } catch (error) {
    const status = error instanceof EndurainProxyValidationError ? error.statusCode : 403;
    return Response.json({ error: error instanceof Error ? error.message : 'Forbidden Endurain request.' }, { status });
  }

  const forwardedHeaders = new Headers();
  for (const headerName of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(headerName);
    if (value && !hasControlChars(value)) forwardedHeaders.set(headerName, value);
  }
  forwardedHeaders.set('accept-encoding', 'identity');

  const activeSecrets: string[] = [];
  for (const [key, value] of Object.entries(mainProcessAuthHeaders)) {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (trimmed && !hasControlChars(trimmed)) {
      forwardedHeaders.set(key, trimmed);
      activeSecrets.push(trimmed.replace(/^Bearer\s+/iu, ''));
    }
  }

  const hasBody = method !== 'GET' && method !== 'HEAD';
  const bufferedBody = hasBody && request.body ? await request.arrayBuffer() : undefined;
  if (bufferedBody && bufferedBody.byteLength > MAX_UPLOAD_BYTES) {
    return Response.json({ error: 'Upload payload exceeds 25 MiB companion limit.' }, { status: 413 });
  }

  const signals: AbortSignal[] = [request.signal];
  if (options.signal) signals.push(options.signal);
  if (options.timeoutMs && options.timeoutMs > 0) signals.push(AbortSignal.timeout(options.timeoutMs));
  const combinedSignal = signals.length === 1 ? signals[0] : AbortSignal.any(signals);

  let currentUrl = parsedTarget.targetUrl;
  let currentMethod = method;
  let currentBody = bufferedBody;
  let upstream: Response | undefined;

  try {
    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
      upstream = await fetchImpl(currentUrl, {
        headers: forwardedHeaders,
        method: currentMethod,
        ...(currentBody !== undefined && currentMethod !== 'GET' && currentMethod !== 'HEAD'
          ? { body: currentBody }
          : {}),
        redirect: 'manual',
        signal: combinedSignal,
      });

      if (!REDIRECT_STATUSES.has(upstream.status)) break;

      const locationHeader = upstream.headers.get('location');
      void upstream.body?.cancel().catch(() => undefined);
      if (!locationHeader || hop === MAX_REDIRECT_HOPS) {
        return Response.json({ error: 'Upstream server returned an invalid or excessive redirect.' }, { status: 502 });
      }

      let nextUrl: URL;
      let rawNextPathname: string;
      try {
        nextUrl = new URL(locationHeader, currentUrl);
        validateEndurainServerOrigin(nextUrl.origin);
        rawNextPathname = nextUrl.pathname;
        nextUrl.pathname = buildCanonicalPathname(parseCanonicalPathSegments(rawNextPathname));
      } catch (error) {
        const status = error instanceof EndurainProxyValidationError ? error.statusCode : 403;
        return Response.json({ error: 'Upstream redirect target blocked by security policy.' }, { status });
      }

      if (!options.allowlist.isAllowed(nextUrl.origin)) {
        return Response.json({ error: 'Upstream redirect to an unconfigured origin is forbidden.' }, { status: 403 });
      }

      if (
        upstream.status === 303 ||
        ((upstream.status === 301 || upstream.status === 302) && currentMethod === 'POST')
      ) {
        currentMethod = 'GET';
        currentBody = undefined;
        forwardedHeaders.delete('content-type');
      }

      if (nextUrl.origin !== currentUrl.origin) {
        if (currentBody !== undefined || (currentMethod !== 'GET' && currentMethod !== 'HEAD')) {
          return Response.json({ error: 'Cross-origin redirect with body is forbidden.' }, { status: 403 });
        }
        for (const headerName of CREDENTIAL_REQUEST_HEADERS) forwardedHeaders.delete(headerName);
        stripCrossOriginQueryCredentials(currentUrl, nextUrl, activeSecrets);
      }

      try {
        assertNoMethodOverrideSmuggling(new Headers(), nextUrl);
        enforceEndurainApiPolicy(
          currentMethod,
          rawNextPathname,
          request.headers,
          nextUrl.origin === parsedTarget.targetOrigin ? configuredBasePathname : '/',
        );
      } catch (error) {
        const status = error instanceof EndurainProxyValidationError ? error.statusCode : 403;
        return Response.json(
          { error: error instanceof Error ? error.message : 'Redirect target blocked by policy.' },
          { status },
        );
      }
      currentUrl = nextUrl;
    }
  } catch (error) {
    if (combinedSignal?.aborted) return new Response(null, { status: 499 });
    return Response.json(
      { error: error instanceof Error ? `Unable to reach Endurain host: ${error.message}` : 'Host unreachable.' },
      { status: 502 },
    );
  }

  if (!upstream) return Response.json({ error: 'No response from Endurain host.' }, { status: 502 });

  const hadContentEncoding = upstream.headers.has('content-encoding');
  const responseHeaders = new Headers();
  upstream.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (STRIPPED_RESPONSE_HEADERS.has(lower) || lower.startsWith('access-control-')) return;
    if (hadContentEncoding && (lower === 'content-encoding' || lower === 'content-length')) return;
    responseHeaders.set(key, value);
  });
  responseHeaders.set('x-content-type-options', 'nosniff');
  responseHeaders.set('content-security-policy', "sandbox; default-src 'none'");

  const statusWithoutBody = upstream.status === 204 || upstream.status === 205 || upstream.status === 304;
  return new Response(statusWithoutBody ? null : upstream.body, {
    headers: responseHeaders,
    status: upstream.status,
  });
}

export async function loginEndurainWithPassword(input: {
  readonly serverUrl: string;
  readonly username: string;
  readonly password: string;
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
}): Promise<{ readonly ok: true; readonly accessToken: string; readonly serverUrl: string } | { readonly ok: false; readonly statusCode: number; readonly error: string }> {
  let normalizedServerUrl: string;
  try {
    normalizedServerUrl = normalizeEndurainServerUrl(input.serverUrl);
  } catch (error) {
    return {
      ok: false,
      statusCode: error instanceof EndurainProxyValidationError ? error.statusCode : 400,
      error: error instanceof Error ? error.message : 'Invalid Endurain server URL.',
    };
  }
  const username = input.username.trim();
  const password = input.password;
  if (!username || !password) {
    return { ok: false, statusCode: 400, error: 'Username and password are required for JWT sign-in.' };
  }

  const fetchImpl = input.fetchImpl ?? globalThis.fetch;
  const codeVerifier = randomBytes(32).toString('base64url');
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
  const form = new URLSearchParams({
    username,
    password,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });
  const base = normalizedServerUrl.replace(/\/+$/u, '');
  let res: Response;
  try {
    res = await fetchImpl(`${base}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
        'x-client-type': 'mobile',
      },
      body: form.toString(),
      redirect: 'manual',
      signal: AbortSignal.timeout(input.timeoutMs ?? 8000),
    });
  } catch (error) {
    return {
      ok: false,
      statusCode: 502,
      error: error instanceof Error ? `Unable to reach Endurain login: ${error.message}` : 'Login failed.',
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      statusCode: res.status,
      error:
        res.status === 401
          ? 'Endurain rejected the username or password (HTTP 401).'
          : `Endurain login returned HTTP ${res.status}.`,
    };
  }

  const json = (await res.json().catch(() => null)) as {
    next_step?: unknown;
    session_id?: unknown;
    access_token?: unknown;
  } | null;

  if (json?.next_step === 'mfa') {
    return {
      ok: false,
      statusCode: 403,
      error: 'Account requires MFA. Generate an Endurain API key in Settings → Security → API Keys instead.',
    };
  }

  if (json?.next_step === 'password_change') {
    return {
      ok: false,
      statusCode: 403,
      error: 'Endurain requires a password change before API sign-in. Complete it in the Endurain web UI first.',
    };
  }

  if (json?.next_step === 'exchange') {
    const sessionId = typeof json.session_id === 'string' ? json.session_id.trim() : '';
    if (!sessionId || hasControlChars(sessionId) || sessionId.includes('/')) {
      return {
        ok: false,
        statusCode: 502,
        error: 'Endurain login returned an invalid session_id for PKCE token exchange.',
      };
    }

    let exchangeRes: Response;
    try {
      exchangeRes = await fetchImpl(
        `${base}/api/v1/auth/sessions/${encodeURIComponent(sessionId)}/tokens`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
            'x-client-type': 'mobile',
          },
          body: JSON.stringify({ code_verifier: codeVerifier }),
          redirect: 'manual',
          signal: AbortSignal.timeout(input.timeoutMs ?? 8000),
        },
      );
    } catch (error) {
      return {
        ok: false,
        statusCode: 502,
        error:
          error instanceof Error
            ? `Unable to complete Endurain PKCE token exchange: ${error.message}`
            : 'PKCE token exchange failed.',
      };
    }

    if (!exchangeRes.ok) {
      return {
        ok: false,
        statusCode: exchangeRes.status,
        error: `Endurain PKCE token exchange returned HTTP ${exchangeRes.status}.`,
      };
    }

    const tokenJson = (await exchangeRes.json().catch(() => null)) as {
      access_token?: unknown;
    } | null;
    if (typeof tokenJson?.access_token !== 'string' || !tokenJson.access_token.trim()) {
      return {
        ok: false,
        statusCode: 502,
        error: 'Endurain PKCE token exchange succeeded but did not return an access_token.',
      };
    }
    return { ok: true, accessToken: tokenJson.access_token.trim(), serverUrl: normalizedServerUrl };
  }

  if (typeof json?.access_token !== 'string' || !json.access_token.trim()) {
    return {
      ok: false,
      statusCode: 502,
      error: 'Endurain login succeeded but did not return an access_token.',
    };
  }
  return { ok: true, accessToken: json.access_token.trim(), serverUrl: normalizedServerUrl };
}

export async function testEndurainConnection(input: {
  readonly serverUrl: string;
  readonly authMode: EndurainAuthMode;
  readonly credential: string;
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
}): Promise<EndurainConnectionTestResult> {
  let normalizedServerUrl: string;
  let credential: string;
  try {
    normalizedServerUrl = normalizeEndurainServerUrl(input.serverUrl);
    credential = validateEndurainCredential(input.credential);
  } catch (error) {
    return {
      ok: false,
      statusCode: error instanceof EndurainProxyValidationError ? error.statusCode : 400,
      error: error instanceof Error ? error.message : 'Invalid Endurain connection settings.',
    };
  }

  const authMode: EndurainAuthMode = input.authMode === 'bearer' ? 'bearer' : 'api-key';
  const serverOrigin = new URL(normalizedServerUrl).origin;
  const rendererOrigin = 'https://endurain.invalid';
  const tempAllowlist = new EndurainOriginAllowlist(null, [serverOrigin]);
  const proxyBase = encodeEndurainProxyBaseUrl(normalizedServerUrl, rendererOrigin);

  const profileRes = await handleEndurainProxyRequest(
    new Request(`${proxyBase}/api/v1/profile`, {
      method: 'GET',
      headers: { accept: 'application/json', origin: rendererOrigin },
    }),
    {
      allowlist: tempAllowlist,
      activeServerUrl: normalizedServerUrl,
      getActiveAuthHeaders: (origin): Record<string, string> | null => {
        if (origin !== serverOrigin) return null;
        return authMode === 'bearer'
          ? { authorization: `Bearer ${credential}` }
          : { 'x-api-key': credential };
      },
      fetchImpl: input.fetchImpl,
      rendererOrigin,
      signal: input.signal,
      timeoutMs: input.timeoutMs ?? 8000,
    },
  );

  if (profileRes.status === 401 || profileRes.status === 403) {
    return {
      ok: false,
      statusCode: profileRes.status,
      error: `Endurain rejected the ${authMode === 'bearer' ? 'Bearer JWT' : 'X-API-Key'} (HTTP ${profileRes.status}).`,
    };
  }
  if (!profileRes.ok) {
    const errPayload = (await profileRes.json().catch(() => null)) as { error?: unknown; detail?: unknown } | null;
    return {
      ok: false,
      statusCode: profileRes.status,
      error:
        typeof errPayload?.error === 'string'
          ? errPayload.error
          : typeof errPayload?.detail === 'string'
            ? errPayload.detail
            : `Unable to reach Endurain GET /api/v1/profile (HTTP ${profileRes.status}).`,
    };
  }

  const raw = (await profileRes.json().catch(() => null)) as Record<string, unknown> | null;
  if (!raw || typeof raw !== 'object') {
    return { ok: false, statusCode: 502, error: 'Endurain /api/v1/profile did not return valid JSON.' };
  }

  return {
    ok: true,
    statusCode: 200,
    serverUrl: normalizedServerUrl,
    serverOrigin,
    authMode,
    profile: {
      id: typeof raw.id === 'string' || typeof raw.id === 'number' ? raw.id : 'me',
      username: typeof raw.username === 'string' ? raw.username : 'athlete',
      name: typeof raw.name === 'string' && raw.name ? raw.name : typeof raw.username === 'string' ? raw.username : 'Athlete',
      email: typeof raw.email === 'string' ? raw.email : undefined,
      units: typeof raw.units === 'string' ? raw.units : typeof raw.preferred_units === 'string' ? raw.preferred_units : 'metric',
    },
  };
}
