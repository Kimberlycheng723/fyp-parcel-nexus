// Timing, choreography, and illustrative QR pattern adapted from the supplied ZIP.
export function startLoginPreview(root, world, setRoomSelected, setCourierPhase, setDetailsPhase, setPreviewSelected, setPreviewPhotoReady, setPreviewQrSeconds) {
  const el = (selector) => root.querySelector(selector);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const stage = el(".pr-demo-stage");
  const screens = [...root.querySelectorAll("[data-screen]")];
  const duration = (index) => index === -1 ? world.openingDurationMs : [2300, 3100, 3400, 3300, 1900, 2450, 2100, 2600, 3300][index];
  const notices = {
    3: ["Parcel ready for collection", "J&T Express", "Ready at Parcel Room A."]
  };

  let chapter = -1,animations = [],timer,remaining = duration(-1),started = 0;
  let playing = !reduce.matches,visible = !document.hidden,inView = true,waitingToReplay = false;
  const active = () => playing && visible && inView;


  function animate(selector, frames, opts = {}) {
    const node = typeof selector === "string" ? el(selector) : selector;
    const timing = { duration: 600, easing: "cubic-bezier(.22,1,.36,1)", fill: "both", ...opts };
    if (!opts.exact) {timing.duration *= .48;if (timing.delay) timing.delay *= .48;}
    delete timing.exact;
    const animation = node.animate(frames, timing);
    animations.push(animation);
    if (!active()) animation.pause();
    return animation;
  }
  function resetTimer() {clearTimeout(timer);timer = null;}
  function schedule() {
    if (!active() || timer) return;
    started = performance.now();
    timer = setTimeout(() => {
      timer = null;
      if (chapter < screens.length - 1) show(chapter + 1, true);
      else if (waitingToReplay) show(-1, true);
      else {waitingToReplay = true;remaining = 2000;schedule();}
    }, remaining);
  }
  function suspend() {
    if (timer) {remaining = Math.max(0, remaining - (performance.now() - started));resetTimer();}
    animations.forEach((animation) => {if (animation.playState === "running") animation.pause();});
    world.pause();
  }
  function resume() {
    animations.forEach((animation) => {if (animation.playState === "paused") animation.play();});
    if (chapter === -1 && !reduce.matches) world.play();
    schedule();
  }
  function sync() {active() ? resume() : suspend();}
  function show(index, auto = false, instant = false) {
    resetTimer();animations.forEach((a) => a.cancel());animations = [];world.pause();chapter = index;remaining = duration(index);waitingToReplay = false;
    stage.dataset.scene = index;
    screens.forEach(screen => { screen.hidden = Number(screen.dataset.screen) !== index; });
    const still = reduce.matches || instant;
    if (index === -1) {
      world.reset(still);
      el('.pr-world-status strong').textContent = still ? 'Your delivery, connected.' : 'A delivery is on its way.';
      if (!still) {
        animate('.pr-delivery-world', [{ opacity: .8, transform: 'translateY(13px) scale(.97)' }, { opacity: 1, transform: 'translateY(0) scale(1)' }], { duration: 650, exact: true });
        animate('.pr-lobby-label', [{ opacity: 0, transform: 'translateY(7px)' }, { opacity: 1, transform: 'translateY(0)' }], { delay: 470, duration: 400, exact: true });
        animate('.pr-world-status', [{ opacity: 0, transform: 'translateX(-15px)' }, { opacity: 1, transform: 'translateX(0)' }], { delay: 650, duration: 400, exact: true });
        if (active()) world.play();
      }
      schedule();return;
    }
    const popup = el('.pr-notification-float');
    const activity = el('.pr-activity-float');
    const qrCard = el('.pr-qr-float');
    for (const layer of [popup, activity, qrCard]) layer.style.opacity = '0';
    if (!still) {
      animate('.pr-system-stage', index <= 2 ? [{ opacity: .25 }, { opacity: 1 }] :
        [{ opacity: .25, translate: '0 5px' }, { opacity: 1, translate: '0 0' }]);
      animate(screens[index], [{ opacity: .65 }, { opacity: 1 }]);
    }
    if (index === 0) {
      setRoomSelected(still);
      if (!still) {
        const card = screens[index].querySelector('.registration-room-card');
        animate(card, [{ borderColor: 'var(--workspace-border)' }, { borderColor: 'var(--workspace-accent)' }],
          { delay: 780, duration: 220, exact: true, fill: 'none' }).onfinish = () => setRoomSelected(true);
      }
    }
    if (index === 1) {
      setCourierPhase(still ? "selected" : "empty");
      if (!still) {
        const button = screens[index].querySelector('.courier-select-button');
        animate(button, [{ borderColor: 'var(--workspace-border)' }, { borderColor: 'var(--workspace-border-hover)' }],
          { delay: 420, duration: 160, exact: true, fill: 'none' }).onfinish = () => setCourierPhase("open");
        for (const [phase, delay] of [["choosing", 1350], ["selected", 1950]]) {
          animate(button, [{ opacity: 1 }, { opacity: 1 }], { duration: delay, exact: true, fill: 'none' })
            .onfinish = () => setCourierPhase(phase);
        }
      }
    }
    if (index === 2) {
      setDetailsPhase(still ? "filled" : "empty");
      if (!still) {
        const entry = screens[index].querySelector('.parcel-entry-card');
        for (const [phase, delay] of [["filled", 1050], ["added", 2450]]) {
          animate(entry, [{ opacity: 1 }, { opacity: 1 }], { duration: delay, exact: true, fill: 'none' })
            .onfinish = () => setDetailsPhase(phase);
        }
      }
    }
    function reveal(node, delay = 0) {
      if (still) { node.style.opacity = '1'; return; }
      const shown = { opacity: 1, translate: '0 0' };
      const hidden = { opacity: 0, translate: '0 7px' };
      animate(node, [hidden, shown], { delay, duration: 280, exact: true });
    }
    if (notices[index]) {
      const [title, subject, detail] = notices[index];
      for (const card of [popup, activity]) {
        card.querySelector('[data-preview-notice-title]').textContent = title;
        card.querySelector('[data-preview-notice-body]').textContent = card === popup ? detail : subject;
      }
      reveal(popup, 350);
      if (!still) reveal(activity, 750);
    }
    if (index === 4) {
      setPreviewSelected(still);
      const checkbox = screens[index].querySelector('.resident-list-select input');
      if (!still) animate(checkbox, [{ opacity: .7 }, { opacity: 1 }], { delay: 350, duration: 150, exact: true, fill: 'none' })
        .onfinish = () => setPreviewSelected(true);
      reveal(screens[index].querySelector('.pr-collection-bar'), 520);
      if (!still) animate(screens[index].querySelector('.pr-preview-submit'),
        [{ scale: 1 }, { scale: .94 }, { scale: 1 }],
        { delay: 1600, duration: 235, exact: true, fill: 'none' });
    }
    if (index === 5) {
      setPreviewQrSeconds(82);
      reveal(qrCard, 250);
      if (!still) {
        // The guard's scan sweeps down the sample code once the card has appeared.
        animate(qrCard.querySelector('.pr-scan-line'), [
          { opacity: 0, transform: 'translateY(0)' },
          { opacity: 1, transform: 'translateY(0)', offset: .1 },
          { opacity: 1, transform: 'translateY(106px)', offset: .9 },
          { opacity: 0, transform: 'translateY(106px)' }
        ], { delay: 650, duration: 1400, exact: true, easing: 'linear' });
        const countdown = qrCard.querySelector('.collection-countdown');
        for (const elapsed of [1, 2]) {
          animate(countdown, [{ opacity: 1 }, { opacity: 1 }], { duration: elapsed * 1000, exact: true, fill: 'none' })
            .onfinish = () => setPreviewQrSeconds(82 - elapsed);
        }
      }
    }
    if (index === 7) {
      setPreviewPhotoReady(still);
      if (!still) {
        const press = [{ scale: 1 }, { scale: .96 }, { scale: 1 }];
        animate(screens[index].querySelector('.collection-parcel-verification-actions button'), press,
          { delay: 520, duration: 230, exact: true, fill: 'none' }).onfinish = () => setPreviewPhotoReady(true);
        animate(screens[index].querySelector('.collection-confirm-action'), press,
          { delay: 2120, duration: 230, exact: true, fill: 'none' });
      }
    }
    schedule();
  }

  const onVisibility = () => {visible = !document.hidden;sync();};
  const onReducedMotion = () => {playing = !reduce.matches;show(chapter, false, reduce.matches);};
  document.addEventListener("visibilitychange", onVisibility);
  reduce.addEventListener("change", onReducedMotion);
  const observer = new IntersectionObserver((entries) => {
    const next = entries[0].isIntersecting;
    if (next !== inView) {inView = next;sync();}
  }, { threshold: .15 });
  observer.observe(el("#product-demo"));
  show(-1, true, reduce.matches);
  return () => {
    resetTimer();
    animations.forEach((animation) => animation.cancel());
    observer.disconnect();
    document.removeEventListener("visibilitychange", onVisibility);
    reduce.removeEventListener("change", onReducedMotion);
    world.pause();
  };
}

