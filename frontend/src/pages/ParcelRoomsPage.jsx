import { LoadingSkeleton } from '../components/common/Spinner.jsx';
import { Building2, Filter, Pencil, Plus, Search } from "lucide-react";
import { RequestError } from '../components/common/RequestError.jsx';
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ParcelRoomDialog } from "../components/parcels/ParcelRoomDialog.jsx";
import { ParcelFilterDropdown } from "../components/common/ParcelFilterDropdown.jsx";
import { MobileFilterPanel, MobileFilterToggle, useMobileFilters } from '../components/common/MobileFilters.jsx';
import { useAuth } from "../context/AuthContext.jsx";
import { useListSessionState } from '../hooks/useListSessionState.js';
import { getParcelRooms } from "../services/api.js";
import { filterParcelRooms } from "../utils/parcelRooms.js";
import "../styles/parcel-rooms.css";

export function ParcelRoomSettings() {
  const { user } = useAuth();
  const owner = user ? `${user.user_id}:${user.role}` : null;
  const [rooms, setRooms] = useState([]);
  const [search, setSearch] = useListSessionState(owner, 'rooms:search', '');
  const [status, setStatus] = useListSessionState(owner, 'rooms:status', 'ALL');
  const mobileFilters = useMobileFilters(status !== 'ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [dialog, setDialog] = useState(null);
  const requestSequence = useRef(0);
  const canManage = user?.role === "ADMIN";
  const visibleRooms = useMemo(() => filterParcelRooms(rooms, search, status), [rooms, search, status]);

  const loadRooms = useCallback(async () => {
    if (!canManage) return;
    const sequence = ++requestSequence.current;
    setIsLoading(true);
    setError("");
    try {
      const result = await getParcelRooms();
      if (sequence !== requestSequence.current) return;
      setRooms(result.parcel_rooms);
      setForbidden(false);
    } catch (requestError) {
      if (sequence !== requestSequence.current) return;
      setForbidden(requestError.status === 403);
      setError(requestError.message);
    } finally {
      if (sequence === requestSequence.current) setIsLoading(false);
    }
  }, [canManage]);

  useEffect(() => {
    void loadRooms();
    return () => { requestSequence.current += 1; };
  }, [loadRooms]);

  function handleForbidden(message) {
    setDialog(null);
    setForbidden(true);
    setError(message);
  }
  function handleSaved(room) {
    setRooms((current) => [...current.filter((item) => item.id !== room.id), room].sort((a, b) => a.name.localeCompare(b.name)));
    setDialog(null);
    void loadRooms();
  }
  const addButton = <button className="dispute-primary-button" type="button" onClick={() => setDialog({ mode: "create" })}><Plus size={17} aria-hidden="true" /> Add Parcel Room</button>;

  return (
    <section className="parcel-rooms-page compact-data-page">
        {canManage && !forbidden && <header className="parcel-rooms-heading">
          <div><h2>Parcel Rooms</h2><p>Manage parcel storage locations used for registration and collection.</p></div>
          {addButton}
        </header>}
        {!canManage || forbidden ? (
          <div className="parcel-rooms-state" role="alert"><Building2 size={26} /><h2>Access denied</h2><p>{error || "Parcel Room Management is available only to Admin accounts."}</p></div>
        ) : (
          <>
            <div className="parcel-rooms-toolbar">
              <div className="accounts-search"><Search size={17} aria-hidden="true" />
                <input type="search" aria-label="Search room names" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by room name" />
                <MobileFilterToggle {...mobileFilters.toggle} />
              </div>
              <MobileFilterPanel {...mobileFilters.panel} onReset={() => setStatus('ALL')}><div className="room-filter-panel">
                <ParcelFilterDropdown id="room-status" className="room-status-dropdown" icon={Filter} label="Status:" ariaLabel="Room status"
                options={[{ value: "ALL", label: "All" }, { value: "ACTIVE", label: "In use" }, { value: "INACTIVE", label: "Out of use" }]}
                value={status} onChange={setStatus} />
              </div></MobileFilterPanel>
            </div>
            {isLoading ? <div className="parcel-rooms-state"><LoadingSkeleton label="Loading parcel rooms" variant="rows" /></div> : error ? (
              <RequestError message={error} onRetry={loadRooms} />
            ) : rooms.length === 0 ? (
              <div className="parcel-rooms-state"><Building2 size={28} /><h2>No parcel rooms yet</h2><p>Create your first parcel room to start organizing parcel storage locations.</p>{addButton}</div>
            ) : visibleRooms.length === 0 ? (
              <div className="parcel-rooms-state"><Search size={26} /><h2>No matching rooms</h2><p>No parcel rooms match the current search and status.</p></div>
            ) : (
              <div className="parcel-rooms-table-wrap compact-table-frame">
                <table className="parcel-rooms-table system-compact-table"><caption className="sr-only">Parcel room storage locations</caption>
                  <thead><tr><th scope="col">Room name</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
                  <tbody>{visibleRooms.map((room) => <tr key={room.id}>
                    <td data-label="Room Name"><strong className="table-ellipsis" title={room.name}>{room.name}</strong></td>
                    <td data-label="Status">
                      <span className={`account-status-badge ${room.is_active ? "active" : "inactive"}`}>{room.is_active ? "In use" : "Out of use"}</span>
                      <span className="parcel-room-status-text"><span>Status:</span> {room.is_active ? "In use" : "Out of use"}</span>
                    </td>
                    <td data-label="Actions"><div className="parcel-room-actions">
                      <button className="icon-only-button" type="button" title="Edit room" aria-label={`Edit ${room.name}`} onClick={() => setDialog({ mode: "edit", room })}><Pencil size={16} aria-hidden="true" /></button>
                    </div></td>
                  </tr>)}</tbody>
                </table>
                <footer className="compact-table-footer">{visibleRooms.length} of {rooms.length} {rooms.length === 1 ? "room" : "rooms"}</footer>
              </div>
            )}
          </>
        )}
        {dialog && <ParcelRoomDialog key={`${dialog.mode}-${dialog.room?.id || "new"}`} {...dialog} onClose={() => setDialog(null)} onSaved={handleSaved} onForbidden={handleForbidden} />}
    </section>
  );
}
