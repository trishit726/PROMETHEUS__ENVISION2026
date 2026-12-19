import { useEffect, useState } from 'react';

function formatUtc(date) {
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss} UTC`;
}

export function useUtcClock() {
  const [time, setTime] = useState(() => formatUtc(new Date()));

  useEffect(() => {
    const id = window.setInterval(() => {
      setTime(formatUtc(new Date()));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  return time;
}
