import { RequestError } from '../components/common/RequestError.jsx';
import { ToastCard } from '../components/common/ToastCard.jsx';
import { AccountChangedDialog } from '../components/layout/AccountChangedDialog.jsx';
import { AuthFieldError } from '../components/common/AuthFieldError.jsx';
import accountsEmptyArt from '../assets/accounts-empty.png';
import { residentAvatarInitial } from '../../../backend/shared/residentAvatar.mjs';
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
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ModalBackdrop } from '../components/common/ModalBackdrop.jsx';
import { blockUnsavedDismissal } from '../utils/unsavedChanges.js';
import { CompactTablePagination } from '../components/common/CompactTablePagination.jsx';
import { ParcelFilterDropdown } from '../components/common/ParcelFilterDropdown.jsx';
import { MobileFilterPanel, MobileFilterToggle, MobileSortOptions, useMobileFilterLayout, useMobileFilters } from '../components/common/MobileFilters.jsx';

import { ProtectedLayout } from "../components/layout/ProtectedLayout.jsx";
import { useSearchQuery } from '../hooks/useSearchQuery.js';
import { useListSessionState } from '../hooks/useListSessionState.js';
import { useProfilePhoto } from '../hooks/useProfilePhoto.js';
import { LoadingSkeleton } from '../components/common/Spinner.jsx';
import { ProfilePhoneField } from '../components/common/ProfilePhoneField.jsx';
import { profilePhoneNumber, splitProfilePhone } from '../utils/profilePhone.js';
import { isValidAccountEmail } from '../utils/authValidation.js';
import { useAuth } from "../context/AuthContext.jsx";
import { apiRequest } from "../services/api.js";
import { navigate } from "../utils/navigation.js";
import { csvExportFilename } from '../utils/exportFilenames.js';
import { downloadAuditedFile } from '../utils/auditedDownload.js';
import { buildAccountCsv, ROLE_LABELS, STATUS_OPTIONS } from '../utils/accountCsv.js';
import { issueNotificationPath } from '../utils/disputes.js';

function emptyCreateForm(role) {
  return {
    role,
    fullName: "",
    email: "",
    phone_country: 'MY',
    phone_national: '',
    full_unit_code: "",
    privateSetup: false,
    createAnother: false
  };
}

function splitFullName(fullName) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);

  if (!parts.length) {
    return null;
  }

  return {
    first_name: parts[0],
    last_name: parts.slice(1).join(" ") || null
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

function exportAccountsCsv(role, rows, filterLabels) {
  const blob = new Blob([buildAccountCsv(role, rows)], { type: "text/csv;charset=utf-8" });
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

const TABLET_QUERY = '(max-width: 1023px)';
function subscribeToTablet(callback) {
  const query = window.matchMedia(TABLET_QUERY);
  query.addEventListener('change', callback);
  return () => query.removeEventListener('change', callback);
}

export function AccountsPage() {
  const { user } = useAuth();
  const requesterRole = user?.role;
  const smallScreen = useMobileFilterLayout();
  const canAccess = requesterRole === "SUPER_ADMIN" || requesterRole === "ADMIN";
  const showAccountCards = canAccess && smallScreen;
  // Tablets use the same account cards as phones.
  const tabletScreen = useSyncExternalStore(subscribeToTablet, () => window.matchMedia(TABLET_QUERY).matches, () => false);
  const showCardList = canAccess && (smallScreen || tabletScreen);
  const tabletCards = showCardList && !smallScreen;
  const owner = `${user.user_id}:${requesterRole}`;
  const [activeRole, setActiveRole] = useListSessionState(owner, 'accounts:role', requesterRole === "SUPER_ADMIN" ? "ADMIN" : "GUARD");
  const [users, setUsers] = useState([]);
  const [counts, setCounts] = useState({ ADMIN: 0, GUARD: 0, RESIDENT: 0 });
  const [pagination, setPagination] = useState(null);
  const [search, setSearch] = useSearchQuery({ owner, field: 'accounts:search' });
  const [debouncedSearch, setDebouncedSearch] = useState(search.trim());
  const [page, setPage] = useListSessionState(owner, 'accounts:page', 1);
  const [pageSize, setPageSize] = useListSessionState(owner, 'accounts:pageSize', 10);
  const requestVersion = useRef(0);
  const countVersion = useRef(0);
  const [status, setStatus] = useListSessionState(owner, 'accounts:status', '');
  const [sorting, setSorting] = useListSessionState(owner, 'accounts:sort', null);
  const mobileFilters = useMobileFilters(status || (showCardList && sorting?.role === activeRole));
  const sortKey = sorting?.role === activeRole ? sorting.key : activeRole === "RESIDENT" ? "unit" : "name";
  const sortDirection = sorting?.role === activeRole ? sorting.direction : "asc";
  const [isLoading, setIsLoading] = useState(false);
  const [accountLoadError, setAccountLoadError] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [createRole, setCreateRole] = useState(null);
  const [privateSetupAvailable, setPrivateSetupAvailable] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [editFormVersion, setEditFormVersion] = useState(0);
  const [statusAction, setStatusAction] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [activationRequests, setActivationRequests] = useState(() => new Set());
  const activationInFlight = useRef(new Set());
  const mounted = useRef(true);

  function applySort(key, direction) {
    setSorting({ role: activeRole, key, direction });
    setPage(1);
    setOpenMenuId(null);
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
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
    setAccountLoadError('');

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
      setPrivateSetupAvailable(data.privateSetupAvailable === true);
      const lastPage = Math.max(1, Number(data.pagination?.totalPages) || 1);
      if (page > lastPage) { setPage(lastPage); return; }
      setUsers(data.users || []);
      setPagination(data.pagination || null);
    } catch (requestError) {
      if (version === requestVersion.current) {
        setAccountLoadError(requestError.message || 'Unable to load accounts.');
      }
    } finally {
      if (version === requestVersion.current) setIsLoading(false);
    }
  }

  async function loadCounts() {
    if (!canAccess) {
      return;
    }

    const version = ++countVersion.current;
    const results = await Promise.allSettled(
      visibleRoles.map((role) => apiRequest(`/users?role=${role}&limit=1`))
    );

    if (version !== countVersion.current) return;
    const nextCounts = {};
    results.forEach((result, index) => {
      const role = visibleRoles[index];
      if (result.status === "fulfilled") nextCounts[role] = result.value.pagination?.total ?? result.value.users?.length ?? 0;
    });
    setCounts((current) => ({ ...current, ...nextCounts }));
  }

  useEffect(() => {
    if (!canAccess) {
      return;
    }

    loadUsers(activeRole);
  }, [canAccess, activeRole, status, debouncedSearch, page, pageSize, sortKey, sortDirection]);

  useEffect(() => { loadCounts(); }, [canAccess, requesterRole]);
  useEffect(() => () => { requestVersion.current += 1; countVersion.current += 1; }, []);

  useEffect(() => {
    if (search.trim() === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setPage(1);
      setDebouncedSearch(search.trim());
    }, 300);

    return () => window.clearTimeout(timer);
  }, [search, debouncedSearch, setPage]);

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
    if (!notice) {
      return undefined;
    }

    const timer = window.setTimeout(() => {
      setNotice("");
    }, 3000);

    return () => window.clearTimeout(timer);
  }, [notice]);

  function openCreateModal() {
    setCreateRole(visibleRoles.includes(activeRole) ? activeRole : visibleRoles[0]);
  }

  async function refreshAfterAction(message, deliveryFailed = false) {
    if (deliveryFailed) { setNotice(''); setError(message); }
    else setNotice(message);
    setOpenMenuId(null);
    await loadUsers(activeRole);
    await loadCounts();
  }

  async function handleResendActivation(selectedUser) {
    const id = selectedUser.user_id;
    if (activationInFlight.current.has(id)) return;
    activationInFlight.current.add(id);
    setActivationRequests(new Set(activationInFlight.current));
    setNotice('');
    setOpenMenuId(null);
    try {
      const data = await apiRequest(`/users/${id}/resend-activation`, { method: 'POST' });
      if (mounted.current && data.user?.user_id === id) setUsers(current => current.map(account => account.user_id === id
        ? { ...account, activation_expires_at: data.user.activation_expires_at } : account));
      if (data.activationEmail?.sent !== true || data.activationEmail.failed || data.activationEmail.skipped) {
        throw new Error('The activation email could not be sent. Please try again.');
      }
      if (!mounted.current) return;
      setNotice(`Activation email sent to ${selectedUser.email}.`);
    } catch (requestError) {
      if (mounted.current) setError(requestError.message || 'The activation email could not be sent. Please try again.');
    } finally {
      activationInFlight.current.delete(id);
      if (mounted.current) setActivationRequests(new Set(activationInFlight.current));
    }
  }

  // Resends the verification link for a pending email change, or cancels the change.
  async function handleEmailChange(selectedUser, action) {
    const cancel = action === 'cancel';
    setNotice('');
    setOpenMenuId(null);
    try {
      const data = await apiRequest(`/users/${selectedUser.user_id}/email-change${cancel ? '' : '/resend'}`, { method: cancel ? 'DELETE' : 'POST' });
      if (!mounted.current) return;
      if (data.user?.user_id === selectedUser.user_id) {
        setUsers(current => current.map(account => account.user_id === selectedUser.user_id
          ? { ...account, pending_email_change: data.user.pending_email_change }
          : account));
      }
      if (!cancel && data.emailChange?.verification?.sent !== true) {
        throw new Error('The verification email could not be sent. Please try again.');
      }
      setNotice(cancel
        ? 'Email change cancelled. The current email stays as the sign-in email.'
        : `Verification email sent to ${data.emailChange.email}.`);
    } catch (requestError) {
      if (mounted.current) setError(requestError.message || 'The email change could not be updated. Please try again.');
    }
  }

  const exportDisabled = isLoading || isExporting || Boolean(accountLoadError)
    || !(pagination?.total ?? users.length) || search.trim() !== debouncedSearch;

  async function handleExport() {
    if (exportDisabled) return;
    const role = activeRole;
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
        <div className="accounts-page animate-rise">
          <div className="access-denied-card">
            <h1>Access denied</h1>
            <p>Account management is available only to Super Admin and Admin users.</p>
            <button className="primary-button compact-action" type="button" onClick={() => navigate("/profile")}>
              Back to Profile
            </button>
          </div>
        </div>
      </ProtectedLayout>
    );
  }

  return (
    <ProtectedLayout pageActions={<div className={`admin-issue-actions${showAccountCards ? ' accounts-mobile-heading-action' : ''}`}>
      <button className="dispute-primary-button admin-issue-report-button" type="button" onClick={openCreateModal}>
        <Plus size={16} aria-hidden="true" /> Add New Account
      </button>
    </div>}>
      <div className={`accounts-page accounts-compact-page compact-data-page animate-rise${showAccountCards ? ' accounts-card-page' : ''}`}>
        {requesterRole === "SUPER_ADMIN" && (
          <div className="accounts-tabs single-tab">
            <button className="active" type="button">
              <Shield size={16} /> Admins <span>{counts.ADMIN}</span>
            </button>
          </div>
        )}

        {requesterRole === "ADMIN" && (
          <div className="accounts-tabs">
            <button className={activeRole === "GUARD" ? "active" : ""} aria-pressed={activeRole === "GUARD"} type="button" onClick={() => { setActiveRole("GUARD"); setSorting(null); setPage(1); setOpenMenuId(null); }}>
              <Shield size={16} aria-hidden="true" /> Guards <span>{counts.GUARD}</span>
            </button>
            <button className={activeRole === "RESIDENT" ? "active" : ""} aria-pressed={activeRole === "RESIDENT"} type="button" onClick={() => { setActiveRole("RESIDENT"); setSorting(null); setPage(1); setOpenMenuId(null); }}>
              <Users size={16} aria-hidden="true" /> Residents <span>{counts.RESIDENT}</span>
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
              onChange={(event) => { setSearch(event.target.value); setPage(1); }}
              placeholder={activeRole === 'RESIDENT' ? 'Search by unit, email or phone' : 'Search by name, email or phone'}
            />
            {!showAccountCards && <MobileFilterToggle {...mobileFilters.toggle} forced={tabletCards} />}
          </div>
          {showAccountCards && <MobileFilterToggle {...mobileFilters.toggle} />}

          <MobileFilterPanel {...mobileFilters.panel} force={tabletCards} onReset={() => { setStatus(''); if (showCardList) setSorting(null); setPage(1); setOpenMenuId(null); }}><div className="accounts-filter-controls">
            <ParcelFilterDropdown id="account-status" className="account-status-dropdown" icon={Filter} label="Status:" ariaLabel="Account status"
              options={STATUS_OPTIONS} value={status} onChange={value => { setStatus(value); setPage(1); setOpenMenuId(null); }} />
            {showCardList && <MobileSortOptions id="account-sort" value={`${sortKey}:${sortDirection}`}
              onChange={value => applySort(...value.split(':'))}
              options={[
                { label: activeRole === 'RESIDENT' ? 'Unit A to Z' : 'Name A to Z', value: activeRole === 'RESIDENT' ? 'unit:asc' : 'name:asc' },
                { label: activeRole === 'RESIDENT' ? 'Unit Z to A' : 'Name Z to A', value: activeRole === 'RESIDENT' ? 'unit:desc' : 'name:desc' },
                { label: 'Newest First', value: 'created_at:desc' },
                { label: 'Oldest First', value: 'created_at:asc' },
              ]} />}
          </div></MobileFilterPanel>

          <button className="secondary-button accounts-export-button" type="button" onClick={handleExport}
            disabled={exportDisabled} aria-busy={isExporting} title={`Export ${ROLE_LABELS[activeRole].toLowerCase()} accounts`} aria-label={`Export ${ROLE_LABELS[activeRole].toLowerCase()} accounts`}>
            {<Download size={16} aria-hidden="true" />} <span className="export-label">Export</span>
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

        {accountLoadError ? <RequestError message={accountLoadError} onRetry={() => loadUsers()} /> : <>
        <AccountsTable
          filtered={Boolean(debouncedSearch || status)}
          showCards={showCardList}
          role={activeRole}
          sortKey={sortKey}
          sortDirection={sortDirection}
          onSort={key => applySort(key, key === sortKey ? (sortDirection === "asc" ? "desc" : "asc") : key === "created_at" ? "desc" : "asc")}
          users={users}
          isLoading={isLoading}
          openMenuId={openMenuId}
          setOpenMenuId={setOpenMenuId}
          onEdit={person => { setOpenMenuId(null); setEditingUser(person); }}
          onStatus={action => { setOpenMenuId(null); setStatusAction(action); }}
          activationRequests={activationRequests}
          onResend={handleResendActivation}
          onEmailChange={handleEmailChange}
        />

        <AccountsPagination pagination={pagination} shown={users.length} page={page} pageSize={pageSize} loading={isLoading}
          onPage={next => { setPage(next); setOpenMenuId(null); }} onPageSize={size => { setPageSize(size); setPage(1); setOpenMenuId(null); }} />
        </>}
      </div>

      {createRole && (
        <AccountFormModal
          mode="create"
          role={createRole}
          allowedRoles={visibleRoles}
          privateSetupAvailable={privateSetupAvailable}
          onClose={() => setCreateRole(null)}
          onSaved={async (message, createAnother, savedRole, deliveryFailed) => {
            if (savedRole !== activeRole) {
              if (deliveryFailed) { setNotice(''); setError(message); }
              else setNotice(message);
              setOpenMenuId(null);
              setSorting(null);
              setPage(1);
              setActiveRole(savedRole);
              await loadCounts();
            } else {
              await refreshAfterAction(message, deliveryFailed);
            }
            if (!createAnother) {
              setCreateRole(null);
            }
          }}
        />
      )}

      {editingUser && (
        <AccountFormModal
          key={editFormVersion}
          mode="edit"
          role={editingUser.role}
          user={editingUser}
          onClose={() => setEditingUser(null)}
          onRefresh={async () => {
            const { user: latest } = await apiRequest(`/users/${editingUser.user_id}`);
            setEditingUser(latest.status === 'DEACTIVATED' ? null : latest);
            setEditFormVersion(version => version + 1);
            await loadUsers();
          }}
          onSaved={async (message, _createAnother, _role, deliveryFailed) => {
            await refreshAfterAction(message, deliveryFailed);
            setEditingUser(null);
          }}
        />
      )}

      {statusAction && (
        <StatusConfirmModal
          action={statusAction.user.status === "DEACTIVATED" ? "reactivate" : "deactivate"}
          user={statusAction.user}
          onClose={() => setStatusAction(null)}
          onSaved={async (message, deliveryFailed) => {
            await refreshAfterAction(message, deliveryFailed);
            setStatusAction(null);
          }}
        />
      )}
    </ProtectedLayout>
  );
}

function AccountsToast({ type, message, onClose }) {
  return <ToastCard className="accounts-toast" tone={type} message={message} onClose={onClose} />;
}

function AccountsTable({
  filtered,
  showCards,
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
  activationRequests,
  onResend,
  onEmailChange
}) {
  const rowProps = { role, openMenuId, setOpenMenuId, onEdit, onStatus, onResend, onEmailChange, activationRequests };
  const emptyContent = <div className="accounts-empty-state illustrated-empty-state">
    <img src={accountsEmptyArt} alt="" />
    <strong className="illustrated-empty-title">{filtered ? 'No accounts found' : `No ${ROLE_LABELS[role].toLowerCase()} accounts yet`}</strong>
    <p className="illustrated-empty-description">{filtered ? 'Try a different search or change your filters.' : 'Accounts you add will appear here.'}</p>
  </div>;
  if (showCards) return <section className="accounts-card-list" aria-label="Accounts">
    {isLoading ? <LoadingSkeleton label="Loading accounts" variant="rows" />
      : users.length ? <ul>{users.map(user => <li className="account-mobile-card" key={user.user_id}>
        <div className="account-name-cell"><AccountAvatar account={user} /></div>
        <div className="account-mobile-card-copy">
          <h2>{accountName(user)}</h2>
          <dl>{[['Email', <>{user.email}<PendingEmail change={user.pending_email_change} /></>], ['Phone', user.phone_number], ['Created', formatDate(user.created_at)]].map(([label, value]) =>
            <div key={label}><dt>{label}:</dt><dd>{value || '-'}</dd></div>
          )}</dl>
        </div>
        <StatusBadge user={user} compact />
        <AccountRowActions {...rowProps} user={user} activationSending={activationRequests.has(user.user_id)} card />
      </li>)}</ul> : <div className="accounts-card-empty">{emptyContent}</div>}
  </section>;
  return <section className="accounts-data-wrap accounts-compact-table compact-table-frame compact-table-has-footer">
    <div className="accounts-data-scroll" tabIndex={0} role="region" aria-label="Accounts table">
      <table className="accounts-data-table system-compact-table"><AccountTableHeader role={role} sortKey={sortKey} sortDirection={sortDirection} onSort={onSort} /><tbody>
        {isLoading ? <tr><td colSpan={6} className="accounts-data-empty"><LoadingSkeleton label="Loading accounts" variant="rows" /></td></tr>
          : users.length ? <AccountRows {...rowProps} users={users} />
            : <tr><td colSpan={6} className="accounts-data-empty">{emptyContent}</td></tr>}
      </tbody></table>
    </div>
  </section>;
}

function AccountRows({ role, users, openMenuId, setOpenMenuId, onEdit, onStatus, onResend, onEmailChange, activationRequests }) {
  return users.map((user) => {
    return (
    <tr key={user.user_id} className="account-record-row">
          <td data-label={role === 'RESIDENT' ? 'Unit' : 'Name'}>
            <div className="account-name-cell">
              <AccountAvatar account={user} />
              <div><strong className="table-ellipsis" title={accountName(user)}>{accountName(user)}</strong></div>
            </div>
          </td>
          <td className="mono-cell" data-label="Email" title={user.email}>{user.email}<PendingEmail change={user.pending_email_change} /></td>
          <td data-label="Phone number" title={user.phone_number}>{user.phone_number}</td>
      <td data-label="Status"><StatusBadge user={user} /></td>
      <td data-label="Date created">
        <div className="date-cell">
          <strong>{formatDate(user.created_at)}</strong>
        </div>
      </td>
      <td data-label="Actions">
        <AccountRowActions user={user} openMenuId={openMenuId} setOpenMenuId={setOpenMenuId} onEdit={onEdit} onStatus={onStatus} onResend={onResend} onEmailChange={onEmailChange} activationSending={activationRequests.has(user.user_id)} />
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
    ? <img src={url} alt="" onError={() => setFailed(url)} />
    : account.role === 'RESIDENT' ? residentAvatarInitial(account.email) : userInitials(account)}</span>;
}

function AccountRowActions({ user, openMenuId, setOpenMenuId, onEdit, onStatus, onResend, onEmailChange, activationSending, card }) {
  const trigger = useRef(null);
  const menuProps = { user, onEdit, onResend, onStatus, onEmailChange, activationSending };
  return <div className="row-actions">
    <button className="icon-only-button" ref={trigger} type="button" onClick={() => setOpenMenuId(openMenuId === user.user_id ? null : user.user_id)} title="More actions" aria-label={card ? `More actions for ${user.email || accountName(user)}` : undefined} aria-expanded={openMenuId === user.user_id}>
      <MoreVertical size={card ? 19 : 17} aria-hidden="true" />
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

// A new email waiting for verification; the current email stays the sign-in email until then.
function PendingEmail({ change }) {
  if (!change) return null;
  const label = change.expired ? 'Link expired' : 'Pending';
  return <span className={`account-pending-email${change.expired ? ' is-expired' : ''}`} title={`${label}: ${change.email}`}>
    <Clock size={13} aria-hidden="true" /><span>{label}: {change.email}</span>
  </span>;
}

function StatusBadge({ user: { status, activation_expires_at }, compact = false }) {
  const meta = statusMeta(status);
  const expired = status === 'PENDING_ACTIVATION' && activation_expires_at && Date.parse(activation_expires_at) <= Date.now();
  return <>
    <span className={`account-status-badge account-status-text-only ${meta.className}`}>{compact && status === 'PENDING_ACTIVATION' ? 'Pending' : meta.label}</span>
    {expired && <span className="account-pending-email is-expired" title="Activation link expired"><Clock size={13} aria-hidden="true" />Link expired</span>}
  </>;
}

function ActionsMenu({ user, onEdit, onResend, onStatus, onEmailChange, activationSending }) {
  return (
    <div className="account-actions-menu">
      {user.status !== "DEACTIVATED" && <button type="button" onClick={() => onEdit(user)}>
        <Pencil size={17} /> Edit account
      </button>}
      {user.pending_email_change && <>
        <button type="button" onClick={() => onEmailChange(user, 'resend')}>
          <Mail size={17} aria-hidden="true" />Resend verification email
        </button>
        <button type="button" onClick={() => onEmailChange(user, 'cancel')}>
          <X size={17} aria-hidden="true" />Cancel email change
        </button>
      </>}
      {user.status === "PENDING_ACTIVATION" && (
        <button type="button" disabled={activationSending} aria-busy={activationSending} onClick={() => onResend(user)}>
          <Mail size={17} aria-hidden="true" />Resend activation email
        </button>
      )}
      <button type="button" className={user.status === "DEACTIVATED" ? "blue-menu-item" : "red-menu-item"} onClick={() => onStatus({ user })}>
        {user.status === "DEACTIVATED" ? <Check size={17} /> : <XCircle size={17} />}
        {user.status === "DEACTIVATED" ? "Reactivate account" : "Deactivate account"}
      </button>
    </div>
  );
}

function AccountFormModal({ mode, role: initialRole, allowedRoles = [initialRole], privateSetupAvailable = false, user, onClose, onSaved, onRefresh }) {
  const phoneId = useId();
  const identityId = useId();
  const emailId = useId();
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
  const [fieldErrors, setFieldErrors] = useState({});
  const [accountChanged, setAccountChanged] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [privateSetupLink, setPrivateSetupLink] = useState("");
  const initialForm = useRef(form);
  const dirty = ['fullName', 'email', 'phone_country', 'phone_national', 'full_unit_code']
    .some(key => form[key] !== (mode === 'create' ? emptyCreateForm(form.role) : initialForm.current)[key]);

  const role = form.role;
  const isCreate = mode === "create";
  const privateSetup = isCreate && privateSetupAvailable && form.privateSetup;
  const pendingChange = isCreate ? null : user.pending_email_change;
  const unitLocked = role === 'RESIDENT' && !isCreate && user.status !== 'PENDING_ACTIVATION';
  const typedEmail = form.email.trim().toLowerCase();
  const emailLocked = !isCreate && user.status === 'DEACTIVATED';
  const emailEdited = !isCreate && Boolean(typedEmail) && typedEmail !== user.email.toLowerCase();
  const emailHint = emailLocked ? 'Reactivate this account to change its email address.'
    : !emailEdited || !isValidAccountEmail(typedEmail) || typedEmail === pendingChange?.email.toLowerCase() ? null
      : user.status === 'PENDING_ACTIVATION'
        ? 'A new activation email will be sent to this address. Earlier activation links will stop working.'
        : `A verification link will be sent to this address${pendingChange ? ' and replace the pending change' : ''}. The current email keeps working until the new one is verified.`;
  const canChooseRole = isCreate && allowedRoles.length > 1;
  const roleOptions = ['GUARD', 'RESIDENT'].filter(option => allowedRoles.includes(option));
  const title = canChooseRole ? 'Add New Account' : isCreate ? `Add New ${ROLE_LABELS[role]} Account` : `Edit ${ROLE_LABELS[role]} Account`;
  const subtitle = isCreate
    ? canChooseRole ? null
      : `Create a new ${ROLE_LABELS[role]} account.`
    : null;

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    setFieldErrors(current => current[field] ? { ...current, [field]: '' } : current);
  }

  function selectRole(nextRole) {
    updateField('role', nextRole);
    setError('');
    setFieldErrors({});
  }

  function buildPayload() {
    const phone = profilePhoneNumber(form.phone_country, form.phone_national);
    if (role === "RESIDENT") {
      return {
        role,
        ...(unitLocked ? {} : { full_unit_code: form.full_unit_code.trim() }),
        email: form.email.trim(),
        phone_number: phone
      };
    }

    const nameParts = splitFullName(form.fullName);

    return {
      role,
      first_name: nameParts?.first_name,
      last_name: nameParts?.last_name,
      email: form.email.trim(),
      phone_number: phone
    };
  }

  const payload = buildPayload();
  const identityField = role === 'RESIDENT' ? 'full_unit_code' : 'fullName';
  const validation = {
    [identityField]: role === 'RESIDENT' ? (unitLocked || payload.full_unit_code ? '' : 'Unit number is required.')
      : (payload.first_name ? '' : 'Please enter the full name.'),
    phone: payload.phone_number ? '' : payload.phone_number === '' ? 'Phone number is required.' : 'Enter a valid phone number for the selected country.',
    email: !payload.email ? 'Email is required.' : !isValidAccountEmail(payload.email) ? 'Enter a valid email address.' : ''
  };
  const canSubmit = !isSaving && (isCreate || dirty) && !validation[identityField]
    && Boolean(form.phone_national.trim() && payload.email);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!canSubmit) return;
    setError("");
    const invalid = [identityField, 'phone', 'email'].find(field => validation[field]);
    setFieldErrors(validation);
    if (invalid) {
      document.getElementById(invalid === 'phone' ? phoneId : invalid === 'email' ? emailId : identityId)?.focus();
      return;
    }

    try {
      setIsSaving(true);
      const path = isCreate ? "/users" : `/users/${user.user_id}`;
      const method = isCreate ? "POST" : "PUT";
      const body = isCreate ? { ...payload, ...(privateSetup ? { private_setup: true } : {}) }
        : { ...payload, expected_revision: user.edit_revision };
      const data = await apiRequest(path, { method, body });
      if (data.privateSetupLink) {
        setPrivateSetupLink(data.privateSetupLink);
        return;
      }
      const activationFailed = data.activationEmail && data.activationEmail.sent !== true;
      const emailFailed = activationFailed || (data.emailChange && data.emailChange.verification?.sent !== true);
      const message = isCreate
        ? emailFailed
          ? "Account created, but activation email could not be sent. Please check SMTP settings."
          : "Account created and activation email sent."
        : data.activationEmail
          ? data.activationEmail.sent
            ? `Account updated. A new activation email was sent to ${payload.email}.`
            : 'Account updated, but the activation email could not be sent. Use Resend activation email to try again.'
          : data.emailChange
            ? data.emailChange.verification?.sent
              ? `Account updated. A verification link was sent to ${data.emailChange.email}. The current email stays in use until it is verified.`
              : 'Account updated, but the verification email could not be sent. Use Resend verification email to try again.'
            : "Account updated successfully.";

      await onSaved(message, form.createAnother, role, Boolean(emailFailed));

      if (isCreate && form.createAnother) {
        setForm(emptyCreateForm(role));
      }
    } catch (requestError) {
      if (!isCreate && ['ACCOUNT_CHANGED', 'ACCOUNT_EDIT_DEACTIVATED'].includes(requestError.code)) {
        setAccountChanged(true);
        return;
      }
      const field = {
        EMAIL_REQUIRED: 'email', INVALID_EMAIL: 'email', EMAIL_ALREADY_EXISTS: 'email', PRIVATE_SETUP_TEST_ALIAS_REQUIRED: 'email',
        PHONE_REQUIRED: 'phone', INVALID_PHONE: 'phone', NAME_REQUIRED: 'fullName',
        UNIT_REQUIRED: 'full_unit_code', UNIT_ALREADY_HAS_RESIDENT: 'full_unit_code', RESIDENT_UNIT_LOCKED: 'full_unit_code'
      }[requestError.code];
      if (field) {
        setFieldErrors({ [field]: requestError.message });
        requestAnimationFrame(() => document.getElementById(field === 'email' ? emailId : field === 'phone' ? phoneId : identityId)?.focus());
      } else setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  }

  async function finishPrivateSetup() {
    if (isSaving) return;
    setIsSaving(true);
    try {
      await onSaved("Test account created. No activation email was sent.", form.createAnother, role, false);
    } finally {
      setForm(emptyCreateForm(role));
      setPrivateSetupLink("");
      setIsSaving(false);
    }
  }

  if (privateSetupLink) {
    return (
      <ModalShell key="private-setup" title="Private Setup Link" subtitle={payload.email}
        onClose={finishPrivateSetup} busy={isSaving} className="account-form-modal">
        <div className="mobile-form-fields">
          <div className="account-modal-grid">
            <div className="account-modal-field wide">
              <label htmlFor={emailId}>Single-use setup link</label>
              <input id={emailId} data-initial-focus readOnly value={privateSetupLink} onFocus={event => event.target.select()} />
            </div>
          </div>
        </div>
        <footer className="account-modal-footer">
          <div className="modal-footer-actions">
            <a className="dispute-secondary-button" href={privateSetupLink} target="_blank" rel="noopener noreferrer">Open Setup Link</a>
            <button className="dispute-primary-button" type="button" onClick={finishPrivateSetup} disabled={isSaving}>Done</button>
          </div>
        </footer>
      </ModalShell>
    );
  }

  return (
    <><ModalShell title={title} subtitle={subtitle} onClose={onClose} dirty={dirty} busy={isSaving} className="account-form-modal" headerContent={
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
      <form noValidate onSubmit={handleSubmit} role={canChooseRole ? 'tabpanel' : undefined}
        id={canChooseRole ? `${roleTabsId}-fields` : undefined} aria-labelledby={canChooseRole ? `${roleTabsId}-${role}` : undefined}>
        <div className="mobile-form-fields">
        <div className="account-modal-grid">
          {role === "RESIDENT" ? (
            <ModalField
              id={identityId}
              label="Unit number"
              required={!unitLocked}
              readOnly={unitLocked}
              hint={unitLocked ? "The unit cannot be changed after the resident has activated the account." : undefined}
              value={form.full_unit_code}
              placeholder="e.g. GC1-01-08"
              error={fieldErrors.full_unit_code}
              onChange={(value) => updateField("full_unit_code", value)}
            />
          ) : (
            <ModalField
              id={identityId}
              label="Full name"
              required
              value={form.fullName}
              placeholder="e.g. Ahmad Bin Ismail"
              error={fieldErrors.fullName}
              onChange={(value) => updateField("fullName", value)}
            />
          )}

          <div className="account-phone-field">
            <label htmlFor={phoneId}>Phone number <em>*</em></label>
            <ProfilePhoneField inputId={phoneId} showLabel={false} country={form.phone_country} number={form.phone_national}
              error={fieldErrors.phone} onChange={(country, national) => {
                setForm(current => ({ ...current, phone_country: country, phone_national: national }));
                setFieldErrors(current => current.phone ? { ...current, phone: '' } : current);
              }} />
          </div>
          <ModalField
            id={emailId}
            label="Email address"
            required
            wide
            type="email"
            value={form.email}
            placeholder="name@example.com"
            readOnly={emailLocked}
            hint={emailHint}
            error={fieldErrors.email}
            onChange={(value) => updateField("email", value)}
          />
        </div>

        {pendingChange && !emailLocked && (
          <div className="activation-info-box account-activation-notice account-pending-email-notice">
            <div>
              <strong>{pendingChange.expired ? 'Email change link expired' : 'Email change waiting for verification'}</strong>
              <p>New email: {pendingChange.email}.<br />
                {user.email} stays the sign-in email until the new address is verified.
                {pendingChange.expired ? ' Use Resend verification email in the account menu to send a new link.' : ''}</p>
            </div>
          </div>
        )}

        {!isCreate && <p className="account-created-by">
          <Clock size={16} aria-hidden="true" />
          <span>This account was created by {user.created_by_user ? creatorName(user.created_by_user) : user.created_by ? 'Unknown user' : 'System'}
            {user.created_at && <> on {formatDate(user.created_at)}</>}.
          </span>
        </p>}

        {isCreate && (
          <div className="activation-info-box account-activation-notice account-new-activation-notice">
            <div>
              {privateSetupAvailable && <label className="create-another">
                <input type="checkbox" checked={Boolean(privateSetup)} disabled={isSaving}
                  onChange={event => updateField("privateSetup", event.target.checked)} />
                Use private setup link for this test account
              </label>}
              {privateSetup
                ? <p>Use a Gmail +alias of the configured test inbox. No activation email will be sent.</p>
                : <p>An activation email containing a single-use password setup link will be sent to the recipient. The link is valid for 30 days.</p>}
            </div>
          </div>
        )}

        {error && <div className="account-form-request-error"><RequestError message={error} /></div>}
        </div>

        <footer className="account-modal-footer">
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
            <button className="dispute-secondary-button" type="button" onClick={onClose} disabled={isSaving}>Cancel</button>
            <button data-unsaved-save className="dispute-primary-button" type="submit" aria-busy={isSaving} disabled={!canSubmit}>
              {isCreate ? (privateSetup ? "Save & Show Setup Link" : "Save & Send Activation") : "Save Changes"}
            </button>
          </div>
        </footer>
      </form>
    </ModalShell>
    {accountChanged && <AccountChangedDialog onRefresh={onRefresh} onCancel={() => setAccountChanged(false)} />}
    </>
  );
}

function ModalField({ id, label, value, onChange, placeholder, type = "text", required, wide, readOnly = false, hint, error }) {
  const hintId = `${id}-hint`, errorId = `${id}-error`;
  return (
    <div className={`account-modal-field ${wide ? "wide" : ""}`}>
      <label htmlFor={id}><span>{label}{required && <em>*</em>}</span></label>
      <input id={id} type={type} value={value} placeholder={placeholder} readOnly={readOnly} required={required}
        aria-invalid={Boolean(error)} aria-describedby={[error && errorId, hint && hintId].filter(Boolean).join(' ') || undefined}
        onChange={(event) => onChange(event.target.value)} />
      <AuthFieldError id={errorId} message={error} />
      {hint && <small className="account-field-hint" id={hintId}>{hint}</small>}
    </div>
  );
}

function StatusConfirmModal({ action, user, onClose, onSaved }) {
  const { user: manager } = useAuth();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const isReactivate = action === "reactivate";
  const needsActivation = isReactivate && user.has_password === false;
  const isResident = user.role === 'RESIDENT';
  const needsCheck = !isReactivate && (isResident || user.status === 'ACTIVE');
  const [issues, setIssues] = useState(null);
  const [residentImpact, setResidentImpact] = useState(null);
  const [checkError, setCheckError] = useState('');
  const [checkRevision, setCheckRevision] = useState(0);
  useEffect(() => {
    if (!needsCheck) return;
    const controller = new AbortController();
    setIssues(null); setCheckError('');
    apiRequest(`/users/${user.user_id}/deactivation-issues`, { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) {
        setIssues(result.issues || []);
        setResidentImpact(result.resident_impact || null);
      }
    }).catch(requestError => {
      if (!controller.signal.aborted) setCheckError(requestError.message);
    });
    return () => controller.abort();
  }, [needsCheck, user.user_id, checkRevision]);
  const blockers = (issues || []).filter(issue => issue.requires_handover);
  const handoverRequired = blockers.length > 0;
  const handoverListScrollable = blockers.length > 5;
  const waitingForIssueCheck = needsCheck && issues === null;
  const cannotDeactivate = waitingForIssueCheck || handoverRequired;
  const parcels = residentImpact?.uncollected_parcels || 0;
  const openIssues = residentImpact?.open_issues || 0;
  const handoverBox = useRef(null);
  useEffect(() => {
    if (handoverRequired) handoverBox.current?.closest('[role="dialog"]')?.querySelector('button[title="Close"]')?.focus();
  }, [handoverRequired]);

  async function handleConfirm() {
    if (cannotDeactivate || isSaving) return;
    setError("");

    try {
      setIsSaving(true);
      const result = await apiRequest(`/users/${user.user_id}/status`, {
        method: "PATCH",
        body: { status: isReactivate ? "ACTIVE" : "DEACTIVATED" }
      });
      if (result.user?.status === 'PENDING_ACTIVATION') {
        await onSaved(result.activationEmail?.sent
          ? 'Account restored to pending activation. A new activation email was sent.'
          : 'Account is pending activation. The email could not be sent. Use Resend activation email to try again.',
        result.activationEmail?.sent !== true);
      } else {
        await onSaved(isReactivate ? "Account reactivated successfully." : "Account deactivated successfully.");
      }
    } catch (requestError) {
      if (requestError.code === 'ISSUE_HANDOVER_REQUIRED' && Array.isArray(requestError.issues)) {
        setIssues(requestError.issues);
      } else setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <ModalShell
      title={waitingForIssueCheck ? (isResident
        ? (checkError ? "Can't check resident account" : "Checking resident account")
        : (checkError ? "Can't check active issues" : "Checking active issues"))
        : handoverRequired ? "Can't deactivate account yet" : isReactivate ? "Reactivate account?" : "Deactivate account?"}
      subtitle={
        waitingForIssueCheck ? undefined : handoverRequired
          ? `Ask the ${user.role === 'GUARD' ? 'guard' : 'admin'} to hand over the issues below before deactivating their account.`
          : isReactivate
          ? needsActivation
            ? "The account will return to pending activation and receive a new activation email."
            : "This user will be able to sign in again."
          : "This user will no longer be able to access the system."
      }
      onClose={onClose}
      compact
      busy={isSaving}
    >
      <div className={`confirm-account-summary${waitingForIssueCheck || handoverRequired ? ' without-footer' : ''}`}>
        {waitingForIssueCheck
          ? checkError
            ? <RequestError message={checkError} onRetry={() => setCheckRevision(value => value + 1)} />
            : <p className="account-status-check" role="status">{isResident
              ? 'Checking for uncollected parcels and open issues...'
              : 'Checking whether this account has issues to hand over...'}</p>
          : handoverRequired ? <div className="confirm-account-box" ref={handoverBox}>
          <strong>Handover required</strong>
          <ul className={`account-handover-list${handoverListScrollable ? ' is-scrollable' : ''}`}
            tabIndex={handoverListScrollable ? 0 : undefined} aria-label="Issues requiring handover">{blockers.map(issue => <li key={issue.dispute_id}>{manager.role === 'ADMIN'
            ? <a href={issueNotificationPath({ related_dispute_id: issue.dispute_id })}>{issue.dispute_reference}</a>
            : issue.dispute_reference}</li>)}</ul>
        </div> : <>
          <div className="confirm-account-box">
            <strong>{accountName(user)}</strong>
            <span>{user.email}</span>
          </div>
          {isResident && !isReactivate && (parcels > 0 || openIssues > 0) && <p className="auth-field-error account-resident-impact">
            This resident has {parcels} uncollected {parcels === 1 ? 'parcel' : 'parcels'} and {openIssues} open {openIssues === 1 ? 'issue' : 'issues'}.
          </p>}
          <AuthFieldError message={error} />
        </>}
      </div>
      {!waitingForIssueCheck && !handoverRequired && <div className="logout-confirm-actions account-status-actions">
        <button className="secondary-button" type="button" data-initial-focus onClick={onClose} disabled={isSaving}>Cancel</button>
        <button className={isReactivate ? "dark-action-button" : "danger-confirm-button"} type="button" onClick={handleConfirm} aria-busy={isSaving} disabled={isSaving || cannotDeactivate}>
          {isReactivate ? "Reactivate Account" : "Deactivate Account"}
        </button>
      </div>}
    </ModalShell>
  );
}

function ModalShell({ title, subtitle, onClose, children, compact, headerContent, className = '', dirty = false, busy = false }) {
  const dialog = useRef(null);

  useEffect(() => {
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const initialFocus = dialog.current?.querySelector('[data-initial-focus]') || dialog.current?.querySelector('button');
    initialFocus?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  return (
    <ModalBackdrop className="modal-backdrop accounts-modal-backdrop" onClose={onClose} disabled={busy} mobileForm={!compact}>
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
