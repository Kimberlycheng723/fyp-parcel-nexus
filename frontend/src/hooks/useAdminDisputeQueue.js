import { useCallback, useEffect, useRef, useState } from 'react';
import { getDisputes } from '../services/api.js';
import { acquireRealtimeSocket, releaseRealtimeSocket } from '../services/socket.js';
import { ADMIN_DISPUTE_STAGES } from '../utils/adminDisputes.js';

function groupFrom(data, page = 1) {
  const items = data.disputes || [];
  return { items, pagination: data.pagination || { page, total: items.length, total_pages: page } };
}

export function useAdminDisputeQueue(filters) {
  const key = JSON.stringify(filters);
  const [state, setState] = useState({ key: '', groups: {}, loading: true, error: '', more: {}, moreErrors: {} });
  const controllerRef = useRef(null), moreRef = useRef(new Map()), sequence = useRef(0);
  const stopMore = () => { moreRef.current.forEach(controller => controller.abort()); moreRef.current.clear(); };

  const reload = useCallback(async () => {
    const request = ++sequence.current;
    controllerRef.current?.abort(); stopMore();
    const controller = new AbortController(); controllerRef.current = controller;
    setState(current => ({ ...current, key, groups: current.key === key ? current.groups : {}, loading: true, error: '', more: {}, moreErrors: {} }));
    try {
      const activeFilters = JSON.parse(key);
      const stages = activeFilters.openOverWeek ? ADMIN_DISPUTE_STAGES.filter(stage => stage.status !== 'RESOLVED') : ADMIN_DISPUTE_STAGES;
      const results = await Promise.all(stages.map(async stage => [stage.status,
        groupFrom(await getDisputes({ ...activeFilters, status: stage.status, page: 1, limit: 100 }, { signal: controller.signal }))]));
      if (!controller.signal.aborted && request === sequence.current) setState({ key, groups: Object.fromEntries(results), loading: false, error: '', more: {}, moreErrors: {} });
    } catch (error) {
      if (!controller.signal.aborted && request === sequence.current) setState(current => ({ ...current, loading: false, error: error.message || 'Unable to load issues.' }));
    }
  }, [key]);

  useEffect(() => {
    void reload();
    return () => { controllerRef.current?.abort(); stopMore(); };
  }, [reload]);

  useEffect(() => {
    const socket = acquireRealtimeSocket(); let timer;
    const changed = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { void reload(); }, 150);
    };
    socket.on('dispute:changed', changed);
    return () => { clearTimeout(timer); socket.off('dispute:changed', changed); releaseRealtimeSocket(); };
  }, [reload]);

  async function loadMore(status) {
    const group = state.groups[status];
    if (state.loading || state.key !== key || !group || moreRef.current.has(status)
      || group.pagination.page >= group.pagination.total_pages) return;
    const controller = new AbortController(), request = sequence.current;
    moreRef.current.set(status, controller);
    setState(current => ({ ...current, more: { ...current.more, [status]: true }, moreErrors: { ...current.moreErrors, [status]: '' } }));
    try {
      const next = groupFrom(await getDisputes({ ...filters, status, page: group.pagination.page + 1, limit: 100 }, { signal: controller.signal }));
      if (controller.signal.aborted || request !== sequence.current) return;
      setState(current => {
        const seen = new Set(current.groups[status].items.map(item => item.dispute_id));
        return { ...current, groups: { ...current.groups, [status]: { ...next, items: [...current.groups[status].items, ...next.items.filter(item => !seen.has(item.dispute_id))] } } };
      });
    } catch (error) {
      if (!controller.signal.aborted && request === sequence.current) setState(current => ({ ...current, moreErrors: { ...current.moreErrors, [status]: error.message || 'Unable to load more issues.' } }));
    } finally {
      if (moreRef.current.get(status) === controller) moreRef.current.delete(status);
      if (!controller.signal.aborted && request === sequence.current) setState(current => ({ ...current, more: { ...current.more, [status]: false } }));
    }
  }

  return { ...state, groups: state.key === key ? state.groups : {}, loading: state.key !== key || state.loading, moving: false, reload, loadMore };
}
