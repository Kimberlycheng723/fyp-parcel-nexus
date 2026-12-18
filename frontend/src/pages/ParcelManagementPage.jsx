import { RequestError } from '../components/RequestError.jsx';
import { ToastCard } from '../components/ToastCard.jsx';
import { ModalBackdrop } from '../components/ModalBackdrop.jsx';
import parcelDeleteArt from '../assets/parcel-delete-confirm.png';
import { ParcelEmptyArt } from '../components/ParcelEmptyArt.jsx';
import { blockUnsavedDismissal } from '../utils/unsavedChanges.js';
import {
  Building2,
  Barcode,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarDays,
  Check,
  ChevronDown,
  Download,
  Filter,
  MoreVertical,
  Package,
  Pencil,
  Phone,
  Plus,
  QrCode,
  Search,
  Tag,
  Truck,
  Trash2,
  X
} from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from 'react-dom';

import { ProtectedLayout } from "../components/ProtectedLayout.jsx";
import { useParcelListFilters } from '../hooks/useParcelListFilters.js';
import { LoadingSkeleton } from '../components/Spinner.jsx';
import { useListSessionState } from '../hooks/useListSessionState.js';
import { defaultParcelSort, hasParcelFilters, PARCEL_SORT_OPTIONS, parcelDateLabel, parcelFilterQuery, readParcelFilters } from '../utils/parcelListFilters.js';
import { ParcelDetailsDialog } from "../components/ParcelDetailsDialog.jsx";
import { ParcelCollectionPhoto, ParcelDetailStatusBadge, parcelDetailStatusLabel, ParcelDetailRow, ParcelHistoryLog, ParcelRecordHeading, ParcelPhotoCard, useParcelHistory } from '../components/ParcelDetailSections.jsx';
import { CompactTablePagination } from '../components/CompactTablePagination.jsx';
import { ParcelFilterDropdown } from '../components/ParcelFilterDropdown.jsx';
import { MobileFilterPanel, MobileFilterToggle, MobileSortOptions, useMobileFilterLayout, useMobileFilters } from '../components/MobileFilters.jsx';
import { ProfilePhoneField } from '../components/ProfilePhoneField.jsx';
import { profilePhoneNumber, splitProfilePhone } from '../utils/profilePhone.js';
import { useAuth } from "../context/AuthContext.jsx";
import { apiRequest, getParcelRooms, getActiveParcelRooms, getParcelRegistrationPhoto } from "../services/api.js";
import { parcelRoomLabel, parcelRoomUpdate } from "../utils/parcelRooms.js";
import { buildParcelCsv } from '../utils/parcelCsv.js';
import { navigate } from "../utils/navigation.js";
import { ParcelCourier } from '../components/ParcelCourier.jsx';
import { formatParcelTableDateTime as formatDatetime } from '../utils/parcelTableDateTime.js';
import { csvExportFilename } from '../utils/exportFilenames.js';
import { downloadAuditedFile } from '../utils/auditedDownload.js';
import { COLLECTION_COMPLETED_EVENT } from '../utils/collectionVerification.js';
import { isIssuePhoto, PHOTO_FORMATS } from '../utils/issuePhotoFormats.js';

const STATUS_OPTIONS = [
  { label: "All", value: "ALL" },
  { label: "All Uncollected", value: "UNCOLLECTED" },
  { label: "Pending Collection", value: "PENDING_COLLECTION" },
  { label: "Overdue", value: "OVERDUE" },
  { label: "Collected", value: "COLLECTED" }
];


function roleCanAccess(role) {
  return role === "ADMIN" || role === "GUARD";
}

function statusMeta(parcel) {
  const displayStatus = parcel.display_status || parcel.status;

  if (displayStatus === "COLLECTED") {
    return { label: "Collected", className: "collected" };
  }

  if (displayStatus === "OVERDUE" || parcel.is_overdue) {
    return { label: "Overdue", className: "overdue" };
  }

  return { label: "Pending Collection", className: "pending" };
}

function exportCsv(rows, filterLabels) {
  const blob = new Blob(['\uFEFF', buildParcelCsv(rows)], { type: "text/csv;charset=utf-8" });
  return downloadAuditedFile(blob, { dataset: 'Parcels', filename: csvExportFilename('Parcels', filterLabels),
    filters: filterLabels, recordCount: rows.length });
}

export function ParcelManagementPage() {
  const { user } = useAuth();
  const canAccess = roleCanAccess(user?.role);
  const mobile = useMobileFilterLayout();
  // Tablets use the same parcel cards as phones.
  const compactCards = useSyncExternalStore(subscribeToCompactCards, () => window.matchMedia(COMPACT_CARDS_QUERY).matches, () => false) || mobile;
  const tabletCards = compactCards && !mobile;
  const isAdmin = user?.role === "ADMIN";
  const isGuard = user?.role === "GUARD";
  const owner = `${user.user_id}:${user.role}`;
  const [parcels, setParcels] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [rooms, setRooms] = useState([]);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [roomsError, setRoomsError] = useState("");
  const parcelRequestRef = useRef(0);
  const parcelAbortRef = useRef(null);
  const [page, setPage] = useListSessionState(owner, 'parcels:page', 1);
  const [filters, updateFilters] = useParcelListFilters(setPage, owner);
  const { status, search, room: roomFilter, sort } = filters;
  const mobileFilters = useMobileFilters(hasParcelFilters({ ...filters, search: '' }));
  const filterQuery = parcelFilterQuery(filters, { api: true }).toString();
  const dateLabel = parcelDateLabel(filters);
  function changeStatus(nextStatus) {
    updateFilters({ status: nextStatus, sort: defaultParcelSort(nextStatus), overdue_bucket: '',
      date_from: '', date_to: '', collected_from: '', collected_to: '' });
  }
  function handleSort(column) {
    const current = PARCEL_SORT_OPTIONS.find(option => option.value === sort);
    const order = current?.by === column && current.order === 'desc' ? 'asc' : 'desc';
    updateFilters({ sort: PARCEL_SORT_OPTIONS.find(option => option.by === column && option.order === order).value });
  }
  const roomOptions = [{ value: '', label: 'All' },
    ...rooms.map(room => ({ value: room.id, label: room.name }))];
  const [limit, setLimit] = useListSessionState(owner, 'parcels:pageSize', 10);
  const [isLoadingParcels, setIsLoadingParcels] = useState(true);
  const [parcelLoadFailed, setParcelLoadFailed] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [toast, setToast] = useState(null);
  const [openFilter, setOpenFilter] = useState(null);
  const [detailsParcel, setDetailsParcel] = useState(null);
  const detailRequestRef = useRef(null);
  const [linkedParcelId, setLinkedParcelId] = useState(() => new URLSearchParams(window.location.search).get('parcel_id') || '');
  const [editingParcel, setEditingParcel] = useState(null);
  const [deletingParcel, setDeletingParcel] = useState(null);
  const deleteReturnParcel = useRef(null);

  const showToast = useCallback((message, type = "success") => {
    setToast({ id: Date.now(), message, type });
  }, []);

  const loadParcelDetails = useCallback(async (parcelId, fallback, controller = new AbortController()) => {
    detailRequestRef.current?.abort();
    detailRequestRef.current = controller;
    const isCurrent = () => detailRequestRef.current === controller && !controller.signal.aborted;
    try {
      const data = await apiRequest(`/parcels/${encodeURIComponent(parcelId)}`, { signal: controller.signal });
      if (isCurrent()) setDetailsParcel(data.parcel);
    } catch (error) {
      if (isCurrent()) showToast(error.message || fallback, 'error');
    } finally {
      if (detailRequestRef.current === controller) detailRequestRef.current = null;
    }
  }, [showToast]);

  useEffect(() => () => detailRequestRef.current?.abort(), []);

  useEffect(() => {
    const sync = () => {
      const nextParcelId = new URLSearchParams(window.location.search).get('parcel_id') || '';
      if (nextParcelId === linkedParcelId) return;
      detailRequestRef.current?.abort();
      setDetailsParcel(null);
      setLinkedParcelId(nextParcelId);
    };
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [linkedParcelId]);

  useEffect(() => {
    if (!canAccess || !linkedParcelId) return;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(linkedParcelId)) {
      showToast('This parcel link is invalid.', 'error');
      return;
    }
    const controller = new AbortController();
    loadParcelDetails(linkedParcelId, 'Unable to open this parcel.', controller);
    return () => controller.abort();
  }, [canAccess, linkedParcelId, loadParcelDetails, showToast]);

  function closeParcelDetails() {
    detailRequestRef.current?.abort();
    const url = new URL(window.location.href);
    url.searchParams.delete('parcel_id');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    setLinkedParcelId('');
    setDetailsParcel(null);
  }

  async function loadRooms() {
    setRoomsLoading(true);
    setRoomsError("");
    try {
      const data = await getParcelRooms();
      setRooms(data.parcel_rooms || []);
    } catch (error) {
      setRoomsError(error.message || "Unable to load parcel rooms.");
    } finally {
      setRoomsLoading(false);
    }
  }

  useEffect(() => { if (canAccess) loadRooms(); }, [canAccess]);

  async function loadParcels() {
    if (!canAccess) {
      return;
    }

    const requestId = ++parcelRequestRef.current;
    parcelAbortRef.current?.abort();
    const controller = new AbortController();
    parcelAbortRef.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    let switchingPage = false;
    setIsLoadingParcels(true);

    try {
      const query = new URLSearchParams(filterQuery);
      query.set('page', String(page));
      query.set('limit', String(limit));

      const data = await apiRequest(`/parcels?${query.toString()}`, { signal: controller.signal });
      if (requestId !== parcelRequestRef.current) return;
      if (controller.signal.aborted || !Array.isArray(data.data)) throw new Error('Unable to load parcels');
      const lastPage = Math.max(1, data.pagination?.total_pages ?? Math.ceil((data.pagination?.total ?? 0) / limit));
      if (!data.data?.length && page > lastPage) {
        switchingPage = true;
        setPage(lastPage);
        return;
      }
      setParcels(data.data || []);
      setParcelLoadFailed(false);
      setPagination(data.pagination || null);
    } catch {
      if (requestId !== parcelRequestRef.current) return;
      setParcels([]);
      setPagination(null);
      setParcelLoadFailed(true);
    } finally {
      window.clearTimeout(timeout);
      if (parcelAbortRef.current === controller) parcelAbortRef.current = null;
      if (!switchingPage && requestId === parcelRequestRef.current) setIsLoadingParcels(false);
    }
  }

  useEffect(() => {
    if (!canAccess) return;
    setIsLoadingParcels(true);
    const timer = window.setTimeout(() => {
      loadParcels();
    }, 250);

    return () => {
      window.clearTimeout(timer);
      parcelRequestRef.current += 1;
      parcelAbortRef.current?.abort();
    };
  }, [canAccess, filterQuery, page, limit]);

  // A completed guard collection changes parcel statuses, so reload the list that is on screen.
  const loadParcelsRef = useRef(loadParcels);
  loadParcelsRef.current = loadParcels;
  useEffect(() => {
    if (!canAccess) return undefined;
    const refresh = () => { void loadParcelsRef.current(); };
    window.addEventListener(COLLECTION_COMPLETED_EVENT, refresh);
    return () => window.removeEventListener(COLLECTION_COMPLETED_EVENT, refresh);
  }, [canAccess]);

  useEffect(() => {
    if (!toast) {
      return undefined;
    }

    const timer = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function resetFilters() {
    updateFilters(current => ({ ...readParcelFilters(), search: current.search }));
    setOpenFilter(null);
  }

  function handleView(parcel) {
    return loadParcelDetails(parcel.parcel_id, 'Unable to load parcel details.');
  }

  const exportDisabled = isLoadingParcels || parcelLoadFailed || isExporting || !(pagination?.total ?? parcels.length);

  async function handleExport() {
    if (exportDisabled) return;
    setIsExporting(true);
    try {
      const query = new URLSearchParams(filterQuery);

      const data = await apiRequest(`/parcels/export?${query.toString()}`);

      const exportRows = data.data || [];

      if (!exportRows.length) {
        showToast("No parcel records available to export.", "error");
        return;
      }

      await exportCsv(exportRows, [status !== 'ALL' && STATUS_OPTIONS.find(option => option.value === status)?.label,
        roomFilter && (roomOptions.find(option => option.value === roomFilter)?.label || 'Selected Room'),
        search.trim() && `Search ${search.trim()}`, parcelDateLabel({ ...filters, collected_from: '', collected_to: '' }),
        (filters.collected_from || filters.collected_to) && parcelDateLabel({ ...filters, date_from: '', date_to: '' }),
        filters.overdue_bucket && `Overdue ${filters.overdue_bucket === '61-plus' ? 'over 60' : filters.overdue_bucket} days`]);
    } catch (error) {
      showToast(error.message || "Unable to export parcel records.", "error");
    } finally {
      setIsExporting(false);
    }
  }

  if (!canAccess) {
    return (
      <ProtectedLayout>
        <div className="parcel-management-page animate-rise">
          <div className="access-denied-card">
            <h1>Access denied</h1>
            <p>Parcel management is available only to Admin and Guard users.</p>
            <button className="primary-button compact-action" type="button" onClick={() => navigate("/profile")}>
              Back to Profile
            </button>
          </div>
        </div>
      </ProtectedLayout>
    );
  }

  return (
    <ProtectedLayout pageActions={<>
      {isGuard && <div className="admin-issue-actions parcel-page-actions">
        <button className="dispute-primary-button admin-issue-report-button" type="button" onClick={() => navigate("/parcels/new")}>
          <Plus size={16} aria-hidden="true" /> Register Parcel
        </button>
        <button className="dispute-primary-button admin-issue-report-button" type="button" onClick={() => navigate("/verify-collection")}>
          <QrCode size={16} aria-hidden="true" /> Verify Collection
        </button>
      </div>}
    </>}>
      <div className={`parcel-management-page compact-data-page animate-rise${mobile ? ' parcel-phone-page' : ''}`}>
        <section className={`parcel-management-toolbar${isAdmin ? ' has-export' : ''}`} aria-label="Parcel search and filters">
          <div className="parcel-management-search">
            <Search size={16} aria-hidden="true" />
            <input
              value={search}
              aria-label="Search parcels"
              onChange={(event) => {
                updateFilters({ search: event.target.value });
              }}
              placeholder="Search by tracking number, unit or courier"
            />
            {!mobile && <MobileFilterToggle {...mobileFilters.toggle} forced={tabletCards} />}
          </div>

          <MobileFilterPanel {...mobileFilters.panel} force={tabletCards} onReset={() => { updateFilters({ ...readParcelFilters(), search }); setOpenFilter(null); }}><div className="parcel-filter-controls">
          <ParcelFilterDropdown
            id="status"
            icon={Filter}
            label="Status:"
            options={STATUS_OPTIONS}
            value={status}
            openFilter={openFilter}
            setOpenFilter={setOpenFilter}
            onChange={changeStatus}
          />

          <ParcelFilterDropdown id="room" icon={Building2} label="Room:" ariaLabel="Parcel Room" options={roomOptions} value={roomFilter}
            openFilter={openFilter} setOpenFilter={setOpenFilter} onChange={value => updateFilters({ room: value })} />

          {hasParcelFilters({ ...filters, search: '' }) && <button className="parcel-reset-button desktop-filter-reset" type="button" onClick={resetFilters} title="Clear filters" aria-label="Clear filters">
            <X size={16} aria-hidden="true" />
          </button>}
          <MobileSortOptions legend="Sort parcels by date" options={PARCEL_SORT_OPTIONS} value={sort} onChange={value => updateFilters({ sort: value })} />
          </div></MobileFilterPanel>

          <div className="parcel-search-actions">
            {mobile && <MobileFilterToggle {...mobileFilters.toggle} />}
            {isAdmin && <button className="secondary-button parcel-export-button" type="button" onClick={handleExport}
              disabled={exportDisabled} aria-busy={isExporting} title="Export filtered parcels" aria-label="Export filtered parcels">
              {<Download size={16} aria-hidden="true" />} <span className="export-label">Export</span>
            </button>}
          </div>

        </section>

        <div className="parcel-filter-feedback">
          {filters.overdue_bucket && status === 'OVERDUE' && <span className="parcel-date-filter">Overdue: {filters.overdue_bucket === '61-plus' ? 'over 60 days' : filters.overdue_bucket + ' days'}<button type="button" aria-label="Clear overdue age filter" onClick={() => updateFilters({ overdue_bucket: '' })}><X size={14} /></button></span>}
          {dateLabel && <span className="parcel-date-filter"><CalendarDays size={14} aria-hidden="true" />{dateLabel}</span>}
          {roomsLoading && <span role="status" className="sr-only">Loading rooms...</span>}
        </div>
        {roomsError && <RequestError message={roomsError} onRetry={loadRooms} />}

        <ParcelTable
          hasMatchesFilter={hasParcelFilters({ ...filters, sort: defaultParcelSort('ALL') })}
          mobile={compactCards}
          parcels={parcels}
          pagination={pagination}
          limit={limit}
          isLoading={isLoadingParcels}
          loadFailed={parcelLoadFailed}
          onRetry={loadParcels}
          isAdmin={isAdmin}
          sort={sort}
          onSort={handleSort}
          onView={handleView}
          onEdit={setEditingParcel}
          onDelete={parcel => setDeletingParcel(parcel)}
          onPageChange={setPage}
          onLimitChange={(nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          }}
        />

        {toast && (
          <ParcelToast
            type={toast.type}
            message={toast.message}
            onClose={() => setToast(null)}
          />
        )}
      </div>

      {detailsParcel && (
        <ParcelDetailsDialog key={detailsParcel.parcel_id} parcel={detailsParcel} onClose={closeParcelDetails}
          renderEditor={({ editing, history, onEdit, onCancel, onDone, onBusyChange }) => <ParcelEditModal embedded parcel={detailsParcel}
            editing={editing} sharedHistory={history} onEdit={onEdit}
            onDelete={isAdmin ? () => {
              deleteReturnParcel.current = detailsParcel;
              setDeletingParcel(detailsParcel);
            } : undefined}
            onClose={closeParcelDetails} onCancel={onCancel} onBusyChange={onBusyChange}
            onSaved={async savedParcel => {
              setDetailsParcel(current => current?.parcel_id === savedParcel.parcel_id ? savedParcel : current);
              onDone();
              await loadParcels();
            }} onError={message => showToast(message, 'error')} />} />
      )}

      {editingParcel && (
        <ParcelEditModal
          parcel={editingParcel}
          onClose={() => setEditingParcel(null)}
          onSaved={async () => {
            setEditingParcel(null);
            await loadParcels();
          }}
          onError={(message) => showToast(message, "error")}
        />
      )}

      {deletingParcel && (
        <DeleteParcelModal
          parcel={deletingParcel}
          layered={Boolean(deleteReturnParcel.current)}
          onClose={() => {
            setDeletingParcel(null);
            deleteReturnParcel.current = null;
          }}
          onDeleted={async () => {
            setDeletingParcel(null);
            if (deleteReturnParcel.current) closeParcelDetails();
            deleteReturnParcel.current = null;
            showToast("Parcel record removed from the active list.");
            await loadParcels();
          }}
          onError={(message) => showToast(message, "error")}
        />
      )}
    </ProtectedLayout>
  );
}

const COMPACT_CARDS_QUERY = '(max-width: 1023px)';
function subscribeToCompactCards(callback) {
  const query = window.matchMedia(COMPACT_CARDS_QUERY);
  query.addEventListener('change', callback);
  return () => query.removeEventListener('change', callback);
}

function ParcelListEmpty({ filtered }) {
  return <div className="parcel-list-empty illustrated-empty-state">
    <ParcelEmptyArt />
    <strong className="illustrated-empty-title">{filtered ? 'No parcels found' : 'No parcels yet'}</strong>
    <p className="illustrated-empty-description">{filtered ? 'Try a different search or change your filters.' : 'Registered parcels will appear here.'}</p>
  </div>;
}

function ParcelTable({
  hasMatchesFilter,
  mobile,
  parcels,
  pagination,
  limit,
  isLoading,
  loadFailed,
  onRetry,
  isAdmin,
  sort,
  onSort,
  onView,
  onEdit,
  onDelete,
  onPageChange,
  onLimitChange
}) {
  const total = pagination?.total ?? parcels.length;
  const page = pagination?.page ?? 1;
  function openRow(event, parcel) {
    if (event.target.closest('button, a, input, select, textarea, [role="menu"]')) return;
    onView(parcel);
  }
  function openRowWithKeyboard(event, parcel) {
    if (event.target !== event.currentTarget || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    onView(parcel);
  }

  if (!isLoading && loadFailed) return <RequestError message="Unable to load parcels" onRetry={onRetry} />;

  return (
    <section className={`parcel-table-card compact-table-frame${mobile ? ' parcel-phone-cards' : ''}`}>
      <div className="parcel-table-scroll">
        <table className={`parcel-management-table system-compact-table ${isAdmin ? "is-admin" : "is-guard"}`}>
          <thead>
            <tr>
              <th scope="col">Tracking number</th>
              <th scope="col">Unit</th>
              <th scope="col">Courier</th>
              <th scope="col">Parcel room</th>
              {['Registered', 'Collected'].map((label, index) => {
                const column = index === 0 ? 'created_at' : 'collected_at';
                const current = PARCEL_SORT_OPTIONS.find(option => option.value === sort);
                return <th key={column} scope="col" className="parcel-sortable-column"
                  aria-sort={current?.by === column ? (current.order === 'asc' ? 'ascending' : 'descending') : undefined}>
                  <ParcelSortButton label={label} column={column} sort={sort} onSort={onSort} />
                </th>;
              })}
              <th scope="col">Status</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={8} className="parcel-empty-cell">
                  <LoadingSkeleton label="Loading parcels" variant="rows" />
                </td>
              </tr>
            )}

            {!isLoading && parcels.length === 0 && (
              <tr>
                <td colSpan={8} className="parcel-empty-cell">
                  <ParcelListEmpty filtered={hasMatchesFilter} />
                </td>
              </tr>
            )}

            {!isLoading && parcels.map((parcel) => (
              <tr key={parcel.parcel_id} className="parcel-record-row" tabIndex={0}
                aria-label={`View parcel ${parcel.tracking_number}`}
                onClick={event => openRow(event, parcel)} onKeyDown={event => openRowWithKeyboard(event, parcel)}>
                <td className="parcel-tracking-cell" title={parcel.tracking_number}>
                  {parcel.tracking_number}
                </td>
                <td><span className="parcel-unit-chip">{parcel.unit?.full_unit_code || "-"}</span></td>
                <td><ParcelCourier courier={parcel.courier} /></td>
                <td className="parcel-room-cell" title={parcelRoomLabel(parcel)}>{parcelRoomLabel(parcel)}</td>
                <td><div className="parcel-date-cell"><time dateTime={parcel.created_at || undefined}>{formatDatetime(parcel.created_at)}</time></div></td>
                <td><div className="parcel-date-cell"><time dateTime={parcel.collected_at || undefined}>{formatDatetime(parcel.collected_at)}</time></div></td>
                <td><ParcelStatusBadge parcel={parcel} /></td>
                <td>
                  <ParcelRowActions parcel={parcel} isAdmin={isAdmin} onEdit={onEdit} onDelete={onDelete} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="parcel-mobile-card-list" aria-label="Parcel records">
        {isLoading && (
          <div className="parcel-mobile-empty">
            <LoadingSkeleton label="Loading parcels" variant="rows" />
          </div>
        )}

        {!isLoading && parcels.length === 0 && (
          <div className="parcel-mobile-empty">
            <ParcelListEmpty filtered={hasMatchesFilter} />
          </div>
        )}

        {!isLoading && parcels.map((parcel) => (
          <article className="parcel-mobile-card parcel-record-row" key={parcel.parcel_id} tabIndex={0}
            aria-label={`View parcel ${parcel.tracking_number}`}
            onClick={event => openRow(event, parcel)} onKeyDown={event => openRowWithKeyboard(event, parcel)}>
            {mobile ? <>
              <div className="parcel-phone-card-heading">
                <strong title={parcel.tracking_number}>{parcel.tracking_number}</strong>
                <ParcelStatusBadge parcel={parcel} />
              </div>
              <div className="parcel-phone-card-body">
                <ParcelCourier courier={parcel.courier} badgeOnly />
                <dl>
                  <div><dt>Unit:</dt><dd>{parcel.unit?.full_unit_code || '-'}</dd></div>
                  <div><dt>Parcel room:</dt><dd>{parcelRoomLabel(parcel)}</dd></div>
                  <div><dt>Registered:</dt><dd><time dateTime={parcel.created_at || undefined}>{formatDatetime(parcel.created_at)}</time></dd></div>
                  {parcel.collected_at && <div><dt>Collected:</dt><dd><time dateTime={parcel.collected_at}>{formatDatetime(parcel.collected_at)}</time></dd></div>}
                </dl>
              </div>
              <ParcelRowActions parcel={parcel} isAdmin={isAdmin} mobile onEdit={onEdit} onDelete={onDelete} />
            </> : <>
            <div className="parcel-mobile-card-header">
              <strong className="parcel-tracking-number" title={parcel.tracking_number}>{parcel.tracking_number}</strong>
              <ParcelStatusBadge parcel={parcel} />
            </div>

            <dl className="parcel-mobile-details">
              <div>
                <dt>Unit</dt>
                <dd>{parcel.unit?.full_unit_code || "-"}</dd>
              </div>
              <div><dt>Courier</dt><dd><ParcelCourier courier={parcel.courier} /></dd></div>
              <div><dt>Parcel room</dt><dd>{parcelRoomLabel(parcel)}</dd></div>
              <div>
                <dt>Registered</dt>
                <dd className="parcel-date-cell">
                  <time dateTime={parcel.created_at || undefined}>{formatDatetime(parcel.created_at)}</time>
                </dd>
              </div>
              <div><dt>Collected</dt><dd className="parcel-date-cell"><time dateTime={parcel.collected_at || undefined}>{formatDatetime(parcel.collected_at)}</time></dd></div>
            </dl>

            <div className="parcel-mobile-actions">
              <ParcelRowActions parcel={parcel} isAdmin={isAdmin} onEdit={onEdit} onDelete={onDelete} />
            </div>
            </>}
          </article>
        ))}
      </div>

      {!isLoading && !loadFailed && <CompactTablePagination pagination={{ total }} shown={parcels.length} page={page} pageSize={limit} loading={isLoading}
        onPage={onPageChange} onPageSize={onLimitChange} label="Parcel pages" />}
    </section>
  );
}

function ParcelSortButton({ label, column, sort, onSort }) {
  const current = PARCEL_SORT_OPTIONS.find(option => option.value === sort);
  const active = current?.by === column;
  const Icon = active ? (current.order === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
  const next = active && current.order === 'desc' ? 'ascending' : 'descending';
  return <button type="button" className={`parcel-sort-header${active ? ' is-active' : ''}`}
    title={`Sort ${label.toLowerCase()} ${next}`} onClick={() => onSort(column)}>
    {label}<Icon size={13} aria-hidden="true" />
  </button>;
}

function ParcelRowActions({ parcel, isAdmin, mobile, onEdit, onDelete }) {
  const showMenu = isAdmin || mobile;
  const trigger = useRef(null), menu = useRef(null);
  const [open, setOpen] = useState(false), [position, setPosition] = useState(null);
  useLayoutEffect(() => {
    if (!open) return;
    const positionMenu = () => {
      if (!trigger.current || !menu.current) return;
      const button = trigger.current.getBoundingClientRect(), box = menu.current.getBoundingClientRect();
      if (button.right < 0 || button.left > innerWidth || button.bottom < 0 || button.top > innerHeight) { setOpen(false); return; }
      const next = { left: Math.max(8, Math.min(button.right - box.width, innerWidth - box.width - 8)),
        top: button.bottom + box.height + 6 <= innerHeight ? button.bottom + 6 : Math.max(8, button.top - box.height - 6) };
      setPosition(current => current?.left === next.left && current?.top === next.top ? current : next);
    };
    positionMenu();
    window.addEventListener('scroll', positionMenu, true);
    return () => window.removeEventListener('scroll', positionMenu, true);
  }, [open]);
  useLayoutEffect(() => {
    if (open && position && !menu.current?.contains(document.activeElement)) menu.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [open, position]);
  useEffect(() => {
    if (!open) return;
    const outside = event => {
      if (!menu.current?.contains(event.target) && !trigger.current?.contains(event.target)) setOpen(false);
    };
    const close = event => {
      if (!(event.target instanceof Node) || !menu.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', close);
    };
  }, [open]);
  function act(callback) {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
    callback(parcel);
  }
  return <div className="parcel-row-actions" onClick={event => event.stopPropagation()}>
    <button ref={trigger} type="button" title={showMenu ? 'More actions' : 'Edit parcel'}
      aria-label={showMenu ? 'More actions' : 'Edit parcel'} aria-haspopup={showMenu ? 'menu' : undefined}
      aria-expanded={showMenu ? open : undefined}
      onKeyDown={event => {
        if (showMenu && event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); }
      }}
      onClick={() => showMenu ? setOpen(value => !value) : onEdit(parcel)}>
      {showMenu ? <MoreVertical size={17} aria-hidden="true" /> : <Pencil size={15} aria-hidden="true" />}
    </button>
    {open && createPortal(<div ref={menu} className="parcel-actions-menu workspace-theme-surface" role="menu" aria-label="Parcel actions"
      style={{ ...position, visibility: position ? 'visible' : 'hidden' }} onClick={event => event.stopPropagation()}
      onKeyDown={event => {
        if (['Escape', 'Tab'].includes(event.key)) {
          if (event.key === 'Escape') event.preventDefault();
          event.stopPropagation(); setOpen(false);
          if (event.key === 'Escape') window.requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
          else trigger.current?.focus({ preventScroll: true });
        }
        const items = [...event.currentTarget.querySelectorAll('[role="menuitem"]')];
        const index = items.indexOf(document.activeElement);
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault();
          items[event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
            : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
        }
      }}>
      <button type="button" role="menuitem" onClick={() => act(onEdit)}><Pencil size={16} /> Edit parcel</button>
      {isAdmin && <button type="button" role="menuitem" className="is-danger" onClick={() => act(onDelete)}><Trash2 size={16} /> Delete parcel</button>}
    </div>, document.body)}
  </div>;
}

function ParcelStatusBadge({ parcel }) {
  const meta = statusMeta(parcel);
  return <span className={`parcel-status-badge ${meta.className}`}>{meta.label}</span>;
}

function ParcelToast({ type = "success", message, onClose }) {
  return <ToastCard className="parcel-management-toast" tone={type} message={message} onClose={onClose} />;
}
export function ParcelEditModal({ parcel, onClose, onCancel = onClose, onSaved, onError, embedded = false, onBusyChange, editing = true, sharedHistory, onEdit, onDelete }) {
  const { user } = useAuth();
  const mobile = useMobileFilterLayout();
  const localHistory = useParcelHistory(parcel.parcel_id, !sharedHistory);
  const history = sharedHistory || localHistory;
  const fieldId = useId();
  const isCollected = parcel.status === 'COLLECTED';
  const [activeRooms, setActiveRooms] = useState([]);
  const [selectedRoomId, setSelectedRoomId] = useState(parcel.parcel_room_id || '');
  const roomChanged = selectedRoomId !== (parcel.parcel_room_id || '');
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [roomsError, setRoomsError] = useState("");
  const roomRequestRef = useRef(0);
  const savingRef = useRef(false);
  const [trackingNumber, setTrackingNumber] = useState(parcel.tracking_number || "");
  const initialDeliveryPhone = useMemo(() => splitProfilePhone(parcel.delivery_person_contact), [parcel.delivery_person_contact]);
  const [deliveryPhone, setDeliveryPhone] = useState(initialDeliveryPhone);
  const [deliveryPhoneError, setDeliveryPhoneError] = useState('');
  const [selectedCourierId, setSelectedCourierId] = useState(parcel.courier?.courier_id || parcel.courier_id || "");
  const [selectedUnit, setSelectedUnit] = useState(parcel.unit || null);
  const [unitSearch, setUnitSearch] = useState(parcel.unit?.full_unit_code || "");
  const [couriers, setCouriers] = useState([]);
  const [unitResults, setUnitResults] = useState([]);
  const [isCourierOpen, setIsCourierOpen] = useState(false);
  const [isRoomOpen, setIsRoomOpen] = useState(false);
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const [isUnitOpen, setIsUnitOpen] = useState(false);
  const [isLoadingCouriers, setIsLoadingCouriers] = useState(false);
  const [isSearchingUnits, setIsSearchingUnits] = useState(false);
  const [unitSearchError, setUnitSearchError] = useState('');
  const [unitSearchRetry, setUnitSearchRetry] = useState(0);
  const [photoValue, setPhotoValue] = useState(parcel.parcel_photo_url || null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [photoLoadFailed, setPhotoLoadFailed] = useState(false);
  const [isLoadingExistingPhoto, setIsLoadingExistingPhoto] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [collectionStatus, setCollectionStatus] = useState(parcel.status);
  const [correctionReason, setCorrectionReason] = useState('');
  const [unitChangeReason, setUnitChangeReason] = useState('');
  const [roomChangeReason, setRoomChangeReason] = useState('');
  const roomReasonError = roomChanged && formError === 'Please give a reason for changing the parcel room.';
  const unitChanged = Boolean(selectedUnit?.unit_id && selectedUnit.unit_id !== parcel.unit_id);
  const unitReasonError = unitChanged && formError === 'Please give a reason for changing the unit.';
  const reasonError = collectionStatus !== parcel.status && formError === 'Please give a reason for changing the collection status.';
  const missingChangeReason = (collectionStatus !== parcel.status && !correctionReason.trim())
    || (unitChanged && !unitChangeReason.trim()) || (roomChanged && !roomChangeReason.trim());
  const parcelDirty = editing && (trackingNumber !== (parcel.tracking_number || '')
    || unitSearch !== (parcel.unit?.full_unit_code || '') || unitChanged || roomChanged
    || selectedCourierId !== (parcel.courier?.courier_id || parcel.courier_id || '')
    || deliveryPhone.country !== initialDeliveryPhone.country || deliveryPhone.national !== initialDeliveryPhone.national
    || (photoValue || null) !== (parcel.parcel_photo_url || null) || collectionStatus !== parcel.status
    || Boolean(correctionReason || unitChangeReason || roomChangeReason));
  const phoneChanged = deliveryPhone.country !== initialDeliveryPhone.country || deliveryPhone.national !== initialDeliveryPhone.national;
  const deliveryContact = phoneChanged ? profilePhoneNumber(deliveryPhone.country, deliveryPhone.national) : parcel.delivery_person_contact || '';
  const canSaveParcel = parcelDirty && !isSaving && !isUploadingPhoto && !missingChangeReason
    && Boolean(trackingNumber.trim() && selectedUnit?.unit_id && selectedCourierId && deliveryPhone.national.trim())
    && !(roomChanged && (roomsLoading || roomsError));
  const fileInputRef = useRef(null);
  const objectUrlRef = useRef("");
  const formRef = useRef(null);
  useEffect(() => { onBusyChange?.(isSaving || isUploadingPhoto); }, [isSaving, isUploadingPhoto, onBusyChange]);
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);
  useEffect(() => { if (embedded && editing) formRef.current?.querySelector('[data-edit-cancel]')?.focus({ preventScroll: true }); }, [embedded, editing, mobile]);
  useLayoutEffect(() => {
    if (editing) return;
    setTrackingNumber(parcel.tracking_number || '');
    setSelectedUnit(parcel.unit || null);
    setUnitSearch(parcel.unit?.full_unit_code || '');
    setSelectedRoomId(parcel.parcel_room_id || '');
    setSelectedCourierId(parcel.courier?.courier_id || parcel.courier_id || '');
    setDeliveryPhone(splitProfilePhone(parcel.delivery_person_contact));
    setPhotoValue(parcel.parcel_photo_url || null);
    setCollectionStatus(parcel.status);
    setCorrectionReason(''); setUnitChangeReason(''); setRoomChangeReason(''); setFormError(''); setDeliveryPhoneError('');
    setIsUnitOpen(false); setIsCourierOpen(false); setIsRoomOpen(false); setIsStatusOpen(false);
  }, [editing, parcel]);

  useEffect(() => {
    if (!isCourierOpen && !isRoomOpen && !isUnitOpen && !isStatusOpen) return;
    function closeOutside(event) {
      const form = formRef.current;
      if (!form?.querySelector('.courier-edit-field')?.contains(event.target)) setIsCourierOpen(false);
      if (!form?.querySelector('.parcel-room-edit-field')?.contains(event.target)) setIsRoomOpen(false);
      if (!form?.querySelector('.unit-edit-field')?.contains(event.target)) setIsUnitOpen(false);
      if (!form?.querySelector('.parcel-edit-status')?.contains(event.target)) setIsStatusOpen(false);
    }
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
    };
  }, [isCourierOpen, isRoomOpen, isUnitOpen, isStatusOpen]);

  function dropdownKeys(event) {
    const field = event.target.closest('.courier-edit-field, .parcel-room-edit-field, .unit-edit-field, .parcel-edit-status');
    if (!field) return;
    const open = field.matches('.courier-edit-field') ? isCourierOpen : field.matches('.parcel-room-edit-field') ? isRoomOpen
      : field.matches('.parcel-edit-status') ? isStatusOpen : isUnitOpen;
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation();
      field.querySelector('.parcel-modal-select, input')?.focus({ preventScroll: true });
      setIsCourierOpen(false); setIsRoomOpen(false); setIsUnitOpen(false); setIsStatusOpen(false);
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) && !field.matches('.unit-edit-field')) {
      event.preventDefault();
      const options = [...field.querySelectorAll('.parcel-modal-dropdown button:not(:disabled)')];
      if (!options.length) return;
      const current = options.indexOf(document.activeElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
        : current < 0 ? event.key === 'ArrowUp' ? options.length - 1 : 0
          : (current + (event.key === 'ArrowUp' ? -1 : 1) + options.length) % options.length;
      options[next].focus({ preventScroll: true });
      options[next].scrollIntoView({ block: 'nearest' });
    }
  }

  const selectedCourier = useMemo(
    () => couriers.find((courier) => courier.courier_id === selectedCourierId) || parcel.courier,
    [couriers, selectedCourierId, parcel.courier]
  );
  const roomOptions = [...new Map([
    ...(parcel.parcel_room_id && !activeRooms.some(room => room.id === parcel.parcel_room_id)
      ? [{ id: parcel.parcel_room_id, name: parcelRoomLabel(parcel) }] : []),
    ...activeRooms
  ].map(room => [room.id, room])).values()];
  const selectedRoom = roomOptions.find(room => room.id === selectedRoomId);
  const hasPhoto = Boolean(String(photoValue || "").trim());

  async function loadActiveRooms() {
    const requestId = ++roomRequestRef.current;
    setRoomsLoading(true);
    setRoomsError("");
    try {
      const data = await getActiveParcelRooms();
      if (requestId === roomRequestRef.current) setActiveRooms((data.parcel_rooms || []).filter((room) => room.is_active === true));
    } catch (error) {
      if (requestId === roomRequestRef.current) setRoomsError(error.message || "Unable to load active parcel rooms.");
    } finally {
      if (requestId === roomRequestRef.current) setRoomsLoading(false);
    }
  }

  useEffect(() => {
    loadActiveRooms();
    return () => { roomRequestRef.current += 1; };
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function loadCouriers() {
      setIsLoadingCouriers(true);

      try {
        const data = await apiRequest("/couriers");

        if (isMounted) {
          setCouriers(data.couriers || data.data || []);
        }
      } catch (error) {
        if (isMounted) {
          setFormError(error.message || "Unable to load courier companies.");
        }
      } finally {
        if (isMounted) {
          setIsLoadingCouriers(false);
        }
      }
    }

    loadCouriers();

    return () => {
      isMounted = false;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = "";
    }

    setPhotoPreview("");
    setPhotoLoadFailed(false);

    const currentPhotoUrl = String(photoValue || "").trim();
    if (!currentPhotoUrl) {
      setIsLoadingExistingPhoto(false);
      return undefined;
    }

    let objectUrl = "";
    let isMounted = true;
    const controller = new AbortController();

    async function loadExistingPhoto() {
      setIsLoadingExistingPhoto(true);

      try {
        const { blob } = await getParcelRegistrationPhoto(currentPhotoUrl, { signal: controller.signal });
        objectUrl = URL.createObjectURL(blob);

        if (isMounted) {
          objectUrlRef.current = objectUrl;
          setPhotoPreview(objectUrl);
          setPhotoLoadFailed(false);
        } else URL.revokeObjectURL(objectUrl);
      } catch {
        if (isMounted) {
          setPhotoLoadFailed(true);
        }
      } finally {
        if (isMounted) {
          setIsLoadingExistingPhoto(false);
        }
      }
    }

    loadExistingPhoto();

    return () => {
      isMounted = false;
      controller.abort();

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [parcel.parcel_id, photoValue]);

  useEffect(() => {
    if (!isUnitOpen) return;
    const controller = new AbortController();
    const searchText = selectedUnit?.full_unit_code === unitSearch.trim() ? '-' : unitSearch.trim() || '-';
    setIsSearchingUnits(true);
    setUnitSearchError('');
    setUnitResults([]);
    const timeout = window.setTimeout(async () => {
      try {
        const data = await apiRequest(`/units/search?search=${encodeURIComponent(searchText)}`, { signal: controller.signal });
        if (!controller.signal.aborted) setUnitResults(data.units || data.data || []);
      } catch (error) {
        if (!controller.signal.aborted) setUnitSearchError(error.message || 'Unable to search units.');
      } finally {
        if (!controller.signal.aborted) setIsSearchingUnits(false);
      }
    }, 150);
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [isUnitOpen, unitSearch, selectedUnit?.full_unit_code, unitSearchRetry]);

  function selectUnit(unit) {
    setSelectedUnit(unit);
    setUnitSearch(unit.full_unit_code);
    setIsUnitOpen(false);
    setFormError("");
  }

  async function handlePhotoChange(event) {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) {
      return;
    }

    // Check the photo here so an unsupported or oversized file is refused before it uploads.
    if (!isIssuePhoto(file) || !file.size || file.size > 5 * 1024 * 1024) {
      setFormError(`Choose a ${PHOTO_FORMATS} photo up to 5 MB.`);
      return;
    }

    const previewUrl = URL.createObjectURL(file);

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }

    objectUrlRef.current = previewUrl;
    setPhotoPreview(previewUrl);
    setPhotoLoadFailed(false);
    setIsLoadingExistingPhoto(false);
    setIsUploadingPhoto(true);
    setFormError("");

    const formData = new FormData();
    formData.append("photo", file);

    try {
      const data = await apiRequest("/parcel-registration/photos", {
        method: "POST",
        body: formData
      });
      const uploadedPhoto = data.photo || data;
      setPhotoValue(uploadedPhoto.parcel_photo_url);
    } catch (error) {
      setPhotoValue(parcel.parcel_photo_url || null);
      setPhotoPreview("");
      setFormError(error.message || "Photo upload failed. Please try again.");
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = "";
      }
    } finally {
      setIsUploadingPhoto(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!canSaveParcel) return;
    if (savingRef.current || isUploadingPhoto) return;
    setFormError("");
    setDeliveryPhoneError('');
    if (collectionStatus !== parcel.status && !correctionReason.trim()) {
      setFormError('Please give a reason for changing the collection status.');
      formRef.current?.querySelector('[data-correction-reason]')?.focus();
      return;
    }
    const roomResult = parcelRoomUpdate(parcel, selectedRoomId, activeRooms);
    if (roomResult.error || (roomChanged && (roomsLoading || roomsError))) {
      setFormError(roomResult.error || "Wait for active rooms to load before changing the parcel room.");
      return;
    }
    if (roomChanged && !roomChangeReason.trim()) {
      setFormError('Please give a reason for changing the parcel room.');
      formRef.current?.querySelector('[data-room-change-reason]')?.focus();
      return;
    }

    if (!trackingNumber.trim()) {
      setFormError("Tracking number is required.");
      return;
    }

    if (!selectedUnit?.unit_id) {
      setFormError("Please select a valid existing unit.");
      return;
    }
    if (unitChanged && !unitChangeReason.trim()) {
      setFormError('Please give a reason for changing the unit.');
      formRef.current?.querySelector('[data-unit-change-reason]')?.focus();
      return;
    }

    if (!selectedCourierId) {
      setFormError("Please select a courier company.");
      return;
    }

    if (!deliveryContact) {
      setDeliveryPhoneError(deliveryPhone.national.trim() ? 'Please enter a valid delivery contact number.' : 'Delivery contact is required.');
      formRef.current?.querySelector(`[id="${CSS.escape(`${fieldId}-contact`)}"]`)?.focus();
      return;
    }

    savingRef.current = true;
    setIsSaving(true);

    try {
      // Only changed fields are sent: a room-only edit must not rewrite stale parcel data.
      const body = { ...roomResult.updates };
      if (roomChanged) body.room_change_reason = roomChangeReason.trim();
      if (collectionStatus !== parcel.status) {
        body.status = 'PENDING_COLLECTION';
        body.reason = correctionReason.trim();
      }
      if (trackingNumber.trim() !== parcel.tracking_number) body.tracking_number = trackingNumber.trim();
      if (unitChanged) { body.unit_id = selectedUnit.unit_id; body.unit_change_reason = unitChangeReason.trim(); }
      if (selectedCourierId !== parcel.courier_id) body.courier_id = selectedCourierId;
      if (deliveryContact !== parcel.delivery_person_contact) body.delivery_person_contact = deliveryContact;
      if ((photoValue || null) !== (parcel.parcel_photo_url || null)) body.parcel_photo_url = photoValue || null;
      const savedParcel = Object.keys(body).length
        ? (await apiRequest(`/parcels/${parcel.parcel_id}`, { method: "PATCH", body })).parcel
        : parcel;
      await onSaved(savedParcel);
    } catch (error) {
      const message = error.message || "Unable to update parcel.";
      setFormError(message);
      onError(message);
      if (roomChanged) await loadActiveRooms();
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }

  const actions = <>
    <button data-edit-cancel className="secondary-button" type="button" onClick={onCancel} disabled={isSaving || isUploadingPhoto} aria-label="Cancel" title="Cancel editing">
      <span className="parcel-record-action-label">Cancel</span>
    </button>
    <button data-unsaved-save className="dark-action-button" type="submit" disabled={!canSaveParcel}
      aria-busy={isSaving} aria-label="Save Changes" title="Save Changes">
      <Check size={16} /><span className="parcel-record-action-label">{'Save Changes'}</span>
    </button>
  </>;
  const form = <form ref={formRef} data-unsaved-changes={parcelDirty} data-unsaved-busy={isSaving || isUploadingPhoto} className={`${embedded ? '' : 'parcel-management-modal parcel-edit-modal parcel-side-panel '}parcel-record-edit-form parcel-record-panel${editing ? ' is-editing' : ''}`}
        role={embedded ? undefined : 'dialog'} aria-modal={embedded ? undefined : true} aria-label={embedded ? undefined : 'Edit parcel'} onSubmit={handleSubmit} onKeyDown={dropdownKeys}>
        <header>
          <ParcelRecordHeading parcel={parcel} issues={history.data?.related_issues} />
          <div className="parcel-record-header-actions">
          {user?.role === 'ADMIN' && onDelete && <button className="parcel-record-header-delete" type="button" onClick={onDelete}
            disabled={isSaving || isUploadingPhoto} aria-label="Delete parcel" title="Delete parcel"><Trash2 size={18} aria-hidden="true" /></button>}
          <button type="button" onClick={() => { if (!blockUnsavedDismissal(formRef.current)) onClose(); }} disabled={isSaving || isUploadingPhoto} aria-label="Close parcel details">
            <X size={19} />
          </button>
          </div>
        </header>

        <fieldset className="parcel-edit-body" disabled={isSaving || isUploadingPhoto}>
          <div className="parcel-record-main">
          <div className="parcel-record-fields parcel-record-edit-fields">
          <div className="parcel-record-section-header"><h3 className="parcel-record-section-title">Parcel Details</h3>
            {editing ? (!mobile && <div className="parcel-record-actions parcel-record-section-actions">{actions}</div>) :
              <button className="parcel-record-section-edit" type="button" aria-label="Edit" title="Edit parcel details" onClick={onEdit}><Pencil size={15} aria-hidden="true" /><span>Edit</span></button>}
          </div>
          {formError && !reasonError && !unitReasonError && !roomReasonError && <p className="form-error compact" role="alert">{formError}</p>}
          <ParcelDetailRow icon={Barcode} label="Tracking number" htmlFor={editing ? `${fieldId}-tracking` : undefined} required={editing} value={parcel.tracking_number}>
            {editing && <input id={`${fieldId}-tracking`} value={trackingNumber} onChange={event => setTrackingNumber(event.target.value)}
              disabled={isCollected} title={isCollected ? 'The tracking number of a collected parcel cannot be changed.' : undefined} />}
          </ParcelDetailRow>
          <ParcelDetailRow icon={Building2} label="Unit number" htmlFor={editing ? `${fieldId}-unit` : undefined} required={editing} className="unit-edit-field" value={parcel.unit?.full_unit_code || parcel.unit_full_code || 'Not recorded'}>
            {editing && <input id={`${fieldId}-unit`} aria-label="Unit number" value={unitSearch}
              onFocus={() => {
                setIsUnitOpen(true);
              }}
              onChange={event => {
                setUnitSearch(event.target.value); setIsUnitOpen(true); setIsSearchingUnits(true); setUnitResults([]);
                if (selectedUnit?.full_unit_code !== event.target.value) setSelectedUnit(null);
              }} placeholder="Search by unit number" />}
            {isUnitOpen && <div className="parcel-modal-dropdown unit">
              {isSearchingUnits ? <span role="status" className="sr-only">Searching units...</span> : unitSearchError ? <>
                <span role="alert">{unitSearchError}</span>
                <button type="button" onClick={() => setUnitSearchRetry(value => value + 1)}>Try Again</button>
              </> : unitResults.length ? unitResults.map(unit =>
                <button type="button" key={unit.unit_id} onClick={() => selectUnit(unit)}>
                  <strong>{unit.full_unit_code}</strong><small>{unit.resident_status ? unit.resident_status.replaceAll('_', ' ').toLowerCase() : 'unit record'}</small>
                </button>) : <span>Unit not found. Please ask Admin to create the resident/unit account first.</span>}
            </div>}
          </ParcelDetailRow>
          {unitChanged && <div className="parcel-collection-correction">
            <label htmlFor={`${fieldId}-unit-reason`}>Reason for changing unit <em>*</em></label>
            <textarea id={`${fieldId}-unit-reason`} data-unit-change-reason rows={2} maxLength={500}
              value={unitChangeReason} onChange={event => { setUnitChangeReason(event.target.value); if (unitReasonError) setFormError(''); }}
              aria-required="true" aria-invalid={unitReasonError} aria-describedby={`${fieldId}-unit-help${unitReasonError ? ` ${fieldId}-unit-error` : ''}`} />
            {unitReasonError && <p id={`${fieldId}-unit-error`} className="parcel-correction-error" role="alert">{formError}</p>}
            <p id={`${fieldId}-unit-help`}>The parcel will be reassigned from {parcel.unit?.full_unit_code} to {selectedUnit.full_unit_code}. Both residents will be notified, and the change and reason will be recorded in the Activity Log.</p>
          </div>}
          <ParcelDetailRow icon={Truck} label="Courier" htmlFor={editing ? `${fieldId}-courier` : undefined} required={editing} className="courier-edit-field" value={parcel.courier?.courier_name || parcel.courier_name || 'Not recorded'}>
            {editing && <button id={`${fieldId}-courier`} className="parcel-modal-select" type="button" aria-haspopup="listbox"
              aria-expanded={isCourierOpen} onClick={() => setIsCourierOpen(current => !current)}>
              {selectedCourier ? <strong>{selectedCourier.courier_name}</strong> : <small className="is-placeholder">Select courier</small>}
              <ChevronDown size={15} />
            </button>}
            {isCourierOpen && <div className="parcel-modal-dropdown courier">{couriers.map(courier =>
              <button type="button" key={courier.courier_id} onClick={() => { setSelectedCourierId(courier.courier_id); setIsCourierOpen(false); }}>
                <strong>{courier.courier_name}</strong>
              </button>)}</div>}
          </ParcelDetailRow>
          <ParcelDetailRow icon={Phone} label="Delivery person contact" htmlFor={editing ? `${fieldId}-contact` : undefined} required={editing} className="parcel-delivery-contact" value={parcel.delivery_person_contact || 'Not recorded'}>
            {editing && <ProfilePhoneField inputId={`${fieldId}-contact`} showLabel={false} country={deliveryPhone.country} number={deliveryPhone.national}
              readOnly={isSaving || isUploadingPhoto} error={deliveryPhoneError} onChange={(country, national) => {
                setDeliveryPhone({ country, national }); setDeliveryPhoneError('');
              }} />}
          </ParcelDetailRow>
          <ParcelDetailRow icon={Package} label="Parcel room" htmlFor={editing ? 'edit-parcel-room' : undefined} className="parcel-room-edit-field" value={parcelRoomLabel(parcel)}>
            {editing && <button id="edit-parcel-room" className="parcel-modal-select" type="button" disabled={roomsLoading || Boolean(roomsError)}
              aria-haspopup="listbox" aria-expanded={isRoomOpen} aria-controls={`${fieldId}-rooms`}
              onClick={() => setIsRoomOpen(current => !current)}>
              <strong className={selectedRoom || selectedRoomId ? undefined : 'is-placeholder'}>
                {selectedRoom?.name || (selectedRoomId ? 'Selected room is no longer available' : 'Select parcel room')}
              </strong>
              <ChevronDown size={15} aria-hidden="true" />
            </button>}
            {editing && isRoomOpen && <div id={`${fieldId}-rooms`} className="parcel-modal-dropdown room" role="listbox" aria-label="Parcel rooms">
              {roomOptions.map(room => <button type="button" role="option" aria-selected={room.id === selectedRoomId} key={room.id}
                onClick={() => {
                  setSelectedRoomId(room.id); setFormError(''); setIsRoomOpen(false);
                  formRef.current?.querySelector('#edit-parcel-room')?.focus({ preventScroll: true });
                }}><strong>{room.name}</strong>{room.id === selectedRoomId && <Check size={15} aria-hidden="true" />}</button>)}
              {!roomOptions.length && <span>No active rooms available.</span>}
            </div>}
            {editing && roomsError && <small role="alert">{roomsError}</small>}
            {editing && roomsError && <button className="secondary-button parcel-room-refresh" type="button" disabled={roomsLoading} onClick={loadActiveRooms}>Retry Loading Rooms</button>}
          </ParcelDetailRow>
          {editing && roomChanged && <div className="parcel-collection-correction">
            <label htmlFor={`${fieldId}-room-reason`}>Reason for changing parcel room <em>*</em></label>
            <textarea id={`${fieldId}-room-reason`} data-room-change-reason rows={2} maxLength={500}
              value={roomChangeReason} onChange={event => { setRoomChangeReason(event.target.value); if (roomReasonError) setFormError(''); }}
              aria-required="true" aria-invalid={roomReasonError} aria-describedby={`${fieldId}-room-help${roomReasonError ? ` ${fieldId}-room-error` : ''}`} />
            {roomReasonError && <p id={`${fieldId}-room-error`} className="parcel-correction-error" role="alert">{formError}</p>}
            <p id={`${fieldId}-room-help`}>The resident will be notified of the room change. The change and reason will be recorded in the Activity Log.</p>
          </div>}
          <ParcelDetailRow icon={Tag} label="Status" className="parcel-edit-status" htmlFor={editing ? `${fieldId}-status` : undefined}
            value={<ParcelDetailStatusBadge parcel={parcel} />}>
            {editing && isCollected && <button id={`${fieldId}-status`} className="parcel-modal-select" type="button"
              aria-haspopup="listbox" aria-expanded={isStatusOpen} aria-controls={`${fieldId}-status-options`}
              onClick={() => setIsStatusOpen(current => !current)}>
              <strong>{parcelDetailStatusLabel({ status: collectionStatus })}</strong><ChevronDown size={15} aria-hidden="true" />
            </button>}
            {editing && isCollected && isStatusOpen && <div id={`${fieldId}-status-options`} className="parcel-modal-dropdown status" role="listbox" aria-label="Parcel status">
              {['COLLECTED', 'PENDING_COLLECTION'].map(status => ({ value: status, label: parcelDetailStatusLabel({ status }) })).map(option =>
                <button type="button" key={option.value} role="option" aria-selected={collectionStatus === option.value}
                  onClick={() => {
                    setCollectionStatus(option.value); setFormError(''); setIsStatusOpen(false);
                    formRef.current?.querySelector(`[id="${CSS.escape(`${fieldId}-status`)}"]`)?.focus({ preventScroll: true });
                  }}><strong>{option.label}</strong>{collectionStatus === option.value && <Check size={15} aria-hidden="true" />}</button>)}
            </div>}
            {editing && !isCollected && <input id={`${fieldId}-status`} value={parcelDetailStatusLabel(parcel)} disabled
              title="This status is managed automatically through collection verification." />}
          </ParcelDetailRow>
          {collectionStatus !== parcel.status && <div className="parcel-collection-correction">
            <label htmlFor={`${fieldId}-correction-reason`}>Reason for Reversing Collection <em>*</em></label>
            <textarea id={`${fieldId}-correction-reason`} data-correction-reason rows={2} maxLength={500}
              value={correctionReason} onChange={event => { setCorrectionReason(event.target.value); if (reasonError) setFormError(''); }}
              aria-required="true" aria-invalid={reasonError} aria-describedby={`${fieldId}-correction-help${reasonError ? ` ${fieldId}-correction-error` : ''}`} />
            {reasonError && <p id={`${fieldId}-correction-error`} className="parcel-correction-error" role="alert">{formError}</p>}
            <p id={`${fieldId}-correction-help`}>The parcel will return to Pending Collection with a new collection deadline, and the resident will be notified. Previous collection details and photos will stay in the Activity Log.</p>
          </div>}
          <div className="parcel-record-photos">
            <ParcelPhotoCard title="Registration Photo" date={parcel.registered_at || parcel.created_at}
              hideEmptyStatus onReplace={editing ? () => fileInputRef.current?.click() : undefined} uploading={isUploadingPhoto}
              src={photoPreview} error={photoLoadFailed} loading={isLoadingExistingPhoto || Boolean(hasPhoto && !photoPreview)} onError={() => setPhotoLoadFailed(true)}>
              <input ref={fileInputRef} className="hidden-file-input" type="file" accept="image/jpeg,image/jpg,image/png,image/webp" onChange={handlePhotoChange} />
            </ParcelPhotoCard>
            <ParcelCollectionPhoto parcel={parcel} history={history} />
          </div>
          </div>
          </div>
          <ParcelHistoryLog history={history} />
        </fieldset>
        {editing && mobile && <footer className="parcel-record-actions parcel-record-edit-footer">{actions}</footer>}
      </form>;
  return embedded ? form : <ModalBackdrop className="modal-backdrop parcel-management-modal-backdrop parcel-edit-modal-backdrop parcel-side-panel-backdrop workspace-theme-surface" onClose={onClose} disabled={isSaving || isUploadingPhoto}>{form}</ModalBackdrop>;
}

function DeleteParcelModal({ parcel, onClose, onDeleted, onError, layered = false }) {
  const [isDeleting, setIsDeleting] = useState(false);
  const dialogRef = useRef(null);
  useEffect(() => {
    if (!layered) return;
    const previous = document.activeElement;
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => {
      dialog.close();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [layered]);

  async function handleDelete() {
    setIsDeleting(true);

    try {
      await apiRequest(`/parcels/${parcel.parcel_id}`, {
        method: "DELETE"
      });
      await onDeleted();
    } catch (error) {
      onError(error.message || "Unable to delete parcel.");
    } finally {
      setIsDeleting(false);
    }
  }

  const content = <>
        <img className="parcel-delete-confirm-art" src={parcelDeleteArt} alt="" />
        <h2 id="delete-parcel-title">Delete parcel record?</h2>
        <p>This parcel record will be removed from the parcel list.</p>
        <div>
          <button className="secondary-button" type="button" onClick={onClose} disabled={isDeleting}>Cancel</button>
          <button className="danger-confirm-button" type="button" onClick={handleDelete} aria-busy={isDeleting} disabled={isDeleting}>
            {"Delete Parcel"}
          </button>
        </div>
  </>;
  if (layered) return <dialog ref={dialogRef} className="parcel-management-modal parcel-confirm-modal parcel-delete-confirm-dialog workspace-theme-surface"
    role="alertdialog" aria-labelledby="delete-parcel-title" onCancel={event => {
      event.preventDefault(); event.stopPropagation();
      if (!isDeleting) onClose();
    }}>{content}</dialog>;
  return (
    <ModalBackdrop className="modal-backdrop parcel-management-modal-backdrop" onClose={onClose} disabled={isDeleting}>
      <section className="parcel-management-modal parcel-confirm-modal animate-modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-parcel-title">{content}</section>
    </ModalBackdrop>
  );
}
