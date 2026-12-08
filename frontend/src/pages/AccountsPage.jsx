import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Filter,
  Clock,
  Download,
  Home,
  Mail,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Shield,
  Users,
  X,
  XCircle
} from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ModalBackdrop } from '../components/ModalBackdrop.jsx';
import { blockUnsavedDismissal } from '../utils/unsavedChanges.js';
import { CompactTablePagination } from '../components/CompactTablePagination.jsx';
import { ParcelFilterDropdown } from '../components/ParcelFilterDropdown.jsx';
import { MobileFilterPanel, MobileFilterToggle, useMobileFilters } from '../components/MobileFilters.jsx';

import { ProtectedLayout } from "../components/ProtectedLayout.jsx";
import { useSearchQuery } from '../hooks/useSearchQuery.js';
import { useProfilePhoto } from '../hooks/useProfilePhoto.js';
import { Spinner } from "../components/Spinner.jsx";
import { ProfilePhoneField } from '../components/ProfilePhoneField.jsx';
import { profilePhoneNumber, splitProfilePhone } from '../utils/profilePhone.js';
import { useAuth } from "../context/AuthContext.jsx";
import { apiRequest } from "../services/api.js";
import { navigate } from "../utils/navigation.js";
import { csvExportFilename } from '../utils/exportFilenames.js';
import { downloadAuditedFile } from '../utils/auditedDownload.js';

const STATUS_OPTIONS = [
  { label: "All statuses", value: "" },
  { label: "Active", value: "ACTIVE" },
  { label: "Pending activation", value: "PENDING_ACTIVATION" },
  { label: "Deactivated", value: "DEACTIVATED" }
];

const ROLE_LABELS = {
  ADMIN: "Admin",
  GUARD: "Guard",
  RESIDENT: "Resident",
  SUPER_ADMIN: "Super Admin"
};

function emptyCreateForm(role) {
  return {
    role,
    fullName: "",
    email: "",
    phone_country: 'MY',
    phone_national: '',
    full_unit_code: "",
    createAnother: false
  };
}

function splitFullName(fullName) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);

  if (parts.length < 2) {
    return null;
  }

  return {
    first_name: parts[0],
    last_name: parts.slice(1).join(" ")
  };
}

function formatDate(value) {
  if (!value) {
    return "-";
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(new Date(value));
}

function csvEscape(value) {
  const text = String(value ?? "");

  if (/[",\n]/.test(text)) {
    return `"${text.replaceAll("\"", "\"\"")}"`;
  }

  return text;
}

function formatCsvTimestamp(value) {
  if (!value) {
    return "";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(date);
}

function buildCsvRows(role, rows) {
  return [
    [
      "user_id",
      "role",
      "email",
      "first_name",
      "last_name",
      "full_name",
      "phone_number",
      "status",
      "unit_id",
      "unit_full_code",
      "unit_block",
      "unit_floor",
      "unit_number",
      "created_by",
      "created_by_name",
      "created_by_email",
      "created_by_role",
      "created_at",
      "updated_at"
    ],
    ...rows.map((user) => [
      user.user_id,
      user.role || role,
      user.email,
      user.first_name,
      user.last_name,
      `${user.first_name || ""} ${user.last_name || ""}`.trim(),
      user.phone_number,
      user.status,
      user.unit_id,
      user.unit?.full_unit_code,
      user.unit?.block,
      user.unit?.floor,
      user.unit?.unit_number,
      user.created_by,
      creatorName(user.created_by_user),
      user.created_by_user?.email,
      user.created_by_user?.role,
      formatCsvTimestamp(user.created_at),
      formatCsvTimestamp(user.updated_at)
    ])
  ];
}

function exportAccountsCsv(role, rows, filterLabels) {
  const csv = buildCsvRows(role, rows)
    .map((row) => row.map(csvEscape).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  return downloadAuditedFile(blob, { dataset: 'Accounts', filename: csvExportFilename('Accounts', filterLabels),
    filters: filterLabels, recordCount: rows.length });
}

function accountName(user) {
  if (user.role === "RESIDENT") {
    return user.unit?.full_unit_code || "No unit";
  }

  const name = `${user.first_name || ""} ${user.last_name || ""}`.trim();
  return name || user.email;
}

function creatorName(creator) {
  if (!creator) {
    return "";
  }

  const name = `${creator.first_name || ""} ${creator.last_name || ""}`.trim();
  return name || ROLE_LABELS[creator.role] || creator.email || "Not available";
}

function userInitials(user) {
  const name = accountName(user);
  return name
    .split(/\s|-/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function statusMeta(status) {
  if (status === "ACTIVE") {
    return { label: "Active", className: "active" };
  }

  if (status === "PENDING_ACTIVATION") {
    return { label: "Pending activation", className: "pending" };
  }

  return { label: "Deactivated", className: "inactive" };
}

export function AccountsPage() {
  const { user } = useAuth();
  const requesterRole = user?.role;
  const canAccess = requesterRole === "SUPER_ADMIN" || requesterRole === "ADMIN";
  const [activeRole, setActiveRole] = useState(requesterRole === "SUPER_ADMIN" ? "ADMIN" : "GUARD");
  const [users, setUsers] = useState([]);
  const [counts, setCounts] = useState({ ADMIN: 0, GUARD: 0, RESIDENT: 0 });
  const [pagination, setPagination] = useState(null);
  const [search, setSearch] = useSearchQuery();
  const [debouncedSearch, setDebouncedSearch] = useState(search.trim());
  const [page, setPage] = useState(1), [pageSize, setPageSize] = useState(10);
  const requestVersion = useRef(0);
  const [status, setStatus] = useState("");
  const mobileFilters = useMobileFilters(status);
  const [sorting, setSorting] = useState(null);
  const sortKey = sorting?.role === activeRole ? sorting.key : activeRole === "RESIDENT" ? "unit" : "name";
  const sortDirection = sorting?.role === activeRole ? sorting.direction : "asc";
  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [createRole, setCreateRole] = useState(null);
  const [editingUser, setEditingUser] = useState(null);
  const [statusAction, setStatusAction] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [activationResends, setActivationResends] = useState({});
  const activationRequests = useRef(new Set());
  const activationTimers = useRef(new Map());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      activationTimers.current.forEach(timer => window.clearTimeout(timer));
    };
  }, []);

  const visibleRoles = requesterRole === "SUPER_ADMIN" ? ["ADMIN"] : ["GUARD", "RESIDENT"];

  useEffect(() => {
    if (requesterRole === "SUPER_ADMIN") {
      setActiveRole("ADMIN");
    } else if (requesterRole === "ADMIN" && !["GUARD", "RESIDENT"].includes(activeRole)) {
      setActiveRole("GUARD");
    }
  }, [requesterRole, activeRole]);

  async function loadUsers(role = activeRole) {
    if (!canAccess || !role) {
      return;
    }

    const version = ++requestVersion.current;
    setIsLoading(true);
    setError("");

    try {
      const query = new URLSearchParams({
        role,
        limit: String(pageSize),
        page: String(page),
        sort_by: sortKey,
        sort_direction: sortDirection
      });

      if (status) {
        query.set("status", status);
      }

      if (debouncedSearch) {
        query.set("search", debouncedSearch);
      }

      const data = await apiRequest(`/users?${query.toString()}`);
      if (version !== requestVersion.current) return;
      const lastPage = Math.max(1, Number(data.pagination?.totalPages) || 1);
      if (page > lastPage) { setPage(lastPage); return; }
      setUsers(data.users || []);
      setPagination(data.pagination || null);
      setCounts((current) => ({
        ...current,
        [role]: data.pagination?.total ?? data.users?.length ?? 0
      }));
    } catch (requestError) {
      if (version === requestVersion.current) setError(requestError.message);
    } finally {
      if (version === requestVersion.current) setIsLoading(false);
    }
  }

  async function loadCounts() {
    if (!canAccess) {
      return;
    }

    const results = await Promise.allSettled(
      visibleRoles.map((role) => apiRequest(`/users?role=${role}&limit=1`))
    );

    const nextCounts = {};
    results.forEach((result, index) => {
      const role = visibleRoles[index];
      nextCounts[role] = result.status === "fulfilled"
        ? result.value.pagination?.total ?? result.value.users?.length ?? 0
        : 0;
    });
    setCounts((current) => ({ ...current, ...nextCounts }));
  }

  useEffect(() => {
    if (!canAccess) {
      return;
    }

    loadUsers(activeRole);
  }, [canAccess, activeRole, status, debouncedSearch, page, pageSize, sortKey, sortDirection]);

  useEffect(() => { loadCounts(); }, [canAccess, activeRole]);
  useEffect(() => () => { requestVersion.current += 1; }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setDebouncedSearch(search.trim());
    }, 300);

    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!openMenuId) {
      return undefined;
    }

    function closeMenuOnOutsideClick(event) {
      if (!event.target.closest(".row-actions")) {
        setOpenMenuId(null);
      }
    }

    function closeMenuOnEscape(event) {
      if (event.key === "Escape") {
        setOpenMenuId(null);
      }
    }

    document.addEventListener("mousedown", closeMenuOnOutsideClick);
    document.addEventListener("keydown", closeMenuOnEscape);

    return () => {
      document.removeEventListener("mousedown", closeMenuOnOutsideClick);
      document.removeEventListener("keydown", closeMenuOnEscape);
    };
  }, [openMenuId]);

  useEffect(() => {
    if (!notice && !error) {
      return undefined;
    }

    const timer = window.setTimeout(() => {
      setNotice("");
      setError("");
    }, 3000);

    return () => window.clearTimeout(timer);
  }, [notice, error]);

  function openCreateModal() {
    setCreateRole(requesterRole === "SUPER_ADMIN" ? "ADMIN" : "GUARD");
  }

  async function refreshAfterAction(message) {
    setNotice(message);
    setError("");
    setOpenMenuId(null);
    await loadUsers(activeRole);
    await loadCounts();
  }

  async function handleResendActivation(selectedUser) {
    const id = selectedUser.user_id;
    if (activationRequests.current.has(id) || activationResends[id]?.phase === 'sent') return;
    activationRequests.current.add(id);
    setNotice('');
    setError('');
    setActivationResends(current => ({ ...current, [id]: { phase: 'sending' } }));
    try {
      const data = await apiRequest(`/users/${id}/resend-activation`, { method: 'POST' });
      if (data.activationEmail?.sent !== true || data.activationEmail.failed || data.activationEmail.skipped) {
        throw new Error('The activation email could not be sent. Please try again.');
      }
      if (!mounted.current) return;
      setActivationResends(current => ({ ...current, [id]: { phase: 'sent' } }));
      activationTimers.current.set(id, window.setTimeout(() => {
        activationTimers.current.delete(id);
        setActivationResends(current => ({ ...current, [id]: { phase: 'idle' } }));
      }, 3000));
    } catch (requestError) {
      if (mounted.current) setActivationResends(current => ({ ...current, [id]: { phase: 'error', error: requestError.message || 'The activation email could not be sent. Please try again.' } }));
    } finally {
      activationRequests.current.delete(id);
    }
  }

  async function handleExport() {
    if (isExporting) return;
    const role = activeRole;
    setError("");
    setNotice("");
    setIsExporting(true);
    try {
      const query = new URLSearchParams({role, limit: "100", sort_by: sortKey, sort_direction: sortDirection});
      if (status) query.set("status", status);
      if (search.trim()) query.set("search", search.trim());
      const rows = [];
      let nextPage = 1, totalPages = 1;
      do {
        query.set("page", String(nextPage));
        const data = await apiRequest(`/users?${query.toString()}`);
        rows.push(...(data.users || []));
        totalPages = Number(data.pagination?.totalPages) || 1;
        nextPage += 1;
      } while (nextPage <= totalPages);
      if (!rows.length) {
        setError("No records available to export.");
        return;
      }
      await exportAccountsCsv(role, rows, [ROLE_LABELS[role], STATUS_OPTIONS.find(option => option.value === status && status)?.label,
        search.trim() && `Search ${search.trim()}`]);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsExporting(false);
    }
  }

  if (!canAccess) {
    return (
      <ProtectedLayout>
        <main className="accounts-page animate-rise">
          <div className="access-denied-card">
            <h1>Access denied</h1>
            <p>Account management is available only to Super Admin and Admin users.</p>
            <button className="primary-button compact-action" type="button" onClick={() => navigate("/profile")}>
              Back to profile
            </button>
          </div>
        </main>
      </ProtectedLayout>
    );
  }

  return (
    <ProtectedLayout pageActions={<div className="admin-issue-actions">
      <button className="dispute-primary-button admin-issue-report-button" type="button" onClick={openCreateModal}>
        <Plus size={16} aria-hidden="true" /> Add new account
      </button>
    </div>}>
      <main className="accounts-page accounts-compact-page compact-data-page animate-rise">
        {requesterRole === "SUPER_ADMIN" && (
          <div className="accounts-tabs single-tab">
            <button className="active" type="button">
              <Shield size={16} /> Admins <span>{counts.ADMIN}</span>
            </button>
          </div>
        )}

        {requesterRole === "ADMIN" && (
          <div className="accounts-tabs">
            <button className={activeRole === "GUARD" ? "active" : ""} type="button" onClick={() => { setActiveRole("GUARD"); setSorting(null); setPage(1); setOpenMenuId(null); }}>
              <Shield size={16} /> Guards <span>{counts.GUARD}</span>
            </button>
            <button className={activeRole === "RESIDENT" ? "active" : ""} type="button" onClick={() => { setActiveRole("RESIDENT"); setSorting(null); setPage(1); setOpenMenuId(null); }}>
              <Users size={16} /> Residents <span>{counts.RESIDENT}</span>
            </button>
          </div>
        )}

        <section className="accounts-toolbar" aria-label="Filter accounts">
          <div className="accounts-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search accounts"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={activeRole === 'RESIDENT' ? 'Search by unit, email or phone...' : 'Search by name, email or phone...'}
            />
            <MobileFilterToggle {...mobileFilters.toggle} />
          </div>

          <MobileFilterPanel {...mobileFilters.panel} onReset={() => { setStatus(''); setPage(1); setOpenMenuId(null); }}><div className="accounts-filter-controls">
            <ParcelFilterDropdown id="account-status" className="account-status-dropdown" icon={Filter} label="Status:" ariaLabel="Account status"
              options={STATUS_OPTIONS} value={status} onChange={value => { setStatus(value); setPage(1); setOpenMenuId(null); }} />
          </div></MobileFilterPanel>

          <button className="secondary-button accounts-export-button" type="button" onClick={handleExport}
            disabled={isLoading || isExporting} aria-busy={isExporting} title={`Export ${ROLE_LABELS[activeRole].toLowerCase()} accounts`} aria-label={`Export ${ROLE_LABELS[activeRole].toLowerCase()} accounts`}>
            {isExporting ? <Spinner label="Exporting accounts" /> : <Download size={16} aria-hidden="true" />} <span className="export-label">Export</span>
          </button>

        </section>

        {(notice || error) && (
          <AccountsToast
            type={error ? "error" : "success"}
            message={error || notice}
            onClose={() => {
              setNotice("");
              setError("");
            }}
          />
        )}

        <AccountsTable
          role={activeRole}
          sortKey={sortKey}
          sortDirection={sortDirection}
          onSort={key => {
            setSorting({ role: activeRole, key, direction: key === sortKey ? (sortDirection === "asc" ? "desc" : "asc") : key === "created_at" ? "desc" : "asc" });
            setPage(1);
            setOpenMenuId(null);
          }}
          users={users}
          isLoading={isLoading}
          openMenuId={openMenuId}
          setOpenMenuId={setOpenMenuId}
          onEdit={person => { setOpenMenuId(null); setEditingUser(person); }}
          onStatus={action => { setOpenMenuId(null); setStatusAction(action); }}
          activationResends={activationResends}
          onResend={handleResendActivation}
        />

        <AccountsPagination pagination={pagination} shown={users.length} page={page} pageSize={pageSize} loading={isLoading}
          onPage={next => { setPage(next); setOpenMenuId(null); }} onPageSize={size => { setPageSize(size); setPage(1); setOpenMenuId(null); }} />
      </main>

      {createRole && (
        <AccountFormModal
          mode="create"
          role={createRole}
          allowedRoles={visibleRoles}
          onClose={() => setCreateRole(null)}
          onSaved={async (message, createAnother, savedRole) => {
            if (savedRole !== activeRole) {
              setNotice(message);
              setError("");
              setOpenMenuId(null);
              setSorting(null);
              setPage(1);
              setActiveRole(savedRole);
              await loadCounts();
            } else {
              await refreshAfterAction(message);
            }
            if (!createAnother) {
              setCreateRole(null);
            }
          }}
        />
      )}

      {editingUser && (
        <AccountFormModal
          mode="edit"
          role={editingUser.role}
          user={editingUser}
          onClose={() => setEditingUser(null)}
          onSaved={async (message) => {
            await refreshAfterAction(message);
            setEditingUser(null);
          }}
        />
      )}

      {statusAction && (
        <StatusConfirmModal
          action={statusAction.user.status === "DEACTIVATED" ? "reactivate" : "deactivate"}
          user={statusAction.user}
          onClose={() => setStatusAction(null)}
          onSaved={async (message) => {
            await refreshAfterAction(message);
            setStatusAction(null);
          }}
        />
      )}
    </ProtectedLayout>
  );
}

function AccountsToast({ type, message, onClose }) {
  return (
    <div className={`accounts-toast ${type}`} role="status" aria-live="polite">
      <span>{message}</span>
      <button type="button" onClick={onClose} aria-label="Close notification">
        <X size={14} />
      </button>
    </div>
  );
}

function AccountsTable({
  role,
  sortKey,
  sortDirection,
  onSort,
  users,
  isLoading,
  openMenuId,
  setOpenMenuId,
  onEdit,
  onStatus,
  activationResends,
  onResend
}) {
  const rowProps = { role, openMenuId, setOpenMenuId, onEdit, onStatus, onResend, activationResends };
  return <section className="accounts-data-wrap accounts-compact-table compact-table-frame compact-table-has-footer">
    <div className="accounts-data-scroll" tabIndex={0} role="region" aria-label="Accounts table">
      <table className="accounts-data-table system-compact-table"><AccountTableHeader role={role} sortKey={sortKey} sortDirection={sortDirection} onSort={onSort} /><tbody>
        {isLoading ? <tr><td colSpan={6} className="accounts-data-empty"><Spinner label="Loading accounts" /></td></tr>
          : users.length ? <AccountRows {...rowProps} users={users} />
            : <tr><td colSpan={6} className="accounts-data-empty">No {ROLE_LABELS[role]?.toLowerCase()} accounts found.</td></tr>}
      </tbody></table>
    </div>
  </section>;
}

function AccountRows({ role, users, openMenuId, setOpenMenuId, onEdit, onStatus, onResend, activationResends }) {
  return users.map((user) => {
    return (
    <tr key={user.user_id} className="account-record-row">
          <td data-label={role === 'RESIDENT' ? 'Unit' : 'Name'}>
            <div className="account-name-cell">
              <AccountAvatar account={user} />
              <div><strong title={accountName(user)}>{accountName(user)}</strong></div>
            </div>
          </td>
          <td className="mono-cell" data-label="Email" title={user.email}>{user.email}</td>
          <td data-label="Phone number">{user.phone_number}</td>
      <td data-label="Status"><StatusBadge status={user.status} /></td>
      <td data-label="Date created">
        <div className="date-cell">
          <strong>{formatDate(user.created_at)}</strong>
        </div>
      </td>
      <td data-label="Actions">
        <AccountRowActions user={user} openMenuId={openMenuId} setOpenMenuId={setOpenMenuId} onEdit={onEdit} onStatus={onStatus} onResend={onResend} resendState={activationResends[user.user_id]} />
      </td>
    </tr>
    );
  });
}

function AccountAvatar({ account }) {
  const { token, staffPhotoVersions } = useAuth();
  const version = Object.hasOwn(staffPhotoVersions || {}, account.user_id)
    ? staffPhotoVersions[account.user_id] : account.profile_photo_updated_at;
  const url = useProfilePhoto(version ? `/users/${encodeURIComponent(account.user_id)}/photo` : null, version, token);
  const [failed, setFailed] = useState('');
  return <span aria-hidden="true">{url && failed !== url
    ? <img src={url} alt="" onError={() => setFailed(url)} /> : userInitials(account)}</span>;
}

function AccountRowActions({ user, openMenuId, setOpenMenuId, onEdit, onStatus, onResend, resendState }) {
  const trigger = useRef(null);
  const menuProps = { user, onEdit, onResend, onStatus, resendState };
  return <div className="row-actions">
    <button className="icon-only-button" ref={trigger} type="button" onClick={() => setOpenMenuId(openMenuId === user.user_id ? null : user.user_id)} title="More actions" aria-expanded={openMenuId === user.user_id}>
      <MoreVertical size={17} />
    </button>
    {openMenuId === user.user_id && <FloatingAccountMenu anchor={trigger} onClose={() => setOpenMenuId(null)} {...menuProps} />}
  </div>;
}

function FloatingAccountMenu({ anchor, onClose, ...props }) {
  const menu = useRef(null);
  const [position, setPosition] = useState(null);
  useLayoutEffect(() => {
    function positionMenu() {
      const button = anchor.current?.getBoundingClientRect(), box = menu.current?.getBoundingClientRect();
      if (!button || !box) return;
      const next = { left: Math.max(8, Math.min(button.right - box.width, window.innerWidth - box.width - 8)), top: button.bottom + box.height + 8 <= window.innerHeight ? button.bottom + 6 : Math.max(8, button.top - box.height - 6) };
      setPosition(current => current?.left === next.left && current?.top === next.top ? current : next);
    }
    positionMenu();
    const observer = new ResizeObserver(positionMenu);
    if (menu.current) observer.observe(menu.current);
    return () => observer.disconnect();
  }, [anchor]);
  useEffect(() => {
    const close = event => { if (!menu.current?.contains(event.target)) onClose(); };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', onClose);
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', onClose); };
  }, [onClose]);
  return createPortal(<div ref={menu} className="accounts-row-menu row-actions workspace-theme-surface" style={{ ...position, visibility: position ? 'visible' : 'hidden' }}><ActionsMenu {...props} /></div>, document.body);
}

function AccountTableHeader({ role, sortKey, sortDirection, onSort }) {
  const columns = [role === 'RESIDENT' ? 'Unit' : 'Name', 'Email', 'Phone number', 'Status', 'Date created', 'Actions'];
  return <><colgroup>{columns.map((label, index) => <col key={label} className={`accounts-data-col-${index}`} />)}</colgroup><thead><tr>{columns.map((label, index) => {
    const key = index === 0 ? (role === 'RESIDENT' ? 'unit' : 'name') : index === 4 ? 'created_at' : null;
    const active = key === sortKey;
    const SortIcon = active ? (sortDirection === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
    const nextDirection = active ? (sortDirection === 'asc' ? 'descending' : 'ascending') : key === 'created_at' ? 'descending' : 'ascending';
    return <th scope="col" key={label} className={key ? 'accounts-sortable-column' : undefined} aria-sort={active ? (sortDirection === 'asc' ? 'ascending' : 'descending') : undefined}>
      {key ? <button type="button" className="accounts-sort-header" onClick={() => onSort(key)} title={`Sort ${label.toLowerCase()} ${nextDirection}`}>
        {label}<span className="accounts-sort-indicator" aria-hidden="true"><SortIcon size={13} /></span>
      </button> : label}
    </th>;
  })}</tr></thead></>;
}

function AccountsPagination(props) {
  return <CompactTablePagination {...props} label="Account pages" className="accounts-compact-pagination compact-table-detached-footer" />;
}

function StatusBadge({ status }) {
  const meta = statusMeta(status);
  return <span className={`account-status-badge ${meta.className}`}>{meta.label}</span>;
}

function ActionsMenu({ user, onEdit, onResend, onStatus, resendState }) {
  const sending = resendState?.phase === 'sending', sent = resendState?.phase === 'sent';
  return (
    <div className="account-actions-menu">
      <button type="button" onClick={() => onEdit(user)}>
        <Pencil size={17} /> Edit account
      </button>
      {user.status === "PENDING_ACTIVATION" && (
        <div className="account-activation-action" aria-live="polite">
          <button type="button" className={sent ? 'activation-sent-menu-item' : 'blue-menu-item'}
            disabled={sending || sent} aria-busy={sending} onClick={() => onResend(user)}>
            {sending ? <Spinner label="Sending..." /> : sent ? <><Check size={17} aria-hidden="true" />Activation email sent</> : <><Mail size={17} aria-hidden="true" />Resend activation email</>}
          </button>
          {resendState?.error && <p className="account-activation-error" role="alert">{resendState.error}</p>}
        </div>
      )}
      <button type="button" className={user.status === "DEACTIVATED" ? "blue-menu-item" : "red-menu-item"} onClick={() => onStatus({ user })}>
        {user.status === "DEACTIVATED" ? <Check size={17} /> : <XCircle size={17} />}
        {user.status === "DEACTIVATED" ? "Reactivate account" : "Deactivate account"}
      </button>
    </div>
  );
}

function AccountFormModal({ mode, role: initialRole, allowedRoles = [initialRole], user, onClose, onSaved }) {
  const phoneId = useId();
  const roleTabsId = useId();
  const [form, setForm] = useState(() => {
    if (!user) {
      return emptyCreateForm(initialRole);
    }

    const phone = splitProfilePhone(user.phone_number);
    return {
      role: initialRole,
      fullName: accountName(user),
      email: user.email || "",
      phone_country: phone.country,
      phone_national: phone.national,
      full_unit_code: user.unit?.full_unit_code || "",
      createAnother: false
    };
  });
  const [error, setError] = useState("");
  const [phoneError, setPhoneError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const initialForm = useRef(form);
  const dirty = ['fullName', 'email', 'phone_country', 'phone_national', 'full_unit_code']
    .some(key => form[key] !== (mode === 'create' ? emptyCreateForm(form.role) : initialForm.current)[key]);

  const role = form.role;
  const isCreate = mode === "create";
  const canChooseRole = isCreate && allowedRoles.length > 1;
  const roleOptions = ['GUARD', 'RESIDENT'].filter(option => allowedRoles.includes(option));
  const title = canChooseRole ? 'Add New Account' : isCreate ? `Add New ${ROLE_LABELS[role]} Account` : `Edit ${ROLE_LABELS[role]} Account`;
  const subtitle = isCreate
    ? canChooseRole ? null
      : `Create a new ${ROLE_LABELS[role]} account. They'll receive an activation email.`
    : null;

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function selectRole(nextRole) {
    updateField('role', nextRole);
    setError('');
  }

  function buildPayload() {
    const phone = profilePhoneNumber(form.phone_country, form.phone_national);
    if (role === "RESIDENT") {
      return {
        role,
        full_unit_code: form.full_unit_code.trim(),
        email: form.email.trim(),
        phone_number: phone
      };
    }

    const nameParts = splitFullName(form.fullName);

    if (!nameParts?.first_name || !nameParts?.last_name) {
      return { error: "Please enter the full name." };
    }

    return {
      role,
      first_name: nameParts.first_name,
      last_name: nameParts.last_name,
      email: form.email.trim(),
      phone_number: phone
    };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setPhoneError('');

    const payload = buildPayload();

    if (payload.error) {
      setError(payload.error);
      return;
    }

    if (!payload.phone_number) {
      setPhoneError(payload.phone_number === '' ? 'Phone number is required.' : 'Enter a valid phone number for the selected country.');
      document.getElementById(phoneId)?.focus();
      return;
    }

    if (!payload.email) {
      setError("Email is required.");
      return;
    }

    if (role === "RESIDENT" && !payload.full_unit_code) {
      setError("Unit is required.");
      return;
    }

    try {
      setIsSaving(true);
      const path = isCreate ? "/users" : `/users/${user.user_id}`;
      const method = isCreate ? "POST" : "PUT";
      const data = await apiRequest(path, { method, body: payload });
      const emailFailed = data.activationEmail?.failed;
      const message = isCreate
        ? emailFailed
          ? "Account created, but activation email could not be sent. Please check SMTP settings."
          : "Account created and activation email sent."
        : "Account updated successfully.";

      await onSaved(message, form.createAnother, role);

      if (isCreate && form.createAnother) {
        setForm(emptyCreateForm(role));
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <ModalShell title={title} subtitle={subtitle} onClose={onClose} dirty={dirty} busy={isSaving} className="account-form-modal" headerContent={
        canChooseRole && <div className="account-role-picker" role="tablist" aria-label="Account type" onKeyDown={event => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) || isSaving) return;
          event.preventDefault();
          const index = roleOptions.indexOf(role);
          const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? roleOptions.length - 1
            : (index + (event.key === 'ArrowRight' ? 1 : -1) + roleOptions.length) % roleOptions.length;
          const nextRole = roleOptions[nextIndex];
          selectRole(nextRole);
          document.getElementById(`${roleTabsId}-${nextRole}`)?.focus();
        }}>
          {roleOptions.map(option => <button key={option} id={`${roleTabsId}-${option}`} type="button" role="tab"
            aria-selected={role === option} aria-controls={`${roleTabsId}-fields`} tabIndex={role === option ? 0 : -1}
            disabled={isSaving} onClick={() => selectRole(option)}>
            {option === "GUARD" ? <Shield size={16} aria-hidden="true" /> : <Home size={16} aria-hidden="true" />}{ROLE_LABELS[option]} Account
          </button>)}
        </div>
    }>
      <form onSubmit={handleSubmit} role={canChooseRole ? 'tabpanel' : undefined}
        id={canChooseRole ? `${roleTabsId}-fields` : undefined} aria-labelledby={canChooseRole ? `${roleTabsId}-${role}` : undefined}>
        <div className="account-modal-grid">
          {role === "RESIDENT" ? (
            <ModalField
              label="Unit"
              required
              value={form.full_unit_code}
              placeholder="e.g. GC1-01-08"
              onChange={(value) => updateField("full_unit_code", value)}
            />
          ) : (
            <ModalField
              label="Full Name"
              required
              value={form.fullName}
              placeholder="e.g. Ahmad Bin Ismail"
              onChange={(value) => updateField("fullName", value)}
            />
          )}

          <div className="account-phone-field">
            <label htmlFor={phoneId}>Phone Number <em>*</em></label>
            <ProfilePhoneField inputId={phoneId} showLabel={false} country={form.phone_country} number={form.phone_national}
              readOnly={isSaving} error={phoneError} onChange={(country, national) => {
                setForm(current => ({ ...current, phone_country: country, phone_national: national }));
                setPhoneError('');
              }} />
          </div>
          <ModalField
            label="Email Address"
            required
            wide
            type="email"
            value={form.email}
            placeholder="hello_world@gmail.com"
            onChange={(value) => updateField("email", value)}
          />
        </div>

        {!isCreate && <p className="account-created-by">
          <Clock size={16} aria-hidden="true" />
          <span>This account was created by {user.created_by_user ? creatorName(user.created_by_user) : user.created_by ? 'Unknown user' : 'System'}
            {user.created_at && <> on {formatDate(user.created_at)}</>}.
          </span>
        </p>}

        {isCreate && (
          <div className="activation-info-box account-activation-notice">
            <span className="account-activation-symbol" aria-hidden="true"><Mail size={19} /></span>
            <div>
              <strong>Activation email will be sent automatically</strong>
              <p>The recipient will receive a single-use link to set their password, valid for 30 days.</p>
            </div>
          </div>
        )}

        {error && <p className="form-error compact">{error}</p>}

        <div className="account-modal-footer">
          {isCreate && (
            <label className="create-another">
              <input
                type="checkbox"
                checked={form.createAnother}
                onChange={(event) => updateField("createAnother", event.target.checked)}
              />
              Create another after saving
            </label>
          )}
          <div className="modal-footer-actions">
            <button className="secondary-button" type="button" onClick={onClose} disabled={isSaving}>Cancel</button>
            <button data-unsaved-save className="dark-action-button" type="submit" disabled={isSaving}>
              {isSaving ? <Spinner label="Saving" /> : <><Check size={16} /> {isCreate ? "Save & Send Activation" : "Save changes"}</>}
            </button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

function ModalField({ label, value, onChange, placeholder, type = "text", required, wide }) {
  return (
    <label className={`account-modal-field ${wide ? "wide" : ""}`}>
      <span>{label}{required && <em>*</em>}</span>
      <input type={type} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function StatusConfirmModal({ action, user, onClose, onSaved }) {
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const isReactivate = action === "reactivate";

  async function handleConfirm() {
    setError("");

    try {
      setIsSaving(true);
      await apiRequest(`/users/${user.user_id}/status`, {
        method: "PATCH",
        body: { status: isReactivate ? "ACTIVE" : "DEACTIVATED" }
      });
      await onSaved(isReactivate ? "Account reactivated successfully." : "Account deactivated successfully.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <ModalShell
      title={isReactivate ? "Reactivate account?" : "Deactivate account?"}
      subtitle={
        isReactivate
          ? "Access will be restored if the account has already been activated."
          : "This user will no longer be able to access the system."
      }
      onClose={onClose}
      compact
    >
      <div className="confirm-account-box">
        <strong>{accountName(user)}</strong>
        <span>{user.email}</span>
      </div>
      {error && <p className="form-error compact">{error}</p>}
      <div className="modal-footer-actions end">
        <button className="secondary-button" type="button" onClick={onClose}>Cancel</button>
        <button className={isReactivate ? "dark-action-button" : "danger-confirm-button"} type="button" onClick={handleConfirm} disabled={isSaving}>
          {isSaving ? <Spinner label="Saving" /> : isReactivate ? "Reactivate account" : "Deactivate account"}
        </button>
      </div>
    </ModalShell>
  );
}

function ModalShell({ title, subtitle, onClose, children, compact, headerContent, className = '', dirty = false, busy = false }) {
  const dialog = useRef(null);

  useEffect(() => {
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.current?.querySelector('button')?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  return (
    <ModalBackdrop className="modal-backdrop accounts-modal-backdrop" onClose={onClose} disabled={busy}>
      <section ref={dialog} data-unsaved-changes={dirty} data-unsaved-busy={busy} className={`account-modal animate-modal ${compact ? "compact-modal" : ""} ${className}`} role="dialog" aria-modal="true" aria-label={title} onKeyDown={event => {
        if (event.key !== 'Tab') return;
        const items = [...dialog.current.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]')]
          .filter(item => item.tabIndex >= 0 && item.getClientRects().length && !item.closest('[hidden]'));
        const first = items[0], last = items.at(-1);
        if (!first) event.preventDefault();
        else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }}>
        <div className={`account-modal-header${headerContent ? ' has-controls' : ''}`}>
          <div className="account-modal-heading">
            <div>
              <h2>{title}</h2>
              {subtitle && <p>{subtitle}</p>}
            </div>
            <button className="icon-only-button" type="button" onClick={() => { if (!blockUnsavedDismissal(dialog.current)) onClose(); }} disabled={busy} title="Close">
              <X size={18} />
            </button>
          </div>
          {headerContent}
        </div>
        {children}
      </section>
    </ModalBackdrop>
  );
}
