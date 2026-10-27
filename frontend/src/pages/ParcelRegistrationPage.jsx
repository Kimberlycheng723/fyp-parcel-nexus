import { ModalBackdrop } from '../components/ModalBackdrop.jsx';
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Edit2,
  ImagePlus,
  LogOut,
  Package,
  Plus,
  Search,
  Trash2,
  UploadCloud,
  X
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { ProtectedLayout } from "../components/ProtectedLayout.jsx";
import { Spinner } from "../components/Spinner.jsx";
import { GuidedParcelCamera } from "../components/GuidedParcelCamera.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { apiRequest, getActiveParcelRooms } from "../services/api.js";
import { navigate } from "../utils/navigation.js";
import { sessionHasActiveRooms } from "../utils/parcelRooms.js";
import { useWorkspaceTheme } from '../hooks/useWorkspaceTheme.js';
import { useParcelRegistrationDraft } from '../hooks/useParcelRegistrationDraft.js';
import { ParcelRegistrationExitDialog } from '../components/ParcelRegistrationExitDialog.jsx';
import { RegistrationRoomPicker } from '../components/RegistrationRoomPicker.jsx';
import { AuthFieldError } from '../components/AuthFieldError.jsx';
import { courierBadgeStyle as sharedCourierBadgeStyle } from '../utils/courierBadges.js';

function RegistrationShell({ children }) {
  return <main className="parcel-registration-shell workspace-theme-surface">{children}</main>;
}

const SCAN_MAX_GAP_MS = 80;
const SCAN_MIN_LENGTH = 5;
const PHONE_COUNTRIES = [
  { code: "+60", flag: "🇲🇾", label: "Malaysia" },
  { code: "+65", flag: "🇸🇬", label: "Singapore" },
  { code: "+86", flag: "🇨🇳", label: "China" },
  { code: "+62", flag: "🇮🇩", label: "Indonesia" },
  { code: "+66", flag: "🇹🇭", label: "Thailand" },
  { code: "+63", flag: "🇵🇭", label: "Philippines" },
  { code: "+84", flag: "🇻🇳", label: "Vietnam" },
  { code: "+95", flag: "🇲🇲", label: "Myanmar" },
  { code: "+855", flag: "🇰🇭", label: "Cambodia" },
  { code: "+856", flag: "🇱🇦", label: "Laos" },
  { code: "+673", flag: "🇧🇳", label: "Brunei" },
  { code: "+880", flag: "🇧🇩", label: "Bangladesh" },
  { code: "+94", flag: "🇱🇰", label: "Sri Lanka" },
  { code: "+92", flag: "🇵🇰", label: "Pakistan" },
  { code: "+91", flag: "🇮🇳", label: "India" },
  { code: "+81", flag: "🇯🇵", label: "Japan" },
  { code: "+82", flag: "🇰🇷", label: "South Korea" },
  { code: "+886", flag: "🇹🇼", label: "Taiwan" },
  { code: "+852", flag: "🇭🇰", label: "Hong Kong" },
  { code: "+971", flag: "🇦🇪", label: "United Arab Emirates" },
  { code: "+61", flag: "🇦🇺", label: "Australia" },
  { code: "+44", flag: "🇬🇧", label: "United Kingdom" },
  { code: "+1", flag: "🇺🇸", label: "United States" }
];

const COURIER_BADGE_COLORS = [
  { label: "Red", value: "#EF4444" },
  { label: "Orange", value: "#F97316" },
  { label: "Yellow", value: "#F4B400" },
  { label: "Green", value: "#16A34A" },
  { label: "Blue", value: "#2563EB" },
  { label: "Teal", value: "#0F766E" },
  { label: "Purple", value: "#7C3AED" },
  { label: "Pink", value: "#DB2777" },
  { label: "Brown", value: "#92400E" },
  { label: "Charcoal", value: "#374151" },
  { label: "Grey", value: "#64748B" },
  { label: "Indigo", value: "#4F46E5" }
];

const DEFAULT_COURIER_BADGE_COLOR = "#EF4444";

function roleLabel(role) {
  return {
    SUPER_ADMIN: "Super Admin",
    ADMIN: "Admin",
    GUARD: "Guard",
    RESIDENT: "Resident"
  }[role] || "User";
}

function displayName(user) {
  if (user?.first_name || user?.last_name) {
    return `${user.first_name || ""} ${user.last_name || ""}`.trim();
  }

  return roleLabel(user?.role);
}

function initials(user) {
  const name = displayName(user);

  if (user?.first_name || user?.last_name) {
    return `${user?.first_name?.[0] || ""}${user?.last_name?.[0] || ""}`.toUpperCase();
  }

  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function courierCode(courier) {
  return (courier?.courier_code || courier?.short_name || courier?.courier_name?.slice(0, 3) || "COU").toUpperCase();
}

function courierBadgeStyle(courierOrColor) {
  const color = typeof courierOrColor === "string"
    ? courierOrColor
    : courierOrColor?.badge_color;

  return sharedCourierBadgeStyle({ badge_color: color || DEFAULT_COURIER_BADGE_COLOR });
}

function formatDateTimeParts(date) {
  return {
    date: new Intl.DateTimeFormat("en-MY", {
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric"
    }).format(date),
    time: `${new Intl.DateTimeFormat("en-MY", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZoneName: "short"
    }).format(date)} (UTC+8)`
  };
}

function unitStatusLabel(status) {
  return {
    ACTIVE: "Active",
    PENDING_ACTIVATION: "Pending activation",
    DEACTIVATED: "Deactivated"
  }[status] || "No resident account";
}

function isTextEntryTarget(target) {
  if (!target) {
    return false;
  }

  const tagName = target.tagName?.toLowerCase();
  return tagName === "input" || tagName === "textarea" || tagName === "select" || target.isContentEditable;
}

export function ParcelRegistrationPage() {
  const { user } = useAuth();
  useWorkspaceTheme(user?.user_id);
  const [step, setStep] = useState(1);
  const [couriers, setCouriers] = useState([]);
  const [isLoadingCouriers, setIsLoadingCouriers] = useState(true);
  const [isCourierDropdownOpen, setIsCourierDropdownOpen] = useState(false);
  const [selectedCourierId, setSelectedCourierId] = useState("");
  const [deliveryCountryCode, setDeliveryCountryCode] = useState("+60");
  const [isPhoneDropdownOpen, setIsPhoneDropdownOpen] = useState(false);
  const [deliveryPhoneNumber, setDeliveryPhoneNumber] = useState("");
  const [courierErrors, setCourierErrors] = useState({});
  const [toast, setToast] = useState(null);

  const [isCourierModalOpen, setIsCourierModalOpen] = useState(false);
  const [courierModalMode, setCourierModalMode] = useState("add");
  const [editingCourierId, setEditingCourierId] = useState("");
  const [courierModalName, setCourierModalName] = useState("");
  const [courierModalCode, setCourierModalCode] = useState("");
  const [courierModalContact, setCourierModalContact] = useState("");
  const [courierModalColor, setCourierModalColor] = useState(DEFAULT_COURIER_BADGE_COLOR);
  const [courierModalError, setCourierModalError] = useState("");
  const [isSavingCourier, setIsSavingCourier] = useState(false);
  const courierPreviewIsExample = !courierModalName.trim() && !courierModalCode.trim();

  const [unitSearch, setUnitSearch] = useState("");
  const [unitResults, setUnitResults] = useState([]);
  const [selectedUnit, setSelectedUnit] = useState(null);
  const [isUnitDropdownOpen, setIsUnitDropdownOpen] = useState(false);
  const [isSearchingUnits, setIsSearchingUnits] = useState(false);
  const [trackingNumber, setTrackingNumber] = useState("");
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState("");
  const [uploadedPhoto, setUploadedPhoto] = useState(null);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [parcelFormError, setParcelFormError] = useState("");
  const [sessionParcels, setSessionParcels] = useState([]);
  const [sessionStartedAt, setSessionStartedAt] = useState(() => new Date());
  const [isFinishModalOpen, setIsFinishModalOpen] = useState(false);
  const [isFinishing, setIsFinishing] = useState(false);
  const [activeRooms, setActiveRooms] = useState([]);
  const [isLoadingRooms, setIsLoadingRooms] = useState(true);
  const [roomLoadError, setRoomLoadError] = useState("");
  const [selectedRoomId, setSelectedRoomId] = useState("");
  const [roomSelectionError, setRoomSelectionError] = useState("");
  const [exitOpen, setExitOpen] = useState(false), [isExiting, setIsExiting] = useState(false), [exitError, setExitError] = useState('');
  const exiting = useRef(false);
  const allowLeave = useRef(false), attemptedDestination = useRef(null);
  const returnTo = useRef(window.history.state?.registrationReturnTo || '/parcels');
  const roomRequestSequence = useRef(0);
  const roomSelectRef = useRef(null);
  const stepHeadingRef = useRef(null);
  const finishing = useRef(false);

  const fileInputRef = useRef(null);
  const courierDropdownRef = useRef(null);
  const phoneDropdownRef = useRef(null);
  const unitDropdownRef = useRef(null);
  const scanBufferRef = useRef("");
  const lastScanKeyAtRef = useRef(0);
  const objectUrlsRef = useRef(new Set());
  const draft = useParcelRegistrationDraft(saved => {
    const p = saved.payload, units = new Map((saved.units || []).map(unit=>[unit.unit_id,unit])), rooms = new Map((saved.rooms || []).map(room=>[room.id,room]));
    setStep(p.step); setSelectedRoomId(p.selectedRoomId); setSelectedCourierId(p.selectedCourierId);
    setDeliveryCountryCode(p.deliveryCountryCode); setDeliveryPhoneNumber(p.deliveryPhoneNumber);
    setUnitSearch(p.unitSearch); setSelectedUnit(units.get(p.selectedUnitId) || null); setTrackingNumber(p.trackingNumber);
    setUploadedPhoto(p.photoUrl ? { parcel_photo_url:p.photoUrl } : null); setPhotoPreviewUrl(p.photoUrl || '');
    setSessionStartedAt(p.sessionStartedAt ? new Date(p.sessionStartedAt) : new Date());
    setSessionParcels(p.parcels.map(parcel=>({localId:parcel.localId,unit_id:parcel.unitId,unit:units.get(parcel.unitId)||{unit_id:parcel.unitId,full_unit_code:'Unit unavailable'},tracking_number:parcel.trackingNumber,parcel_room_id:parcel.roomId,parcel_room_name:rooms.get(parcel.roomId)?.name||'Room unavailable',parcel_photo_url:parcel.photoUrl,photoPreviewUrl:parcel.photoUrl||''})));
    showToast('Saved registration restored.');
  });

  const selectedCourier = useMemo(
    () => couriers.find((courier) => courier.courier_id === selectedCourierId),
    [couriers, selectedCourierId]
  );
  const deliveryContact = useMemo(() => {
    const normalizedNumber = deliveryPhoneNumber.replace(/[^\d]/g, "");
    return normalizedNumber ? `${deliveryCountryCode}${normalizedNumber}` : "";
  }, [deliveryCountryCode, deliveryPhoneNumber]);
  const selectedPhoneCountry = useMemo(
    () => PHONE_COUNTRIES.find((country) => country.code === deliveryCountryCode) || PHONE_COUNTRIES[0],
    [deliveryCountryCode]
  );
  const dateTimeParts = useMemo(() => formatDateTimeParts(sessionStartedAt), [sessionStartedAt]);
  const selectedRoom = activeRooms.find(room => room.id === selectedRoomId);
  const canFinishWithRooms = !isLoadingRooms && !roomLoadError && sessionHasActiveRooms(sessionParcels, activeRooms);
  const hasUnfinished = Boolean(selectedRoomId || selectedCourierId || deliveryPhoneNumber || unitSearch || selectedUnit || trackingNumber || uploadedPhoto || sessionParcels.length || draft.hasSaved);

  useEffect(() => {
    if (draft.loading || isLoadingRooms || draft.error || step === 1) return;
    if (!selectedRoom) { setRoomSelectionError('Select an active parcel room to continue your registration.'); setStep(1); }
  }, [draft.loading, draft.error, isLoadingRooms, selectedRoomId, activeRooms, step]);
  useEffect(() => {
    if (!hasUnfinished) return;
    const preventLoss = event => { if (!allowLeave.current) { event.preventDefault(); event.returnValue = ''; } };
    const preventRouteLoss = event => {
      if (allowLeave.current || window.location.pathname === '/parcels/new') return;
      event.preventDefault();
      attemptedDestination.current = window.location.pathname + window.location.search;
      window.history.pushState({registrationReturnTo:returnTo.current}, '', '/parcels/new');
      setExitError(''); setExitOpen(true);
    };
    window.addEventListener('beforeunload', preventLoss);
    window.addEventListener('parcel-nexus:before-route-change', preventRouteLoss);
    return () => { window.removeEventListener('beforeunload', preventLoss); window.removeEventListener('parcel-nexus:before-route-change', preventRouteLoss); };
  }, [hasUnfinished]);

  function requestExit() {
    if (isFinishing || isExiting) return;
    if (!hasUnfinished) { allowLeave.current=true; navigate(returnTo.current); return; }
    attemptedDestination.current = null;
    setExitError(''); setExitOpen(true);
  }
  async function exitRegistration(save) {
    if (exiting.current || (save && isUploadingPhoto)) return;
    exiting.current = true; setIsExiting(true); setExitError('');
    try {
      if (save) await draft.save({ step, selectedRoomId, selectedCourierId, deliveryCountryCode, deliveryPhoneNumber, unitSearch, selectedUnitId:selectedUnit?.unit_id || null, trackingNumber, photoUrl:uploadedPhoto?.parcel_photo_url || null, sessionStartedAt:sessionStartedAt.toISOString(),
        parcels:sessionParcels.map(parcel=>({localId:parcel.localId,unitId:parcel.unit_id,trackingNumber:parcel.tracking_number,roomId:parcel.parcel_room_id,photoUrl:parcel.parcel_photo_url || null})) });
      else await draft.discard();
      allowLeave.current=true;
      navigate(attemptedDestination.current || returnTo.current);
    } catch (error) { setExitError(error.message || 'Your progress could not be saved. Please try again.'); exiting.current = false; setIsExiting(false); }
  }

  async function loadRooms() {
    const sequence = ++roomRequestSequence.current;
    setIsLoadingRooms(true);
    setRoomLoadError("");
    try {
      const data = await getActiveParcelRooms();
      if (sequence !== roomRequestSequence.current) return;
      const rooms = data.parcel_rooms.filter((room) => room.is_active === true);
      setActiveRooms(rooms);
      setSelectedRoomId((current) => rooms.some((room) => room.id === current) ? current : "");
      return rooms;
    } catch (error) {
      if (sequence === roomRequestSequence.current) setRoomLoadError(error.message || "Unable to load parcel rooms.");
    } finally {
      if (sequence === roomRequestSequence.current) setIsLoadingRooms(false);
    }
  }

  useEffect(() => {
    if (user?.role === "GUARD") void loadRooms();
    return () => { roomRequestSequence.current += 1; };
  }, [user?.role]);

  useEffect(() => {
    if (user?.role !== 'GUARD') return;
    window.scrollTo(0, 0);
    stepHeadingRef.current?.focus({ preventScroll: true });
  }, [step, user?.role]);

  function showToast(message, type = "success") {
    setToast({ id: Date.now(), message, type });
  }

  async function loadCouriers() {
    setIsLoadingCouriers(true);
    try {
      const data = await apiRequest("/couriers");
      setCouriers(data.couriers || data.data || []);
    } catch (error) {
      showToast(error.message || "Unable to load courier companies.", "error");
    } finally {
      setIsLoadingCouriers(false);
    }
  }

  useEffect(() => {
    loadCouriers();
  }, []);

  useEffect(() => {
    if (!toast) {
      return undefined;
    }

    const timer = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    function closeFloatingMenus(event) {
      if (courierDropdownRef.current && !courierDropdownRef.current.contains(event.target)) {
        setIsCourierDropdownOpen(false);
      }

      if (phoneDropdownRef.current && !phoneDropdownRef.current.contains(event.target)) {
        setIsPhoneDropdownOpen(false);
      }

      if (unitDropdownRef.current && !unitDropdownRef.current.contains(event.target)) {
        setIsUnitDropdownOpen(false);
      }
    }

    function closeOnEscape(event) {
      if (event.key === "Escape") {
        setIsCourierDropdownOpen(false);
        setIsPhoneDropdownOpen(false);
        setIsUnitDropdownOpen(false);
      }
    }

    document.addEventListener("mousedown", closeFloatingMenus);
    document.addEventListener("keydown", closeOnEscape);

    return () => {
      document.removeEventListener("mousedown", closeFloatingMenus);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  useEffect(() => {
    if (step !== 3 || isCourierModalOpen || isFinishModalOpen) {
      return undefined;
    }

    function handleScannerInput(event) {
      if (isTextEntryTarget(event.target)) {
        return;
      }

      if (event.key === "Enter") {
        const scannedValue = scanBufferRef.current.trim();
        scanBufferRef.current = "";

        if (scannedValue.length >= SCAN_MIN_LENGTH) {
          setTrackingNumber(scannedValue);
          showToast("Barcode captured.", "info");
        }

        return;
      }

      if (event.key.length !== 1) {
        return;
      }

      const now = Date.now();
      if (now - lastScanKeyAtRef.current > SCAN_MAX_GAP_MS) {
        scanBufferRef.current = "";
      }

      scanBufferRef.current += event.key;
      lastScanKeyAtRef.current = now;
    }

    window.addEventListener("keydown", handleScannerInput);
    return () => window.removeEventListener("keydown", handleScannerInput);
  }, [step, isCourierModalOpen, isFinishModalOpen]);

  useEffect(() => {
    if (step !== 3 || !isUnitDropdownOpen) {
      return undefined;
    }

    const searchTerm = unitSearch.trim();
    const queryText = searchTerm || "-";

    const timer = window.setTimeout(async () => {
      setIsSearchingUnits(true);
      try {
        const data = await apiRequest(`/units/search?search=${encodeURIComponent(queryText)}`);
        setUnitResults(data.units || data.data || []);
      } catch (error) {
        setUnitResults([]);
        showToast(error.message || "Unable to search units.", "error");
      } finally {
        setIsSearchingUnits(false);
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [unitSearch, isUnitDropdownOpen, step]);

  useEffect(() => {
    return () => {
      objectUrlsRef.current.forEach((objectUrl) => URL.revokeObjectURL(objectUrl));
      objectUrlsRef.current.clear();
    };
  }, []);

  function openCourierModal() {
    setCourierModalMode("add");
    setEditingCourierId("");
    setCourierModalName("");
    setCourierModalCode("");
    setCourierModalContact("");
    setCourierModalColor(DEFAULT_COURIER_BADGE_COLOR);
    setCourierModalError("");
    setIsCourierModalOpen(true);
  }

  function openEditCourierModal(courier) {
    setCourierModalMode("edit");
    setEditingCourierId(courier.courier_id);
    setCourierModalName(courier.courier_name || "");
    setCourierModalCode(courier.courier_code || "");
    setCourierModalContact(courier.contact_number || "");
    setCourierModalColor(courier.badge_color || DEFAULT_COURIER_BADGE_COLOR);
    setCourierModalError("");
    setIsCourierModalOpen(true);
    setIsCourierDropdownOpen(false);
  }

  async function saveCourier(event) {
    event.preventDefault();
    setCourierModalError("");

    if (!courierModalName.trim()) {
      setCourierModalError("Courier company name is required.");
      return;
    }

    if (!courierModalCode.trim()) {
      setCourierModalError("Courier code is required.");
      return;
    }

    setIsSavingCourier(true);
    try {
      const payload = {
        courier_name: courierModalName.trim(),
        courier_code: courierModalCode.trim().toUpperCase(),
        contact_number: courierModalContact.trim() || undefined,
        badge_color: courierModalColor
      };
      const isEdit = courierModalMode === "edit";
      const data = await apiRequest(isEdit ? `/couriers/${editingCourierId}` : "/couriers", {
        method: isEdit ? "PUT" : "POST",
        body: payload
      });

      const savedCourier = data.courier || data.data;
      await loadCouriers();

      if (savedCourier?.courier_id) {
        setSelectedCourierId(savedCourier.courier_id);
      }

      setIsCourierModalOpen(false);
      showToast(isEdit ? "Courier company updated." : "Courier company added.");
    } catch (error) {
      setCourierModalError(error.message || "Unable to save courier company.");
    } finally {
      setIsSavingCourier(false);
    }
  }

  function continueToCourier() {
    if (isLoadingRooms || roomLoadError || !selectedRoom) {
      setRoomSelectionError('Please select a parcel room.');
      roomSelectRef.current?.focus();
      return;
    }
    setSessionParcels(current => current.map(parcel => ({ ...parcel, parcel_room_id: selectedRoom.id, parcel_room_name: selectedRoom.name })));
    setRoomSelectionError('');
    setStep(2);
  }

  function continueToParcelDetails() {
    const errors = {};
    if (!selectedCourier) errors.courier = 'Please select a courier company.';
    if (!deliveryPhoneNumber.trim()) errors.contact = 'Please enter delivery person contact number';
    setCourierErrors(errors);
    if (Object.keys(errors).length) {
      if (errors.courier) courierDropdownRef.current?.querySelector('.courier-select-button')?.focus();
      else phoneDropdownRef.current?.querySelector('input')?.focus();
      return;
    }

    if (!selectedRoom) { setStep(1); return; }
    setStep(3);
    setSessionStartedAt(new Date());
  }

  function goToStep(target) {
    if (isFinishing || isExiting || draft.loading || draft.error) return;
    if (target === 1) { setStep(1); return; }
    if (!selectedRoom || isLoadingRooms || roomLoadError) { setRoomSelectionError('Please select a parcel room.'); setStep(1); return; }
    if (target === 2) { continueToCourier(); return; }
    if (!selectedCourier || !deliveryPhoneNumber.trim()) { setStep(2); continueToParcelDetails(); return; }
    setSessionParcels(current => current.map(parcel=>({...parcel,parcel_room_id:selectedRoom.id,parcel_room_name:selectedRoom.name})));
    setStep(3);
  }

  function selectUnit(unit) {
    setSelectedUnit(unit);
    setUnitSearch(unit.full_unit_code);
    setUnitResults([]);
    setIsUnitDropdownOpen(false);
    setParcelFormError("");
  }

  async function loadUnitSuggestions(searchText = "-") {
    setIsSearchingUnits(true);
    try {
      const data = await apiRequest(`/units/search?search=${encodeURIComponent(searchText)}`);
      setUnitResults(data.units || data.data || []);
    } catch (error) {
      setUnitResults([]);
      showToast(error.message || "Unable to search units.", "error");
    } finally {
      setIsSearchingUnits(false);
    }
  }

  async function uploadPhotoFile(file, previewUrl) {
    setUploadedPhoto(null);
    setParcelFormError("");
    setIsUploadingPhoto(true);

    const formData = new FormData();
    formData.append("photo", file);

    try {
      const data = await apiRequest("/parcel-registration/photos", {
        method: "POST",
        body: formData
      });
      setPhotoPreviewUrl(previewUrl);
      setUploadedPhoto(data.photo || data);
      showToast("Parcel photo uploaded.");
    } catch (error) {
      setUploadedPhoto(null);
      setParcelFormError(error.message || "Photo upload failed. Please try again.");
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        objectUrlsRef.current.delete(previewUrl);
      }
    } finally {
      setIsUploadingPhoto(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  async function useGuidedPhoto(file) {
    setIsCameraOpen(false);
    if (photoPreviewUrl) {
      URL.revokeObjectURL(photoPreviewUrl);
      objectUrlsRef.current.delete(photoPreviewUrl);
    }
    const nextPreviewUrl = URL.createObjectURL(file);
    objectUrlsRef.current.add(nextPreviewUrl);
    await uploadPhotoFile(file, nextPreviewUrl);
  }

  async function handlePhotoChange(event) {
    const file = event.target.files?.[0];
    if (file) await useGuidedPhoto(file);
  }

  function openCamera() { setIsCameraOpen(true); }

  function clearPhoto({ revoke = true } = {}) {
    if (photoPreviewUrl && revoke) {
      URL.revokeObjectURL(photoPreviewUrl);
      objectUrlsRef.current.delete(photoPreviewUrl);
    }

    setPhotoPreviewUrl("");
    setUploadedPhoto(null);

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function addParcelToSession() {
    setParcelFormError("");
    if (sessionParcels.length >= 200) {
      setParcelFormError('Finish this batch of 200 parcels before starting another registration.');
      return;
    }
    const normalizedTrackingNumber = trackingNumber.trim();

    if (!selectedUnit) {
      setParcelFormError("Please select an existing unit first.");
      return;
    }

    if (!normalizedTrackingNumber) {
      setParcelFormError("Tracking or barcode number is required.");
      return;
    }

    const selectedRoom = activeRooms.find((room) => room.id === selectedRoomId);
    if (isLoadingRooms || roomLoadError || !selectedRoom) {
      setRoomSelectionError("Please select a parcel room.");
      setStep(1);
      return;
    }

    const isDuplicate = sessionParcels.some(
      (parcel) => parcel.tracking_number.toLowerCase() === normalizedTrackingNumber.toLowerCase()
    );

    if (isDuplicate) {
      setParcelFormError("This tracking number is already in this session.");
      return;
    }

    if (isUploadingPhoto) {
      setParcelFormError("Please wait until the parcel photo finishes uploading.");
      return;
    }

    const nextParcel = {
      localId: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${normalizedTrackingNumber}`,
      unit: selectedUnit,
      unit_id: selectedUnit.unit_id,
      tracking_number: normalizedTrackingNumber,
      parcel_room_id: selectedRoom.id,
      parcel_room_name: selectedRoom.name,
      parcel_photo_url: uploadedPhoto?.parcel_photo_url || null,
      photoPreviewUrl
    };

    setSessionParcels((current) => [...current, nextParcel]);
    setSelectedUnit(null);
    setUnitSearch("");
    setUnitResults([]);
    setTrackingNumber("");
    setRoomSelectionError("");
    clearPhoto({ revoke: false });
    showToast("Parcel added to this session.");
  }

  function removeSessionParcel(localId) {
    setSessionParcels((current) => {
      const parcelToRemove = current.find((parcel) => parcel.localId === localId);

      if (parcelToRemove?.photoPreviewUrl) {
        URL.revokeObjectURL(parcelToRemove.photoPreviewUrl);
        objectUrlsRef.current.delete(parcelToRemove.photoPreviewUrl);
      }

      return current.filter((parcel) => parcel.localId !== localId);
    });
  }

  async function finishRegistration() {
    if (finishing.current) return;
    if (sessionParcels.length === 0) {
      showToast("Add at least one parcel before finishing.", "error");
      return;
    }

    if (!canFinishWithRooms) {
      showToast("Select an active room for every parcel before finishing.", "error");
      return;
    }

    finishing.current = true;
    setIsFinishing(true);
    try {
      const data = await apiRequest("/parcel-registration/sessions", {
        method: "POST",
        body: {
          draft_version: draft.version.current,
          courier_id: selectedCourierId,
          delivery_person_contact: deliveryContact,
          parcels: sessionParcels.map((parcel) => ({
            unit_id: parcel.unit_id,
            tracking_number: parcel.tracking_number,
            parcel_room_id: parcel.parcel_room_id,
            ...(parcel.parcel_photo_url ? { parcel_photo_url: parcel.parcel_photo_url } : {})
          }))
        }
      });

      draft.completed(data.draft_version ?? draft.version.current + 1);

      sessionParcels.forEach((parcel) => {
        if (parcel.photoPreviewUrl) {
          URL.revokeObjectURL(parcel.photoPreviewUrl);
          objectUrlsRef.current.delete(parcel.photoPreviewUrl);
        }
      });

      setSessionParcels([]);
      setSelectedCourierId("");
      setDeliveryCountryCode("+60");
      setDeliveryPhoneNumber("");
      setSelectedRoomId('');
      setSelectedUnit(null);
      setUnitSearch('');
      setTrackingNumber('');
      clearPhoto();
      setStep(1);
      setIsFinishModalOpen(false);
      setSessionStartedAt(new Date());
      showToast(data.message || "Parcels registered successfully.");
    } catch (error) {
      showToast(error.message || "Unable to finish registration.", "error");
      const rooms = await loadRooms();
      if (rooms && !rooms.some(room => room.id === selectedRoomId)) {
        setRoomSelectionError('This parcel room is no longer available. Select another active room to continue.');
        setStep(1);
      }
      setIsFinishModalOpen(false);
    } finally {
      finishing.current = false;
      setIsFinishing(false);
    }
  }

  if (user?.role !== "GUARD") {
    return (
      <ProtectedLayout hideTopActions>
        <section className="parcel-registration-page">
          <div className="access-denied-card animate-rise">
            <h1>Access denied</h1>
            <p>Parcel registration is only available for Guard accounts.</p>
            <button className="dark-action-button compact-action" type="button" onClick={() => navigate("/profile")}>
              Back to profile
            </button>
          </div>
        </section>
      </ProtectedLayout>
    );
  }

  return (
    <RegistrationShell>
      <section className="parcel-registration-page">
        {toast && (
          <div className={`parcel-toast ${toast.type}`} role="status">
            <span>{toast.message}</span>
            <button type="button" aria-label="Close message" onClick={() => setToast(null)}>
              <X size={14} />
            </button>
          </div>
        )}

        <header className="parcel-session-header registration-header" aria-label="Registration header">
          <button type="button" className="parcel-back-button" aria-label={step === 1 ? 'Back, exit registration' : `Back to ${step === 2 ? 'parcel room' : 'courier information'}`}
            title="Back" disabled={draft.loading || Boolean(draft.error) || isFinishing || isExiting} onClick={() => step === 1 ? requestExit() : goToStep(step - 1)}><ArrowLeft size={20} aria-hidden="true" /></button>
          <h1>Register New Parcel</h1>
          <button className="registration-exit-button" type="button" disabled={isFinishing || isExiting} onClick={requestExit}><LogOut size={17} aria-hidden="true" />Exit Registration</button>
        </header>

        <ol className="parcel-step-bar" aria-label="Registration progress">
          {['Parcel room', 'Courier info', 'Parcel details'].map((label, index) => <li key={label} className={`parcel-step-pill ${step === index + 1 ? 'active' : step > index + 1 ? 'complete' : ''}`}>
            <button type="button" aria-label={`Step ${index+1}: ${label}`} aria-current={step===index+1?'step':undefined} disabled={draft.loading || Boolean(draft.error) || isFinishing || isExiting} onClick={()=>goToStep(index+1)}><strong>{step > index + 1 ? <Check size={14} aria-hidden="true" /> : index + 1}</strong><span>{label}</span></button>
          </li>)}
        </ol>

        {draft.loading ? <div className="registration-draft-state"><Spinner label="Loading registration..." /></div> : draft.error ? <div className="registration-draft-state"><p role="alert">{draft.error}</p><button type="button" className="parcel-secondary-button" onClick={draft.retry}>Try again</button></div> : step === 1 ? (
          <section className="parcel-room-stage">
            <div className={`parcel-room-setup${activeRooms.length > 5 ? ' is-list' : activeRooms.length === 2 ? ' is-pair' : ''}`}>
              <div className="parcel-stage-heading">
                <h2 ref={stepHeadingRef} tabIndex={-1}>Parcel Room</h2>
                <p>Choose where the parcels will be stored.</p>
              </div>
              <div className="parcel-field parcel-room-select-field">
                <RegistrationRoomPicker ref={roomSelectRef} rooms={activeRooms} value={selectedRoomId}
                  disabled={isLoadingRooms || Boolean(roomLoadError)} error={roomSelectionError}
                  describedBy={roomSelectionError ? 'registration-room-error' : 'registration-room-state'}
                  onChange={id => { setSelectedRoomId(id); setRoomSelectionError(''); }} />
                <small id="registration-room-state" role={roomLoadError ? 'alert' : 'status'}>{isLoadingRooms ? 'Loading active parcel rooms...' : roomLoadError || (activeRooms.length === 0 ? 'No active parcel rooms available. Please ask Admin to create or activate a room.' : '')}</small>
                {(roomLoadError || (!isLoadingRooms && activeRooms.length===0)) && <button type="button" className="registration-room-retry" onClick={loadRooms}>Try again</button>}
                <AuthFieldError id="registration-room-error" message={roomSelectionError} />
              </div>
              <div className="registration-step-actions"><button className="parcel-primary-button" type="button" disabled={isLoadingRooms || Boolean(roomLoadError) || !selectedRoom} onClick={continueToCourier}>Continue<ChevronRight size={18} /></button></div>
            </div>
          </section>
        ) : step === 2 ? (
          <section className="courier-info-stage">
            <div className="parcel-stage-heading">
              <h2 ref={stepHeadingRef} tabIndex={-1}>Courier Information</h2>
              <p>Enter the courier company and contact number.</p>
            </div>

            <div className="courier-info-card">
              <div className="courier-select-field" ref={courierDropdownRef}>
                <div className="parcel-field">
                  <label className="registration-field-label" id="registration-courier-label">
                    Courier company <em>*</em>
                  </label>
                  <button
                    className={`courier-select-button ${isCourierDropdownOpen ? "open" : ""}`}
                    type="button"
                    aria-labelledby="registration-courier-label" aria-invalid={Boolean(courierErrors.courier)}
                    aria-describedby={courierErrors.courier ? 'registration-courier-error' : undefined}
                    onClick={() => setIsCourierDropdownOpen((current) => !current)}
                  >
                    {selectedCourier ? (
                      <>
                        <b style={courierBadgeStyle(selectedCourier)}>{courierCode(selectedCourier)}</b>
                        {selectedCourier.courier_name}
                      </>
                    ) : (
                      <small>{isLoadingCouriers ? "Loading couriers..." : "Select Courier Company"}</small>
                    )}
                    <ChevronDown size={18} />
                  </button>
                  <AuthFieldError id="registration-courier-error" message={courierErrors.courier} />
                </div>

                {isCourierDropdownOpen && (
                  <div className="courier-dropdown-panel">
                    {couriers.length === 0 && !isLoadingCouriers ? (
                      <div className="courier-empty-option">No courier companies yet.</div>
                    ) : (
                      couriers.map((courier) => (
                        <div className="courier-dropdown-row" key={courier.courier_id}>
                          <button
                            className="courier-option-button"
                            type="button"
                            onClick={() => {
                              setSelectedCourierId(courier.courier_id);
                              setIsCourierDropdownOpen(false);
                              setCourierErrors(current => ({ ...current, courier: '' }));
                            }}
                          >
                            <b style={courierBadgeStyle(courier)}>{courierCode(courier)}</b>
                            <span>{courier.courier_name}</span>
                          </button>
                          <button
                            className="courier-edit-option"
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              openEditCourierModal(courier);
                            }}
                            title={`Edit ${courier.courier_name}`}
                            aria-label={`Edit ${courier.courier_name}`}
                          >
                            <Edit2 size={15} />
                          </button>
                        </div>
                      ))
                    )}
                    <button className="courier-add-option issue-parcel-more" type="button" onClick={openCourierModal}>
                      <Plus size={14} aria-hidden="true" /> Add Company (Ask Guard for Help)
                    </button>
                  </div>
                )}
              </div>

              <div className="parcel-field">
                <label className="registration-field-label" htmlFor="registration-delivery-contact">
                  Delivery person contact number <em>*</em>
                </label>
                <div className="parcel-phone-row" ref={phoneDropdownRef} data-invalid={Boolean(courierErrors.contact)}>
                  <button
                    className={`phone-code-button ${isPhoneDropdownOpen ? "open" : ""}`}
                    type="button"
                    onClick={() => setIsPhoneDropdownOpen((current) => !current)}
                    aria-label="Select country calling code"
                  >
                    <span>{selectedPhoneCountry.flag}</span>
                    <strong>{selectedPhoneCountry.code}</strong>
                    <ChevronDown size={14} />
                  </button>
                  {isPhoneDropdownOpen && (
                    <div className="phone-code-menu">
                      {PHONE_COUNTRIES.map((country) => (
                        <button
                          key={`${country.code}-${country.label}`}
                          type="button"
                          onClick={() => {
                            setDeliveryCountryCode(country.code);
                            setIsPhoneDropdownOpen(false);
                          }}
                        >
                          <span>{country.flag}</span>
                          <strong>{country.code}</strong>
                          <small>{country.label}</small>
                        </button>
                      ))}
                    </div>
                  )}
                  <input
                    id="registration-delivery-contact" type="tel" autoComplete="tel-national"
                    value={deliveryPhoneNumber}
                    maxLength={40}
                    aria-invalid={Boolean(courierErrors.contact)} aria-describedby={courierErrors.contact ? 'registration-contact-error' : undefined}
                    onChange={(event) => { setDeliveryPhoneNumber(event.target.value); setCourierErrors(current => ({ ...current, contact: '' })); }}
                    placeholder="12 345 6789"
                  />
                </div>
                <AuthFieldError id="registration-contact-error" message={courierErrors.contact} />
              </div>
              <div className="registration-step-actions">
                <button className="plain-cancel-button" type="button" onClick={() => setStep(1)}>
                  Back
                </button>
                <button className="parcel-primary-button" type="button" onClick={continueToParcelDetails}>
                  Continue <ChevronRight size={18} />
                </button>
              </div>
            </div>
          </section>
        ) : (
          <section className="parcel-details-stage animate-rise">
            <div className="parcel-courier-summary">
              <div className="registration-summary-fields">
              <div className="summary-contact summary-room"><span>Parcel room</span><strong>{selectedRoom?.name || 'Unavailable'}</strong></div>
              <div className="summary-courier">
                <b style={courierBadgeStyle(selectedCourier)}>{courierCode(selectedCourier)}</b>
                <div>
                  <span>Courier</span>
                  <strong>{selectedCourier?.courier_name}</strong>
                </div>
              </div>
              <div className="summary-contact">
                <span>Contact</span>
                <strong>{deliveryContact}</strong>
              </div>
              </div>
              <div className="summary-actions">
                <button type="button" onClick={() => goToStep(1)}>
                  <Edit2 size={15} /> Edit
                </button>
              </div>
            </div>

            <div className="parcel-details-grid">
              <article className="parcel-entry-card">
                <h2 ref={stepHeadingRef} tabIndex={-1}>Parcel {sessionParcels.length + 1}</h2>

                <label className="parcel-field unit-search-field" ref={unitDropdownRef}>
                  <span>
                    Unit number <em>*</em>
                  </span>
                  <div className="parcel-input-icon">
                    <Search size={18} />
                    <input
                      value={unitSearch}
                      maxLength={120}
                      onFocus={() => {
                        setIsUnitDropdownOpen(true);
                        if (unitResults.length === 0) {
                          loadUnitSuggestions(unitSearch.trim() || "-");
                        }
                      }}
                      onChange={(event) => {
                        setUnitSearch(event.target.value);
                        setIsUnitDropdownOpen(true);
                        if (selectedUnit?.full_unit_code !== event.target.value) {
                          setSelectedUnit(null);
                        }
                      }}
                      placeholder="Search by unit number (e.g. GC1-01-01)"
                    />
                  </div>
                  {isUnitDropdownOpen && (unitSearch || unitResults.length > 0 || isSearchingUnits) && (
                    <div className="unit-results-panel">
                      {isSearchingUnits ? (
                        <span className="unit-search-status">Searching units...</span>
                      ) : unitResults.length > 0 ? (
                        unitResults.map((unit) => (
                          <button type="button" key={unit.unit_id} onClick={() => selectUnit(unit)}>
                            <strong>{unit.full_unit_code}</strong>
                            <span className={`unit-status-pill ${unit.resident_status || "NONE"}`}>
                              {unitStatusLabel(unit.resident_status)}
                            </span>
                          </button>
                        ))
                      ) : (
                        <span className="unit-search-status">
                          Unit not found. Please ask Admin to create the resident/unit account first.
                        </span>
                      )}
                    </div>
                  )}
                </label>

                <label className="parcel-field">
                  <span>
                    Tracking number / Barcode <em>*</em>
                  </span>
                  <input
                    className="parcel-text-input mono-cell"
                    value={trackingNumber}
                    maxLength={120}
                    onChange={(event) => setTrackingNumber(event.target.value)}
                    placeholder="Scan or enter tracking number (e.g. SPX9248103742MY)"
                  />
                </label>

                <div className="parcel-field">
                  <span>Parcel photo (optional)</span>
                  <input
                    ref={fileInputRef}
                    className="hidden-file-input"
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/webp"
                    onChange={handlePhotoChange}
                  />
                  <div className={`photo-capture-box ${photoPreviewUrl ? "has-preview" : ""}`}>
                    {photoPreviewUrl ? (
                      <>
                        <img src={photoPreviewUrl} alt="Parcel preview" />
                        <div className="photo-preview-actions">
                          <button type="button" onClick={openCamera}>
                            <Camera size={15} /> Retake
                          </button>
                          <button type="button" onClick={() => fileInputRef.current?.click()}>
                            <ImagePlus size={15} /> Upload
                          </button>
                          <button type="button" onClick={() => clearPhoto()}>
                            <Trash2 size={15} /> Remove
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="photo-choice-panel">
                        <button type="button" onClick={openCamera}>
                          <span>
                            {isUploadingPhoto ? <Spinner label="Uploading" /> : <Camera size={24} />}
                          </span>
                          <strong>Take photo</strong>
                        </button>
                        <button className="photo-file-button" type="button" onClick={() => fileInputRef.current?.click()}>
                          <UploadCloud size={16} /> Upload photo
                        </button>
                      </div>
                    )}
                  </div>
                  {uploadedPhoto?.parcel_photo_url && (
                    <small className="photo-uploaded-note">
                      <Check size={13} /> Photo uploaded and ready.
                    </small>
                  )}
                </div>

                <div className="parcel-field">
                  <span>Registration date &amp; time</span>
                  <div className="date-time-row">
                    <input value={dateTimeParts.date} readOnly />
                    <input value={dateTimeParts.time} readOnly />
                  </div>
                </div>

                {parcelFormError && <p className="parcel-form-error">{parcelFormError}</p>}

                <div className="parcel-add-row">
                  <button className="parcel-secondary-button" type="button" onClick={addParcelToSession} disabled={isLoadingRooms || Boolean(roomLoadError) || activeRooms.length === 0}>
                    <Check size={16} /> Add Parcel
                  </button>
                </div>
              </article>

              <aside className="session-panel">
                <header>
                  <h2>{sessionParcels.length} {sessionParcels.length === 1 ? 'parcel' : 'parcels'} added</h2>
                </header>

                <div className="session-parcel-list">
                  {sessionParcels.length === 0 ? (
                    <div className="session-empty-state">
                      <span>
                        <Package size={24} />
                      </span>
                      <strong>No parcels added yet</strong>
                      <p>Enter the parcel details to get started.</p>
                    </div>
                  ) : (
                    sessionParcels.map((parcel) => (
                      <div className="session-parcel-item" key={parcel.localId}>
                        {parcel.photoPreviewUrl ? (
                          <img src={parcel.photoPreviewUrl} alt="" />
                        ) : (
                          <span className="no-photo-thumb">
                            <Package size={18} />
                          </span>
                        )}
                        <div>
                          <strong>
                            {parcel.unit.full_unit_code}
                          </strong>
                          <span>{parcel.tracking_number}</span>
                        </div>
                        <button type="button" onClick={() => removeSessionParcel(parcel.localId)} aria-label="Remove parcel">
                          <X size={16} />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <footer>
                  <p>Residents will be notified after you finish registration.</p>
                  <button
                    className="finish-registration-button"
                    type="button"
                    disabled={!canFinishWithRooms}
                    onClick={() => setIsFinishModalOpen(true)}
                  >
                    <Check size={16} /> Finish registration
                  </button>
                </footer>
              </aside>
            </div>
          </section>
        )}

        {isCourierModalOpen && (
          <ModalBackdrop className="modal-backdrop parcel-modal-backdrop" onClose={() => setIsCourierModalOpen(false)} disabled={isSavingCourier}>
            <form className="parcel-small-modal animate-modal" role="dialog" aria-modal="true" aria-labelledby="courier-modal-title" onSubmit={saveCourier}>
              <header>
                <div>
                  <h2 id="courier-modal-title">{courierModalMode === "edit" ? "Edit Courier Company" : "Add New Courier Company"}</h2>
                  <p>
                    {courierModalMode === "edit"
                      ? "Update courier details used during parcel registration."
                      : "Create a new courier company if it is not in the list."}
                  </p>
                </div>
                <button type="button" onClick={() => setIsCourierModalOpen(false)} aria-label="Close modal">
                  <X size={18} />
                </button>
              </header>

              <div className="parcel-small-modal-body">
                <div className={`courier-live-preview${courierPreviewIsExample ? ' is-example' : ''}`} role="status" aria-label="Courier badge preview" aria-live="polite" aria-atomic="true">
                  <span className="courier-preview-badge" style={courierPreviewIsExample ? undefined : courierBadgeStyle(courierModalColor)} title={courierModalCode.trim() || 'ABC'}>{courierModalCode.trim() || 'ABC'}</span>
                  <strong className={courierModalName.trim() ? undefined : 'is-placeholder'}>{courierModalName.trim() || 'Company name'}</strong>
                </div>
                <label className="parcel-field">
                  <span>Courier Company Name <em>*</em></span>
                  <input
                    className="parcel-text-input"
                    value={courierModalName}
                    onChange={(event) => setCourierModalName(event.target.value)}
                    placeholder="e.g. Flash Express"
                  />
                </label>
                <label className="parcel-field">
                  <span>Courier Code / Short Name <em>*</em></span>
                  <input
                    className="parcel-text-input"
                    value={courierModalCode}
                    onChange={(event) => setCourierModalCode(event.target.value.toUpperCase())}
                    placeholder="e.g. FEX"
                  />
                </label>
                <div className="parcel-field courier-colour-field">
                  <span>Badge Colour <em>*</em></span>
                  <div className="courier-colour-options" role="group" aria-label="Badge colour">
                    {COURIER_BADGE_COLORS.map((colour) => (
                      <button
                        className={courierModalColor === colour.value ? "selected" : ""}
                        key={colour.value}
                        type="button"
                        onClick={() => setCourierModalColor(colour.value)}
                        title={colour.label}
                        aria-label={`Select ${colour.label} badge colour`}
                        aria-pressed={courierModalColor === colour.value}
                      >
                        <i style={courierBadgeStyle(colour.value)} aria-hidden="true">{courierModalColor === colour.value && <Check size={12} />}</i>
                        <span>{colour.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
                {courierModalError && <p className="parcel-form-error">{courierModalError}</p>}
              </div>

              <footer>
                <button className="parcel-secondary-button" type="button" onClick={() => setIsCourierModalOpen(false)}>
                  Cancel
                </button>
                <button className="parcel-primary-button compact" type="submit" disabled={isSavingCourier}>
                  {isSavingCourier ? (
                    <Spinner label="Saving" />
                  ) : (
                    <><Check size={16} /> {courierModalMode === "edit" ? "Save Courier Company" : "Add Courier Company"}</>
                  )}
                </button>
              </footer>
            </form>
          </ModalBackdrop>
        )}

        {isCameraOpen && <GuidedParcelCamera
          onClose={() => setIsCameraOpen(false)}
          onUse={(file) => void useGuidedPhoto(file)}
          onUpload={() => fileInputRef.current?.click()}
        />}

        {isFinishModalOpen && (
          <ModalBackdrop className="modal-backdrop parcel-modal-backdrop" onClose={() => setIsFinishModalOpen(false)} disabled={isFinishing}>
            <div className="finish-session-modal animate-modal" role="alertdialog" aria-modal="true" aria-labelledby="finish-session-title">
              <span className="finish-check">
                <Check size={34} />
              </span>
              <h2 id="finish-session-title">Finish this courier session?</h2>
              <p>All parcels below will be saved and residents will be notified later.</p>
              <div className="finish-session-summary">
                {sessionParcels.length} parcel{sessionParcels.length === 1 ? "" : "s"} ready to save
              </div>
              <div className="finish-session-actions">
                <button className="parcel-secondary-button" type="button" disabled={isFinishing} onClick={() => setIsFinishModalOpen(false)}>
                  Keep adding
                </button>
                <button className="finish-registration-button" type="button" onClick={finishRegistration} disabled={isFinishing || !canFinishWithRooms}>
                  {isFinishing ? <Spinner label="Finishing" /> : "Yes, finish & notify"}
                </button>
              </div>
            </div>
          </ModalBackdrop>
        )}
        {exitOpen && <ParcelRegistrationExitDialog busy={isExiting} uploading={isUploadingPhoto} error={exitError} onCancel={()=>{attemptedDestination.current=null;setExitOpen(false);}} onSave={()=>exitRegistration(true)} onDiscard={()=>exitRegistration(false)} />}
      </section>
    </RegistrationShell>
  );
}
