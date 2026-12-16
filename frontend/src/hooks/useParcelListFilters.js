import { useEffect } from 'react';
import { readParcelFilters, parcelFilterQuery } from '../utils/parcelListFilters.js';
import { useListSessionState } from './useListSessionState.js';

const filterParams = ['status', 'search', 'parcel_room_id', 'sort_by', 'sort_order', 'overdue_bucket',
  'date_from', 'date_to', 'collected_from', 'collected_to'];
function readExplicitFilters() {
  const params = new URLSearchParams(window.location.search);
  if (filterParams.some(key => params.has(key))) return readParcelFilters(params);
}

export function useParcelListFilters(setPage, owner) {
  const [filters, setFilters] = useListSessionState(owner, 'parcels:filters', readParcelFilters, readExplicitFilters);
  useEffect(() => {
    const path = window.location.pathname;
    const sync = () => {
      if (window.location.pathname !== path) return;
      setFilters(readParcelFilters(window.location.search)); setPage(1);
    };
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [setFilters, setPage]);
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
