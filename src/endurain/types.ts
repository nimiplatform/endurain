export type EndurainAuthMode = 'api-key' | 'bearer';

export interface EndurainConnectionInfo {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly authMode: EndurainAuthMode;
  readonly label: string;
  readonly hasCredential: true;
  readonly updatedAt: string;
  readonly sessionOnly: boolean;
  readonly proxyBaseUrl: string;
}

export interface EndurainReconnectHint {
  readonly serverUrl: string;
  readonly label: string;
  readonly authMode: EndurainAuthMode;
  readonly reason: 'legacy-plaintext-purged' | 'encryption-unavailable' | 'session-only-reconnect';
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

export interface EndurainHostBridge {
  readonly getConnection: () => Promise<EndurainConnectionInfo | null>;
  readonly getReconnectHint: () => Promise<EndurainReconnectHint | null>;
  readonly testConnection: (input: {
    serverUrl: string;
    authMode: EndurainAuthMode;
    credential: string;
  }) => Promise<EndurainConnectionTestResult>;
  readonly loginAndSave: (input: {
    serverUrl: string;
    username: string;
    password: string;
    label?: string;
  }) => Promise<{ readonly ok: boolean; readonly connection?: EndurainConnectionInfo; readonly error?: string }>;
  readonly saveConnection: (input: {
    serverUrl: string;
    authMode: EndurainAuthMode;
    credential: string;
    label?: string;
  }) => Promise<EndurainConnectionInfo>;
  readonly disconnect: () => Promise<{ ok: boolean }>;
}

export interface EndurainActivity {
  readonly id: string;
  readonly name: string;
  readonly activityType: string;
  readonly startTime: string;
  readonly distanceMeters: number;
  readonly durationSeconds: number;
  readonly elevationGainMeters: number | null;
  readonly averageHr: number | null;
  readonly maxHr: number | null;
  readonly calories: number | null;
  readonly notes?: string | null;
}

export interface EndurainGear {
  readonly id: string;
  readonly nickname: string;
  readonly brand?: string | null;
  readonly model?: string | null;
  readonly gearType: string;
  readonly initialKm: number;
  readonly totalKm: number;
  readonly isActive: boolean;
}

export interface EndurainHealthDailyEntry {
  readonly date: string;
  readonly weightKg: number | null;
  readonly sleepMinutes: number | null;
  readonly steps: number | null;
  readonly restingHr: number | null;
  readonly waterMl: number | null;
}

export interface EndurainLiveSnapshot {
  readonly fetchedAt: string;
  readonly profile: EndurainUserProfile;
  readonly activities: readonly EndurainActivity[];
  readonly gears: readonly EndurainGear[];
  readonly healthDaily: readonly EndurainHealthDailyEntry[];
}
