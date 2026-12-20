import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Building2, Check, ChevronDown, Mail, ShieldCheck, Users } from 'lucide-react';
import '../styles/landing.css';
import { LandingWorkflowArt } from '../components/landing/LandingWorkflowArt.jsx';
import { LandingFeatureArt } from '../components/landing/LandingFeatureArt.jsx';
import contactIllustration from '../assets/contact-support-illustration.png';
import JellyRadio from '../components/common/JellyRadio.jsx';

const clamp = value => Math.min(1, Math.max(0, value));
const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };
const bowlKeys = [
  [0, .3, .34, .22], [.08, .65, .38, .22], [.4, .95, .38, .19],
  [.66, 1.05, .46, .16], [.87, 1.05, .66, .13], [1.15, 1.1, .9, .1], [1.8, 2.4, 3, .1],
];
const workflow = [
  ['Register', 'Scan the parcel barcode, record delivery details and assign a storage location.'],
  ['Notify', 'Automatically notify the recipient when their parcel is ready for collection.'],
  ['Verify', 'Verify the recipient using a QR pickup pass and match each parcel’s barcode.'],
  ['Collect', 'Capture parcel photos and confirm collection to complete the handover securely.'],
];
const featureRoles = [
  [Users, 'Residents', [
    ['Automated Notifications', 'Stay informed with email, in-app and push notifications when a parcel arrives.', 'feature-notifications'],
    ['QR Pickup Pass', 'Select your parcels and generate a QR code for quick and secure collection.', 'feature-pickup'],
    ['Proof of Collection', 'Capture parcel photos and confirm collection for a secure, documented handover.', 'feature-proof'],
    ['Issue Reporting', 'Report parcel-related issues and track their progress, all in one place.', 'feature-issue'],
    ['AI Assistant', 'Get instant answers about your parcels, collection procedures and reported issues.', 'feature-assistant'],
  ]],
  [ShieldCheck, 'Guards', [
    ['Quick Registration', 'Scan parcel barcodes, record delivery details and assign storage locations with ease.', 'register-details'],
    ['Collection Verification', 'Verify pickup passes and parcel barcodes for accurate and secure collection.', 'feature-verification'],
    ['Parcel Lens', 'Find visually similar parcels using AI-powered image matching by capturing or uploading a photo.', 'feature-lens'],
    ['Parcel Management', 'Search, filter and update parcel records, including their status and storage location.', 'feature-parcels'],
    ['Overdue Parcel Tracking', 'Identify overdue parcels and keep track of those awaiting collection.', 'feature-overdue'],
    ['Issue Management', 'Review assigned issues, communicate with recipients and track resolution progress.', 'feature-issue-handling'],
  ]],
  [Building2, 'Management', [
    ['System Configuration', 'Customise property details, storage locations and collection rules to suit your operations.', 'feature-settings'],
    ['Account Management', 'Create user accounts and manage their details and account status.', 'feature-accounts'],
    ['Dashboard & Reports', 'Monitor parcel trends, track operational performance and export PDF reports.', 'feature-reports'],
    ['Parcel Lens', 'Find visually similar parcels using AI-powered image matching by capturing or uploading a photo.', 'feature-lens'],
    ['Issue Management', 'Assign, monitor and resolve reported issues through a structured workflow.', 'feature-issue-handling'],
    ['Audit Trail', 'Track system activities and user actions for greater transparency and accountability.', 'feature-audit'],
  ]],
];

function FeatureTabs() {
  const [active, setActive] = useState(0);
  return <div className="pn-feature-roles">
    <JellyRadio className="pn-feature-tabs" ariaLabel="Feature roles" inset={0} value={active} onChange={setActive}
      items={featureRoles.map(([Icon, role], index) => ({ value: index, label: role, icon: <Icon size={17} /> }))} />
    {featureRoles.map(([, role, features], index) => (
      <div key={role} role="region" id={`pn-role-panel-${index}`} aria-label={`${role} features`} hidden={active !== index}>
        {active === index && <ul className="pn-feature-list">{features.map(([label, detail, preview], cardIndex) => (
          <li className="pn-feature-card" key={label} style={{ '--feature-card-index': cardIndex }}>
            <div className="pn-feature-preview"><LandingFeatureArt preview={preview} /></div>
            <h3>{label}</h3><p>{detail}</p>
          </li>
        ))}</ul>}
      </div>
    ))}
  </div>;
}
const faq = [
  ['What is Parcel Nexus?', 'Parcel Nexus is an all-in-one parcel management platform that simplifies the entire parcel journey, from delivery registration to secure collection. It connects recipients, staff and management through a single platform for more efficient and organised parcel operations.'],
  ['What types of properties can use Parcel Nexus?', 'Parcel Nexus is designed for residential properties that receive and manage parcels on behalf of their residents, such as condominiums, apartments and serviced residences with a management office and a designated parcel room. Configurable settings allow management teams to tailor the system to their operational needs.'],
  ['How can my property get started with Parcel Nexus?', 'Simply get in touch with us through the Contact section. We can discuss your property’s requirements and how Parcel Nexus can support your parcel management operations.'],
  ['Do I need to download an app?', 'No. Parcel Nexus is accessible directly through your browser on a smartphone, tablet or computer. You can also add it to your mobile home screen for an app-like experience.'],
  ['How do I get an account?', 'Your property management team will create an account for you. Once you receive the activation email, follow the link to set your password and activate your account.'],
  ['How will I know when my parcel arrives?', 'You will receive automated notifications via email, in-app and push notifications when your parcel is ready for collection. You can manage your notification preferences in your account settings.'],
  ['How do I collect my parcels?', 'Select the parcels you wish to collect and generate a QR pickup pass. Present the pass to staff for verification, capture a photo of each parcel and confirm your collection to complete the handover.'],
  ['How is my personal data protected?', 'Parcel Nexus uses role-based access controls to ensure that users can only access information relevant to their responsibilities. Our Privacy Notice, available in English and Bahasa Melayu, explains how personal data is collected, used and handled.'],
];

function DevicePreview() {
  return <figure className="pn-device-preview">
    <img className="pn-device-tablet" src="/landing/guard-dashboard.jpg" alt="Parcel Nexus guard dashboard on desktop" width="1280" height="800" />
    <img className="pn-device-phone" src="/landing/resident-dashboard.jpg" alt="Parcel Nexus resident dashboard on mobile" width="390" height="844" />
    <figcaption>Guard and resident views · Demo data</figcaption>
  </figure>;
}

function WorkflowScene() {
  const [active, setActive] = useState(0);
  const [run, setRun] = useState(0);
  const [visible, setVisible] = useState(false);
  const art = useRef(null);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.intersectionRatio >= .35), { threshold: .35 });
    observer.observe(art.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!visible) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let frame, timer, cancelled = false;
    function stop() {
      cancelled = true;
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    }
    async function afterAnimation() {
      if (motion.matches) return;
      const animations = art.current.getAnimations({ subtree: true });
      await Promise.allSettled(animations.map(animation => animation.finished));
      if (cancelled || motion.matches) return;
      const last = active === workflow.length - 1;
      timer = window.setTimeout(() => setActive(last ? 0 : active + 1), last ? 3000 : 1000);
    }
    frame = requestAnimationFrame(afterAnimation);
    motion.addEventListener('change', stop);
    return () => {
      stop();
      motion.removeEventListener('change', stop);
    };
  }, [active, run, visible]);
  return <div className="pn-workflow-scene">
    <h2 id="pn-workflow-title" aria-label="How it works"><Reveal text="How it works" /></h2>
    <div className="pn-workflow-grid">
      <figure className="pn-workflow-art" id="pn-workflow-art" ref={art} data-visible={visible}>
        <LandingWorkflowArt step={active} run={run} visible={visible} />
      </figure>
      <ol className="pn-workflow-list">
        {workflow.map(([title, detail], index) => <li className="pn-scroll-item" style={{ '--step': index }} key={title}>
          <button type="button" aria-pressed={active === index} aria-controls="pn-workflow-art" onClick={() => { setActive(index); setRun(value => value + 1); }}>
            <span className="pn-workflow-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
            <span><strong>{title}</strong><span className="pn-workflow-description">{detail}</span></span>
          </button>
        </li>)}
      </ol>
    </div>
  </div>;
}

function Reveal({ text }) {
  let index = 0;
  const length = text.replace(/\s/g, '').length;
  return <span aria-hidden="true">
    {text.split(/(\n)| +/).filter(Boolean).map((word, wordIndex) => word === '\n' ? <br key={wordIndex} /> : <span className="pn-word" key={wordIndex}>
      {[...word].map((letter, letterIndex) => <span className="pn-letter" style={{ '--letter': index++ / length }} key={letterIndex}>{letter}</span>)}
    </span>)}
  </span>;
}

function drawBowl(context, pixels, scroll, aspect, intro) {
  const upper = Math.min(bowlKeys.length - 1, bowlKeys.findIndex(key => key[0] >= scroll && key[0] > 0));
  const [from, to] = upper < 0 ? bowlKeys.slice(-2) : bowlKeys.slice(upper - 1, upper + 1);
  const t = clamp((scroll - from[0]) / (to[0] - from[0]));
  const [, tip, half, soft] = from.map((value, index) => value + (to[index] - value) * t);
  const depth = -.35 + (tip + .35) * intro;
  const radius = .25 * intro;
  const edge = [];
  for (let row = 0; row <= 28; row++) {
    const y = -.36 + (depth + .36) * row / 28;
    edge.push([half * aspect * (1 - row / 28) ** .72, y]);
  }
  const { width, height, data } = pixels;
  for (let row = 0; row < height; row++) {
    const y = row / height;
    for (let col = 0; col < width; col++) {
      const x = Math.abs(col / width - .5) * aspect;
      let distance = Infinity;
      for (let i = 1; i < edge.length; i++) {
        const [a, b] = edge[i - 1], [c, d] = edge[i];
        const dx = c - a, dy = d - b;
        const u = clamp(((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy));
        distance = Math.min(distance, (x - a - u * dx) ** 2 + (y - b - u * dy) ** 2);
      }
      const inside = y < depth && x < half * aspect * (1 - (y + .36) / (depth + .36)) ** .72;
      data[(row * width + col) * 4 + 3] = Math.round(255 * smooth((soft + radius - Math.sqrt(distance) * (inside ? -1 : 1)) / (soft * 2)));
    }
  }
  context.putImageData(pixels, 0, 0);
}

function ContactSection() {
  const email = import.meta.env.VITE_SETUP_CONTACT_EMAIL?.trim() || 'systemdeveloper.gem@gmail.com';
  const details = ['Your property name and type', 'Your current parcel management arrangements', 'Any questions or specific requirements'];
  const subject = encodeURIComponent('Parcel Nexus - Setup Enquiry');
  const body = encodeURIComponent(details.map(label => `${label}: `).join('\n'));
  return <>
    <section className="pn-content pn-contact" id="setup" tabIndex={-1} aria-labelledby="pn-setup-title">
      <div className="pn-contact-inner">
        <div className="pn-contact-copy">
          <h2 id="pn-setup-title">Bring Parcel Nexus to your property</h2>
          <p>Ready to simplify your parcel management operations? Get in touch with us to discover how Parcel Nexus can work for your property.</p>
          <aside className="pn-contact-email" aria-labelledby="pn-contact-email-title">
            <h3 id="pn-contact-email-title"><Mail size={19} aria-hidden="true" />Setup Enquiries</h3>
            <p>To help us better understand your needs, please include:</p>
            <ul>{details.map(label => <li key={label}><Check size={16} aria-hidden="true" />{label}</li>)}</ul>
            <a className="pn-contact-button" href={`mailto:${email}?subject=${subject}&body=${body}`}>
              Get in Touch <ArrowRight size={16} aria-hidden="true" />
            </a>
          </aside>
        </div>
        <img className="pn-contact-illustration" src={contactIllustration} width="1100" height="880" alt="" />
      </div>
    </section>
    <div className="pn-contact-support-band">
      <section className="pn-contact-support" aria-labelledby="pn-contact-support-title">
        <div className="pn-contact-support-copy">
          <h2 id="pn-contact-support-title">Already have an account?</h2>
          <p>Sign in to access your Parcel Nexus account and manage your parcels, all in one place.</p>
        </div>
        <a className="pn-contact-button" href="/login">Sign In <ArrowRight size={16} aria-hidden="true" /></a>
      </section>
    </div>
  </>;
}

export default function LandingPage() {
  const root = useRef(null), canvas = useRef(null), statement = useRef(null);
  const sectionScroll = useRef(0);

  function scrollToSection(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const hash = event.target.closest('a')?.getAttribute('href');
    if (!hash?.startsWith('#')) return;
    const target = document.getElementById(hash.slice(1));
    if (!target) return;
    event.preventDefault();
    cancelAnimationFrame(sectionScroll.current);
    if (window.location.hash !== hash) window.history.pushState(window.history.state, '', hash);

    // The sticky FAQ's wrapper marks its original position in the page.
    const anchor = target.id === 'faq' ? target.parentElement : target;
    const start = window.scrollY;
    const inset = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
    const end = Math.max(0, Math.min(
      start + anchor.getBoundingClientRect().top - inset,
      document.documentElement.scrollHeight - window.innerHeight,
    ));
    const move = y => window.scrollTo({ top: y, behavior: 'instant' });
    function finish() {
      sectionScroll.current = 0;
      target.focus({ preventScroll: true });
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || Math.abs(end - start) < 2) {
      move(end);
      finish();
      return;
    }
    const started = performance.now();
    function tick(now) {
      const progress = clamp((now - started) / 320);
      move(start + (end - start) * (1 - (1 - progress) ** 3));
      if (progress < 1) sectionScroll.current = requestAnimationFrame(tick);
      else finish();
    }
    sectionScroll.current = requestAnimationFrame(tick);
  }

  useEffect(() => {
    const previous = document.title;
    document.title = 'Parcel Nexus | Parcel management for condominiums';
    const surface = root.current;
    const sections = [...surface.querySelectorAll('.pn-content, .pn-workflow-section')];
    const context = canvas.current.getContext('2d');
    const pixels = context?.createImageData(96, 60);
    if (pixels) {
      const probe = document.createElement('canvas').getContext('2d');
      probe.fillStyle = getComputedStyle(surface).getPropertyValue('--workspace-accent-soft').trim();
      probe.fillRect(0, 0, 1, 1);
      const [red, green, blue] = probe.getImageData(0, 0, 1, 1).data;
      for (let i = 0; i < pixels.data.length; i += 4) pixels.data.set([red, green, blue], i);
    }
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const faqSection = surface.querySelector('.pn-faq');
    const faqSize = new ResizeObserver(() => {
      faqSection.style.setProperty('--pn-faq-height', `${faqSection.offsetHeight}px`);
    });
    faqSize.observe(faqSection);
    const featureSection = surface.querySelector('.pn-features');
    const featureTabs = featureSection.querySelector('.pn-feature-tabs');
    const featureObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.target === featureSection && !entry.isIntersecting) {
          featureSection.removeAttribute('data-revealing');
        } else if (entry.target === featureTabs && entry.intersectionRatio >= .5) {
          featureSection.setAttribute('data-revealing', '');
        }
      }
    }, { rootMargin: '0px 0px -40px 0px', threshold: [0, .5] });
    featureObserver.observe(featureSection);
    featureObserver.observe(featureTabs);
    const started = performance.now();
    let frame = 0;
    function render(now) {
      frame = 0;
      const height = window.innerHeight;
      const statementTop = statement.current.getBoundingClientRect().top;
      const progress = clamp((height * .94 - statementTop) / (height * .62));
      const atEnd = window.scrollY + height >= document.documentElement.scrollHeight - 2;
      const sectionProgress = sections.map(section => atEnd ? 1 : clamp((height * .94 - section.getBoundingClientRect().top) / (height * .58)));
      surface.style.setProperty('--statement-progress', reduced.matches ? 1 : progress);
      sections.forEach((section, index) => section.style.setProperty('--section-progress', reduced.matches ? 1 : sectionProgress[index]));
      surface.toggleAttribute('data-show-cta', progress > .4);
      const intro = reduced.matches ? 1 : smooth((now - started - 200) / 900);
      const statementArrival = Math.max(height, window.scrollY + statementTop + height * .32);
      const glowProgress = clamp(window.scrollY / statementArrival) ** 1.65;
      if (pixels) drawBowl(context, pixels, reduced.matches ? 0 : glowProgress * 1.8, window.innerWidth / height, intro);
      if (intro < 1) schedule();
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(render); }
    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    reduced.addEventListener('change', schedule);
    function cancelSectionScroll() { cancelAnimationFrame(sectionScroll.current); }
    window.addEventListener('wheel', cancelSectionScroll, { passive: true });
    window.addEventListener('touchstart', cancelSectionScroll, { passive: true });
    window.addEventListener('popstate', cancelSectionScroll);
    return () => {
      faqSize.disconnect();
      featureObserver.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('wheel', cancelSectionScroll);
      window.removeEventListener('touchstart', cancelSectionScroll);
      window.removeEventListener('popstate', cancelSectionScroll);
      cancelSectionScroll();
      reduced.removeEventListener('change', schedule);
      document.title = previous;
    };
  }, []);

  const headline = 'Smarter parcel management.\nSeamless collection.';
  const statementText = 'Bringing everything together in one platform\nfor effortless parcel management.';

  return <div className="pn-landing workspace-theme-surface" id="top" ref={root}>
    <canvas className="pn-atmosphere" ref={canvas} width="96" height="60" aria-hidden="true" />
    <header className="pn-nav">
      <a className="pn-brand" href="#top"><img src="/parcel-nexus-logo.svg" alt="" width="27" height="27" />Parcel Nexus</a>
      <nav aria-label="Landing page" onClick={scrollToSection}><a href="#how-it-works">How it works</a><a href="#features">Features</a><a href="#faq">FAQ</a><a href="#setup">Contact</a></nav>
      <a className="pn-explore pn-nav-cta pn-nav-signin" href="/login">Sign In</a>
    </header>
    <main>
      <section className="pn-hero" aria-labelledby="pn-title">
        <div className="pn-hero-copy">
        <h1 id="pn-title">Parcel Nexus</h1>
        <p className="pn-headline" aria-label={headline}><Reveal text={headline} /></p>
        <p className="pn-intro">From parcel arrival to secure collection, everything connected in one place.</p>
        <a className="pn-explore pn-hero-cta" href="#setup" onClick={scrollToSection}>Get in Touch</a>
        </div>
        <DevicePreview />
      </section>
      <div className="pn-workflow-transition" ref={statement}>
        <section className="pn-statement" aria-labelledby="pn-statement-title">
          <div className="pn-pin pn-statement-copy">
            <h2 id="pn-statement-title" aria-label={statementText}><Reveal text={statementText} /></h2>
          </div>
        </section>
        <section className="pn-workflow-section" id="how-it-works" tabIndex={-1} aria-labelledby="pn-workflow-title">
          <div className="pn-pin"><WorkflowScene /></div>
        </section>
      </div>
      <section className="pn-content pn-features" id="features" tabIndex={-1} aria-labelledby="pn-features-title">
        <h2 id="pn-features-title" aria-label="Features"><Reveal text="Features" /></h2>
        <FeatureTabs />
      </section>
      <div className="pn-contact-transition">
        <section className="pn-content pn-faq" id="faq" tabIndex={-1} aria-labelledby="pn-faq-title">
          <h2 id="pn-faq-title" aria-label="Frequently asked questions"><Reveal text="Frequently asked questions" /></h2>
          <div className="pn-faq-list">{faq.map(([question, answer], index) => <details className="pn-scroll-item" name="pn-landing-faq" open={index === 0} style={{ '--step': index }} key={question}>
            <summary>{question}<ChevronDown size={18} aria-hidden="true" /></summary>
            <p>{answer}</p>
          </details>)}</div>
        </section>
        <div className="pn-contact-panel"><ContactSection /></div>
      </div>
    </main>
    <footer className="pn-footer" id="help">
      <nav aria-label="Support and policies"><a href="/privacy">Privacy Notice</a><a href="/terms">Terms of Use</a><a href="/help">Help</a></nav>
    </footer>
  </div>;
}
