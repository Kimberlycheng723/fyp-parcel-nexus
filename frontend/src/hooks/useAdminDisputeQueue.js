import { useCallback, useEffect, useRef, useState } from 'react';
import { getDisputes } from '../services/api.js';
import { acquireRealtimeSocket, releaseRealtimeSocket } from '../services/socket.js';
import { ADMIN_DISPUTE_STAGES } from '../utils/adminDisputes.js';
import { useListSessionState } from './useListSessionState.js';

function groupFrom(data, page = 1) {
  const items = data.disputes || [];
  return { items, pagination: data.pagination || { page, total: items.length, total_pages: page } };
}

export function useAdminDisputeQueue(filters, owner, statusFilter) {
  const key = JSON.stringify({ ...filters, statusFilter });
  const [saved, setSaved] = useListSessionState(owner, 'issues:loaded-pages', null);
  const initialPages = useRef(saved);
  const [state, setState] = useState({ key: '', groups: {}, loading: true, error: '', more: {}, moreErrors: {} });
  const controllerRef = useRef(null), moreRef = useRef(new Map()), sequence = useRef(0);
  const quietRefresh = useRef(null);
  const snapshot = useRef(state);
  useEffect(() => { snapshot.current = state; }, [state]);
  useEffect(() => {
    if (state.key !== key || state.loading || state.error) return;
    setSaved({ key, pages: Object.fromEntries(Object.entries(state.groups).map(([status, group]) => [status, group.pagination.page])) });
  }, [key, state.key, state.groups, state.loading, state.error, setSaved]);
  const stopMore = () => { moreRef.current.forEach(controller => controller.abort()); moreRef.current.clear(); };

  const reload = useCallback(async ({ quiet = false } = {}) => {
    const previous = snapshot.current;
    const savedPages = initialPages.current;
    if (quiet && (previous.key !== key || previous.loading)) return;
    const request = ++sequence.current;
    controllerRef.current?.abort(); stopMore();
    const controller = new AbortController(); controllerRef.current = controller;
    quietRefresh.current = quiet ? controller : null;
    setState(current => ({ ...current, key, groups: current.key === key ? current.groups : {}, loading: !quiet, error: quiet ? current.error : '', more: {}, moreErrors: {} }));
    try {
      const { statusFilter: _statusFilter, ...activeFilters } = JSON.parse(key);
      const stages = activeFilters.openOverWeek ? ADMIN_DISPUTE_STAGES.filter(stage => stage.status !== 'RESOLVED') : ADMIN_DISPUTE_STAGES;
      const results = await Promise.all(stages.map(async ({ status }) => {
        const fetchPage = async page => groupFrom(await getDisputes({ ...activeFilters, status, page, limit: 100 }, { signal: controller.signal }), page);
        const first = await fetchPage(1);
        const requestedPages = previous.key === key ? previous.groups[status]?.pagination.page
          : !previous.key && savedPages?.key === key ? savedPages.pages[status] : 1;
        const pageCount = Math.min(requestedPages || 1, first.pagination.total_pages || 1);
        const rest = await Promise.all(Array.from({ length: pageCount - 1 }, (_, index) => fetchPage(index + 2)));
        const items = new Map([first, ...rest].flatMap(group => group.items.map(item => [item.dispute_id, item])));
        return [status, { items: [...items.values()], pagination: (rest.at(-1) || first).pagination }];
      }));
      if (!controller.signal.aborted && request === sequence.current) setState({ key, groups: Object.fromEntries(results), loading: false, error: '', more: {}, moreErrors: {} });
    } catch (error) {
      if (!quiet && !controller.signal.aborted && request === sequence.current) setState(current => ({ ...current, loading: false, error: error.message || 'Unable to load issues.' }));
    } finally {
      if (quietRefresh.current === controller) quietRefresh.current = null;
    }
  }, [key]);

  useEffect(() => {
    void reload();
    return () => { controllerRef.current?.abort(); stopMore(); };
  }, [reload]);

  useEffect(() => {
    const socket = acquireRealtimeSocket(); let timer;
    let needsFullReload = false;
    const changed = event => {
      needsFullReload ||= !['MESSAGE_CREATED', 'MENTIONS_READ', 'MESSAGES_READ'].includes(event?.action);
      clearTimeout(timer);
      timer = setTimeout(() => { const quiet = !needsFullReload; needsFullReload = false; void reload({ quiet }); }, 150);
    };
    socket.on('dispute:changed', changed);
    return () => { clearTimeout(timer); socket.off('dispute:changed', changed); releaseRealtimeSocket(); };
  }, [reload]);

  async function loadMore(status) {
    const group = state.groups[status];
    if (state.loading || quietRefresh.current || state.key !== key || !group || moreRef.current.has(status)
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
