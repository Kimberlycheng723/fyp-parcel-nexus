import { useCallback, useEffect, useRef, useState } from 'react';

export function useSaveFeedback() {
  const [saved, setSaved] = useState(false);
  const timer = useRef(null);
  const clearSaved = useCallback(() => {
    window.clearTimeout(timer.current);
    setSaved(false);
  }, []);
  const markSaved = useCallback(() => {
    window.clearTimeout(timer.current);
    setSaved(true);
    timer.current = window.setTimeout(() => setSaved(false), 2400);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return { saved, markSaved, clearSaved };
}
