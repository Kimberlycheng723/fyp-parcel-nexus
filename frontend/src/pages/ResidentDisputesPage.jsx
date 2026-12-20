import { LoadingSkeleton } from '../components/common/Spinner.jsx';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, CircleCheck, Clock, List, Plus, Search, Send } from "lucide-react";
import { RequestError } from '../components/common/RequestError.jsx';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { MobileFilterPanel, MobileFilterToggle, MobileSortOptions, useMobileFilters } from '../components/common/MobileFilters.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useListSessionState } from '../hooks/useListSessionState.js';

import { ProtectedLayout } from "../components/layout/ProtectedLayout.jsx";
import { CompactTablePagination } from "../components/common/CompactTablePagination.jsx";
import { ParcelCourier } from "../components/parcels/ParcelCourier.jsx";
import { ResidentIssueStatusBadge } from "../components/issues/ResidentIssueStatusBadge.jsx";
import { getDisputes } from "../services/api.js";
import { navigate } from "../utils/navigation.js";
import { formatParcelTableDateTime } from "../utils/parcelTableDateTime.js";
import { IssueEmptyArt } from "../components/issues/IssueEmptyArt.jsx";
import {
  disputeIssueLabel,
  RESIDENT_ISSUE_STATUS_TABS as STATUS_TABS
} from "../utils/disputes.js";

const STATUS_TAB_ICONS = { ALL: List, OPEN: Send, IN_REVIEW: Clock, RESOLVED: CircleCheck };

const SORT_COLUMNS = [
  { label: 'Latest update', descending: 'RECENTLY_UPDATED', ascending: 'OLDEST_UPDATED' },
  { label: 'Reported on', descending: 'NEWEST', ascending: 'OLDEST' }
];
const MOBILE_SORT_OPTIONS = [
  { value: 'NEWEST', label: 'Newest Reported' }, { value: 'OLDEST', label: 'Oldest Reported' },
  { value: 'RECENTLY_UPDATED', label: 'Recently Updated' }, { value: 'OLDEST_UPDATED', label: 'Least Recently Updated' }
];
const UPDATE_LABELS = {
  RESIDENT_REPLY: 'You replied',
  RESIDENT_EDIT: 'You updated this issue',
  YOU_REPORTED: 'You reported this',
  REPORTED: 'Issue reported',
  SUBMITTED: 'You reported this',
  IN_REVIEW: 'Status changed to In Review',
  CLOSED: 'Issue closed'
};
const RELATIVE_TIME = new Intl.RelativeTimeFormat('en', { numeric: 'always' });

function relativeUpdateTime(value) {
  const minutes = Math.floor((Date.now() - Date.parse(value)) / 60000);
  if (!Number.isFinite(minutes)) return null;
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return RELATIVE_TIME.format(-minutes, 'minute');
  if (minutes < 1440) return RELATIVE_TIME.format(-Math.floor(minutes / 60), 'hour');
  return RELATIVE_TIME.format(-Math.floor(minutes / 1440), 'day');
}

const hasUnreadUpdate = dispute => dispute.latest_update?.kind === 'STAFF_REPLY' && dispute.has_unread_staff_reply;

function LatestIssueUpdate({ dispute }) {
  const kind = dispute.latest_update?.kind || 'REPORTED';
  const at = dispute.latest_update?.at || dispute.created_at;
  const isReply = kind === 'STAFF_REPLY';
  const unread = hasUnreadUpdate(dispute);
  const count = Math.max(1, Number(unread ? dispute.unread_staff_reply_count : dispute.latest_update?.reply_count) || 0);
  const label = isReply
    ? `${count} ${unread ? 'new' : 'staff'} ${count === 1 ? 'reply' : 'replies'}`
    : UPDATE_LABELS[kind] || UPDATE_LABELS.REPORTED;
  const relativeTime = relativeUpdateTime(at);
  return (
    <span className={`resident-issue-update${unread ? ' is-unread-reply' : ''}`}>
      <span className="resident-issue-update-label">{label}</span>
      {relativeTime && <time dateTime={at} title={formatParcelTableDateTime(at)}>{relativeTime}</time>}
    </span>
  );
}

function ReportedDateTime({ value }) {
  if (!Number.isFinite(Date.parse(value))) return 'Not recorded';
  return <time className="resident-issue-reported" dateTime={value}>{formatParcelTableDateTime(value)}</time>;
}

function issueParcelValue(issue, field) {
  const value = issue.parcel?.[field];
  return issue.issue_type === 'OTHER' && (!value || value === 'Not provided') ? '\u2014' : value;
}

function residentIssueTitle(issue) {
  return (issue.issue_type === 'OTHER' && issue.summary?.trim()) || disputeIssueLabel(issue.issue_type);
}

function IssueCourier({ issue }) {
  return issueParcelValue(issue, 'courier_name') === '\u2014' ? '\u2014' : <ParcelCourier courier={issue.parcel} badge="none" />;
}

function issueSortOrder(column, sort) {
  if (sort === column.descending) return 'descending';
  if (sort === column.ascending) return 'ascending';
  return undefined;
}

function IssueSortButton({ column, sort, onSort }) {
  const order = issueSortOrder(column, sort);
  const Icon = order === 'ascending' ? ArrowUp : order === 'descending' ? ArrowDown : ArrowUpDown;
  const nextOrder = order === 'descending' ? 'ascending' : 'descending';
  const direction = nextOrder === 'ascending' ? 'oldest first' : 'newest first';
  const action = `Sort by ${column.label}, ${direction}`;

  return <button type="button" className={`parcel-sort-header resident-issue-sort-button${order ? ' is-active' : ''}`}
    aria-label={action} title={action}
    onClick={() => onSort(column[nextOrder])}>
    <span>{column.label}</span><Icon size={13} aria-hidden="true" />
  </button>;
}

export function ResidentDisputesPage() {
  const { user } = useAuth();
  const owner = user ? `${user.user_id}:${user.role}` : null;
  const [tabKey, setTabKey] = useListSessionState(owner, 'resident-issues:status', STATUS_TABS[0].key);
  const activeTab = STATUS_TABS.find(tab => tab.key === tabKey) || STATUS_TABS[0];
  const [disputes, setDisputes] = useState([]);
  const [counts, setCounts] = useState({});
  const [pagination, setPagination] = useState({ page: 1, total: 0, total_pages: 0 });
  const restore = useRef(window.history.state?.residentIssuesReturn);
  const [page, setPage] = useListSessionState(owner, 'resident-issues:page', 1,
    () => restore.current?.owner === owner ? restore.current?.page : undefined);
  const [pageSize, setPageSize] = useListSessionState(owner, 'resident-issues:page-size', 10);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useListSessionState(owner, 'resident-issues:search', '');
  const [debouncedSearch, setDebouncedSearch] = useState(() => search.trim());
  const [sort, setSort] = useListSessionState(owner, 'resident-issues:sort', 'NEWEST');
  const mobileFilters = useMobileFilters(sort !== 'NEWEST');
  const requestRef = useRef(null);
  const listRef = useRef(null);
  const searchRef = useRef(null);

  useEffect(() => {
    const query = search.trim();
    if (query === debouncedSearch) return;
    const timer = window.setTimeout(() => { setDebouncedSearch(query); setPage(1); }, 250);
    return () => window.clearTimeout(timer);
  }, [search, debouncedSearch]);

  const loadDisputes = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setIsLoading(true);
    setError("");

    try {
      const currentRequest = getDisputes({
        status: activeTab.status,
        search: debouncedSearch,
        sort,
        page,
        limit: pageSize
      }, { signal: controller.signal });
      const countRequests = STATUS_TABS.map((tab) => {
        if (tab.key === activeTab.key && page === 1) return currentRequest;
        return getDisputes({ status: tab.status, search: debouncedSearch, sort: 'NEWEST', page: 1, limit: 1 }, { signal: controller.signal });
      });
      const [currentData, countData] = await Promise.all([
        currentRequest,
        Promise.all(countRequests)
      ]);

      if (controller.signal.aborted) return;
      const total = Number(countData[STATUS_TABS.indexOf(activeTab)]?.pagination?.total) || 0;
      const lastPage = Math.max(1, Math.ceil(total / pageSize));
      if (page > lastPage) {
        setPage(lastPage);
        return;
      }
      setPagination({ page, total, total_pages: lastPage });
      setDisputes(currentData.disputes || []);
      setCounts(Object.fromEntries(
        STATUS_TABS.map((tab, index) => [tab.key, Number(countData[index]?.pagination?.total || 0)])
      ));
    } catch (requestError) {
      if (!controller.signal.aborted) setError(requestError.message || "Unable to load your issues.");
    } finally {
      if (!controller.signal.aborted) setIsLoading(false);
    }
  }, [activeTab, page, pageSize, debouncedSearch, sort]);

  useEffect(() => {
    void loadDisputes();
    return () => requestRef.current?.abort();
  }, [loadDisputes]);

  useLayoutEffect(() => {
    const previous = restore.current;
    if (isLoading || error || Number(pagination.page) !== page || previous?.owner !== owner) return;
    restore.current = null;
    const row = Array.from(listRef.current.querySelectorAll('[data-resident-issue-id]')).find(node =>
      node.dataset.residentIssueId === previous.issueId && node.getClientRects().length);
    const target = row || searchRef.current;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: row ? 'center' : 'nearest' });
  }, [isLoading, error, pagination, page, owner]);

  function selectTab(tab) {
    setTabKey(tab.key);
    setPage(1);
  }

  function selectSort(value) {
    setSort(value);
    setPage(1);
  }

  function openDispute(disputeId) {
    window.history.replaceState({
      ...window.history.state,
      residentIssuesReturn: { owner, page: search.trim() === debouncedSearch ? page : 1, issueId: disputeId }
    }, '');
    navigate(`/issues/${disputeId}`, { fromResidentIssues: true });
  }

  const hasRows = !isLoading && disputes.length > 0;

  return (
    <ProtectedLayout pageActions={
      <button className="dispute-primary-button" type="button" onClick={() => navigate("/issues/new")}>
        <Plus size={17} /> Report an Issue
      </button>
    }>
      <section ref={listRef} className="resident-disputes-page compact-data-page animate-rise">
        <nav className="resident-tabs resident-issue-tabs" aria-label="Issue status filters">
          {STATUS_TABS.map((tab) => {
            const Icon = STATUS_TAB_ICONS[tab.key];
            return (
            <button
              className={activeTab.key === tab.key ? "active" : ""}
              type="button"
              aria-pressed={activeTab.key === tab.key}
              onClick={() => selectTab(tab)}
              key={tab.key}
            >
              <Icon size={14} aria-hidden="true" />{tab.label} <span>{counts[tab.key] || 0}</span>
            </button>
            );
          })}
        </nav>

        <div className="resident-issue-list-toolbar">
          <div className="resident-issue-list-search">
            <Search size={17} aria-hidden="true" />
            <input ref={searchRef} type="search" aria-label="Search issues" placeholder="Search by issue ID, category, tracking number or courier" maxLength={120} value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} />
            <MobileFilterToggle {...mobileFilters.toggle} />
          </div>
        </div>

        {error && <RequestError message={error} onRetry={loadDisputes} />}

        <MobileFilterPanel {...mobileFilters.panel} heading="Sort" onReset={() => selectSort('NEWEST')}>
          <MobileSortOptions legend="Sort issues" options={MOBILE_SORT_OPTIONS} value={sort} onChange={selectSort} />
        </MobileFilterPanel>

        <div className="resident-issue-results compact-table-frame">
          <table className="resident-disputes-table system-compact-table">
            <thead>
              <tr>
                <th scope="col">Issue ID</th>
                <th scope="col">Issue category</th>
                <th scope="col">Tracking number</th>
                <th scope="col">Courier</th>
                <th scope="col">Status</th>
                {SORT_COLUMNS.map(column => <th key={column.label} scope="col" className="resident-issue-sort-column" aria-sort={issueSortOrder(column, sort)}>
                  <IssueSortButton column={column} sort={sort} onSort={selectSort} />
                </th>)}
                <th scope="col" className="resident-issue-open-column" aria-hidden="true" />
              </tr>
            </thead>
            <tbody aria-busy={isLoading}>
              {hasRows && disputes.map((dispute) => (
                <tr data-resident-issue-id={dispute.dispute_id} className={hasUnreadUpdate(dispute) ? 'has-unread-staff-reply' : undefined} tabIndex={0} onClick={() => openDispute(dispute.dispute_id)} onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    openDispute(dispute.dispute_id);
                  }
                }} key={dispute.dispute_id}>
                  <td><span className="resident-issue-reference-label" title={dispute.dispute_reference}>{dispute.dispute_reference}</span></td>
                  <td><span className="table-ellipsis" title={residentIssueTitle(dispute)}>{residentIssueTitle(dispute)}</span>{dispute.issue_type !== 'OTHER' && dispute.summary && <small className="resident-issue-summary table-ellipsis" title={dispute.summary}>{dispute.summary}</small>}</td>
                  <td><span className="table-ellipsis" title={issueParcelValue(dispute, 'tracking_number')}>{issueParcelValue(dispute, 'tracking_number')}</span></td>
                  <td><IssueCourier issue={dispute} /></td>
                  <td><ResidentIssueStatusBadge status={dispute.status} /></td>
                  <td><LatestIssueUpdate dispute={dispute} /></td>
                  <td><ReportedDateTime value={dispute.created_at} /></td>
                  <td className="resident-issue-open-column" aria-hidden="true"><ChevronRight className="resident-issue-open-chevron" size={15} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {isLoading ? (
            <div className="disputes-state"><LoadingSkeleton label="Loading issues" variant="rows" /></div>
          ) : disputes.length === 0 ? (
            <div className="disputes-state empty illustrated-empty-state">
              <IssueEmptyArt />
              <strong className="illustrated-empty-title">{debouncedSearch ? 'No matching issues' : {
                ALL: 'No issues raised yet',
                OPEN: 'No submitted issues',
                IN_REVIEW: 'No issues in review',
                RESOLVED: 'No closed issues'
              }[activeTab.key]}</strong>
              <span className="illustrated-empty-description">{debouncedSearch ? 'Try another report ID, tracking number, issue category or short summary.'
                : activeTab.key === 'OPEN' ? 'Issues you submit will appear here until staff start reviewing them.'
                : activeTab.key === 'IN_REVIEW' ? 'Issues staff are reviewing will appear here.'
                : activeTab.key === 'RESOLVED' ? 'Closed issues will appear here.'
                : 'Parcel-related issues you report will appear here.'}</span>
            </div>
          ) : (
            <div className="resident-dispute-card-list">
              {disputes.map((dispute) => (
                <button type="button" data-resident-issue-id={dispute.dispute_id} className={`resident-dispute-card${hasUnreadUpdate(dispute) ? ' has-unread-staff-reply' : ''}`} onClick={() => openDispute(dispute.dispute_id)} key={dispute.dispute_id}>
                  <span className="resident-dispute-card-top">
                    <span className="resident-issue-reference-label">{dispute.dispute_reference}</span>
                    <ResidentIssueStatusBadge status={dispute.status} />
                    <ChevronRight className="resident-issue-open-chevron" size={15} aria-hidden="true" />
                  </span>
                  <span className="resident-dispute-card-body">
                    <strong className="resident-dispute-card-category">{residentIssueTitle(dispute)}</strong>
                    <span><span className="resident-dispute-card-label">Tracking number:</span> {issueParcelValue(dispute, 'tracking_number')}</span>
                    <span><span className="resident-dispute-card-label">Courier:</span> <IssueCourier issue={dispute} /></span>
                    <span><span className="resident-dispute-card-label">Reported on:</span> <ReportedDateTime value={dispute.created_at} /></span>
                    {dispute.issue_type !== 'OTHER' && dispute.summary && <span className="resident-issue-summary">{dispute.summary}</span>}
                  </span>
                  <LatestIssueUpdate dispute={dispute} />
                </button>
              ))}
            </div>
          )}

          <CompactTablePagination pagination={pagination} shown={hasRows ? disputes.length : 0} page={page} pageSize={pageSize} loading={isLoading}
            onPage={setPage} onPageSize={size => { setPageSize(size); setPage(1); }} label="Issue pages" />
        </div>
      </section>
    </ProtectedLayout>
  );
}
