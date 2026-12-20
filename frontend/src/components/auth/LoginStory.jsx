import { memo, useEffect, useRef, useState } from "react";
import { Bell, Box, Building2, Check, QrCode } from "lucide-react";
import { startLoginPreview } from "../../utils/loginPreview.js";
import { LoginPreviewNavigation, LoginPreviewScreens } from "./LoginPreviewScreens.jsx";
import { ResidentCollectionCountdown } from "../collection/ResidentCollectionSummary.jsx";
import { DemoParcelNotice, DemoQrPattern } from "../landing/DemoParcelPreview.jsx";

// The supplied animation is decorative, isolated from authentication and real parcel data.
export const LoginStory = memo(function LoginStory() {
  const rootRef = useRef(null);
  const [roomSelected, setRoomSelected] = useState(false);
  const [courierPhase, setCourierPhase] = useState("empty");
  const [detailsPhase, setDetailsPhase] = useState("empty");
  const [previewSelected, setPreviewSelected] = useState(false);
  const [previewPhotoReady, setPreviewPhotoReady] = useState(false);
  const [previewQrSeconds, setPreviewQrSeconds] = useState(82);
  useEffect(() => {
    const root = rootRef.current;
    const stage = root.querySelector(".pr-demo-stage");
    // Fit the whole desktop composition without rearranging its layers.
    const previewResize = new ResizeObserver(([{ contentRect }]) => {
      const scale = Math.min(1, contentRect.width / 632, contentRect.height / 468);
      stage.style.setProperty("--login-scene-scale", String(scale));
    });
    previewResize.observe(stage);
    let world,stop,cancelled = false;
    // Load the 3D renderer only on login, not in the authenticated dashboard bundle.
    import("../../utils/loginWorld.js").then(({ createDeliveryWorld }) => {
      if (cancelled) return;
      world = createDeliveryWorld(root.querySelector("#delivery-canvas"), root.querySelector(".pr-world-fallback"));
      stop = startLoginPreview(root, world, setRoomSelected, setCourierPhase, setDetailsPhase,
        setPreviewSelected, setPreviewPhotoReady, setPreviewQrSeconds);
    }).catch(() => {
      if (cancelled) return;
      root.querySelector("#delivery-canvas").hidden = true;
      root.querySelector(".pr-world-fallback").style.display = "flex";
    });
    return () => {cancelled = true;previewResize.disconnect();stop?.();world?.dispose();};
  }, []);
  return (
    <div ref={rootRef} className="login-story-root workspace-theme-surface" aria-hidden="true">
      <section className="pr-story" aria-labelledby="story-title">
        <div className="pr-story-copy"><h1 id="story-title">Smarter parcels,<br />{' '}Simpler living.</h1><p>Track deliveries, stay informed, and collect parcels with ease.<br /> Everything you need, all in one place.</p></div>
        <div className="pr-product-demo" id="product-demo" aria-label="Animated Parcel Nexus preview">
          <div className="pr-demo-stage" data-scene="-1">
            <div className="pr-delivery-world" aria-hidden="true">
              <canvas id="delivery-canvas"></canvas>
              <div className="pr-world-fallback"><Building2 aria-hidden="true" /><span className="pr-fallback-route"></span><Box aria-hidden="true" /><span className="pr-fallback-route"></span><Bell aria-hidden="true" /></div>
              <div className="pr-world-label pr-lobby-label"><Box aria-hidden="true" />Parcel Room A</div>
              <div className="pr-world-status"><span><Check aria-hidden="true" /></span><div><strong>A delivery is on its way.</strong><small>Courier → parcel room → you</small></div></div>
            </div>
            <div className="pr-system-stage">
            <div className="pr-back-sheet" aria-hidden="true"></div>
            <div className="pr-workspace" aria-hidden="true">
              <LoginPreviewNavigation />
              <div className="pr-workspace-main">
                <LoginPreviewScreens roomSelected={roomSelected} courierPhase={courierPhase} detailsPhase={detailsPhase}
                  previewSelected={previewSelected} previewPhotoReady={previewPhotoReady} />
              </div>
            </div>
            <DemoParcelNotice />
            <div className="pr-activity-float"><span className="pr-activity-icon"><Bell /></span><div><strong data-preview-notice-title /><small data-preview-notice-body /></div></div>
            <div className="pr-qr-float">
              <div className="pr-qr-header"><span className="pr-little-brand"><QrCode />Collection pass</span></div>
              <div className="pr-qr-pattern"><DemoQrPattern id="sample-qr" /><span className="pr-scan-line" aria-hidden="true" /><span className="pr-qr-demo-label">Demo</span></div>
              <ResidentCollectionCountdown secondsLeft={previewQrSeconds} />
            </div>
            </div>
          </div>

        </div>
      </section>
    </div>);

});

