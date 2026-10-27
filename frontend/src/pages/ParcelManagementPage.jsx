import { ModalBackdrop } from '../components/ModalBackdrop.jsx';
import {
  Building2,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  CalendarDays,
  Check,
  ChevronDown,
  Download,
  Filter,
  ImagePlus,
  MoreVertical,
  Package,
  Pencil,
  PackagePlus,
  QrCode,
  Search,
  Trash2,
  X,
  XCircle
} from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from 'react-dom';

import { ProtectedLayout } from "../components/ProtectedLayout.jsx";
import { useParcelListFilters } from '../hooks/useParcelListFilters.js';
import { defaultParcelSort, hasParcelFilters, PARCEL_SORT_OPTIONS, parcelDateLabel, parcelFilterQuery, readParcelFilters } from '../utils/parcelListFilters.js';
import { ParcelDetailsDialog } from "../components/ParcelDetailsDialog.jsx";
import { ParcelCollectionPhoto, ParcelHistoryLog, ParcelIssueLinks, ParcelPhotoCard, useParcelHistory } from '../components/ParcelDetailSections.jsx';
import { Spinner } from "../components/Spinner.jsx";
import { CompactTablePagination } from '../components/CompactTablePagination.jsx';
import { useAuth } from "../context/AuthContext.jsx";
import { apiRequest, getParcelRooms, getActiveParcelRooms, getParcelRegistrationPhoto } from "../services/api.js";
import { parcelRoomCsvValue, parcelRoomLabel, parcelRoomUpdate } from "../utils/parcelRooms.js";
import { navigate } from "../utils/navigation.js";
import { courierBadgeStyle } from '../utils/courierBadges.js';

const STATUS_OPTIONS = [
  { label: "All", value: "ALL" },
  { label: "Awaiting Collection", value: "UNCOLLECTED" },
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

function formatDate(value) {
  if (!value) {
    return "-";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "-";
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(date);
}

function formatTime(value) {
  if (!value) {
    return "";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return new Intl.DateTimeFormat("en-MY", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(date);
}

function formatDatetime(value) {
  if (!value) return '\u2014';
  const time = formatTime(value);
  return `${formatDate(value)}${time ? ` · ${time}` : ''}`;
}

function courierCode(courier) {
  return (courier?.courier_code || courier?.short_name || courier?.courier_name?.slice(0, 3) || "COU").toUpperCase();
}

function searchText(value) {
  return String(value || "").trim().toLowerCase();
}

function parcelMatchesSearchFields(parcel, term) {
  const query = searchText(term);

  if (!query) {
    return true;
  }

  return [
    parcel.tracking_number,
    parcel.unit?.full_unit_code,
    parcel.courier?.courier_name,
    parcel.courier?.courier_code
  ].some((value) => searchText(value).includes(query));
}

function exportRowMatchesSearchFields(row, term) {
  const query = searchText(term);

  if (!query) {
    return true;
  }

  return [
    row.tracking_number,
    row.unit_full_code,
    row.courier_name,
    row.courier_code
  ].some((value) => searchText(value).includes(query));
}

function csvEscape(value) {
  const text = String(value ?? "");

  if (/[",\n]/.test(text)) {
    return `"${text.replaceAll("\"", "\"\"")}"`;
  }

  return text;
}

function exportCsv(rows) {
  const headers = rows.length ? Object.keys(rows[0]) : [];
  const csv = [headers.map((header) => header === "parcel_room_name" ? "Parcel Room" : header),
    ...rows.map((row) => headers.map((header) => header === "parcel_room_name" ? parcelRoomCsvValue(row[header]) : row[header]))]
    .map((row) => row.map(csvEscape).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = "parcel-nexus-parcels.csv";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function toDatetimeLocal(value) {
  if (!value) {
    return "";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const offsetDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return offsetDate.toISOString().slice(0, 16);
}

export function ParcelManagementPage() {
  const { user } = useAuth();
  const canAccess = roleCanAccess(user?.role);
  const isAdmin = user?.role === "ADMIN";
  const isGuard = user?.role === "GUARD";
  const [parcels, setParcels] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [rooms, setRooms] = useState([]);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [roomsError, setRoomsError] = useState("");
  const parcelRequestRef = useRef(0);
  const [page, setPage] = useState(1);
  const [filters, updateFilters] = useParcelListFilters(setPage);
  const { status, search, room: roomFilter, sort } = filters;
  const filterQuery = parcelFilterQuery(filters, { api: true }).toString();
  const dateLabel = parcelDateLabel(filters);
  const roomOptions = [{ value: '', label: 'All' },
    ...rooms.map(room => ({ value: room.id, label: room.name }))];
  const [limit, setLimit] = useState(10);
  const [isLoadingParcels, setIsLoadingParcels] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [toast, setToast] = useState(null);
  const [openFilter, setOpenFilter] = useState(null);
  const [detailsParcel, setDetailsParcel] = useState(null);
  const [editingParcel, setEditingParcel] = useState(null);
  const [deletingParcel, setDeletingParcel] = useState(null);
  const deleteReturnRef = useRef(false);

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

  function showToast(message, type = "success") {
    setToast({ id: Date.now(), message, type });
  }

  async function loadParcels() {
    if (!canAccess) {
      return;
    }

    const requestId = ++parcelRequestRef.current;
    setIsLoadingParcels(true);

    try {
      const query = new URLSearchParams(filterQuery);
      query.set('page', String(page));
      query.set('limit', String(limit));

      const data = await apiRequest(`/parcels?${query.toString()}`);
      if (requestId !== parcelRequestRef.current) return;
      const serverParcels = data.data || [];
      const visibleParcels = search.trim()
        ? serverParcels.filter((parcel) => parcelMatchesSearchFields(parcel, search))
        : serverParcels;

      setParcels(visibleParcels);

      if (search.trim() && visibleParcels.length !== serverParcels.length) {
        setPagination({
          ...(data.pagination || {}),
          page: 1,
          total: visibleParcels.length,
          total_pages: visibleParcels.length > 0 ? 1 : 0,
          has_next: false,
          has_prev: false
        });
      } else {
        setPagination(data.pagination || null);
      }
    } catch (error) {
      if (requestId === parcelRequestRef.current) showToast(error.message || "Unable to load parcel records.", "error");
    } finally {
      if (requestId === parcelRequestRef.current) setIsLoadingParcels(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadParcels();
    }, 250);

    return () => { window.clearTimeout(timer); parcelRequestRef.current += 1; };
  }, [canAccess, filterQuery, page, limit]);

  useEffect(() => {
    if (!toast) {
      return undefined;
    }

    const timer = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!openFilter) {
      return undefined;
    }

    function handlePointerDown(event) {
      if (!event.target.closest(".parcel-filter-dropdown")) {
        setOpenFilter(null);
      }
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setOpenFilter(null);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openFilter]);

  function resetFilters() {
    updateFilters(() => readParcelFilters());
    setOpenFilter(null);
  }

  async function refreshAfterAction(message) {
    showToast(message);
    await loadParcels();
  }

  async function handleView(parcel) {
    try {
      const data = await apiRequest(`/parcels/${parcel.parcel_id}`);
      setDetailsParcel(data.parcel);
    } catch (error) {
      showToast(error.message || "Unable to load parcel details.", "error");
    }
  }

  async function handleExport() {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const query = new URLSearchParams(filterQuery);

      const data = await apiRequest(`/parcels/export?${query.toString()}`);

      const exportRows = search.trim()
        ? (data.data || []).filter((row) => exportRowMatchesSearchFields(row, search))
        : (data.data || []);

      if (!exportRows.length) {
        showToast("No parcel records available to export.", "error");
        return;
      }

      exportCsv(exportRows);
    } catch (error) {
      showToast(error.message || "Unable to export parcel records.", "error");
    } finally {
      setIsExporting(false);
    }
  }

  if (!canAccess) {
    return (
      <ProtectedLayout>
        <main className="parcel-management-page animate-rise">
          <div className="access-denied-card">
            <h1>Access denied</h1>
            <p>Parcel management is available only to Admin and Guard users.</p>
            <button className="primary-button compact-action" type="button" onClick={() => navigate("/profile")}>
              Back to profile
            </button>
          </div>
        </main>
      </ProtectedLayout>
    );
  }

  return (
    <ProtectedLayout pageActions={<>
      {isGuard && <div className="admin-issue-actions parcel-page-actions">
        <button className="dispute-primary-button admin-issue-report-button" type="button" onClick={() => navigate("/parcels/new")}>
          <PackagePlus size={16} aria-hidden="true" /> Register Parcel
        </button>
        <button className="dispute-primary-button admin-issue-report-button" type="button" onClick={() => navigate("/verify-collection")}>
          <QrCode size={16} aria-hidden="true" /> Verify Collection
        </button>
      </div>}
    </>}>
      <main className="parcel-management-page compact-data-page animate-rise">

        <section className={`parcel-management-toolbar${isAdmin ? ' has-export' : ''}`} aria-label="Parcel search and filters">
          <label className="parcel-management-search">
            <Search size={16} />
            <input
              value={search}
              aria-label="Search parcels"
              onChange={(event) => {
                updateFilters({ search: event.target.value });
              }}
              placeholder="Search by tracking number, unit number or courier"
            />
          </label>

          <div className="parcel-filter-controls">
          <FilterDropdown
            id="status"
            icon={Filter}
            label="Status:"
            options={STATUS_OPTIONS}
            value={status}
            openFilter={openFilter}
            setOpenFilter={setOpenFilter}
            onChange={(nextStatus) => {
              updateFilters({ status: nextStatus, sort: defaultParcelSort(nextStatus),
                date_from: '', date_to: '', collected_from: '', collected_to: '' });
            }}
          />

          <FilterDropdown id="room" icon={Building2} label="Room:" ariaLabel="Parcel Room" options={roomOptions} value={roomFilter}
            openFilter={openFilter} setOpenFilter={setOpenFilter} onChange={value => updateFilters({ room: value })} />

          {hasParcelFilters(filters) && <button className="parcel-reset-button" type="button" onClick={resetFilters} title="Clear filters" aria-label="Clear filters">
            <X size={16} aria-hidden="true" />
          </button>}

          </div>

          {isAdmin && <button className="secondary-button parcel-export-button" type="button" onClick={handleExport}
            disabled={isLoadingParcels || isExporting} aria-busy={isExporting} title="Export filtered parcels">
            {isExporting ? <Spinner label="Exporting parcels" /> : <Download size={16} aria-hidden="true" />} Export
          </button>}

        </section>

        <div className="parcel-filter-feedback">
          {dateLabel && <span className="parcel-date-filter"><CalendarDays size={14} aria-hidden="true" />{dateLabel}</span>}
          {roomsLoading && <span role="status">Loading rooms...</span>}
          {roomsError && <><span role="alert">{roomsError}</span><button className="secondary-button" type="button" onClick={loadRooms}>Retry</button></>}
        </div>

        <ParcelTable
          parcels={parcels}
          pagination={pagination}
          limit={limit}
          isLoading={isLoadingParcels}
          isAdmin={isAdmin}
          sort={sort}
          onSort={column => {
            const current = PARCEL_SORT_OPTIONS.find(option => option.value === sort);
            const order = current?.by === column && current.order === 'desc' ? 'asc' : 'desc';
            updateFilters({ sort: PARCEL_SORT_OPTIONS.find(option => option.by === column && option.order === order).value });
          }}
          onView={handleView}
          onEdit={setEditingParcel}
          onDelete={parcel => { deleteReturnRef.current = false; setDeletingParcel(parcel); }}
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
      </main>

      {detailsParcel && (
        <ParcelDetailsDialog parcel={detailsParcel} onClose={() => setDetailsParcel(null)}
          renderEditor={({ onCancel, onDone, onBusyChange }) => <ParcelEditModal embedded parcel={detailsParcel}
            onClose={() => setDetailsParcel(null)} onCancel={onCancel} onBusyChange={onBusyChange}
            onSaved={async () => {
              await handleView(detailsParcel);
              onDone();
              await refreshAfterAction('Parcel record updated successfully.');
            }} onError={message => showToast(message, 'error')} />}
          onDelete={isAdmin ? parcel => { deleteReturnRef.current = true; setDetailsParcel(null); setDeletingParcel(parcel); } : undefined} />
      )}

      {editingParcel && (
        <ParcelEditModal
          parcel={editingParcel}
          onClose={() => setEditingParcel(null)}
          onSaved={async () => {
            setEditingParcel(null);
            await refreshAfterAction("Parcel record updated successfully.");
          }}
          onError={(message) => showToast(message, "error")}
        />
      )}

      {deletingParcel && (
        <DeleteParcelModal
          parcel={deletingParcel}
          onClose={() => { if (deleteReturnRef.current) setDetailsParcel(deletingParcel); setDeletingParcel(null); }}
          onDeleted={async () => {
            setDeletingParcel(null);
            await refreshAfterAction("Parcel record removed from the active list.");
          }}
          onError={(message) => showToast(message, "error")}
        />
      )}
    </ProtectedLayout>
  );
}

function ParcelTable({
  parcels,
  pagination,
  limit,
  isLoading,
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

  return (
    <section className="parcel-table-card compact-table-frame">
      <div className="parcel-table-scroll">
        <table className={`parcel-management-table system-compact-table ${isAdmin ? "is-admin" : "is-guard"}`}>
          <thead>
            <tr>
              <th scope="col">Tracking number</th>
              <th scope="col">Unit</th>
              <th scope="col">Courier</th>
              <th scope="col">Parcel room</th>
              {['Register', 'Collected'].map((label, index) => {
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
                  <Spinner label="Loading parcels" />
                </td>
              </tr>
            )}

            {!isLoading && parcels.length === 0 && (
              <tr>
                <td colSpan={8} className="parcel-empty-cell">
                  <strong>No parcels found.</strong>
                  <span>Adjust filters or register a new parcel session.</span>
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
        <div className="parcel-mobile-date-sort" role="group" aria-label="Sort parcels by date">
          <ParcelSortButton label="Register" column="created_at" sort={sort} onSort={onSort} />
          <ParcelSortButton label="Collected" column="collected_at" sort={sort} onSort={onSort} />
        </div>
        {isLoading && (
          <div className="parcel-mobile-empty">
            <Spinner label="Loading parcels" />
          </div>
        )}

        {!isLoading && parcels.length === 0 && (
          <div className="parcel-mobile-empty">
            <strong>No parcels found.</strong>
            <span>Adjust filters or register a new parcel session.</span>
          </div>
        )}

        {!isLoading && parcels.map((parcel) => (
          <article className="parcel-mobile-card parcel-record-row" key={parcel.parcel_id} tabIndex={0}
            aria-label={`View parcel ${parcel.tracking_number}`}
            onClick={event => openRow(event, parcel)} onKeyDown={event => openRowWithKeyboard(event, parcel)}>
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
              <div><dt>Parcel Room</dt><dd>{parcelRoomLabel(parcel)}</dd></div>
              <div>
                <dt>Register</dt>
                <dd className="parcel-date-cell">
                  <time dateTime={parcel.created_at || undefined}>{formatDatetime(parcel.created_at)}</time>
                </dd>
              </div>
              <div><dt>Collected</dt><dd className="parcel-date-cell"><time dateTime={parcel.collected_at || undefined}>{formatDatetime(parcel.collected_at)}</time></dd></div>
            </dl>

            <div className="parcel-mobile-actions">
              <ParcelRowActions parcel={parcel} isAdmin={isAdmin} onEdit={onEdit} onDelete={onDelete} />
            </div>
          </article>
        ))}
      </div>

      <CompactTablePagination pagination={{ total }} shown={parcels.length} page={page} pageSize={limit} loading={isLoading}
        onPage={onPageChange} onPageSize={onLimitChange} label="Parcel pages" />
    </section>
  );
}

function ParcelCourier({ courier }) {
  const name = courier?.courier_name || 'Unknown courier';
  return <div className="parcel-courier-identity">
    <span className="parcel-courier-badge" style={courierBadgeStyle(courier)} aria-hidden="true">
      {courierCode(courier)}
    </span>
    <span className="parcel-courier-name">{name}</span>
  </div>;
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

function ParcelRowActions({ parcel, isAdmin, onEdit, onDelete }) {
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
    <button ref={trigger} type="button" title={isAdmin ? 'More actions' : 'Edit parcel'}
      aria-label={isAdmin ? 'More actions' : 'Edit parcel'} aria-haspopup={isAdmin ? 'menu' : undefined}
      aria-expanded={isAdmin ? open : undefined}
      onKeyDown={event => {
        if (isAdmin && event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); }
      }}
      onClick={() => isAdmin ? setOpen(value => !value) : onEdit(parcel)}>
      {isAdmin ? <MoreVertical size={17} /> : <Pencil size={15} />}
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
      <button type="button" role="menuitem" className="is-danger" onClick={() => act(onDelete)}><Trash2 size={16} /> Delete parcel</button>
    </div>, document.body)}
  </div>;
}

function FilterDropdown({
  id,
  icon: Icon,
  label,
  ariaLabel,
  options,
  value,
  openFilter,
  setOpenFilter,
  onChange
}) {
  const isOpen = openFilter === id;
  const selectedOption = options.find((option) => option.value === value) || options[0];

  return (
    <div className="parcel-filter-dropdown" data-filter={id}>
      <button
        className={`parcel-filter-trigger ${isOpen ? "open" : ""}`}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={ariaLabel ? `${ariaLabel}: ${selectedOption.label}` : undefined}
        title={`${ariaLabel || label.replace(':', '')}: ${selectedOption.label}`}
        aria-controls={`${id}-options`}
        onKeyDown={event => {
          if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
            event.preventDefault();
            setOpenFilter(id);
            window.requestAnimationFrame(() => {
              const choices = document.querySelectorAll(`#${id}-options [role="option"]`);
              choices[event.key === 'ArrowUp' ? choices.length - 1 : 0]?.focus();
            });
          }
        }}
        onClick={() => setOpenFilter(isOpen ? null : id)}
      >
        <Icon size={15} />
        {label && <span className="parcel-filter-context">{label}</span>}
        <strong>{selectedOption.label}</strong>
        <ChevronDown size={14} />
      </button>

      {isOpen && (
        <div className="parcel-filter-menu" id={`${id}-options`} role="listbox" aria-label={ariaLabel || label.replace(':', '')}
          onKeyDown={event => {
            const choices = [...event.currentTarget.querySelectorAll('[role="option"]')];
            const index = choices.indexOf(document.activeElement);
            if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
              event.preventDefault();
              const next = event.key === 'Home' ? 0 : event.key === 'End' ? choices.length - 1
                : (index + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length;
              choices[next]?.focus();
            }
            if (event.key === 'Escape') {
              event.preventDefault();
              event.currentTarget.previousElementSibling?.focus();
              setOpenFilter(null);
            }
          }}>
          {options.map((option) => (
            <button
              className={option.value === value ? "active" : ""}
              key={option.value}
              type="button"
              role="option"
              aria-selected={option.value === value}
              title={option.label}
              onClick={() => {
                onChange(option.value);
                setOpenFilter(null);
                document.getElementById(`${id}-options`)?.previousElementSibling?.focus();
              }}
            >
              <span>{option.label}</span>
              {option.value === value && <Check size={14} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ParcelStatusBadge({ parcel }) {
  const meta = statusMeta(parcel);
  return <span className={`parcel-status-badge ${meta.className}`}>{meta.label}</span>;
}

function ParcelToast({ type = "success", message, onClose }) {
  return (
    <div className={`parcel-management-toast ${type}`} role="status" aria-live="polite">
      <span>{message}</span>
      <button type="button" onClick={onClose} aria-label="Close notification">
        <X size={14} />
      </button>
    </div>
  );
}
function ParcelEditModal({ parcel, onClose, onCancel = onClose, onSaved, onError, embedded = false, onBusyChange }) {
  const history = useParcelHistory(parcel.parcel_id);
  const unitLocked = parcel.status === 'COLLECTED';
  const [activeRooms, setActiveRooms] = useState([]);
  const [selectedRoomId, setSelectedRoomId] = useState("");
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [roomsError, setRoomsError] = useState("");
  const roomRequestRef = useRef(0);
  const savingRef = useRef(false);
  const [trackingNumber, setTrackingNumber] = useState(parcel.tracking_number || "");
  const [deliveryContact, setDeliveryContact] = useState(parcel.delivery_person_contact || "");
  const [selectedCourierId, setSelectedCourierId] = useState(parcel.courier?.courier_id || parcel.courier_id || "");
  const [selectedUnit, setSelectedUnit] = useState(parcel.unit || null);
  const [unitSearch, setUnitSearch] = useState(parcel.unit?.full_unit_code || "");
  const [couriers, setCouriers] = useState([]);
  const [unitResults, setUnitResults] = useState([]);
  const [isCourierOpen, setIsCourierOpen] = useState(false);
  const [isUnitOpen, setIsUnitOpen] = useState(false);
  const [isLoadingCouriers, setIsLoadingCouriers] = useState(false);
  const [isSearchingUnits, setIsSearchingUnits] = useState(false);
  const [collectionDeadline, setCollectionDeadline] = useState(toDatetimeLocal(parcel.collection_deadline));
  const [photoValue, setPhotoValue] = useState(parcel.parcel_photo_url || null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [photoLoadFailed, setPhotoLoadFailed] = useState(false);
  const [isLoadingExistingPhoto, setIsLoadingExistingPhoto] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const fileInputRef = useRef(null);
  const objectUrlRef = useRef("");
  const formRef = useRef(null);
  useEffect(() => { onBusyChange?.(isSaving || isUploadingPhoto); }, [isSaving, isUploadingPhoto, onBusyChange]);
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);
  useEffect(() => { if (embedded) formRef.current?.querySelector('[data-edit-cancel]')?.focus({ preventScroll: true }); }, [embedded]);

  const selectedCourier = useMemo(
    () => couriers.find((courier) => courier.courier_id === selectedCourierId) || parcel.courier,
    [couriers, selectedCourierId, parcel.courier]
  );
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

  async function loadUnitSuggestions(searchText = "-") {
    setIsSearchingUnits(true);

    try {
      const data = await apiRequest(`/units/search?search=${encodeURIComponent(searchText)}`);
      setUnitResults(data.units || data.data || []);
    } catch (error) {
      setUnitResults([]);
      setFormError(error.message || "Unable to search units.");
    } finally {
      setIsSearchingUnits(false);
    }
  }

  function selectUnit(unit) {
    setSelectedUnit(unit);
    setUnitSearch(unit.full_unit_code);
    setIsUnitOpen(false);
    setFormError("");
  }

  async function handlePhotoChange(event) {
    const file = event.target.files?.[0];

    if (!file) {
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

  function removePhoto() {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = "";
    }

    setPhotoValue(null);
    setPhotoPreview("");
    setPhotoLoadFailed(false);
    setIsLoadingExistingPhoto(false);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (savingRef.current || isUploadingPhoto) return;
    setFormError("");
    const roomResult = parcelRoomUpdate(parcel, selectedRoomId, activeRooms);
    if (roomResult.error || (selectedRoomId && (roomsLoading || roomsError))) {
      setFormError(roomResult.error || "Wait for active rooms to load, or keep the current assignment.");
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

    if (!selectedCourierId) {
      setFormError("Please select a courier company.");
      return;
    }

    if (!deliveryContact.trim()) {
      setFormError("Delivery contact is required.");
      return;
    }

    savingRef.current = true;
    setIsSaving(true);

    try {
      // Only changed fields are sent: a room-only edit must not rewrite stale parcel data.
      const body = { ...roomResult.updates };
      if (trackingNumber.trim() !== parcel.tracking_number) body.tracking_number = trackingNumber.trim();
      if (selectedUnit.unit_id !== parcel.unit_id) body.unit_id = selectedUnit.unit_id;
      if (selectedCourierId !== parcel.courier_id) body.courier_id = selectedCourierId;
      if (deliveryContact.trim() !== parcel.delivery_person_contact) body.delivery_person_contact = deliveryContact.trim();
      if (collectionDeadline !== toDatetimeLocal(parcel.collection_deadline)) body.collection_deadline = collectionDeadline ? new Date(collectionDeadline).toISOString() : null;
      if ((photoValue || null) !== (parcel.parcel_photo_url || null)) body.parcel_photo_url = photoValue || null;
      if (Object.keys(body).length) await apiRequest(`/parcels/${parcel.parcel_id}`, { method: "PATCH", body });
      await onSaved();
    } catch (error) {
      const message = error.message || "Unable to update parcel.";
      setFormError(message);
      onError(message);
      if (selectedRoomId) await loadActiveRooms();
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }

  const actions = <>
    <button data-edit-cancel className="secondary-button" type="button" onClick={onCancel} disabled={isSaving || isUploadingPhoto} aria-label="Cancel" title="Cancel editing">
      {embedded && <ArrowLeft size={16} />}<span className="parcel-record-action-label">Cancel</span>
    </button>
    <button className="dark-action-button" type="submit" disabled={isSaving || isUploadingPhoto || Boolean(selectedRoomId && (roomsLoading || roomsError))}
      aria-label={isSaving ? 'Saving...' : 'Save changes'} title="Save changes">
      {embedded && <Check size={16} />}<span className="parcel-record-action-label">{isSaving ? 'Saving...' : 'Save changes'}</span>
    </button>
  </>;
  const form = <form ref={formRef} className={embedded ? 'parcel-record-edit-form parcel-record-panel' : 'parcel-management-modal parcel-edit-modal parcel-side-panel parcel-record-panel'}
        role={embedded ? undefined : 'dialog'} aria-modal={embedded ? undefined : true} aria-label={embedded ? undefined : 'Edit parcel'} onSubmit={handleSubmit}>
        <header>
          <div>
            <h2 id="parcel-edit-title">{parcel.tracking_number}</h2>
            <ParcelIssueLinks issues={history.data?.related_issues} />
          </div>
          {embedded && <div className="parcel-record-actions parcel-record-heading-actions">{actions}</div>}
          <button type="button" onClick={onClose} disabled={isSaving || isUploadingPhoto} aria-label="Close edit modal">
            <X size={19} />
          </button>
        </header>

        {!embedded && <div className="parcel-record-actions parcel-record-toolbar">{actions}</div>}
        <fieldset className="parcel-edit-body" disabled={isSaving || isUploadingPhoto}>
          {formError && <p className="form-error compact" role="alert">{formError}</p>}
          <div className="parcel-record-photos">
            <ParcelPhotoCard title="Registration Photo" date={parcel.registered_at || parcel.created_at}
              src={photoPreview} error={photoLoadFailed} loading={isLoadingExistingPhoto || Boolean(hasPhoto && !photoPreview)} onError={() => setPhotoLoadFailed(true)}>
              <input ref={fileInputRef} className="hidden-file-input" type="file" accept="image/jpeg,image/jpg,image/png,image/webp" onChange={handlePhotoChange} />
              <div className="parcel-edit-photo-actions">
                <button className="secondary-button" type="button" onClick={() => fileInputRef.current?.click()} disabled={isUploadingPhoto}>
                  <ImagePlus size={15} />{isUploadingPhoto ? 'Uploading...' : hasPhoto ? 'Replace photo' : 'Add photo'}
                </button>
                {hasPhoto && <button className="secondary-button danger-lite" type="button" onClick={removePhoto} disabled={isUploadingPhoto} aria-label="Remove registration photo" title="Remove photo"><Trash2 size={15} /></button>}
              </div>
            </ParcelPhotoCard>
            <ParcelCollectionPhoto parcel={parcel} history={history} />
          </div>
          <div className="parcel-edit-status">
            <span>Status</span>
            <ParcelStatusBadge parcel={parcel} />
            <small>Collection status is managed through collection verification.</small>
          </div>
          <label className="parcel-modal-field">
            <span>Tracking number <em>*</em></span>
            <input value={trackingNumber} onChange={(event) => setTrackingNumber(event.target.value)} />
          </label>

          <label className="parcel-modal-field unit-edit-field">
            <span>Unit number <em>*</em></span>
            <div className="parcel-modal-input-icon">
              <Search size={15} />
              <input
                disabled={unitLocked}
                value={unitSearch}
                onFocus={() => {
                  setIsUnitOpen(true);
                  if (unitResults.length === 0) {
                    loadUnitSuggestions(unitSearch.trim() || "-");
                  }
                }}
                onChange={(event) => {
                  setUnitSearch(event.target.value);
                  setIsUnitOpen(true);
                  if (selectedUnit?.full_unit_code !== event.target.value) {
                    setSelectedUnit(null);
                  }
                }}
                placeholder="Search by unit number"
              />
            </div>
            {unitLocked && <small>The unit of a collected parcel cannot be changed.</small>}
            {isUnitOpen && (
              <div className="parcel-modal-dropdown unit">
                {isSearchingUnits ? (
                  <span>Searching units...</span>
                ) : unitResults.length > 0 ? (
                  unitResults.map((unit) => (
                    <button type="button" key={unit.unit_id} onClick={() => selectUnit(unit)}>
                      <strong>{unit.full_unit_code}</strong>
                      <small>{unit.resident_status ? unit.resident_status.replaceAll("_", " ").toLowerCase() : "unit record"}</small>
                    </button>
                  ))
                ) : (
                  <span>Unit not found. Please ask Admin to create the resident/unit account first.</span>
                )}
              </div>
            )}
          </label>

          <div className="parcel-modal-field courier-edit-field">
            <span>Courier <em>*</em></span>
            <button
              className="parcel-modal-select"
              type="button"
              onClick={() => setIsCourierOpen((current) => !current)}
            >
              {selectedCourier ? (
                <>
                  <strong>{selectedCourier.courier_name}</strong>
                </>
              ) : (
                <small>{isLoadingCouriers ? "Loading couriers..." : "Select courier"}</small>
              )}
              <ChevronDown size={15} />
            </button>
            {isCourierOpen && (
              <div className="parcel-modal-dropdown courier">
                {couriers.map((courier) => (
                  <button
                    type="button"
                    key={courier.courier_id}
                    onClick={() => {
                      setSelectedCourierId(courier.courier_id);
                      setIsCourierOpen(false);
                    }}
                  >
                    <strong>{courier.courier_name}</strong>
                  </button>
                ))}
              </div>
            )}
          </div>

          <label className="parcel-modal-field">
            <span>Delivery contact <em>*</em></span>
            <input value={deliveryContact} onChange={(event) => setDeliveryContact(event.target.value)} />
          </label>

          <div className="parcel-modal-field parcel-room-edit-field">
            <label htmlFor="edit-parcel-room">Parcel Room</label>
            <small>Current: {parcelRoomLabel(parcel)}</small>
            <select id="edit-parcel-room" value={selectedRoomId} disabled={roomsLoading || Boolean(roomsError)}
              onChange={(event) => { setSelectedRoomId(event.target.value); setFormError(""); }}>
              <option value="">Keep current assignment</option>
              {selectedRoomId && !activeRooms.some((room) => room.id === selectedRoomId) && <option value={selectedRoomId} disabled>Selected room is no longer available</option>}
              {activeRooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
            </select>
            {roomsLoading && <small role="status">Loading active rooms...</small>}
            {!roomsLoading && !roomsError && activeRooms.length === 0 && <small>No active rooms available. The current assignment will be kept.</small>}
            {roomsError && <small role="alert">{roomsError}</small>}
            {selectedRoomId && <button className="secondary-button parcel-room-refresh" type="button" onClick={() => { setSelectedRoomId(""); setFormError(""); }}>
              <X size={14} /> Keep current assignment
            </button>}
            <button className="secondary-button parcel-room-refresh" type="button" disabled={roomsLoading} onClick={loadActiveRooms}>{roomsError ? "Retry loading rooms" : "Refresh rooms"}</button>
          </div>

          <label className="parcel-modal-field">
            <span>Collection deadline</span>
            <input className="parcel-deadline-input" type="datetime-local" value={collectionDeadline} onChange={(event) => setCollectionDeadline(event.target.value)} />
            <small>Overdue is calculated automatically from this deadline.</small>
          </label>

          <ParcelHistoryLog history={history} />
        </fieldset>
      </form>;
  return embedded ? form : <ModalBackdrop className="modal-backdrop parcel-management-modal-backdrop parcel-edit-modal-backdrop parcel-side-panel-backdrop workspace-theme-surface" onClose={onClose} disabled={isSaving || isUploadingPhoto}>{form}</ModalBackdrop>;
}

function DeleteParcelModal({ parcel, onClose, onDeleted, onError }) {
  const [isDeleting, setIsDeleting] = useState(false);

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

  return (
    <ModalBackdrop className="modal-backdrop parcel-management-modal-backdrop" onClose={onClose} disabled={isDeleting}>
      <section className="parcel-management-modal parcel-confirm-modal animate-modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-parcel-title">
        <span className="parcel-confirm-icon"><XCircle size={30} /></span>
        <h2 id="delete-parcel-title">Delete parcel record?</h2>
        <p>This parcel record will be removed from the parcel list.</p>
        <div>
          <button className="secondary-button" type="button" onClick={onClose}>Cancel</button>
          <button className="danger-confirm-button" type="button" onClick={handleDelete} disabled={isDeleting}>
            {isDeleting ? "Deleting..." : "Delete parcel"}
          </button>
        </div>
      </section>
    </ModalBackdrop>
  );
}
