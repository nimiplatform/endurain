import { useState, type FormEvent } from 'react';
import { Activity, AlertTriangle, CheckCircle2, KeyRound, Link2, Lock, ShieldCheck } from 'lucide-react';
import type {
  EndurainAuthMode,
  EndurainConnectionInfo,
  EndurainConnectionTestResult,
  EndurainReconnectHint,
} from '../endurain/types';

interface ConnectEndurainViewProps {
  readonly reconnectHint: EndurainReconnectHint | null;
  readonly onConnected: (connection: EndurainConnectionInfo) => void;
}

export function ConnectEndurainView({ reconnectHint, onConnected }: ConnectEndurainViewProps) {
  const [serverUrl, setServerUrl] = useState(reconnectHint?.serverUrl ?? 'http://127.0.0.1:8080');
  const [signInTab, setSignInTab] = useState<'api-key' | 'password'>('api-key');
  const [authMode, setAuthMode] = useState<EndurainAuthMode>(reconnectHint?.authMode ?? 'api-key');
  const [credential, setCredential] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [label, setLabel] = useState(reconnectHint?.label ?? '');
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<EndurainConnectionTestResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const host = window.endurainNimiHost;

  const handleTest = async () => {
    if (!host) {
      setError('Native Electron host bridge is unavailable.');
      return;
    }
    setError(null);
    setTestResult(null);
    setTesting(true);
    try {
      const res = await host.testConnection({
        serverUrl: serverUrl.trim(),
        authMode,
        credential: credential.trim(),
      });
      setTestResult(res);
      if (!res.ok) setError(res.error ?? 'Connection test failed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection test failed.');
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!host) {
      setError('Native Electron host bridge is unavailable.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      if (signInTab === 'password') {
        const res = await host.loginAndSave({
          serverUrl: serverUrl.trim(),
          username: username.trim(),
          password,
          label: label.trim() || undefined,
        });
        if (!res.ok || !res.connection) {
          setError(res.error ?? 'Endurain sign-in failed.');
          return;
        }
        setPassword('');
        onConnected(res.connection);
        return;
      }

      const verified = await host.testConnection({
        serverUrl: serverUrl.trim(),
        authMode,
        credential: credential.trim(),
      });
      setTestResult(verified);
      if (!verified.ok) {
        setError(verified.error ?? 'Unable to verify Endurain credentials.');
        return;
      }
      const saved = await host.saveConnection({
        serverUrl: verified.serverUrl ?? serverUrl.trim(),
        authMode,
        credential: credential.trim(),
        label: label.trim() || verified.profile?.name || undefined,
      });
      setCredential('');
      onConnected(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-full flex items-center justify-center p-6">
      <div className="w-full max-w-xl endurain-card p-6 space-y-5 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-[var(--brand)] text-white flex items-center justify-center shrink-0">
            <Activity className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-semibold">Connect to Self-Hosted Endurain</h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Honest native FastAPI v1 fitness companion — zero seeded workouts or browser health caches.
            </p>
          </div>
        </div>

        {reconnectHint && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              Re-authenticate with <strong>{reconnectHint.serverUrl}</strong> ({reconnectHint.reason}).
            </span>
          </div>
        )}

        <div className="flex gap-2 border-b border-[var(--border-subtle)] pb-2 text-xs">
          <button
            type="button"
            onClick={() => setSignInTab('api-key')}
            className={`px-3 py-1.5 rounded-lg font-medium ${
              signInTab === 'api-key' ? 'bg-[var(--brand)] text-white' : 'bg-[var(--bg-subtle)]'
            }`}
          >
            API Key / Bearer Token
          </button>
          <button
            type="button"
            onClick={() => setSignInTab('password')}
            className={`px-3 py-1.5 rounded-lg font-medium ${
              signInTab === 'password' ? 'bg-[var(--brand)] text-white' : 'bg-[var(--bg-subtle)]'
            }`}
          >
            Username & Password (JWT)
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="endurain-url" className="text-sm font-medium flex items-center gap-1.5">
              <Link2 className="h-4 w-4 text-[var(--text-muted)]" />
              Endurain Server URL
            </label>
            <input
              id="endurain-url"
              type="url"
              required
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="http://127.0.0.1:8080 or https://endurain.example.com"
              className="w-full endurain-input px-3 py-2 text-sm"
            />
          </div>

          {signInTab === 'api-key' ? (
            <>
              <div className="flex gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setAuthMode('api-key')}
                  className={`px-2.5 py-1 rounded border ${
                    authMode === 'api-key' ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]' : ''
                  }`}
                >
                  X-API-Key Header
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('bearer')}
                  className={`px-2.5 py-1 rounded border ${
                    authMode === 'bearer' ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]' : ''
                  }`}
                >
                  Authorization: Bearer JWT
                </button>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="endurain-cred" className="text-sm font-medium flex items-center gap-1.5">
                  <KeyRound className="h-4 w-4 text-[var(--text-muted)]" />
                  {authMode === 'api-key' ? 'Endurain API Key' : 'Endurain Bearer JWT'}
                </label>
                <input
                  id="endurain-cred"
                  type="password"
                  required
                  autoComplete="off"
                  value={credential}
                  onChange={(e) => setCredential(e.target.value)}
                  placeholder="Paste your Endurain API key or access token"
                  className="w-full endurain-input px-3 py-2 text-sm"
                />
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <label htmlFor="endurain-user" className="text-sm font-medium">
                  Username
                </label>
                <input
                  id="endurain-user"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full endurain-input px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="endurain-pass" className="text-sm font-medium flex items-center gap-1.5">
                  <Lock className="h-4 w-4 text-[var(--text-muted)]" />
                  Password (exchanged for JWT in main process; password is never stored)
                </label>
                <input
                  id="endurain-pass"
                  type="password"
                  required
                  autoComplete="off"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full endurain-input px-3 py-2 text-sm"
                />
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <label htmlFor="endurain-label" className="text-sm font-medium">
              Server Label (optional)
            </label>
            <input
              id="endurain-label"
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Home NAS Endurain"
              className="w-full endurain-input px-3 py-2 text-sm"
            />
          </div>

          {testResult?.ok && testResult.profile && (
            <div className="rounded-lg border border-emerald-300 bg-[var(--brand-soft)] px-3.5 py-2.5 text-sm text-[var(--brand-soft-text)] flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                Verified <code>GET /api/v1/profile</code>: <strong>{testResult.profile.name}</strong> (
                {testResult.profile.username})
              </span>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            {signInTab === 'api-key' && (
              <button
                type="button"
                onClick={handleTest}
                disabled={testing || saving || !serverUrl.trim() || !credential.trim()}
                className="px-4 py-2 rounded-lg border border-[var(--border-strong)] text-sm font-medium disabled:opacity-50"
              >
                {testing ? 'Testing /api/v1/profile...' : 'Test Connection'}
              </button>
            )}
            <button
              type="submit"
              disabled={
                saving ||
                testing ||
                !serverUrl.trim() ||
                (signInTab === 'api-key' ? !credential.trim() : !username.trim() || !password)
              }
              className="px-4 py-2 rounded-lg bg-[var(--brand)] text-white text-sm font-medium hover:bg-[var(--brand-hover)] disabled:opacity-50"
            >
              {saving ? 'Connecting...' : signInTab === 'password' ? 'Sign In & Connect' : 'Verify & Connect'}
            </button>
          </div>
        </form>

        <div className="pt-3 border-t border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] flex items-start gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-[var(--brand)]" />
          <span>
            <strong>Sensitive Health Data Protection:</strong> Workouts, heart rate, sleep, and weight are never
            cached in browser <code>localStorage</code>, and the AI Training Coach runs strictly{' '}
            <code>local_only</code> on your device.
          </span>
        </div>
      </div>
    </div>
  );
}
