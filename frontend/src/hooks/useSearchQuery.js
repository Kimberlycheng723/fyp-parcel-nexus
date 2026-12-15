import { useEffect } from 'react';
import { useListSessionState } from './useListSessionState.js';

const readSearch = () => new URLSearchParams(window.location.search).get('search')?.slice(0, 120);

// Header searches can navigate to the page that is already mounted.
export function useSearchQuery({ setPage, setDateRange, owner, field } = {}) {
  const [search, setSearch] = useListSessionState(owner, field, '', readSearch);
  useEffect(() => {
    const path = window.location.pathname;
    const syncSearch = () => {
      if (window.location.pathname !== path) return;
      const next = readSearch();
      if (owner && next === undefined) return;
      setSearch(next ?? ''); setPage?.(1);
      if (next !== undefined) setDateRange?.('all');
    };
    window.addEventListener('popstate', syncSearch);
    return () => window.removeEventListener('popstate', syncSearch);
  }, [owner, setPage, setDateRange, setSearch]);
  return [search, setSearch];
}
