import { createContext, useContext, useMemo, useState, useCallback } from 'react';

const FilterContext = createContext(null);

/**
 * Shared filter state across all dashboard sections:
 * - selectedChannels: string[] of active channel keys
 * - timeRange: { startMs: number | null, endMs: number | null }
 * - activePreset: '6H' | '24H' | '3D' | 'ALL' | 'CUSTOM'
 * - selectedAlertId: string | null
 */
export function FilterProvider({ children, initialChannels = [] }) {
  const [selectedChannels, setSelectedChannels] = useState(initialChannels);
  const [timeRange, setTimeRange] = useState({ startMs: null, endMs: null });
  const [activePreset, setActivePreset] = useState('ALL');
  const [selectedAlertId, setSelectedAlertId] = useState(null);

  const toggleChannel = useCallback((key) => {
    setSelectedChannels((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }, []);

  const resetFilters = useCallback(() => {
    setTimeRange({ startMs: null, endMs: null });
    setActivePreset('ALL');
    setSelectedAlertId(null);
  }, []);

  const filterBadgeLabel =
    activePreset === 'ALL' && timeRange.startMs === null && timeRange.endMs === null
      ? 'ALL DATA'
      : `FILTERED: ${activePreset}`;

  const value = useMemo(
    () => ({
      selectedChannels,
      setSelectedChannels,
      toggleChannel,
      timeRange,
      setTimeRange,
      activePreset,
      setActivePreset,
      filterBadgeLabel,
      selectedAlertId,
      setSelectedAlertId,
      resetFilters,
    }),
    [
      selectedChannels,
      toggleChannel,
      timeRange,
      activePreset,
      filterBadgeLabel,
      selectedAlertId,
      resetFilters,
    ]
  );

  return (
    <FilterContext.Provider value={value}>{children}</FilterContext.Provider>
  );
}

export function useFilters() {
  const ctx = useContext(FilterContext);
  if (!ctx) {
    throw new Error('useFilters must be used inside <FilterProvider>');
  }
  return ctx;
}
