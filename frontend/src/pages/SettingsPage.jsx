import { ProtectedLayout } from "../components/ProtectedLayout.jsx";
import { ParcelRoomSettings } from "./ParcelRoomsPage.jsx";

export function SettingsPage() {
  return (
    <ProtectedLayout>
      <main className="settings-page">
        <ParcelRoomSettings />
      </main>
    </ProtectedLayout>
  );
}
