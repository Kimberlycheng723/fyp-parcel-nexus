import { useEffect, useState } from 'react';
import { readParcelFilters, parcelFilterQuery } from '../utils/parcelListFilters.js';

export function useParcelListFilters(setPage) {
  const [filters, setFilters] = useState(() => readParcelFilters(window.location.search));
  useEffect(() => {
    const sync = () => { setFilters(readParcelFilters(window.location.search)); setPage(1); };
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [setPage]);
  function updateFilters(patch) {
    setFilters(current => {
      const next = typeof patch === 'function' ? patch(current) : { ...current, ...patch };
      const query = parcelFilterQuery(next).toString();
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${query ? '?' + query : ''}${window.location.hash}`);
      return next;
    });
    setPage(1);
  }
  return [filters, updateFilters];
}
