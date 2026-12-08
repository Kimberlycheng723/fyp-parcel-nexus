import { PackageCheck, PackagePlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

// Load the 3D code once and reuse it, so the artwork appears straight away instead of a placeholder icon.
let artModules;
export function preloadQuickActionArt() {
  artModules ||= Promise.all([
    import('three'), import('three/addons/geometries/RoundedBoxGeometry.js'), import('./collectionPhoneScene.js')
  ]).catch(error => { artModules = undefined; throw error; });
  return artModules;
}

export function ParcelQuickActionArt({ kind }) {
  const rootRef = useRef(null), canvasRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let disposed = false, cleanup = () => {};
    setReady(false);
    async function mount() {
      const [THREE, { RoundedBoxGeometry }, phoneModule] = await preloadQuickActionArt();
      if (disposed) return;
      const root = rootRef.current, canvas = canvasRef.current;
      const accentColor = getComputedStyle(root).getPropertyValue('--workspace-accent').trim() || '#2563eb';
      let renderer;
      try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true }); }
      catch { if (!disposed) setFailed(true); return; }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setClearColor(0, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      const scene = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(-2.1, 2.1, 1.55, -1.55, .1, 30);
      camera.position.set(5, 4, 6);
      camera.lookAt(0, .75, 0);
      scene.add(new THREE.HemisphereLight('#ffffff', '#9090b4', 2.8));
      const light = new THREE.DirectionalLight('#ffffff', 3);
      light.position.set(-3, 7, 5); scene.add(light);
      const objects = new THREE.Group(); scene.add(objects);
      const material = color => new THREE.MeshStandardMaterial({ color, roughness: .62, metalness: .04 });
      const carton = material(kind === 'register' ? '#e7a252' : '#efb76e');
      const tape = material('#ffe2ac'), accent = material(accentColor), mint = material('#56c8ba');
      const paper = material('#fffdfa'), ink = material('#55546f');
      function box(parent, dimensions, position, surface) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(...dimensions), surface);
        mesh.position.set(...position); parent.add(mesh); return mesh;
      }
      function rounded(parent, dimensions, position, surface, radius = .04) {
        const mesh = new THREE.Mesh(new RoundedBoxGeometry(...dimensions, 3, radius), surface);
        mesh.position.set(...position); parent.add(mesh); return mesh;
      }
      const parcel = new THREE.Group(); objects.add(parcel);
      parcel.visible = kind !== 'phone';
      const parcelX = kind === 'register' ? -.55 : -.23;
      box(parcel, [1.5, 1.16, 1.23], [parcelX, .68, .08], carton);
      box(parcel, [.25, .018, 1.25], [parcelX, 1.27, .08], tape);
      box(parcel, [.25, .34, .018], [parcelX, 1.1, .705], tape);
      box(parcel, [1.51, .018, .018], [parcelX, 1.274, .08], tape);
      if (kind === 'register') {
        box(parcel, [.018, .46, .72], [.21, .84, .12], paper);
        for (let index = 0; index < 17; index++) {
          box(parcel, [.008, .25, index % 3 === 0 ? .028 : .015], [.225, .86, -.14 + index * .032], ink);
        }
        box(parcel, [.008, .016, .34], [.225, .66, .12], ink);
        box(parcel, [.16, .1, .016], [-.96, .92, .707], material('#d4d2cf'));
      } else {
        box(parcel, [.44, .38, .018], [-.62, .82, .707], paper);
        for (let index = 0; index < 9; index++) {
          box(parcel, [index % 3 === 0 ? .025 : .012, .15, .007], [-.748 + index * .032, .85, .722], ink);
        }
        box(parcel, [.3, .014, .008], [-.62, .69, .723], ink);
      }
      const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.12, 48), new THREE.MeshBasicMaterial({ color: '#514267', transparent: true, opacity: .1, depthWrite: false }));
      shadow.rotation.x = -Math.PI / 2; shadow.scale.y = .7; shadow.position.set(0, .04, .1); objects.add(shadow);
      shadow.visible = kind !== 'phone';

      const tool = new THREE.Group(); objects.add(tool);
      let beam, badge, lens, fan, phoneGroup, phoneQr;
      const scanCues = [];
      const scanOrigin = new THREE.Vector3(), scanLeft = new THREE.Vector3(), scanRight = new THREE.Vector3();
      if (kind === 'register') {
        const scanner = material('#37323f'), scannerTop = material('#65606e');
        const pink = new THREE.MeshBasicMaterial({ color: '#ff5fac', transparent: true, opacity: .9 });
        tool.position.set(1.14, .65, .25);
        tool.rotation.set(0, -.1, .14);
        rounded(tool, [.18, .49, .23], [.04, -.07, 0], scanner, .045).rotation.z = .12;
        rounded(tool, [.2, .08, .25], [.07, -.31, 0], scanner, .03);
        rounded(tool, [.58, .24, .33], [-.1, .25, 0], scanner, .06);
        rounded(tool, [.5, .04, .29], [-.1, .379, 0], scannerTop, .015);
        rounded(tool, [.04, .16, .25], [-.408, .25, 0], ink, .015);
        lens = box(tool, [.012, .09, .19], [-.435, .25, 0], pink);
        for (let index = 0; index < 3; index++) {
          const cue = rounded(tool, [.025, .13, .025], [-.27 + index * .18, index === 1 ? .65 : .58, 0], accent, .01);
          cue.rotation.z = .35 - index * .35; scanCues.push(cue);
        }
        beam = box(parcel, [.016, .025, .62], [.23, .94, .12], pink);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
        fan = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: '#ff5fac', transparent: true, opacity: .18, side: THREE.DoubleSide, depthWrite: false }));
        objects.add(fan);
      } else if (kind === 'phone') {
        const phone = phoneModule.createCollectionPhone(accentColor);
        phoneGroup = phone.group; phoneQr = phone.qr; objects.add(phoneGroup);
        camera.position.set(0, 1.3, 8); camera.lookAt(0, .8, 0);
      } else {
        tool.position.set(.7, 1.45, .04);
        tool.rotation.set(0, -.18, -.3);
        box(tool, [.22, .56, .28], [.03, -.2, 0], accent);
        box(tool, [.64, .27, .38], [-.1, .16, 0], accent);
        box(tool, [.045, .18, .29], [-.44, .16, 0], ink);
        box(tool, [.052, .08, .21], [-.469, .16, 0], mint);
        box(tool, [.09, .1, .08], [-.12, -.04, .16], mint);
        beam = box(parcel, [1.05, .024, .027], [-.23, .8, .735], new THREE.MeshBasicMaterial({ color: '#38dfcb', transparent: true, opacity: .85 }));
        badge = new THREE.Group(); badge.position.set(.65, .43, .88); objects.add(badge);
        const seal = new THREE.Mesh(new THREE.CylinderGeometry(.28, .28, .08, 40), mint);
        seal.rotation.x = Math.PI / 2; badge.add(seal);
        const short = box(badge, [.09, .18, .035], [-.065, -.015, .055], paper); short.rotation.z = .7;
        const long = box(badge, [.09, .31, .035], [.055, .025, .055], paper); long.rotation.z = -.68;
      }

      const reduce = matchMedia('(prefers-reduced-motion: reduce)');
      const pointer = matchMedia('(hover: hover) and (pointer: fine)');
      const button = root.closest('button');
      let frame = 0, started = performance.now(), hovered = false, visible = true, phoneLift = 0, lastDraw = null;
      function draw(now) {
        frame = 0;
        const elapsed = reduce.matches ? 0 : Math.min((now - started) / 1000, hovered ? Infinity : 4.4);
        const phase = elapsed * Math.PI * 2 / 2.2;
        const moving = !reduce.matches && (hovered || elapsed < 4.4);
        const dt = lastDraw === null ? 16 : Math.min(64, now - lastDraw); lastDraw = now;
        let settling = false;
        objects.rotation.y = kind === 'phone' ? 0 : Math.sin(phase) * (kind === 'register' ? .02 : .055);
        if (kind === 'register') {
          const sweep = (1 - Math.cos(phase)) / 2;
          tool.position.x = 1.14 + Math.sin(phase) * .045;
          tool.position.y = .65 - sweep * .1;
          tool.rotation.z = .14 + Math.sin(phase) * .025;
          beam.position.y = .94 - sweep * .22;
          beam.visible = fan.visible = moving;
          scanCues.forEach(cue => { cue.visible = moving; });
          if (moving) {
            objects.updateMatrixWorld(true);
            lens.getWorldPosition(scanOrigin); objects.worldToLocal(scanOrigin);
            beam.localToWorld(scanLeft.set(0, 0, -.31)); objects.worldToLocal(scanLeft);
            beam.localToWorld(scanRight.set(0, 0, .31)); objects.worldToLocal(scanRight);
            const vertices = fan.geometry.attributes.position;
            vertices.setXYZ(0, scanOrigin.x, scanOrigin.y, scanOrigin.z);
            vertices.setXYZ(1, scanLeft.x, scanLeft.y, scanLeft.z);
            vertices.setXYZ(2, scanRight.x, scanRight.y, scanRight.z);
            vertices.needsUpdate = true; fan.geometry.computeBoundingSphere();
          }
        } else if (kind === 'phone') {
          const target = hovered && !reduce.matches ? 1 : 0;
          phoneLift = reduce.matches ? 0 : phoneLift + (target - phoneLift) * (1 - Math.exp(-dt / 70));
          settling = Math.abs(target - phoneLift) > .001;
          if (!settling) phoneLift = target;
          phoneGroup.position.y = phoneLift * .1;
          phoneQr.scale.setScalar(1 + phoneLift * .08);
          canvas.dataset.lift = phoneLift.toFixed(3);
        } else {
          tool.position.y = 1.45 + Math.sin(phase) * .08;
          tool.rotation.z = -.3 + Math.sin(phase) * .07;
          beam.position.y = .8 + Math.sin(phase) * .28;
          const scale = 1 + Math.sin(phase) * .045; badge.scale.setScalar(scale);
        }
        renderer.render(scene, camera);
        canvas.dataset.frame = String(Math.round(elapsed * 1000));
        if ((kind === 'phone' ? settling : moving) && visible && !document.hidden) frame = requestAnimationFrame(draw);
      }
      function play() {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(draw);
      }
      function enter() { if (pointer.matches) { hovered = true; started = performance.now(); play(); } }
      function leave() { hovered = false; started = performance.now() - 4400; play(); }
      function visibility() { if (document.hidden) cancelAnimationFrame(frame); else if (visible) play(); }
      function resize() {
        const { width, height } = root.getBoundingClientRect();
        if (!width || !height) return;
        const aspect = width / height;
        camera.left = -1.55 * aspect; camera.right = 1.55 * aspect; camera.updateProjectionMatrix();
        renderer.setSize(width, height, false); play();
      }
      const observer = new ResizeObserver(resize); observer.observe(root);
      const intersection = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible) play(); else cancelAnimationFrame(frame);
      }); intersection.observe(root);
      button?.addEventListener('pointerenter', enter);
      button?.addEventListener('pointerleave', leave);
      reduce.addEventListener('change', play);
      document.addEventListener('visibilitychange', visibility);
      resize();
      setReady(true);
      cleanup = () => {
        cancelAnimationFrame(frame); observer.disconnect(); intersection.disconnect();
        button?.removeEventListener('pointerenter', enter); button?.removeEventListener('pointerleave', leave);
        reduce.removeEventListener('change', play); document.removeEventListener('visibilitychange', visibility);
        scene.traverse(object => { object.geometry?.dispose(); });
        const materials = new Set(); scene.traverse(object => { if (object.material) materials.add(object.material); });
        materials.forEach(surface => { surface.map?.dispose(); surface.dispose(); });
        renderer.dispose(); renderer.forceContextLoss();
      };
    }
    mount().catch(() => { if (!disposed) setFailed(true); /* Static icon only when 3D can't load. */ });
    return () => { disposed = true; cleanup(); };
  }, [kind]);

  const Fallback = kind === 'register' ? PackagePlus : PackageCheck;
  return <span ref={rootRef} className="guard-quick-action-art" data-ready={ready} aria-hidden="true">
    {failed && !ready && <Fallback size={42} strokeWidth={1.4} />}
    <canvas ref={canvasRef} />
  </span>;
}
