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
      initial_kms: 0,
      total_kms: 342.5,
      is_active: true,
    },
  ];

  const healthDaily = [
    {
      date: '2026-12-22',
      weight: 69.4,
      sleep_minutes: 455,
      steps: 13840,
      resting_hr: 49,
      water_ml: 2600,
    },
  ];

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
      if (params.get('username') === 'runner' && params.get('password') === 'secret-pass') {
        return sendJson(res, 200, { access_token: jwtToken, token_type: 'bearer' });
      }
      return sendJson(res, 401, { detail: 'Invalid credentials' });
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
      return sendJson(res, 201, created);
    }

    const exportMatch = parsed.pathname.match(/^\/api\/v1\/activities\/([^/]+)\/(export|file)$/);
    if (method === 'GET' && exportMatch) {
      const [, , kind] = exportMatch;
      if (kind === 'export') {
        res.writeHead(200, { 'content-type': 'application/gpx+xml' });
        res.end('<?xml version="1.0"?><gpx version="1.1"><trk><name>Morning Tempo Run</name></trk></gpx>');
        return;
      }
      res.writeHead(200, { 'content-type': 'application/octet-stream' });
      res.end(Buffer.from('.FIT-HEADER-BYTES', 'utf8'));
      return;
    }

    if (method === 'GET' && parsed.pathname === '/api/v1/gears') {
      return sendJson(res, 200, { items: gears });
    }

    if (method === 'GET' && parsed.pathname === '/api/v1/health/stats/daily') {
      return sendJson(res, 200, { items: healthDaily });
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
