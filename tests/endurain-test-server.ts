import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

export interface EndurainTestServerHandle {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly jwtToken: string;
  readonly requests: Array<{
    readonly method: string;
    readonly url: string;
    readonly apiKeyHeader: string | undefined;
    readonly authorization: string | undefined;
  }>;
  readonly close: () => Promise<void>;
}

async function readRawBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}

export async function startEndurainTestServer(options: {
  readonly apiKey?: string;
  readonly jwtToken?: string;
  readonly redirectTarget?: string;
} = {}): Promise<EndurainTestServerHandle> {
  const apiKey = options.apiKey ?? 'endurain_key_secret_xyz';
  const jwtToken = options.jwtToken ?? 'eyJhbGciOiJIUzI1NiJ9.endurain_test_jwt';
  const requests: EndurainTestServerHandle['requests'] = [];

  const activities: Array<Record<string, unknown>> = [
    {
      id: 'act-101',
      name: 'Morning Tempo Run',
      activity_type: 'run',
      start_time: '2026-12-22T07:30:00Z',
      distance: 10200,
      total_elapsed_time: 2760,
      elevation_gain: 112,
      average_hr: 158,
      max_hr: 174,
      calories: 640,
    },
  ];

  const gears = [
    {
      id: 'gear-1',
      nickname: 'Pegasus Daily',
      brand: 'Nike',
      model: 'Pegasus 41',
      gear_type: 'shoes',
      initial_distance: 342500,
      active: true,
    },
    {
      id: 'gear-2',
      nickname: 'Retired Trail',
      brand: 'Salomon',
      model: 'Speedcross',
      gear_type: 'shoes',
      initial_distance: 620000,
      active: false,
    },
  ];

  const healthDashboard = {
    sleep: {
      total_sleep_seconds: 27300,
      resting_heart_rate: 49,
      hrv_status: null,
      avg_skin_temp_deviation: null,
    },
    weight: {
      weight_kg: 69.4,
      bmi: 22.1,
    },
    steps: {
      steps: 13840,
    },
    fasting: null,
    water: {
      amount_ml: 2600,
    },
    poop: null,
    targets: null,
  };

  const pkceSessions = new Map<string, string>();
  const ingestionJobs = new Map<
    string,
    { pollCount: number; activityId: string; filename: string }
  >();

  const sendJson = (res: ServerResponse, status: number, payload: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(payload));
  };

  const server: Server = createServer(async (req, res) => {
    const method = (req.method ?? 'GET').toUpperCase();
    const urlStr = req.url ?? '/';
    const parsed = new URL(urlStr, 'http://127.0.0.1');
    const rawBody = method !== 'GET' && method !== 'HEAD' ? await readRawBody(req) : Buffer.alloc(0);
    const apiKeyHeader = typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'] : undefined;
    const authorization = req.headers.authorization;
    requests.push({ method, url: urlStr, apiKeyHeader, authorization });

    if (method === 'POST' && parsed.pathname === '/api/v1/auth/login') {
      const params = new URLSearchParams(rawBody.toString('utf8'));
      const clientType = String(req.headers['x-client-type'] ?? '').toLowerCase();
      if (clientType === 'mobile') {
        const challenge = params.get('code_challenge');
        const challengeMethod = params.get('code_challenge_method');
        if (!challenge || challengeMethod !== 'S256') {
          return sendJson(res, 422, { detail: 'PKCE code_challenge and S256 required from mobile client' });
        }
        if (params.get('username') === 'mfa-runner' && params.get('password') === 'secret-pass') {
          return sendJson(res, 200, { next_step: 'mfa', mfa_challenge: 'chal-1', methods: ['totp'] });
        }
        if (params.get('username') === 'runner' && params.get('password') === 'secret-pass') {
          const sessionId = `sess-${pkceSessions.size + 1}`;
          pkceSessions.set(sessionId, challenge);
          return sendJson(res, 200, { next_step: 'exchange', session_id: sessionId });
        }
        return sendJson(res, 401, { detail: 'Invalid credentials' });
      }
      return sendJson(res, 422, { detail: 'Missing X-Client-Type' });
    }

    const exchangeMatch = parsed.pathname.match(/^\/api\/v1\/auth\/sessions\/([^/]+)\/tokens$/);
    if (method === 'POST' && exchangeMatch) {
      const sessionId = decodeURIComponent(exchangeMatch[1]!);
      const expectedChallenge = pkceSessions.get(sessionId);
      const body = JSON.parse(rawBody.toString('utf8') || '{}') as { code_verifier?: unknown };
      if (!expectedChallenge || typeof body.code_verifier !== 'string') {
        return sendJson(res, 400, { detail: 'Invalid PKCE exchange' });
      }
      const computed = createHash('sha256').update(body.code_verifier).digest('base64url');
      if (computed !== expectedChallenge) {
        return sendJson(res, 401, { detail: 'PKCE verifier mismatch' });
      }
      pkceSessions.delete(sessionId);
      return sendJson(res, 200, {
        next_step: 'tokens',
        session_id: sessionId,
        access_token: jwtToken,
        token_type: 'bearer',
        expires_in: 900,
      });
    }

    if (parsed.pathname === '/api/v1/profile' && parsed.searchParams.get('redirect') === '1' && options.redirectTarget) {
      res.writeHead(302, { location: options.redirectTarget });
      res.end();
      return;
    }

    const authed = apiKeyHeader === apiKey || authorization === `Bearer ${jwtToken}`;
    if (!authed) {
      return sendJson(res, 401, { detail: 'Not authenticated' });
    }

    if (method === 'GET' && parsed.pathname === '/api/v1/profile') {
      return sendJson(res, 200, {
        id: 'u-1',
        username: 'runner',
        name: 'Elena Runner',
        email: 'elena@example.org',
        units: 'metric',
      });
    }

    if (method === 'GET' && parsed.pathname === '/api/v1/activities') {
      return sendJson(res, 200, { items: activities });
    }

    if (method === 'POST' && parsed.pathname === '/api/v1/activities/upload') {
      const created = {
        id: `act-${activities.length + 101}`,
        name: 'Uploaded GPX Session',
        activity_type: 'run',
        start_time: '2026-12-23T06:00:00Z',
        distance: 5000,
        total_elapsed_time: 1450,
        elevation_gain: 45,
        average_hr: 148,
        max_hr: 162,
        calories: 320,
      };
      activities.push(created);
      const jobId = `job-${ingestionJobs.size + 1}`;
      ingestionJobs.set(jobId, { pollCount: 0, activityId: created.id, filename: 'session.gpx' });
      res.writeHead(202, {
        'content-type': 'application/json',
        'content-location': `/api/v1/jobs/${jobId}`,
      });
      res.end(
        JSON.stringify({
          id: jobId,
          status: 'queued',
          kind: 'activity_upload',
          filename: 'session.gpx',
          activity_ids: [],
        }),
      );
      return;
    }

    const jobMatch = parsed.pathname.match(/^\/api\/v1\/jobs\/([^/]+)$/);
    if (method === 'GET' && jobMatch) {
      const jobId = decodeURIComponent(jobMatch[1]!);
      const job = ingestionJobs.get(jobId);
      if (!job) return sendJson(res, 404, { detail: 'Job not found' });
      job.pollCount += 1;
      return sendJson(res, 200, {
        id: jobId,
        status: 'succeeded',
        kind: 'activity_upload',
        filename: job.filename,
        activity_ids: [job.activityId],
      });
    }

    const activityReadMatch = parsed.pathname.match(/^\/api\/v1\/activities\/([^/]+)$/);
    if (method === 'GET' && activityReadMatch) {
      const id = decodeURIComponent(activityReadMatch[1]!);
      const found = activities.find((a) => a.id === id);
      if (!found) return sendJson(res, 404, { detail: 'Activity not found' });
      return sendJson(res, 200, found);
    }

    const exportMatch = parsed.pathname.match(/^\/api\/v1\/activities\/([^/]+)\/(export|file)$/);
    if (method === 'GET' && exportMatch) {
      const [, actId, kind] = exportMatch;
      if (kind === 'export') {
        res.writeHead(200, {
          'content-type': 'application/gpx+xml',
          'content-disposition': `attachment; filename="activity_${actId}.gpx"`,
        });
        res.end('<?xml version="1.0"?><gpx version="1.1"><trk><name>Morning Tempo Run</name></trk></gpx>');
        return;
      }
      res.writeHead(200, {
        'content-type': 'application/octet-stream',
        'content-disposition': `attachment; filename="activity_${actId}.fit"`,
      });
      res.end(Buffer.from('.FIT-HEADER-BYTES', 'utf8'));
      return;
    }

    if (method === 'GET' && parsed.pathname === '/api/v1/gears') {
      return sendJson(res, 200, { items: gears });
    }

    if (method === 'GET' && parsed.pathname === '/api/v1/health/stats/daily') {
      return sendJson(res, 200, healthDashboard);
    }

    sendJson(res, 404, { detail: `Unhandled ${method} ${parsed.pathname}` });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to bind Endurain test server.');

  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    apiKey,
    jwtToken,
    requests,
    close: () =>
      new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}
