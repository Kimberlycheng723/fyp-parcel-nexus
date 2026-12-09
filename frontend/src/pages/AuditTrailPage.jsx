import { AlertCircle, Calendar, ChevronDown, ChevronRight, Download, FileText, Filter, KeyRound, MessageSquare, Package, QrCode, Search, Settings, Users, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { ProtectedLayout } from "../components/ProtectedLayout.jsx";
import { Spinner } from "../components/Spinner.jsx";
import { ParcelFilterDropdown } from "../components/ParcelFilterDropdown.jsx";
import { FilterDateField } from '../components/FilterDateField.jsx';
import { MobileFilterPanel, MobileFilterToggle, useMobileFilterLayout, useMobileFilters } from '../components/MobileFilters.jsx';
import { CompactTablePagination } from '../components/CompactTablePagination.jsx';
import { useAuth } from "../context/AuthContext.jsx";
import { useFilterMenuAlignment } from "../hooks/useFilterMenuAlignment.js";
import { exportAuditLogs, getAuditLogs } from "../services/api.js";
import { auditActionCategory, auditActionGroups, auditActorName, auditDateRange, auditDayHeading, auditDayKey, auditDescription, auditEntityReference, auditExportFilename, auditLabel, auditMetadataRows, auditSummary, malaysiaAuditDate, malaysiaAuditTime } from "../utils/audit.js";
import "../styles/audit-trail.css";

const DEFAULT_FILTERS = { search: "", preset: "month", from: "", to: "", actions: [], role: "" };
const DATE_OPTIONS = [{ value: "today", label: "Today" }, { value: "week", label: "Last 7 days" },
  { value: "month", label: "Last 30 days" }, { value: "custom", label: "Custom range" }];

const CATEGORY_ICONS = {
  Authentication: KeyRound,
  "User Management": Users,
  Parcels: Package,
  Collections: QrCode,
  Issues: MessageSquare,
  Configuration: Settings,
  Exports: Download,
  Other: FileText
};

function ActionIcon({ category }) {
  const Icon = CATEGORY_ICONS[category];
  return <span className="audit-action-icon" role="img" aria-label={category} title={category}><Icon size={16} aria-hidden="true" /></span>;
}

function ActionFilter({ options, selected, onChange, inline = false }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const container = useRef(null);
  const trigger = useRef(null);
  const menu = useRef(null);
  const groups = auditActionGroups(options, search);
  useFilterMenuAlignment(menu, open, selected.length);
  const close = useCallback(() => { setOpen(false); setSearch(""); }, []);
  useEffect(() => {
    if (!open) return undefined;
    function closeOutside(event) {
      if (!container.current?.contains(event.target)) close();
    }
    function escape(event) {
      if (event.key === "Escape") { close(); trigger.current?.focus(); }
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", escape);
    };
  }, [close, open]);

  return (
    <div className="audit-action-filter" ref={container} onBlur={(event) => {
      if (!inline && !event.currentTarget.contains(event.relatedTarget)) close();
    }}>
      {!inline && <button className={`parcel-filter-trigger${open ? " open" : ""}`} ref={trigger} type="button" aria-expanded={open} aria-controls={open ? "audit-action-options" : undefined} onClick={open ? close : () => setOpen(true)}>
        <Filter size={15} aria-hidden="true" /><span className="parcel-filter-context">Actions:</span><strong>{selected.length ? `${selected.length} selected` : "All"}</strong><ChevronDown size={14} aria-hidden="true" />
      </button>}
      {(open || inline) && <fieldset ref={menu} className={`audit-action-options${inline ? ' audit-action-list' : ''}`} id="audit-action-options">
        <legend className={inline ? undefined : 'sr-only'}>{inline ? 'Actions' : 'Filter audit actions'}</legend>
        <div className="audit-action-options-top">
          <div className="audit-action-search"><Search size={14} aria-hidden="true" />
            <input type="search" aria-label="Search actions" placeholder="Search actions" autoFocus={!inline} value={search} onChange={event => setSearch(event.target.value)} />
          </div>
        </div>
        {groups.length === 0 ? <p role="status">No matching actions</p> : groups.map(([name, actions]) => (
          <section key={name} aria-label={name}><h3><ActionIcon category={name} />{name}</h3>{actions.map(action => (
          <label key={action}><input type="checkbox" checked={selected.includes(action)} onChange={() => onChange(selected.includes(action) ? selected.filter((item) => item !== action) : [...selected, action])} />{auditLabel(action)}</label>
          ))}</section>
        ))}
      </fieldset>}
    </div>
  );
}

function AuditDetails({ log, onClose }) {
  const dialog = useRef(null);
  const metadata = auditMetadataRows(log.metadata, { entityType: log.entity_type });
  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element.showModal();
    return () => { element.close(); if (trigger?.isConnected) trigger.focus(); };
  }, []);
  const details = [
    ["Date & time", malaysiaAuditDate(log.created_at, { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })],
    ["Performed by", auditActorName(log.actor)],
    ["Role", auditLabel(log.actor?.role)],
    ["Affected record", auditEntityReference(log)]
  ];
  return <dialog ref={dialog} className="audit-details-dialog" aria-labelledby="audit-details-title" onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => {
      if (event.target !== event.currentTarget) return;
      const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) onClose();
    }}>
    <header><h2 id="audit-details-title"><ActionIcon category={auditActionCategory(log.action)} />{auditLabel(log.action)}</h2><button type="button" className="audit-icon-button" autoFocus onClick={onClose} title="Close details" aria-label="Close details"><X size={18} /></button></header>
    <div className="audit-details-body">
      <dl>{details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <h3>Details</h3><p>{auditDescription(log)}</p>
      {metadata.length > 0 && <dl>{metadata.map((row, index) => <div key={`${row.label}-${index}`}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>}
    </div>
  </dialog>;
}

export function AuditTrailPage() {
  const { user } = useAuth();
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [options, setOptions] = useState({ actions: [], roles: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [exportSuccess, setExportSuccess] = useState("");
  const exportController = useRef(null);
  const isAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(user?.role);
  const hasFilters = Boolean(filters.search || filters.preset !== 'month' || filters.actions.length || filters.role);
  const mobileLayout = useMobileFilterLayout();
  const mobileFilters = useMobileFilters(filters.preset !== 'month' || filters.actions.length || filters.role);
  const { from, to } = auditDateRange(filters.preset, filters);
  const today = auditDayKey(new Date());
  const dateReady = Boolean(from && to && from <= to && to <= today);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters((current) => current.search === search.trim() ? current : { ...current, search: search.trim() });
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setForbidden(false);
    if (!dateReady) {
      setLogs([]); setPagination(null); setLoading(false);
      return () => controller.abort();
    }
    getAuditLogs({ ...filters, from, to, page, limit }, { signal: controller.signal }).then((data) => {
      if (controller.signal.aborted) return;
      setLogs(data.audit_logs || []);
      setPagination(data.pagination);
      setOptions(data.filter_options || { actions: [], roles: [] });
    }).catch((requestError) => {
      if (controller.signal.aborted) return;
      setForbidden(requestError.status === 403);
      setError(requestError.status === 403 ? "You do not have permission to view the Audit Trail." : requestError.message || "Unable to load the Audit Trail.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [filters, from, to, dateReady, page, limit, retry, user?.user_id]);

  useEffect(() => () => exportController.current?.abort(), []);

  function updateFilter(key, value) {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
    setExportSuccess("");
  }

  function resetFilters() {
    setSearch("");
    setFilters(DEFAULT_FILTERS);
    setPage(1);
    setExportError("");
    setExportSuccess("");
  }

  async function downloadCsv() {
    if (!isAdmin || exporting || !dateReady) return;
    const controller = new AbortController();
    exportController.current = controller;
    setExporting(true);
    setExportError("");
    setExportSuccess("");
    try {
      const result = await exportAuditLogs({ ...filters, from, to }, { signal: controller.signal });
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(result.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = auditExportFilename(result.filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (requestError) {
      if (!controller.signal.aborted) setExportError(requestError.message || "Unable to export the Audit Trail.");
    } finally {
      if (!controller.signal.aborted) setExporting(false);
    }
  }

  const groups = [];
  logs.forEach((log) => {
    const key = auditDayKey(log.created_at);
    if (groups.at(-1)?.key !== key) groups.push({ key, date: log.created_at, logs: [] });
    groups.at(-1).logs.push(log);
  });

  const exportDisabled = exporting || loading || !dateReady || !pagination?.total || Boolean(error) || search.trim() !== filters.search;
  const exportButton = (mobile = false) => (
    <button className={`secondary-button audit-export-button${mobile ? " audit-export-mobile" : ""}`} type="button"
      disabled={exportDisabled} onClick={downloadCsv} aria-label={mobile ? (exporting ? "Exporting..." : "Export") : undefined} title={mobile ? "Export" : undefined}>
      {exporting ? <Spinner label="Exporting..." /> : <Download size={16} aria-hidden="true" />}
      {!mobile && <span className="export-label">{exporting ? "Exporting..." : "Export"}</span>}
    </button>
  );

  return <ProtectedLayout profile={user}>
    <section className="audit-page compact-data-page">
      <div className="audit-filters" aria-label="Audit Trail filters">
        <div className="audit-search audit-control"><Search size={17} aria-hidden="true" /><input type="search" aria-label="Search audit logs" maxLength={120} placeholder={user?.role === 'SUPER_ADMIN' ? 'Search by Admin name or email' : 'Search by name, unit, tracking number or issue ID'} value={search} onChange={(event) => setSearch(event.target.value)} />{search && <button type="button" title="Clear search" aria-label="Clear search" onClick={() => setSearch("")}><X size={16} /></button>}<MobileFilterToggle {...mobileFilters.toggle} /></div>
        <MobileFilterPanel {...mobileFilters.panel} onReset={() => {
          setFilters(current => ({ ...DEFAULT_FILTERS, search: current.search }));
          setPage(1); setExportError(''); setExportSuccess('');
        }}><div className="audit-filter-panel">
        <ParcelFilterDropdown id="date" className="audit-date" label="Date:" ariaLabel="Date range" icon={Calendar}
          options={DATE_OPTIONS} value={filters.preset} onChange={value => updateFilter("preset", value)} />
        {filters.preset === 'custom' && <div className="audit-custom-dates">
          <FilterDateField label="From" accessibleLabel="Start date" max={filters.to || today} value={filters.from} onChange={event => updateFilter('from', event.target.value)} />
          <FilterDateField label="To" accessibleLabel="End date" min={filters.from || undefined} max={today} value={filters.to} onChange={event => updateFilter('to', event.target.value)} />
        </div>}
        {!mobileLayout && <ActionFilter options={options.actions || []} selected={filters.actions} onChange={(value) => updateFilter("actions", value)} />}
        <ParcelFilterDropdown id="role" className="audit-role" label="Role:" icon={Users}
          options={[{ value: "", label: "All" }, ...(options.roles || []).map(role => ({ value: role, label: auditLabel(role) }))]}
          value={filters.role} onChange={value => updateFilter("role", value)} />
        {mobileLayout && mobileFilters.panel.open && <ActionFilter inline options={options.actions || []} selected={filters.actions} onChange={(value) => updateFilter("actions", value)} />}
        <button className="audit-icon-button desktop-filter-reset" type="button" onClick={resetFilters} disabled={!hasFilters && !search} title="Reset filters" aria-label="Reset filters"><X size={18} aria-hidden="true" /></button>
        </div></MobileFilterPanel>
        {isAdmin && exportButton()}
      </div>

      {exportError && <div className="audit-error" role="alert">{exportError}</div>}

      <div className="audit-log-region compact-table-frame" aria-busy={loading}>
        {loading ? <div className="audit-state" role="status"><Spinner label="Loading audit logs..." /></div> : !dateReady ? <div className="audit-state"><h2>Choose a valid date range</h2><p>Select a start and end date in chronological order.</p></div> : error ? <div className="audit-state audit-error" role="alert"><AlertCircle size={25} /><h2>{forbidden ? "Access restricted" : "Unable to load activities"}</h2><p>{error}</p>{!forbidden && <button type="button" className="secondary-button" onClick={() => setRetry((value) => value + 1)}>Retry</button>}</div> : logs.length === 0 ? <div className="audit-state"><FileText size={30} /><h2>No matching activities</h2><p>Try another search, date, action, or role.</p>{hasFilters && <button className="secondary-button" type="button" onClick={resetFilters}>Reset filters</button>}</div> : <table className="audit-table system-compact-table">
          <caption className="sr-only">Recorded operational activities</caption>
          <thead><tr><th scope="col">Time</th><th scope="col">Action</th><th scope="col">Performed by</th><th scope="col">Summary</th></tr></thead>
          {groups.map((group) => <tbody key={group.key}>
            <tr className="audit-date-group"><th colSpan={4} scope="rowgroup">{auditDayHeading(group.date)}</th></tr>
            {group.logs.map((log) => {
              const summary = auditSummary(log);
              return <tr className="audit-entry" key={log.audit_log_id} onClick={() => setSelected(log)}>
              <td data-label="Time"><time dateTime={log.created_at}>{malaysiaAuditTime(log.created_at)}</time></td>
              <td data-label="Action"><div className="audit-action"><ActionIcon category={auditActionCategory(log.action)} /><strong>{auditLabel(log.action)}</strong></div></td>
              <td data-label="Performed by"><span className="audit-actor-label">Performed by: </span>{auditActorName(log.actor)}{log.actor?.role && log.actor.role !== "UNAUTHENTICATED" && <> <span className="audit-actor-role">&middot;&nbsp;{auditLabel(log.actor.role)}</span></>}</td>
              <td data-label="Summary"><div className="audit-row-details"><span className="audit-reference">{summary}</span><button type="button" className="audit-icon-button" title="View activity details" aria-label={`View details: ${auditLabel(log.action)} ${summary}`} onClick={event => { event.stopPropagation(); setSelected(log); }}><ChevronRight size={17} /></button></div></td>
              </tr>;
            })}
          </tbody>)}
        </table>}
        <CompactTablePagination pagination={pagination} shown={loading || error ? 0 : logs.length} page={page} pageSize={limit}
          loading={loading || Boolean(error)} onPage={setPage} onPageSize={value => { setLimit(value); setPage(1); }} label="Audit Trail pages" />
      </div>
    </section>
    {selected && <AuditDetails log={selected} onClose={() => setSelected(null)} />}
  </ProtectedLayout>;
}
