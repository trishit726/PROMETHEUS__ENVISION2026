import { useEffect, useState } from 'react';
import {
  getAlerts,
  getChannels,
  getManifest,
  getScores,
  getTelemetry,
} from '../data/adapter';

/**
 * Loads all mission datasets once through src/data/adapter.js.
 * Returns { data, loading, error, reload }.
 */
export function useData() {
  const [data, setData] = useState({
    manifest: null,
    telemetry: [],
    scores: [],
    alerts: [],
    channels: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    Promise.all([
      getManifest(),
      getTelemetry(),
      getScores(),
      getAlerts(),
      getChannels(),
    ])
      .then(([manifest, telemetry, scores, alerts, channels]) => {
        if (cancelled) return;
        setData({ manifest, telemetry, scores, alerts, channels });
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [version]);

  const reload = () => setVersion((v) => v + 1);

  return { data, loading, error, reload };
}
