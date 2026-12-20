import { Spinner } from '../components/common/Spinner.jsx';
import { BrowserQRCodeReader } from "@zxing/browser";
import {
  AlertTriangle,
  ArrowLeft,
  Flashlight,
  FlashlightOff,
  RefreshCw,
  ScanLine
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useAuth } from "../context/AuthContext.jsx";
import { useGuardCollections } from '../context/GuardCollectionsContext.jsx';
import { useWorkspaceTheme } from "../hooks/useWorkspaceTheme.js";
import { verifyGuardCollection } from "../services/api.js";
import { guardCollectionError } from "../utils/guardCollectionVerification.js";
import { navigate } from "../utils/navigation.js";
import { createKeyboardScanner } from "../utils/keyboardScanner.js";

const VERIFY_REQUEST_TIMEOUT = 15000;

function cameraErrorMessage(error) {
  if (error?.name === "NotAllowedError" || error?.name === "SecurityError") {
    return "Camera permission was denied. Allow camera access in your browser settings and try again.";
  }

  if (error?.name === "NotFoundError" || error?.name === "DevicesNotFoundError") {
    return "No camera is available on this device.";
  }

  if (error?.name === "NotReadableError" || error?.name === "TrackStartError") {
    return "The camera is being used by another application. Close it and try again.";
  }

  if (error?.name === "VideoPlaybackError") {
    return "Camera access was granted, but Safari could not start the live preview. Tap Try Again to start it.";
  }

  return "Unable to start the camera. Check browser permissions and try again.";
}

function stopMediaStream(stream) {
  stream?.getTracks?.().forEach((track) => track.stop());
}

async function startVideoPreview(video, stream) {
  if (!video) {
    const error = new Error("Camera preview is unavailable.");
    error.name = "VideoPlaybackError";
    throw error;
  }

  video.autoplay = true;
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute("autoplay", "");
  video.setAttribute("muted", "");
  video.setAttribute("playsinline", "");
  video.srcObject = stream;

  try {
    await video.play();
  } catch (playbackError) {
    const error = new Error("Camera playback failed.");
    error.name = "VideoPlaybackError";
    error.cause = playbackError;
    throw error;
  }
}

function videoTrackSupportsTorch(track) {
  if (!track || typeof track.getCapabilities !== "function") {
    return false;
  }

  try {
    return track.getCapabilities()?.torch === true;
  } catch (capabilityError) {
    return false;
  }
}

export function GuardVerifyCollectionPage() {
  const { user } = useAuth();
  useWorkspaceTheme(user.user_id);
  const collections = useGuardCollections();
  const videoRef = useRef(null);
  const controlsRef = useRef(null);
  const streamRef = useRef(null);
  const videoTrackRef = useRef(null);
  const verifyingRef = useRef(false);
  const retryVerificationRef = useRef(null);
  const verifyTokenRef = useRef(null);
  const [manualCode, setManualCode] = useState("");
  const [scanSession, setScanSession] = useState(0);
  const [status, setStatus] = useState("starting");
  const [error, setError] = useState("");
  const [hasTorch, setHasTorch] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  useEffect(() => {
    let isCancelled = false, interrupted = false, starting = false;
    let pageSuspended = false, windowBlurred = false;
    let verificationRequest;
    const video = videoRef.current;
    const reader = new BrowserQRCodeReader(undefined, { delayBetweenScanAttempts: 250 });
    const keyboardScanner = createKeyboardScanner();

    function releaseCamera() {
      controlsRef.current?.stop?.();
      controlsRef.current = null;
      stopMediaStream(streamRef.current);
      streamRef.current = null;
      videoTrackRef.current = null;

      if (video) {
        video.pause();
        video.srcObject = null;
      }
    }

    async function verifyToken(token, controls) {
      if (!token || verifyingRef.current || isCancelled) {
        return;
      }

      verifyingRef.current = true;
      keyboardScanner.reset();
      retryVerificationRef.current = null;
      controls?.stop();
      releaseCamera();
      setStatus("verifying");
      setError("");

      try {
        verificationRequest = new AbortController();
        const timeout = window.setTimeout(() => verificationRequest.abort(), VERIFY_REQUEST_TIMEOUT);
        let response;
        try {
          response = await verifyGuardCollection(token, { signal: verificationRequest.signal });
        } finally {
          window.clearTimeout(timeout);
        }

        if (!isCancelled) {
          navigate('/parcels');
          collections.track(response);
        }
      } catch (requestError) {
        if (!isCancelled) {
          // Explicit retry retrieves the same initiated session when its acknowledgement was lost.
          // Keep the retry token in memory only.
          const timedOut = requestError.name === 'AbortError' || requestError.name === 'TimeoutError';
          if (timedOut || requestError.status === 0 || requestError.status >= 500) {
            retryVerificationRef.current = () => {
              verifyingRef.current = false;
              void verifyToken(token);
            };
          }
          setError(timedOut ? 'Verification took too long. Check your connection and refresh verification.'
            : guardCollectionError(requestError, { scanning: true }));
          setStatus("error");
        }
      }
    }

    async function startScanner() {
      if (isCancelled || starting || verifyingRef.current) return;
      if (document.visibilityState === "hidden" || pageSuspended || windowBlurred) {
        interrupted = true;
        setStatus("camera-paused");
        return;
      }

      interrupted = false;
      starting = true;
      setStatus("starting");
      setError("");
      setHasTorch(false);
      setTorchOn(false);
      verifyingRef.current = false;
      retryVerificationRef.current = null;

      if (!navigator.mediaDevices?.getUserMedia) {
        starting = false;
        setStatus("camera-error");
        setError("Camera scanning is not supported by this browser.");
        return;
      }

      let stream;

      try {
        stream = await navigator.mediaDevices.getUserMedia(
          {
            audio: false,
            video: {
              facingMode: { ideal: "environment" },
              width: { ideal: 1280 },
              height: { ideal: 720 }
            }
          }
        );

        if (isCancelled || interrupted || verifyingRef.current) {
          stopMediaStream(stream);
          return;
        }

        streamRef.current = stream;
        const activeVideoTrack = stream.getVideoTracks()[0] || null;
        videoTrackRef.current = activeVideoTrack;

        await startVideoPreview(video, stream);

        if (isCancelled || interrupted || verifyingRef.current) {
          stopMediaStream(stream);
          return;
        }

        setHasTorch(videoTrackSupportsTorch(activeVideoTrack));

        const controls = await reader.decodeFromStream(
          stream,
          video,
          (scanResult, _scanError, activeControls) => {
            if (scanResult && !isCancelled && !interrupted) {
              verifyToken(scanResult.getText()?.trim(), activeControls);
            }
          }
        );

        if (isCancelled || interrupted || verifyingRef.current) {
          controls.stop();
          return;
        }

        controlsRef.current = controls;
        if (!verifyingRef.current) {
          setStatus("scanning");
        }
      } catch (cameraError) {
        if (isCancelled || verifyingRef.current) { stopMediaStream(stream); return; }
        stopMediaStream(stream || streamRef.current);
        releaseCamera();

        if (!isCancelled && !interrupted) {
          setStatus("camera-error");
          setError(cameraErrorMessage(cameraError));
        }
      } finally {
        starting = false;
        // Finish releasing an interrupted start before opening another stream.
        if (interrupted && !isCancelled && !verifyingRef.current
          && document.visibilityState !== "hidden" && !pageSuspended && !windowBlurred) {
          void startScanner();
        }
      }
    }

    function pauseScanner() {
      interrupted = true;
      keyboardScanner.reset();
      releaseCamera();
      setHasTorch(false);
      setTorchOn(false);
      if (!verifyingRef.current) setStatus("camera-paused");
    }
    function resumeScanner() {
      if (interrupted && !verifyingRef.current) void startScanner();
    }
    function onVisibilityChange() {
      if (document.visibilityState === "hidden") pauseScanner();
      else resumeScanner();
    }
    function onPageHide() { pageSuspended = true; pauseScanner(); }
    function onPageShow() { pageSuspended = false; resumeScanner(); }
    function onBlur() { windowBlurred = true; pauseScanner(); }
    function onFocus() { windowBlurred = false; resumeScanner(); }
    function onScannerKey(event) {
      if (isCancelled || interrupted
        || document.visibilityState === "hidden" || pageSuspended || windowBlurred) {
        keyboardScanner.reset();
        return;
      }
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) {
        keyboardScanner.reset();
        return;
      }
      const token = keyboardScanner.read(event, performance.now());
      if (!token) return;
      event.preventDefault();
      event.stopPropagation();
      void verifyToken(token);
    }

    verifyTokenRef.current = verifyToken;
    void startScanner();
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    window.addEventListener("keydown", onScannerKey, true);

    return () => {
      isCancelled = true;
      verificationRequest?.abort();
      verifyTokenRef.current = null;
      retryVerificationRef.current = null;
      keyboardScanner.reset();
      releaseCamera();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("keydown", onScannerKey, true);
    };
  }, [scanSession]);

  function resetScanner() {
    controlsRef.current?.stop?.();
    controlsRef.current = null;
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    videoTrackRef.current = null;

    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }

    verifyingRef.current = false;
    setStatus("starting");
    setScanSession((current) => current + 1);
  }

  async function toggleTorch() {
    const activeTrack = videoTrackRef.current;

    if (!videoTrackSupportsTorch(activeTrack)) {
      setHasTorch(false);
      setTorchOn(false);
      return;
    }

    try {
      const nextTorchState = !torchOn;
      await activeTrack.applyConstraints({
        advanced: [{ torch: nextTorchState }]
      });
      setTorchOn(nextTorchState);
    } catch (torchError) {
      setHasTorch(false);
      setTorchOn(false);
    }
  }

  const scannerUnavailable = ["error", "camera-error"].includes(status);

  function submitManualCode(event) {
    event.preventDefault();
    const token = manualCode.trim();
    if (!token || status === "verifying" || !verifyTokenRef.current) return;
    if (status === "error") verifyingRef.current = false;
    setManualCode("");
    void verifyTokenRef.current(token);
  }

  function closeScanner() {
    controlsRef.current?.stop?.();
    stopMediaStream(streamRef.current);
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
    navigate("/dashboard");
  }

  return (
    <div className="guard-verify-shell workspace-theme-surface">
      <header className="verify-fullscreen-header" aria-label="Collection verification header">
        <button type="button" onClick={closeScanner} aria-label="Back to Guard Dashboard" title="Back to Guard Dashboard"><ArrowLeft size={20} /></button>
        <h1>Collection Verification</h1>
      </header>
      <main className="guard-verify-page">
        {import.meta.env.DEV && <form className="collection-test-code" onSubmit={submitManualCode}>
          <label htmlFor="guard-test-qr-code">QR code (local testing)</label>
          <input id="guard-test-qr-code" placeholder="Paste the resident QR code" value={manualCode}
            onChange={event => setManualCode(event.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} />
          <button type="submit" className="parcel-resident-report" disabled={!manualCode.trim() || status === "verifying"}>Verify Code</button>
        </form>}

        {scannerUnavailable && <section className="verify-result-card error" role="alert">
            <span className="verify-result-icon"><AlertTriangle size={34} /></span>
            <h2>{status === "camera-error" ? "Camera unavailable" : "QR verification failed"}</h2>
            <p>{error}</p>
            {retryVerificationRef.current && <button type="button" onClick={() => retryVerificationRef.current?.()}><RefreshCw size={17} /> Refresh Verification</button>}
            <button type="button" onClick={resetScanner}><ScanLine size={17} /> {retryVerificationRef.current ? "Scan Another QR" : "Try Again"}</button>
          </section>}
          <div className="verify-scanner-viewport" hidden={scannerUnavailable}>
            <section className="verify-camera-card" aria-label="Collection QR scanner" data-state={status}>
              <video
                ref={videoRef}
                muted
                playsInline
                autoPlay
                aria-label="QR scanner camera preview"
              />
              <div className="verify-scan-frame" aria-hidden="true">
                <span className="verify-scan-corner top-left" />
                <span className="verify-scan-corner top-right" />
                <span className="verify-scan-corner bottom-left" />
                <span className="verify-scan-corner bottom-right" />
              </div>
              {(status === "starting" || status === "verifying") && (
                <Spinner label={status === "verifying" ? "Starting verification" : "Starting camera"} />
              )}
              {hasTorch && <div className="verify-camera-actions">
                <button type="button" onClick={toggleTorch} aria-pressed={torchOn} aria-label={torchOn ? "Torch On" : "Torch Off"} title={torchOn ? "Turn torch off" : "Turn torch on"}>
                  {torchOn ? <FlashlightOff size={20} /> : <Flashlight size={20} />}
                </button>
              </div>}
            </section>
          </div>
      </main>
    </div>
  );
}
