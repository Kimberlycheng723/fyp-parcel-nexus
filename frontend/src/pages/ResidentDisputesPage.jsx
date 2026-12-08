import { AlertCircle, ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, MessageSquare, Plus, RefreshCw, Search } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { MobileFilterPanel, MobileFilterToggle, MobileSortOptions, useMobileFilters } from '../components/MobileFilters.jsx';

import { ProtectedLayout } from "../components/ProtectedLayout.jsx";
import { CompactTablePagination } from "../components/CompactTablePagination.jsx";
import { ParcelCourier } from "../components/ParcelCourier.jsx";
import { ResidentIssueStatusBadge } from "../components/ResidentIssueStatusBadge.jsx";
import { Spinner } from "../components/Spinner.jsx";
import { getDisputes } from "../services/api.js";
import { navigate } from "../utils/navigation.js";
import { formatParcelTableDateTime } from "../utils/parcelTableDateTime.js";
import {
  disputeIssueLabel, formatMalaysiaDate,
  RESIDENT_ISSUE_STATUS_TABS as STATUS_TABS
} from "../utils/disputes.js";

const SORT_COLUMNS = [
  { label: 'Latest Update', descending: 'RECENTLY_UPDATED', ascending: 'OLDEST_UPDATED' },
  { label: 'Reported', descending: 'NEWEST', ascending: 'OLDEST' }
];
const MOBILE_SORT_OPTIONS = [
  { value: 'NEWEST', label: 'Newest reported' }, { value: 'OLDEST', label: 'Oldest reported' },
  { value: 'RECENTLY_UPDATED', label: 'Recently updated' }, { value: 'OLDEST_UPDATED', label: 'Least recently updated' }
];
const UPDATE_LABELS = {
  RESIDENT_REPLY: 'You replied',
  RESIDENT_EDIT: 'You updated this issue',
  YOU_REPORTED: 'You reported this',
  REPORTED: 'Issue reported',
  SUBMITTED: 'Status changed to Submitted',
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

function LatestIssueUpdate({ dispute, mobile = false }) {
  const kind = dispute.latest_update?.kind || 'REPORTED';
  const at = dispute.latest_update?.at || dispute.created_at;
  const isReply = kind === 'STAFF_REPLY';
  const count = dispute.latest_update?.reply_count;
  const label = isReply
    ? count > 1 ? `${count} replies` : '1 reply'
    : UPDATE_LABELS[kind] || UPDATE_LABELS.REPORTED;
  const relativeTime = relativeUpdateTime(at);
  return (
    <span className={`resident-issue-update${isReply ? ' is-staff-reply' : ''}`}>
      {mobile && isReply && <MessageSquare size={15} aria-hidden="true" />}
      <span className="resident-issue-update-label">{label}</span>
      {relativeTime && <time dateTime={at} title={formatParcelTableDateTime(at)}>{relativeTime}</time>}
    </span>
  );
}

function ReportedDateTime({ value, mobile = false }) {
  if (!Number.isFinite(Date.parse(value))) return 'Not recorded';
  return <time className="resident-issue-reported" dateTime={value}>{mobile ? formatMalaysiaDate(value, {
    day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true
  }) : formatParcelTableDateTime(value)}</time>;
}

function IssueCourier({ parcel }) {
  return <ParcelCourier courier={parcel} badge="none" />;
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
  const [activeTab, setActiveTab] = useState(STATUS_TABS[0]);
  const [disputes, setDisputes] = useState([]);
  const [counts, setCounts] = useState({});
  const [pagination, setPagination] = useState({ page: 1, total: 0, total_pages: 0 });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sort, setSort] = useState('NEWEST');
  const mobileFilters = useMobileFilters(sort !== 'NEWEST');
  const requestRef = useRef(null);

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
      setDisputes(currentData.disputes || []);
      setPagination(currentData.pagination || { page, total: 0, total_pages: 0 });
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

  function selectTab(tab) {
    setActiveTab(tab);
    setPage(1);
  }

  function selectSort(value) {
    setSort(value);
    setPage(1);
  }

  function openDispute(disputeId) {
    navigate(`/issues/${disputeId}`);
  }

  const hasRows = !isLoading && disputes.length > 0;

  return (
    <ProtectedLayout pageActions={
      <button className="dispute-primary-button" type="button" onClick={() => navigate("/issues/new")}>
        <Plus size={17} /> Report an issue
      </button>
    }>
      <section className="resident-disputes-page compact-data-page animate-rise">
        <nav className="accounts-tabs dispute-tabs resident-issue-tabs" aria-label="Issue status filters">
          {STATUS_TABS.map((tab) => (
            <button
              className={activeTab.key === tab.key ? "active" : ""}
              type="button"
              aria-pressed={activeTab.key === tab.key}
              onClick={() => selectTab(tab)}
              key={tab.key}
            >
              {tab.label} <span>{counts[tab.key] || 0}</span>
            </button>
          ))}
        </nav>

        <div className="resident-issue-list-toolbar">
          <div className="resident-issue-list-search">
            <Search size={17} aria-hidden="true" />
            <input type="search" aria-label="Search issues" placeholder="Search by issue ID, type, tracking number or courier" maxLength={120} value={search} onChange={event => setSearch(event.target.value)} />
            <MobileFilterToggle {...mobileFilters.toggle} />
          </div>
        </div>

        {error && (
          <div className="dispute-message error" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
            <button type="button" onClick={loadDisputes}><RefreshCw size={15} /> Retry</button>
          </div>
        )}

        <MobileFilterPanel {...mobileFilters.panel} heading="Sort" onReset={() => selectSort('NEWEST')}>
          <MobileSortOptions legend="Sort issues" hideLegend options={MOBILE_SORT_OPTIONS} value={sort} onChange={selectSort} />
        </MobileFilterPanel>

        <div className="resident-issue-results compact-table-frame">
          <table className="resident-disputes-table system-compact-table">
            <thead>
              <tr>
                <th scope="col">Issue ID</th>
                <th scope="col">Issue Type</th>
                <th scope="col">Tracking Number</th>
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
                <tr className={dispute.has_unread_staff_reply ? 'has-unread-staff-reply' : undefined} tabIndex={0} onClick={() => openDispute(dispute.dispute_id)} onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    openDispute(dispute.dispute_id);
                  }
                }} key={dispute.dispute_id}>
                  <td><span className="resident-issue-reference-label" title={dispute.dispute_reference}>{dispute.dispute_reference}</span></td>
                  <td>{disputeIssueLabel(dispute.issue_type)}{dispute.summary && <small className="resident-issue-summary">{dispute.summary}</small>}</td>
                  <td><span title={dispute.parcel.tracking_number}>{dispute.parcel.tracking_number}</span></td>
                  <td><IssueCourier parcel={dispute.parcel} /></td>
                  <td><ResidentIssueStatusBadge status={dispute.status} /></td>
                  <td><LatestIssueUpdate dispute={dispute} /></td>
                  <td><ReportedDateTime value={dispute.created_at} /></td>
                  <td className="resident-issue-open-column" aria-hidden="true"><ChevronRight className="resident-issue-open-chevron" size={15} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {isLoading ? (
            <div className="disputes-state"><Spinner label="Loading issues..." /></div>
          ) : disputes.length === 0 ? (
            <div className="disputes-state empty">
              <AlertCircle size={25} />
              <strong>{debouncedSearch ? 'No matching issues.' : activeTab.key === "ALL" ? "No issues raised yet." : `No ${activeTab.label.toLowerCase()} issues.`}</strong>
              {debouncedSearch ? <span>Try another report ID, tracking number, issue type or short summary.</span> : activeTab.key === "ALL" && <span>Parcel-related issues you report will appear here.</span>}
            </div>
          ) : (
            <div className="resident-dispute-card-list">
              {disputes.map((dispute) => (
                <button type="button" className={`resident-dispute-card${dispute.has_unread_staff_reply ? ' has-unread-staff-reply' : ''}`} onClick={() => openDispute(dispute.dispute_id)} key={dispute.dispute_id}>
                  <span className="resident-dispute-card-top">
                    <span className="resident-issue-reference-label">{dispute.dispute_reference}</span>
                    <ResidentIssueStatusBadge status={dispute.status} />
                    <ChevronRight className="resident-issue-open-chevron" size={15} aria-hidden="true" />
                  </span>
                  <span className="resident-dispute-card-body">
                    <strong className="resident-dispute-card-category">{disputeIssueLabel(dispute.issue_type)}</strong>
                    <span><span className="resident-dispute-card-label">Tracking number:</span> {dispute.parcel.tracking_number}</span>
                    <span><span className="resident-dispute-card-label">Courier:</span> <IssueCourier parcel={dispute.parcel} /></span>
                    <span><span className="resident-dispute-card-label">Reported:</span> <ReportedDateTime value={dispute.created_at} mobile /></span>
                    {dispute.summary && <span className="resident-issue-summary">{dispute.summary}</span>}
                  </span>
                  <LatestIssueUpdate dispute={dispute} mobile />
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
