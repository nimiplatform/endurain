import { useCallback, useEffect, useRef, useState } from 'react';
import { AiCoachDrawer } from './components/AiCoachDrawer';
import { ConnectEndurainView } from './components/ConnectEndurainView';
import { EndurainDashboard } from './components/EndurainDashboard';
import { fetchEndurainLiveSnapshot } from './endurain/api';
import type {
  EndurainConnectionInfo,
  EndurainLiveSnapshot,
  EndurainReconnectHint,
} from './endurain/types';
import { createPassiveNimiLifecycleController, getAccountEpoch } from './nimi/runtime';

export function App() {
  const [connection, setConnection] = useState<EndurainConnectionInfo | null>(null);
  const [reconnectHint, setReconnectHint] = useState<EndurainReconnectHint | null>(null);
  const [snapshot, setSnapshot] = useState<EndurainLiveSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [coachOpen, setCoachOpen] = useState(false);
  const [bootstrapping, setBootstrapping] = useState(true);
  const fetchAbortRef = useRef<AbortController | null>(null);

  const loadSnapshot = useCallback(async (conn: EndurainConnectionInfo) => {
    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;
    const startEpoch = getAccountEpoch();
    setLoading(true);
    setError(null);
    try {
      const next = await fetchEndurainLiveSnapshot(conn.proxyBaseUrl, { signal: controller.signal });
      if (controller.signal.aborted || startEpoch !== getAccountEpoch()) return;
      setSnapshot(next);
    } catch (err) {
      if (controller.signal.aborted || startEpoch !== getAccountEpoch()) return;
      setError(err instanceof Error ? err.message : 'Failed to load Endurain data.');
    } finally {
      if (!controller.signal.aborted && startEpoch === getAccountEpoch()) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const lifecycle = createPassiveNimiLifecycleController({
      onAbortInFlightWork: () => {
        fetchAbortRef.current?.abort();
      },
      onAccountSessionCleared: () => {
        fetchAbortRef.current?.abort();
        // Immediately wipe sensitive health & activity records from volatile memory
        setSnapshot(null);
        setConnection(null);
        setCoachOpen(false);
        void window.endurainNimiHost?.disconnect().catch(() => undefined);
      },
    });
    return () => {
      lifecycle.dispose();
      fetchAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const host = window.endurainNimiHost;
        if (!host) return;
        const [conn, hint] = await Promise.all([host.getConnection(), host.getReconnectHint()]);
        if (!active) return;
        setReconnectHint(hint);
        if (conn) {
          setConnection(conn);
          await loadSnapshot(conn);
        }
      } finally {
        if (active) setBootstrapping(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadSnapshot]);

  const handleConnected = (conn: EndurainConnectionInfo) => {
    setReconnectHint(null);
    setConnection(conn);
    void loadSnapshot(conn);
  };

  const handleDisconnect = async () => {
    fetchAbortRef.current?.abort();
    setSnapshot(null);
    setConnection(null);
    setCoachOpen(false);
    await window.endurainNimiHost?.disconnect();
  };

  if (bootstrapping) {
    return (
      <div className="min-h-full flex items-center justify-center text-sm text-[var(--text-secondary)]">
        Initializing Endurain Companion...
      </div>
    );
  }

  return (
    <>
      {!connection ? (
        <ConnectEndurainView reconnectHint={reconnectHint} onConnected={handleConnected} />
      ) : (
        <EndurainDashboard
          connection={connection}
          snapshot={snapshot}
          loading={loading}
          error={error}
          onRefresh={() => loadSnapshot(connection)}
          onDisconnect={handleDisconnect}
          onOpenCoach={() => setCoachOpen(true)}
        />
      )}

      <AiCoachDrawer open={coachOpen} onClose={() => setCoachOpen(false)} snapshot={snapshot} />
    </>
  );
}

export default App;
