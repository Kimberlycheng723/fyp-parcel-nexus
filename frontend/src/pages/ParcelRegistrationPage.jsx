import { ModalBackdrop } from '../components/common/ModalBackdrop.jsx';
import { RequestError } from '../components/common/RequestError.jsx';
import { ToastCard } from '../components/common/ToastCard.jsx';
import { blockUnsavedDismissal } from '../utils/unsavedChanges.js';
import { isIssuePhoto, PHOTO_FORMATS } from '../utils/issuePhotoFormats.js';
import {
  Check,
  X
} from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { ProtectedLayout } from "../components/layout/ProtectedLayout.jsx";
import finishArt from '../assets/registration-finish-confirm.png';
import { LoadingSkeleton } from '../components/common/Spinner.jsx';
import { GuidedParcelCamera } from "../components/common/GuidedParcelCamera.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { apiRequest, getActiveParcelRooms } from "../services/api.js";
import { navigate } from "../utils/navigation.js";
import { createClientId } from '../utils/clientId.js';
import { sessionHasActiveRooms } from "../utils/parcelRooms.js";
import { useWorkspaceTheme } from '../hooks/useWorkspaceTheme.js';
import { usePhoneLayout } from '../hooks/usePhoneLayout.js';
import { useParcelRegistrationDraft } from '../hooks/useParcelRegistrationDraft.js';
import { ParcelRegistrationExitDialog } from '../components/parcels/ParcelRegistrationExitDialog.jsx';
import { ParcelRegistrationCourierStep, ParcelRegistrationDetailsStep, ParcelRegistrationHeader, ParcelRegistrationRoomStep, RegistrationParcelList } from '../components/parcels/ParcelRegistrationSteps.jsx';
import { AuthFieldError } from '../components/common/AuthFieldError.jsx';
import { courierBadgeStyle as sharedCourierBadgeStyle } from '../utils/courierBadges.js';
import { profilePhoneNumber } from '../utils/profilePhone.js';
import { restoreRegistrationPhone } from '../utils/registrationPhone.js';
import { getCountryCallingCode } from 'react-phone-number-input';

function RegistrationShell({ children }) {
  const shell = useRef(null);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const footer = shell.current?.querySelector('.registration-step-actions, .registration-review-footer');
    if (!footer) return;
    const measure = () => {
      const height = getComputedStyle(footer).position === 'fixed' ? Math.ceil(footer.getBoundingClientRect().height) : 0;
      root.style.setProperty('--registration-footer-height', `${height}px`);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(footer);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      root.style.removeProperty('--registration-footer-height');
    };
  });
  return <main ref={shell} className="parcel-registration-shell workspace-theme-surface">{children}</main>;
}

const SCAN_MAX_GAP_MS = 80;
const SCAN_MIN_LENGTH = 5;
const REGISTRATION_TIMEOUT = 20000;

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




function courierBadgeStyle(courierOrColor) {
  const color = typeof courierOrColor === "string"
    ? courierOrColor
    : courierOrColor?.badge_color;

  return sharedCourierBadgeStyle({ badge_color: color || DEFAULT_COURIER_BADGE_COLOR });
}

function formatDateTimeParts(date) {
  return {
    date: new Intl.DateTimeFormat("en-MY", {
      timeZone: "Asia/Kuala_Lumpur",
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric"
    }).format(date),
    time: `${new Intl.DateTimeFormat("en-MY", {
      timeZone: "Asia/Kuala_Lumpur",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZoneName: "short"
    }).format(date)} (UTC+8)`
  };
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
  const mobile = usePhoneLayout();
  const [reviewing, setReviewing] = useState(false);
  const showReview = mobile && step === 3 && reviewing;
  const [couriers, setCouriers] = useState([]);
  const [isLoadingCouriers, setIsLoadingCouriers] = useState(true);
  const [isCourierDropdownOpen, setIsCourierDropdownOpen] = useState(false);
  const [selectedCourierId, setSelectedCourierId] = useState("");
  const [deliveryCountry, setDeliveryCountry] = useState('MY');
  const deliveryCountryCode = `+${getCountryCallingCode(deliveryCountry)}`;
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
  const courierBaseline = useRef(['', '', '', DEFAULT_COURIER_BADGE_COLOR]);
  const [courierModalError, setCourierModalError] = useState("");
  const [isSavingCourier, setIsSavingCourier] = useState(false);
  const courierDirty = [courierModalName, courierModalCode, courierModalContact, courierModalColor].some((value, index) => value !== courierBaseline.current[index]);
  const canSaveCourier = !isSavingCourier && courierDirty && Boolean(courierModalName.trim() && courierModalCode.trim());
  const courierPreviewIsExample = !courierModalName.trim() && !courierModalCode.trim();

  const [unitSearch, setUnitSearch] = useState("");
  const [unitResults, setUnitResults] = useState([]);
  const [selectedUnit, setSelectedUnit] = useState(null);
  const [isUnitDropdownOpen, setIsUnitDropdownOpen] = useState(false);
  const [isSearchingUnits, setIsSearchingUnits] = useState(false);
  const [isCheckingParcel, setIsCheckingParcel] = useState(false);
  const [trackingNumber, setTrackingNumber] = useState("");
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState("");
  const [uploadedPhoto, setUploadedPhoto] = useState(null);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [parcelFormError, setParcelFormError] = useState("");
  const [trackingError, setTrackingError] = useState('');
  const [unitError, setUnitError] = useState('');
  const [sessionParcels, setSessionParcels] = useState([]);
  const [sessionStartedAt, setSessionStartedAt] = useState(() => new Date());
  const [isFinishModalOpen, setIsFinishModalOpen] = useState(false);
  const [isFinishing, setIsFinishing] = useState(false);
  const [finishUnconfirmed, setFinishUnconfirmed] = useState(false);
  const [parcelIssue, setParcelIssue] = useState(null);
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
  const finishAttempt = useRef(null);
  const checkingParcel = useRef(false);

  const fileInputRef = useRef(null);
  const courierDropdownRef = useRef(null);
  const phoneDropdownRef = useRef(null);
  const unitDropdownRef = useRef(null);
  const scanBufferRef = useRef("");
  const lastScanKeyAtRef = useRef(0);
  const objectUrlsRef = useRef(new Set());
  const draft = useParcelRegistrationDraft(saved => {
    const p = saved.payload, units = new Map((saved.units || []).map(unit=>[unit.unit_id,unit])), rooms = new Map((saved.rooms || []).map(room=>[room.id,room]));
    const restoredPhone = restoreRegistrationPhone(p);
    setStep(p.step === 3 && !profilePhoneNumber(restoredPhone.country, restoredPhone.national) ? 2 : p.step);
    setSelectedRoomId(p.selectedRoomId); setSelectedCourierId(p.selectedCourierId);
    setDeliveryCountry(restoredPhone.country); setDeliveryPhoneNumber(restoredPhone.national);
    setUnitSearch(p.unitSearch); setSelectedUnit(units.get(p.selectedUnitId) || null); setTrackingNumber(p.trackingNumber);
    setUploadedPhoto(p.photoUrl ? { parcel_photo_url:p.photoUrl } : null); setPhotoPreviewUrl('');
    setSessionStartedAt(p.sessionStartedAt ? new Date(p.sessionStartedAt) : new Date());
    setSessionParcels(p.parcels.map(parcel=>({localId:parcel.localId,unit_id:parcel.unitId,unit:units.get(parcel.unitId)||{unit_id:parcel.unitId,full_unit_code:'Unit unavailable'},tracking_number:parcel.trackingNumber,parcel_room_id:parcel.roomId,parcel_room_name:rooms.get(parcel.roomId)?.name||'Room unavailable',parcel_photo_url:parcel.photoUrl,photoPreviewUrl:''})));
    showToast('Saved registration restored.');
  });

  const selectedCourier = useMemo(
    () => couriers.find((courier) => courier.courier_id === selectedCourierId),
    [couriers, selectedCourierId]
  );
  const deliveryContact = useMemo(() => profilePhoneNumber(deliveryCountry, deliveryPhoneNumber), [deliveryCountry, deliveryPhoneNumber]);
  const dateTimeParts = useMemo(() => formatDateTimeParts(sessionStartedAt), [sessionStartedAt]);
  const selectedRoom = activeRooms.find(room => room.id === selectedRoomId);
  const canFinishWithRooms = !isLoadingRooms && !roomLoadError && sessionHasActiveRooms(sessionParcels, activeRooms);
  const hasParcelEntry = Boolean(unitSearch.trim() || selectedUnit || trackingNumber.trim() || photoPreviewUrl || uploadedPhoto);
  const canFinish = Boolean(sessionParcels.length && !hasParcelEntry && !isUploadingPhoto && !isCheckingParcel
    && canFinishWithRooms && selectedCourier && deliveryContact);
  const canAddParcel = Boolean(selectedUnit && trackingNumber.trim() && selectedRoom
    && !isLoadingRooms && !roomLoadError && !isUploadingPhoto && !isCheckingParcel && !finishUnconfirmed);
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
      const destination = window.location.pathname + window.location.search;
      window.history.pushState({registrationReturnTo:returnTo.current}, '', '/parcels/new');
      if (finishing.current || finishAttempt.current || checkingParcel.current) return;
      attemptedDestination.current = destination;
      setExitError(''); setExitOpen(true);
    };
    window.addEventListener('beforeunload', preventLoss);
    window.addEventListener('parcel-nexus:before-route-change', preventRouteLoss);
    return () => { window.removeEventListener('beforeunload', preventLoss); window.removeEventListener('parcel-nexus:before-route-change', preventRouteLoss); };
  }, [hasUnfinished]);

  function requestExit() {
    if (finishing.current || isFinishing || isExiting || checkingParcel.current || finishUnconfirmed) return;
    if (!hasUnfinished) { allowLeave.current=true; navigate(returnTo.current); return; }
    attemptedDestination.current = null;
    setExitError(''); setExitOpen(true);
  }
  async function exitRegistration(save) {
    if (exiting.current || checkingParcel.current || finishUnconfirmed || (save && isUploadingPhoto)) return;
    exiting.current = true; setIsExiting(true); setExitError('');
    try {
      if (save) await draft.save({ step, selectedRoomId, selectedCourierId, deliveryCountry, deliveryCountryCode, deliveryPhoneNumber, unitSearch, selectedUnitId:selectedUnit?.unit_id || null, trackingNumber, photoUrl:uploadedPhoto?.parcel_photo_url || null, sessionStartedAt:sessionStartedAt.toISOString(),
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
  }, [step, showReview, user?.role]);

  useEffect(() => {
    if (step !== 3 || !mobile) setReviewing(false);
  }, [step, mobile]);

  function showToast(message, type = "success", persistent = false) {
    setToast({ id: Date.now(), message, type, persistent });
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
    if (!toast || toast.persistent) {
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

      if (unitDropdownRef.current && !unitDropdownRef.current.contains(event.target)) {
        setIsUnitDropdownOpen(false);
      }
    }

    function closeOnEscape(event) {
      if (event.key === "Escape") {
        setIsCourierDropdownOpen(false);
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
    if (step !== 3 || isCourierModalOpen || isFinishModalOpen || showReview || isCheckingParcel || finishUnconfirmed) {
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
          changeTrackingNumber(scannedValue);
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
  }, [step, isCourierModalOpen, isFinishModalOpen, showReview, isCheckingParcel, finishUnconfirmed]);

  useEffect(() => {
    if (step !== 3 || !isUnitDropdownOpen || showReview) {
      return undefined;
    }

    const queryText = unitSearch.trim() || "-";
    const controller = new AbortController();
    setUnitResults([]);
    setIsSearchingUnits(true);

    const timer = window.setTimeout(async () => {
      try {
        const data = await apiRequest(`/units/search?search=${encodeURIComponent(queryText)}&requireResident=true`, { signal: controller.signal });
        if (!controller.signal.aborted) setUnitResults(data.units || data.data || []);
      } catch (error) {
        if (controller.signal.aborted) return;
        setUnitResults([]);
        showToast(error.message || "Unable to search units.", "error");
      } finally {
        if (!controller.signal.aborted) setIsSearchingUnits(false);
      }
    }, 250);

    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [unitSearch, isUnitDropdownOpen, step, showReview]);

  useEffect(() => {
    return () => {
      objectUrlsRef.current.forEach((objectUrl) => URL.revokeObjectURL(objectUrl));
      objectUrlsRef.current.clear();
    };
  }, []);

  function openCourierModal() {
    courierBaseline.current = ['', '', '', DEFAULT_COURIER_BADGE_COLOR];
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
    courierBaseline.current = [courier.courier_name || '', courier.courier_code || '', courier.contact_number || '', courier.badge_color || DEFAULT_COURIER_BADGE_COLOR];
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
    if (!canSaveCourier) return;
    setCourierModalError("");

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
    else if (!deliveryContact) errors.contact = 'Please enter a valid delivery person contact number';
    setCourierErrors(errors);
    if (Object.keys(errors).length) {
      if (errors.courier) courierDropdownRef.current?.querySelector('.courier-select-button')?.focus();
      else phoneDropdownRef.current?.querySelector('input')?.focus();
      return;
    }

    if (!selectedRoom) { setStep(1); return; }
    setStep(3);
  }

  function goToStep(target) {
    if (isFinishing || isExiting || isUploadingPhoto || isCheckingParcel || finishUnconfirmed || draft.loading || draft.error) return;
    if (target === 1) { setStep(1); return; }
    if (!selectedRoom || isLoadingRooms || roomLoadError) { setRoomSelectionError('Please select a parcel room.'); setStep(1); return; }
    if (target === 2) { continueToCourier(); return; }
    if (!selectedCourier || !deliveryContact) { setStep(2); continueToParcelDetails(); return; }
    setSessionParcels(current => current.map(parcel=>({...parcel,parcel_room_id:selectedRoom.id,parcel_room_name:selectedRoom.name})));
    setStep(3);
  }

  function selectUnit(unit) {
    setSelectedUnit(unit);
    setUnitSearch(unit.full_unit_code);
    setUnitResults([]);
    setIsUnitDropdownOpen(false);
    setUnitError('');
    setParcelFormError("");
  }

  async function uploadPhotoFile(file, previewUrl) {
    setParcelFormError("");
    setIsUploadingPhoto(true);
    setPhotoPreviewUrl(previewUrl);

    const formData = new FormData();
    formData.append("photo", file);

    try {
      const data = await apiRequest("/parcel-registration/photos", {
        method: "POST",
        body: formData,
        signal: AbortSignal.timeout(REGISTRATION_TIMEOUT)
      });
      if (photoPreviewUrl) {
        URL.revokeObjectURL(photoPreviewUrl);
        objectUrlsRef.current.delete(photoPreviewUrl);
      }
      setUploadedPhoto(data.photo || data);
    } catch (error) {
      setPhotoPreviewUrl(photoPreviewUrl);
      setParcelFormError(error.status === 0 ? 'The photo upload did not finish. Check your connection and try again.' : error.message || 'Photo upload failed. Please try again.');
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
    if (isUploadingPhoto || checkingParcel.current || finishUnconfirmed) return;
    if (!isIssuePhoto(file) || !file.size || file.size > 5 * 1024 * 1024) {
      setParcelFormError(`Choose a ${PHOTO_FORMATS} photo up to 5 MB.`);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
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

  function clearParcelEntry({ revokePhoto = true } = {}) {
    setSelectedUnit(null);
    setUnitSearch('');
    setUnitResults([]);
    setIsUnitDropdownOpen(false);
    setTrackingNumber('');
    setTrackingError('');
    setUnitError('');
    setParcelFormError('');
    clearPhoto({ revoke: revokePhoto });
  }

  function openFinishConfirmation() {
    if (canFinish) setIsFinishModalOpen(true);
  }

  async function addParcelToSession() {
    if (checkingParcel.current || finishUnconfirmed) return;
    setParcelFormError("");
    setTrackingError('');
    setUnitError('');
    if (sessionParcels.length >= 200) {
      setParcelFormError('Finish this batch of 200 parcels before starting another registration.');
      return;
    }
    const normalizedTrackingNumber = trackingNumber.trim();

    if (!selectedUnit) {
      setUnitError("Please select an existing unit first.");
      document.getElementById('registration-unit-number')?.focus();
      return;
    }

    if (!normalizedTrackingNumber) {
      setTrackingError("Tracking or barcode number is required.");
      document.getElementById('registration-tracking-number')?.focus();
      return;
    }
    if (normalizedTrackingNumber.length > 120 || /[\x00-\x1f\x7f]/.test(normalizedTrackingNumber)) {
      setTrackingError('Enter a tracking number with at most 120 characters and no control characters.');
      document.getElementById('registration-tracking-number')?.focus();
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
      setTrackingError("This tracking number is already in this session.");
      document.getElementById('registration-tracking-number')?.focus();
      return;
    }

    if (isUploadingPhoto) {
      setParcelFormError("Please wait until the parcel photo finishes uploading.");
      return;
    }

    checkingParcel.current = true;
    setIsCheckingParcel(true);
    try {
      await apiRequest('/parcel-registration/parcel-check', {
        method: 'POST',
        body: { courier_id: selectedCourierId, unit_id: selectedUnit.unit_id, tracking_number: normalizedTrackingNumber },
        signal: AbortSignal.timeout(REGISTRATION_TIMEOUT)
      });
    } catch (error) {
      if (error.code === 'TRACKING_ALREADY_EXISTS') {
        setTrackingError(error.message);
      } else if (error.code === 'UNIT_RESIDENT_UNAVAILABLE') {
        setUnitError(error.message);
      } else {
        setParcelFormError(error.status === 0 ? 'Could not check this parcel. Check your connection and try Add Parcel again.' : error.message);
      }
      return;
    } finally {
      checkingParcel.current = false;
      setIsCheckingParcel(false);
    }

    const nextParcel = {
      localId: createClientId(),
      unit: selectedUnit,
      unit_id: selectedUnit.unit_id,
      tracking_number: normalizedTrackingNumber,
      parcel_room_id: selectedRoom.id,
      parcel_room_name: selectedRoom.name,
      parcel_photo_url: uploadedPhoto?.parcel_photo_url || null,
      photoPreviewUrl
    };

    setSessionParcels((current) => [...current, nextParcel]);
    clearParcelEntry({ revokePhoto: false });
    setRoomSelectionError("");
  }

  function changeTrackingNumber(value) {
    setTrackingNumber(value);
    setTrackingError('');
  }

  function reviewParcels() {
    if (!canFinish) return;
    setReviewing(true);
  }

  function removeSessionParcel(localId) {
    if (finishUnconfirmed || finishing.current) return;
    setParcelIssue(current => current?.localId === localId ? null : current);
    setSessionParcels((current) => {
      const parcelToRemove = current.find((parcel) => parcel.localId === localId);

      if (parcelToRemove?.photoPreviewUrl) {
        URL.revokeObjectURL(parcelToRemove.photoPreviewUrl);
        objectUrlsRef.current.delete(parcelToRemove.photoPreviewUrl);
      }

      return current.filter((parcel) => parcel.localId !== localId);
    });
  }

  function correctSessionParcel(parcel) {
    if (hasParcelEntry || isUploadingPhoto || checkingParcel.current || finishUnconfirmed) return;
    setSessionParcels(current => current.filter(item => item.localId !== parcel.localId));
    setSelectedUnit(parcelIssue?.field === 'unit' ? null : parcel.unit);
    setUnitSearch(parcel.unit.full_unit_code);
    setTrackingNumber(parcel.tracking_number);
    setUploadedPhoto(parcel.parcel_photo_url ? { parcel_photo_url: parcel.parcel_photo_url } : null);
    setPhotoPreviewUrl(parcel.photoPreviewUrl);
    if (parcelIssue?.field === 'unit') setUnitError(parcelIssue.message);
    else if (parcelIssue?.field === 'tracking') setTrackingError(parcelIssue.message);
    else setParcelFormError(parcelIssue?.message || '');
    setParcelIssue(null);
    setReviewing(false);
  }

  async function finishRegistration() {
    if (finishing.current) return;
    if (!canFinish && !finishAttempt.current) return;

    finishing.current = true;
    setIsFinishing(true);
    try {
      if (!finishAttempt.current) {
        finishAttempt.current = {
          request_id: createClientId(),
          draft_version: draft.version.current,
          courier_id: selectedCourierId,
          delivery_person_contact: deliveryContact,
          parcels: sessionParcels.map((parcel) => ({
            unit_id: parcel.unit_id,
            tracking_number: parcel.tracking_number,
            parcel_room_id: parcel.parcel_room_id,
            ...(parcel.parcel_photo_url ? { parcel_photo_url: parcel.parcel_photo_url } : {})
          }))
        };
      }
      const data = await apiRequest("/parcel-registration/sessions", {
        method: "POST",
        body: finishAttempt.current,
        signal: AbortSignal.timeout(REGISTRATION_TIMEOUT)
      });

      if ((data.registered_count ?? data.parcels?.length) !== finishAttempt.current.parcels.length) {
        showUnconfirmedRegistration();
        return;
      }
      draft.completed(data.draft_version ?? draft.version.current + 1);
      finishAttempt.current = null;
      setFinishUnconfirmed(false);
      setParcelIssue(null);

      sessionParcels.forEach((parcel) => {
        if (parcel.photoPreviewUrl) {
          URL.revokeObjectURL(parcel.photoPreviewUrl);
          objectUrlsRef.current.delete(parcel.photoPreviewUrl);
        }
      });

      setSessionParcels([]);
      setSelectedCourierId("");
      setDeliveryCountry('MY');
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
      if (error.status === 0 || error.status >= 500 || ['AbortError', 'TimeoutError'].includes(error.name)) {
        showUnconfirmedRegistration();
        return;
      }
      finishAttempt.current = null;
      setFinishUnconfirmed(false);
      const affectedParcel = sessionParcels.find(parcel => parcel.tracking_number === error.errors?.tracking_number);
      if (affectedParcel) {
        const field = ['UNIT_NOT_FOUND', 'UNIT_RESIDENT_UNAVAILABLE'].includes(error.code) ? 'unit'
          : error.code === 'INVALID_PARCEL_PHOTO' ? 'photo' : 'tracking';
        setParcelIssue({ localId: affectedParcel.localId, field, message: error.message });
      }
      showToast(error.message || "Unable to finish registration.", "error");
      setIsFinishModalOpen(false);
      if (['PARCEL_ROOM_NOT_FOUND', 'PARCEL_ROOM_INACTIVE'].includes(error.code)) {
        const rooms = await loadRooms();
        if (rooms && !rooms.some(room => room.id === selectedRoomId)) {
          setRoomSelectionError('This parcel room is no longer available. Select another active room to continue.');
          setStep(1);
        }
      }
    } finally {
      finishing.current = false;
      setIsFinishing(false);
    }
  }

  function showUnconfirmedRegistration() {
    setFinishUnconfirmed(true);
  }

  if (user?.role !== "GUARD") {
    return (
      <ProtectedLayout hideTopActions>
        <section className="parcel-registration-page">
          <div className="access-denied-card animate-rise">
            <h1>Access denied</h1>
            <p>Parcel registration is only available for Guard accounts.</p>
            <button className="dark-action-button compact-action" type="button" onClick={() => navigate("/profile")}>
              Back to Profile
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
          <ToastCard className="parcel-toast" tone={toast.type} message={toast.message} onClose={() => setToast(null)} closeLabel="Close message" />
        )}

        <ParcelRegistrationHeader step={step} onBack={() => step === 1 ? requestExit() : goToStep(step - 1)} onExit={requestExit}
          onStep={goToStep} disabled={draft.loading || Boolean(draft.error) || isFinishing || isExiting || isCheckingParcel || finishUnconfirmed} exitDisabled={isFinishing || isExiting || isCheckingParcel || finishUnconfirmed} />

        {draft.loading ? <div className="registration-draft-state"><LoadingSkeleton label="Loading registration" /></div> : draft.error ? <RequestError message={draft.error} onRetry={draft.retry} /> : step === 1 ? (
          <ParcelRegistrationRoomStep rooms={activeRooms} value={selectedRoomId} headingRef={stepHeadingRef} pickerRef={roomSelectRef}
            disabled={isLoadingRooms || Boolean(roomLoadError)} error={roomSelectionError}
            describedBy={roomSelectionError ? 'registration-room-error' : 'registration-room-state'}
            onChange={id => { setSelectedRoomId(id); setRoomSelectionError(''); }} onContinue={continueToCourier}>
            <small className={isLoadingRooms ? "sr-only" : undefined} id="registration-room-state" role={roomLoadError ? 'alert' : 'status'}>{isLoadingRooms ? 'Loading active parcel rooms...' : roomLoadError || (activeRooms.length === 0 ? 'No active parcel rooms available. Please ask Admin to create or activate a room.' : '')}</small>
            {(roomLoadError || (!isLoadingRooms && activeRooms.length === 0)) && <button type="button" className="registration-room-retry" onClick={loadRooms}>Try Again</button>}
            <AuthFieldError id="registration-room-error" message={roomSelectionError} />
          </ParcelRegistrationRoomStep>
        ) : step === 2 ? (
          <ParcelRegistrationCourierStep headingRef={stepHeadingRef} courierDropdownRef={courierDropdownRef} phoneDropdownRef={phoneDropdownRef}
            selectedCourier={selectedCourier} couriers={couriers} courierErrors={courierErrors}
            isCourierDropdownOpen={isCourierDropdownOpen} isLoadingCouriers={isLoadingCouriers}
            deliveryCountry={deliveryCountry} deliveryPhoneNumber={deliveryPhoneNumber}
            onToggleCourier={() => setIsCourierDropdownOpen(current => !current)}
            onSelectCourier={id => {
              setSelectedCourierId(id);
              setIsCourierDropdownOpen(false);
              setCourierErrors(current => ({ ...current, courier: '' }));
            }}
            onEditCourier={openEditCourierModal} onAddCourier={openCourierModal}
            onPhoneChange={(country, number) => {
              setDeliveryCountry(country); setDeliveryPhoneNumber(number);
              setCourierErrors(current => ({ ...current, contact: '' }));
            }}
            onBack={() => setStep(1)} onContinue={continueToParcelDetails}
            continueDisabled={!selectedCourier || !deliveryContact || !selectedRoom || isLoadingRooms || Boolean(roomLoadError)} />
        ) : showReview ? (
          <section className="parcel-details-stage registration-review-stage">
            <RegistrationParcelList parcels={sessionParcels} canFinish={canFinish} onRemove={removeSessionParcel}
              parcelIssue={parcelIssue} onCorrect={correctSessionParcel}
              headingRef={stepHeadingRef} onBack={() => setReviewing(false)} onFinish={openFinishConfirmation} />
          </section>
        ) : (
          <ParcelRegistrationDetailsStep animate={!mobile} selectedRoom={selectedRoom} selectedCourier={selectedCourier} deliveryContact={deliveryContact}
            headingRef={stepHeadingRef} unitDropdownRef={unitDropdownRef} unitSearch={unitSearch} unitResults={unitResults}
            isUnitDropdownOpen={isUnitDropdownOpen} isSearchingUnits={isSearchingUnits} unitError={unitError}
            onUnitFocus={() => setIsUnitDropdownOpen(true)}
            onUnitSearch={value => {
              setUnitSearch(value);
              setUnitError('');
              setIsUnitDropdownOpen(true);
              if (selectedUnit?.full_unit_code !== value) setSelectedUnit(null);
            }}
            onSelectUnit={selectUnit} trackingNumber={trackingNumber} trackingError={trackingError} onTrackingChange={changeTrackingNumber}
            dateTimeParts={dateTimeParts} parcelFormError={parcelFormError} addParcelToSession={addParcelToSession}
            addDisabled={!canAddParcel}
            fileInputRef={fileInputRef} handlePhotoChange={handlePhotoChange} onPhotoDrop={useGuidedPhoto} photoPreviewUrl={photoPreviewUrl}
            photoPath={uploadedPhoto?.parcel_photo_url} isCheckingParcel={isCheckingParcel}
            isUploadingPhoto={isUploadingPhoto} openCamera={openCamera} onClearPhoto={clearPhoto}
            sessionParcels={sessionParcels} canFinish={canFinish} removeSessionParcel={removeSessionParcel}
            hasParcelEntry={hasParcelEntry} onClearEntry={clearParcelEntry} parcelIssue={parcelIssue} onCorrect={correctSessionParcel}
            mobile={mobile} onReview={reviewParcels}
            reviewDisabled={!canFinish}
            onEditSummary={() => goToStep(1)} onFinish={openFinishConfirmation} />
        )}

        {isCourierModalOpen && (
          <ModalBackdrop className="modal-backdrop parcel-modal-backdrop" onClose={() => setIsCourierModalOpen(false)} disabled={isSavingCourier} mobileForm>
            <form className="parcel-small-modal animate-modal" data-unsaved-changes={courierDirty} data-unsaved-busy={isSavingCourier} role="dialog" aria-modal="true" aria-labelledby="courier-modal-title" onSubmit={saveCourier}>
              <header>
                <div>
                  <h2 id="courier-modal-title">{courierModalMode === "edit" ? "Edit Courier Company" : "Add New Courier Company"}</h2>
                  <p>
                    {courierModalMode === "edit"
                      ? "Update courier details used during parcel registration."
                      : "Create a new courier company if it is not in the list."}
                  </p>
                </div>
                <button type="button" onClick={event => { if (!blockUnsavedDismissal(event.currentTarget.closest('form'))) setIsCourierModalOpen(false); }} aria-label="Close modal">
                  <X size={18} />
                </button>
              </header>

              <div className="parcel-small-modal-body mobile-form-fields">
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
                <button className="parcel-secondary-button" type="button" disabled={isSavingCourier} onClick={() => setIsCourierModalOpen(false)}>
                  Cancel
                </button>
                <button data-unsaved-save className="parcel-primary-button compact" type="submit" disabled={!canSaveCourier} aria-busy={isSavingCourier}>
                  <Check size={16} /> {courierModalMode === "edit" ? "Save Courier Company" : "Add Courier Company"}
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
          <ModalBackdrop className="modal-backdrop parcel-modal-backdrop" onClose={() => setIsFinishModalOpen(false)} disabled={isFinishing || finishUnconfirmed}>
            <div className="finish-session-modal animate-modal" role="alertdialog" aria-modal="true" aria-labelledby="finish-session-title">
              <img className="registration-confirm-art" src={finishArt} alt="" />
              <h2 id="finish-session-title">{finishUnconfirmed ? 'Registration status unconfirmed' : 'Finish this courier session?'}</h2>
              <p role={finishUnconfirmed ? 'status' : undefined}>{finishUnconfirmed
                ? "We couldn't confirm that the parcels were saved. Check again to retry safely without registering them twice."
                : 'The parcels will be saved and residents will be notified.'}</p>
              <div className="finish-session-summary">
                {sessionParcels.length} parcel{sessionParcels.length === 1 ? "" : "s"} ready to save
              </div>
              <div className="finish-session-actions">
                {!finishUnconfirmed && <button className="parcel-secondary-button" type="button" disabled={isFinishing} onClick={() => {
                  setIsFinishModalOpen(false);
                  if (showReview) setReviewing(false);
                }}>
                  Keep Adding
                </button>}
                <button className="finish-registration-button" type="button" onClick={finishRegistration} aria-busy={isFinishing} disabled={isFinishing || (!finishUnconfirmed && !canFinish)}>
                  {isFinishing ? 'Finishing registration...' : finishUnconfirmed ? 'Check Again' : 'Yes, finish & notify'}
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
