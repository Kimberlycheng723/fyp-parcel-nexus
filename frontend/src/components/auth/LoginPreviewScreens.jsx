import { AlertCircle, Building2, House, Menu, QrCode } from "lucide-react";
import assistantArtwork from "../../assets/parcel-assistant.png";
import { CollectionSuccess } from "../collection/CollectionSuccess.jsx";
import { CollectionVerificationFlow } from "../collection/CollectionVerificationFlow.jsx";
import { DashboardGreetingView } from "../dashboard/DashboardStatus.jsx";
import { MobileFilterToggle } from "../common/MobileFilters.jsx";
import { ParcelFilterDropdown } from "../common/ParcelFilterDropdown.jsx";
import { ResidentCollectionActions, ResidentCollectionHeader, ResidentCollectionParcels, ResidentCollectionReadiness } from "../collection/ResidentCollectionSummary.jsx";
import { ResidentAttention, ResidentParcelList, ResidentParcelSearch, ResidentParcelTabs } from "../dashboard/ResidentParcelOverview.jsx";
import { RobotPetCanvas } from "../chatbot/RobotPetCanvas.jsx";
import { WorkspaceHeader } from "../layout/WorkspaceHeader.jsx";
import { ParcelRegistrationCourierStep, ParcelRegistrationDetailsStep, ParcelRegistrationHeader, ParcelRegistrationRoomStep } from "../parcels/ParcelRegistrationSteps.jsx";

const tracking = "DEMO-JT-001";
const room = "Parcel Room A";
const courier = "J&T Express";
const demoProperty = "Demo Property";
const registeredAt = "2026-12-08T14:42:00+08:00";
const samplePhoto = "/email/notice-parcel.jpg";
const sampleRooms = [{ id: "demo-room-a", name: room }, { id: "demo-room-b", name: "Parcel Room B" }];
const sampleCouriers = [
  { courier_id: "demo-dhl", courier_name: "DHL", courier_code: "DHL", badge_color: "#F4B400" },
  { courier_id: "demo-jt", courier_name: courier, courier_code: "J&T", badge_color: "#EF4444" },
  { courier_id: "demo-nv", courier_name: "Ninja Van", courier_code: "NV", badge_color: "#EF4444" },
  { courier_id: "demo-spx", courier_name: "Shopee Express", courier_code: "SPX", badge_color: "#F97316" }
];

function PreviewAssistant() {
  return <span className="pr-resident-assistant resident-chatbot-launcher" aria-hidden="true">
    <RobotPetCanvas expression="idle" fallback={<img className="parcel-assistant-robot" src={assistantArtwork} alt="" />} />
  </span>;
}

const sampleProfile = { first_name: "Maya", last_name: "Lee", unit_full_code: "GC1-01-02" };
const sampleRoomOptions = [{ value: "", label: "All" }, ...sampleRooms.map(({ id, name }) => ({ value: id, label: name }))];
const pendingParcels = [
  [tracking, sampleCouriers[1], room, registeredAt, "PENDING_COLLECTION"],
  ["DEMO-NV-002", sampleCouriers[2], room, "2026-12-01T10:24:00+08:00", "OVERDUE"],
  ["DEMO-DHL-003", sampleCouriers[0], sampleRooms[1].name, "2026-11-30T12:10:00+08:00", "OVERDUE"]
].map(([id, carrier, location, date, status]) => ({
  ...carrier, parcel_id: id, tracking_number: id, parcel_room_name: location,
  courier_badge_color: carrier.badge_color, created_at: date, status
}));
const sampleVerification = {
  session_id: "demo-collection",
  parcels: [{ ...pendingParcels[0], registered_tracking_number: tracking, registered_at: registeredAt }]
};
const noPendingPhotos = new Set();
const ignorePhotoPending = () => {};

function CollectionVerificationPreview({ index, matched = false, ready = false }) {
  const verification = {
    ...sampleVerification,
    parcels: [{ ...sampleVerification.parcels[0], barcode_status: matched ? "MATCHED" : "PENDING", photo_present: ready }]
  };
  return <section className="pr-screen pr-resident-collection-preview resident-collection-shell" data-screen={index} hidden inert>
    <ResidentCollectionHeader />
    <div className="resident-collection-content pr-preview-verification-content">
      <ResidentCollectionReadiness total={1} verifiedCount={ready ? 1 : 0} canConfirm={ready} secondsLeft={matched ? 892 : 896} />
      <CollectionVerificationFlow verification={verification} pendingPhotos={noPendingPhotos}
        onPhotoPending={ignorePhotoPending} samplePhoto={samplePhoto} />
      <ResidentCollectionActions confirmDisabled={!ready} />
    </div>
    <PreviewAssistant />
  </section>;
}

function ResidentHome({ index, selectable = false, previewSelected = false }) {
  const tab = "pending";
  const summary = {
    summary: { pending_collection: 1, overdue_parcels: 2 },
    parcel_rooms: sampleRooms.map((item, i) => ({ ...item, waiting_count: i === 0 ? 2 : 1 }))
  };
  const idPrefix = `preview-resident-${index}`;
  return <section className="pr-screen pr-resident-dashboard-preview parcel-workspace-shell" data-screen={index} hidden inert>
    <WorkspaceHeader path="/dashboard" role="RESIDENT" roleLabel="Resident" profile={sampleProfile}
      residenceName={demoProperty} unreadCount={1} />
    <div className="dashboard-page resident-dashboard-page">
      <DashboardGreetingView greeting="Good afternoon" />
      <ResidentAttention summary={summary} />
      <section className="resident-parcels-section" aria-label="My Parcels">
        <ResidentParcelTabs activeTab={tab} pendingCount={3} historyCount={0} idPrefix={idPrefix} />
        <section className="parcel-management-toolbar resident-parcel-toolbar" aria-label="Parcel search and filters">
          <ResidentParcelSearch><MobileFilterToggle id={`${idPrefix}-filters`} /></ResidentParcelSearch>
          <div className="parcel-filter-controls">
            <ParcelFilterDropdown id={`${idPrefix}-room`} icon={Building2} label="Room:" options={sampleRoomOptions} value="" />
          </div>
        </section>
        <div id={`${idPrefix}-parcel-results`} role="tabpanel" aria-labelledby={`${idPrefix}-tab-${tab}`}>
          <ResidentParcelList tab={tab} parcels={pendingParcels} onToggleParcel={() => {}} onToggleAllVisible={() => {}}
            selectedParcelIds={previewSelected ? [tracking] : []} samplePhoto={samplePhoto} />
        </div>
      </section>
    </div>
    {!selectable && <PreviewAssistant />}
    {selectable && <div className="pr-collection-bar"><strong>1 parcel selected</strong><button type="button" className="pr-preview-submit"><QrCode /> Generate QR Code</button></div>}
  </section>;
}

export function LoginPreviewNavigation() {
  return <aside className="pr-mini-sidebar"><span className="pr-preview-rail-menu"><Menu /></span><span className="pr-preview-home-tab"><House /><small>Home</small></span><span className="pr-preview-issues-tab"><AlertCircle /><small>Issues</small></span></aside>;
}

export function LoginPreviewScreens({ roomSelected, courierPhase, detailsPhase, previewSelected, previewPhotoReady }) {
  return <>
    <section className="pr-screen pr-room-registration parcel-registration-shell" data-screen="0" hidden inert>
      <ParcelRegistrationHeader step={1} />
      <ParcelRegistrationRoomStep rooms={sampleRooms} value={roomSelected ? sampleRooms[0].id : null} />
    </section>
    <section className="pr-screen pr-room-registration parcel-registration-shell" data-screen="1" hidden inert>
      <ParcelRegistrationHeader step={2} />
      <ParcelRegistrationCourierStep couriers={sampleCouriers} selectedCourier={["choosing", "selected"].includes(courierPhase) ? sampleCouriers[1] : null}
        isCourierDropdownOpen={["open", "choosing"].includes(courierPhase)} deliveryCountry="MY" deliveryPhoneNumber={courierPhase === "selected" ? "1X XXX 0184" : ""} />
    </section>
    <section className="pr-screen pr-room-registration pr-details-registration parcel-registration-shell" data-screen="2" hidden inert>
      <ParcelRegistrationHeader step={3} />
      <ParcelRegistrationDetailsStep selectedRoom={sampleRooms[0]} selectedCourier={sampleCouriers[1]} deliveryContact="+60 1X XXX 0184"
        unitSearch={detailsPhase === "filled" ? "GC1-01-02" : ""} trackingNumber={detailsPhase === "filled" ? tracking : ""}
        dateTimeParts={{ date: "Tue, 08 Dec 2026", time: "14:42" }}
        sessionParcels={detailsPhase === "added" ? [{ localId: tracking, unit: { full_unit_code: "GC1-01-02" }, tracking_number: tracking }] : []}
        canFinishWithRooms={detailsPhase === "added"} />
    </section>
    <ResidentHome index={3} />
    <ResidentHome index={4} selectable previewSelected={previewSelected} />
    <section className="pr-screen pr-resident-collection-preview resident-collection-shell" data-screen="5" hidden inert>
      <ResidentCollectionHeader />
      <div className="pr-preview-collection-content collection-layout-unframed">
        <div className="collection-parcel-column">
          <div className="collection-mobile-qr-instruction"><p>Show this QR code to the guard at the parcel room.</p></div>
          <ResidentCollectionParcels roomGroups={[[room, [pendingParcels[0]]]]} parcelCount={1} samplePhoto={samplePhoto} />
        </div>
      </div>
    </section>
    <CollectionVerificationPreview index={6} />
    <CollectionVerificationPreview index={7} matched ready={previewPhotoReady} />
    <section className="pr-screen pr-resident-collection-preview resident-collection-shell" data-screen={8} hidden inert>
      <CollectionSuccess />
    </section>
  </>;
}
