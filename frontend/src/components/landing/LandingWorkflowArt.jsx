import { ArrowLeft, Bell, Mail } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ResidentCollectionCountdown } from '../collection/ResidentCollectionSummary.jsx';

function DemoQr() {
  const modules = Array.from({ length: 33 * 33 }, (_, i) => {
    const x = i % 33, y = Math.floor(i / 33);
    if ((y < 9 && (x < 9 || x >= 24)) || (y >= 24 && x < 9)) return '';
    // Decorative only: no format information or encoded payload.
    return ((i * 137 + (i ^ (i >> 4)) * 1877) % 997) < 435 ? `M${x + 3} ${y + 3}h1v1h-1z` : '';
  }).join('');
  return <g className="pn-art-qr">
    <path className="pn-art-qr-modules" d={modules} />
    {[[3, 3], [29, 3], [3, 29]].map(([x, y]) => <path key={`${x},${y}`}
      className="pn-art-qr-modules" transform={`translate(${x} ${y})`} fillRule="evenodd"
      d="M0 0h7v7H0zM1 1v5h5V1zM2 2h3v3H2z" />)}
    <rect className="pn-art-badge" x="14" y="17" width="11" height="5" rx="1" />
    <text className="pn-art-demo-label" x="19.5" y="20.55" textAnchor="middle">DEMO</text>
  </g>;
}

function RegisterIllustration() {
  return <>
    <path className="pn-art-shadow" d="m120 184 93 47 91-42 22-4q10 0 4 7l-98 50q-14 5-26-1l-87-44Z" />
    <g className="pn-register-carton">
      <path fill="url(#pn-art-carton-side)" d="m109 109 94 46 96-46v77l-96 47-94-47Z" />
      <path fill="#d59755" d="m203 155 96-46v77l-96 47Z" />
      <path fill="url(#pn-art-carton-top)" d="m109 109 95-46 95 46-96 46Z" />
      <path fill="#ffe8bd" stroke="none" d="m150 89 94 46 20-9-94-46Zm94 46 20-9v29l-5 1-4 6-5-1-6 5Z" />
      <path fill="none" stroke="#fff2d4" opacity=".6" d="m111 110 92 45 94-45m-94 45v76" />
      <g transform="translate(123 130) skewY(26)">
        <rect className="pn-art-paper" width="61" height="35" rx="3" />
        <path className="pn-art-barcode" d="M6 5v19m4-19v19m4-19v19m4-19v19m4-19v19m4-19v19m5-19v19m4-19v19m4-19v19m4-19v19m4-19v19m4-19v19m4-19v19" />
        <path stroke="var(--workspace-muted)" opacity=".5" strokeWidth="2.5" d="M17 29h28" />
        <rect className="pn-art-paper" y="41" width="33" height="13" rx="2" />
        <path stroke="var(--workspace-muted)" opacity=".5" d="M3 45h26M3 48h21M3 51h14" />
        <path className="pn-art-scan-line" d="M-3 15h67" />
      </g>
    </g>
    <g className="pn-art-scanner">
      <path className="pn-art-beam" d="M96 70 116 59 185 172 121 141Z" />
      <path className="pn-art-depth" d="M52 57 83 69q3 3 1 10l-8 22-5 23q-1 4 3 8 3 4-3 8-6 4-12 1l-12-6q-10-5-7-15l11-38q3-9-1-16Z" />
      <path className="pn-art-top" d="M57 62 75 71q3 4 0 10l-7 20-5 22q-2 6 2 10-3 4-9 1l-9-5q-4-2-2-8l11-39q4-11 1-20Z" />
      <path fill="var(--workspace-muted)" d="m77 83 8 2-4 14q-2 6-7 4l-3-2Z" />
      <path className="pn-art-top" d="M39 48q0-10 10-16l20-11q7-4 15 0l36 17-26 46-44-21Q39 58 39 48Z" />
      <path fill="var(--workspace-border)" d="m39 48 53 26 2 10-44-21Q39 58 39 48Z" />
      <path fill="none" stroke="var(--workspace-surface)" opacity=".8" d="M48 37q-7 5-7 11l47 22" />
      <path className="pn-art-depth" d="m85 53 29-16q8-4 12 2l1 25q0 7-7 11L94 89q-10 4-10-6Z" />
      <path fill="var(--workspace-border)" stroke="var(--workspace-ink)" strokeWidth=".7" d="m92 56 27-15q4-2 4 3v19q0 5-5 8L95 84q-6 3-6-3V63q0-4 3-7Z" />
      <path fill="var(--workspace-muted)" stroke="none" d="m97 60 21-12v13q0 4-4 6L95 78V64q0-2 2-4Z" />
      <path fill="var(--workspace-border)" stroke="none" opacity=".6" d="m99 62 16-9v3l-16 9Z" />
      <path fill="var(--workspace-border)" d="m57 35 9-5q4-2 8 0l2 1q2 1-1 3l-10 6q-4 2-8 0t0-5Z" />
    </g>
  </>;
}

function NotifyIllustration() {
  return <div className="pn-notify-art" aria-hidden="true">
    {[[Bell, 'Just now', 'Ready at Parcel Room A.'], [Mail, 'Email', 'Your parcel is ready at Parcel Room A.']].map(([Icon, label, message]) => (
      <div className="pn-art-notice" key={label}>
        <div><Icon size={17} /><strong>Parcel Nexus</strong><span>{label}</span></div>
        <strong>Parcel ready for collection</strong>
        <p>{message}</p>
      </div>
    ))}
  </div>;
}

function VerifyIllustration({ visible }) {
  const [seconds, setSeconds] = useState(118);
  useEffect(() => {
    if (!visible || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const end = Date.now() + 118000;
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [visible]);

  return <div className="pn-verify-phone" aria-hidden="true">
    <div className="pn-verify-header"><ArrowLeft size={14} /><strong>Parcel Collection</strong></div>
    <span>Show this QR code to the guard at the parcel room.</span>
    <div className="pn-verify-pass">
      <svg viewBox="0 0 39 39" className="pn-verify-qr"><DemoQr /></svg>
      <ResidentCollectionCountdown secondsLeft={seconds} expired={seconds === 0} />
    </div>
  </div>;
}

function CollectIllustration() {
  const original = '/landing/collect-handoff.jpg';
  return <svg className="pn-collect-handoff" viewBox="0 0 2336 1752" role="img"
    aria-label="The guard hands the parcel to the resident, then a green check confirms collection.">
    <defs>
      <clipPath id="pn-collect-room"><path transform="scale(1.66857)" d="M214 655Q215 648 256 627L257 317 683 116 702 127V247L720 253 731 251 733 426 756 421 808 450 808 473 844 457 850 440Q837 430 846 411L845 390Q844 377 857 379L886 383Q918 399 901 442L958 483Q969 492 963 503L953 523V548L1164 647Q1174 653 1173 665V690Q1172 705 1155 714L716 915Q686 930 652 921L236 713Q211 703 211 685Z" /></clipPath>
      <clipPath id="pn-collect-parcel"><path d="m1148 754 105-50 96 47-1 104-100 46-103-48Z" /></clipPath>
      <clipPath id="pn-collect-confirmation"><path d="M1285 667l-6-31a68 68 0 1 1 37 16Zm77-156 7-29 16 1-4 26Zm25 7 27-24 9 12-24 25Zm14 16 29-5 3 15-30 6Z" /></clipPath>
    </defs>
    <image className="pn-collect-room" href="/landing/collect-handoff-plate.jpg" width="2336" height="1752" clipPath="url(#pn-collect-room)" />
    <g className="pn-collect-parcel"><image href={original} width="2336" height="1752" clipPath="url(#pn-collect-parcel)" /></g>
    <g className="pn-collect-confirmation"><image href={original} width="2336" height="1752" clipPath="url(#pn-collect-confirmation)" /></g>
    <image className="pn-collect-finished" href={original} width="2336" height="1752" clipPath="url(#pn-collect-room)" />
    <image className="pn-collect-final-check" href={original} width="2336" height="1752" clipPath="url(#pn-collect-confirmation)" />
  </svg>;
}

export function LandingWorkflowArt({ step, run, visible }) {
  if (step === 1) return <NotifyIllustration key={run} />;
  if (step === 2) return <VerifyIllustration key={run} visible={visible} />;
  if (step === 3) return <CollectIllustration key={run} />;
  return <svg key={run} className="pn-isometric" viewBox="0 0 400 294" aria-hidden="true">
    <defs>
      <linearGradient id="pn-art-ceramic" x2="1" y2="1">
        <stop stopColor="var(--workspace-surface)" /><stop offset="1" stopColor="var(--workspace-border)" />
      </linearGradient>
      <linearGradient id="pn-art-scanner-depth" x2="0" y2="1">
        <stop stopColor="var(--workspace-border)" /><stop offset="1" stopColor="var(--workspace-surface)" />
      </linearGradient>
      <linearGradient id="pn-art-carton-top" x2="1" y2="1">
        <stop stopColor="#ffe2b4" /><stop offset="1" stopColor="#eab674" />
      </linearGradient>
      <linearGradient id="pn-art-carton-side" x2="0" y2="1">
        <stop stopColor="#f1c28a" /><stop offset="1" stopColor="#d99b5b" />
      </linearGradient>
    </defs>
    <RegisterIllustration />
  </svg>;
}
