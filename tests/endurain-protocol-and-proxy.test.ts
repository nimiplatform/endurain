// @vitest-environment node
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  encodeEndurainProxyBaseUrl,
  EndurainConnectionStore,
  EndurainOriginAllowlist,
  handleEndurainProxyRequest,
  loginEndurainWithPassword,
  testEndurainConnection,
  type EndurainSecretCipher,
} from '../src-electron/endurain-proxy';
import {
  exportActivityFile,
  fetchEndurainLiveSnapshot,
  uploadWorkoutFile,
} from '../src/endurain/api';
import { startEndurainTestServer, type EndurainTestServerHandle } from './endurain-test-server';

const RENDERER_ORIGIN = 'https://endurain.invalid';

function createMockCipher(available = true): EndurainSecretCipher {
  return {
    isAvailable: () => available,
    encrypt: (plaintext) => `ENC:${Buffer.from(plaintext, 'utf8').toString('base64')}`,
    decrypt: (ciphertext) => {
      if (!ciphertext.startsWith('ENC:')) throw new Error('Invalid ciphertext');
      return Buffer.from(ciphertext.slice(4), 'base64').toString('utf8');
    },
  };
}

describe('Endurain FastAPI v1 protocol, upload/export, safeStorage custody, and proxy guards', () => {
  const servers: EndurainTestServerHandle[] = [];
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (servers.length > 0) await servers.pop()!.close();
    while (tempDirs.length > 0) await rm(tempDirs.pop()!, { recursive: true, force: true });
  });

  it('supports X-API-Key and JWT login, fetches activities/gear/health, and uploads/exports GPX/FIT files', async () => {
    const server = await startEndurainTestServer();
    servers.push(server);

    const keyCheck = await testEndurainConnection({
      serverUrl: server.baseUrl,
      authMode: 'api-key',
      credential: server.apiKey,
    });
    expect(keyCheck.ok).toBe(true);
    expect(keyCheck.profile?.name).toBe('Elena Runner');

    const jwtLogin = await loginEndurainWithPassword({
      serverUrl: server.baseUrl,
      username: 'runner',
      password: 'secret-pass',
    });
    expect(jwtLogin.ok).toBe(true);
    if (jwtLogin.ok) {
      expect(jwtLogin.accessToken).toBe(server.jwtToken);
    }

    const mfaLogin = await loginEndurainWithPassword({
      serverUrl: server.baseUrl,
      username: 'mfa-runner',
      password: 'secret-pass',
    });
    expect(mfaLogin.ok).toBe(false);
    if (!mfaLogin.ok) {
      expect(mfaLogin.statusCode).toBe(403);
      expect(mfaLogin.error).toContain('MFA');
    }

    const allowlist = new EndurainOriginAllowlist(null, [server.baseUrl]);
    const store = new EndurainConnectionStore(null, allowlist, createMockCipher(true));
    await store.save({
      serverUrl: server.baseUrl,
      authMode: 'api-key',
      credential: server.apiKey,
    });

    const proxyBase = encodeEndurainProxyBaseUrl(server.baseUrl, RENDERER_ORIGIN);
    const proxyFetch: typeof fetch = (input, init) => {
      const req = new Request(input, init);
      req.headers.set('origin', RENDERER_ORIGIN);
      return handleEndurainProxyRequest(req, {
        allowlist,
        activeServerUrl: store.get()?.serverUrl ?? null,
        getActiveAuthHeaders: (origin) => store.getAuthHeadersForOrigin(origin),
        getActiveServerBasePath: (origin) => store.getBasePathnameForOrigin(origin),
        rendererOrigin: RENDERER_ORIGIN,
      });
    };

    const snap = await fetchEndurainLiveSnapshot(proxyBase, { fetchImpl: proxyFetch });
    expect(snap.activities).toHaveLength(1);
    expect(snap.gears).toHaveLength(2);
    expect(snap.gears[0]).toMatchObject({ nickname: 'Pegasus Daily', initialKm: 342.5, totalKm: 342.5, isActive: true });
    expect(snap.gears[1]).toMatchObject({ nickname: 'Retired Trail', initialKm: 620, totalKm: 620, isActive: false });
    expect(snap.healthDaily).toHaveLength(1);
    expect(snap.healthDaily[0]).toMatchObject({
      weightKg: 69.4,
      sleepMinutes: 455,
      steps: 13840,
      restingHr: 49,
      waterMl: 2600,
    });

    const gpxBytes = new TextEncoder().encode('<gpx version="1.1"><trk><name>Test</name></trk></gpx>');
    const uploaded = await uploadWorkoutFile(
      proxyBase,
      { name: 'session.gpx', bytes: gpxBytes, mimeType: 'application/gpx+xml' },
      { fetchImpl: proxyFetch },
    );
    expect(uploaded).toMatchObject({ name: 'Uploaded GPX Session', distanceMeters: 5000 });

    const exportedGpx = await exportActivityFile(proxyBase, 'act-101', 'gpx', { fetchImpl: proxyFetch });
    expect(exportedGpx.filename).toBe('activity_act-101.gpx');
    expect(new TextDecoder().decode(exportedGpx.bytes)).toContain('<gpx');

    const exportedOrig = await exportActivityFile(proxyBase, 'act-101', 'original', { fetchImpl: proxyFetch });
    expect(exportedOrig.filename).toBe('activity_act-101.fit');
    expect(new TextDecoder().decode(exportedOrig.bytes)).toContain('.FIT-HEADER');
  });

  it('blocks admin endpoints, unconfirmed mutations, and cross-origin redirect credential leaks', async () => {
    const evilServer = await startEndurainTestServer({ apiKey: 'other' });
    const mainServer = await startEndurainTestServer({ redirectTarget: `${evilServer.baseUrl}/api/v1/profile` });
    servers.push(evilServer, mainServer);

    const allowlist = new EndurainOriginAllowlist(null, [mainServer.baseUrl]);
    const store = new EndurainConnectionStore(null, allowlist, createMockCipher(true));
    await store.save({ serverUrl: mainServer.baseUrl, authMode: 'api-key', credential: mainServer.apiKey });

    const proxyBase = encodeEndurainProxyBaseUrl(mainServer.baseUrl, RENDERER_ORIGIN);
    const callProxy = (p: string, init: RequestInit = {}) =>
      handleEndurainProxyRequest(
        new Request(`${proxyBase}${p}`, {
          ...init,
          headers: { origin: RENDERER_ORIGIN, ...(init.headers as Record<string, string>) },
        }),
        {
          allowlist,
          activeServerUrl: store.get()?.serverUrl ?? null,
          getActiveAuthHeaders: (origin) => store.getAuthHeadersForOrigin(origin),
          getActiveServerBasePath: (origin) => store.getBasePathnameForOrigin(origin),
          rendererOrigin: RENDERER_ORIGIN,
        },
      );

    // Admin route blocked
    expect((await callProxy('/api/v1/server-settings')).status).toBe(403);
    expect((await callProxy('/api/v1/profile/api-keys')).status).toBe(403);

    // Unconfirmed delete blocked
    expect((await callProxy('/api/v1/activities/act-101', { method: 'DELETE' })).status).toBe(403);

    // Cross-origin redirect blocked without leaking X-API-Key
    expect((await callProxy('/api/v1/profile?redirect=1')).status).toBe(403);
    expect(evilServer.requests).toHaveLength(0);
  });

  it('encrypts credentials with safeStorage and purges legacy plaintext on load', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'endurain-store-'));
    tempDirs.push(dir);
    const connFile = path.join(dir, 'connection.json');
    const allowFile = path.join(dir, 'allowlist.json');

    const allowlist = new EndurainOriginAllowlist(allowFile);
    const store = new EndurainConnectionStore(connFile, allowlist, createMockCipher(true));
    await store.save({
      serverUrl: 'http://127.0.0.1:8080',
      authMode: 'api-key',
      credential: 'endurain_secret_abc',
    });

    const onDisk = await readFile(connFile, 'utf8');
    expect(onDisk).not.toContain('endurain_secret_abc');
    expect(onDisk).toContain('credentialEncrypted');

    await writeFile(
      connFile,
      JSON.stringify({ serverUrl: 'http://127.0.0.1:8080', credential: 'plain_leak' }),
      'utf8',
    );
    const reloadStore = new EndurainConnectionStore(connFile, allowlist, createMockCipher(true));
    expect(await reloadStore.load()).toBeNull();
    expect(reloadStore.getReconnectHint()?.reason).toBe('legacy-plaintext-purged');
    expect(await readFile(connFile, 'utf8')).not.toContain('plain_leak');
  });
});
