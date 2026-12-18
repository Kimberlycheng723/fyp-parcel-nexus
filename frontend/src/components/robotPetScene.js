import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export function createRobotPetScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1.85, 1.85, 1.85, -1.85, .1, 30);
  camera.position.set(0, .1, 10);
  camera.lookAt(0, .1, 0);
  // Broad, tinted shading gives the shell an illustrated edge without glossy lighting.
  const surface = (color, shade = '#d8dff2', strength = .65, highlight = 0, contour = 0, contourWidth = .48) => {
    const material = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    const illustration = {
      illustrationShade: { value: new THREE.Color(shade) },
      illustrationStrength: { value: strength },
      illustrationHighlight: { value: highlight },
      illustrationContour: { value: contour },
      illustrationContourWidth: { value: contourWidth }
    };
    material.userData.illustration = illustration;
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, illustration);
      shader.vertexShader = 'varying vec3 vIllustratedNormal;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nmat3 paintBasis = mat3(normalize(normalMatrix[0]), normalize(normalMatrix[1]), normalize(normalMatrix[2]));\nvIllustratedNormal = paintBasis * normal;');
      shader.fragmentShader = 'varying vec3 vIllustratedNormal;\nuniform vec3 illustrationShade;\nuniform float illustrationStrength;\nuniform float illustrationHighlight;\nuniform float illustrationContour;\nuniform float illustrationContourWidth;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 normal = normalize(vIllustratedNormal);
        float edge = 1.0 - smoothstep(0.04, 0.52, normal.z);
        float light = smoothstep(-0.8, 0.14, normal.y);
        float shade = 0.62 * edge + 0.38 * (1.0 - light);
        outgoingLight = mix(outgoingLight, illustrationShade, shade * illustrationStrength);
        float rim = 1.0 - smoothstep(0.06, illustrationContourWidth, normal.z);
        outgoingLight = mix(outgoingLight, illustrationShade, rim * illustrationContour);
        float sheen = smoothstep(0.72, 0.98, dot(normal, normalize(vec3(-0.24, 0.60, 1.0))));
        outgoingLight = mix(outgoingLight, vec3(0.42, 0.56, 0.91), sheen * illustrationHighlight);
        #include <opaque_fragment>
      `);
    };
    return material;
  };
  const white = surface('#ffffff', '#849ad0', .84);
  const bodyWhite = surface('#ffffff', '#7892c5', .84, 0, .65);
  const lightBodyWhite = surface('#ffffff', '#6883b8', .84, 0, .88, .73);
  const seatedShading = bodyWhite.userData.illustration;
  const lightShading = lightBodyWhite.userData.illustration;
  const standingShade = lightShading.illustrationShade.value.clone();
  const standingContour = lightShading.illustrationContour.value;
  const standingContourWidth = lightShading.illustrationContourWidth.value;
  const blue = surface('#237dfb', '#064cc6', .92, .23), cyan = surface('#72ddff', '#17a1ec');
  const navy = surface('#243063', '#121d46', .74, .19);
  const tape = surface('#ffe5b4', '#cda87a'), cardboard = surface('#e9a84f', '#a76932');
  const root = new THREE.Group(); scene.add(root);
  const round = (parent, size, position, material, radius = .15) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(...size, 5, Math.min(radius, ...size.map(v => v / 2))), material);
    mesh.position.set(...position); parent.add(mesh); return mesh;
  };
  const ball = (parent, size, position, material) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), material);
    mesh.scale.set(...size); mesh.position.set(...position); parent.add(mesh); return mesh;
  };
  const torso = ball(root, [.61, .56, .46], [0, -.40, .06], bodyWhite);
  const themeRoot = document.documentElement;
  const torsoPoints = torso.geometry.attributes.position;
  for (let index = 0; index < torsoPoints.count; index++) {
    const height = torsoPoints.getY(index);
    torsoPoints.setX(index, torsoPoints.getX(index) * (1 - .18 * height));
  }
  torso.geometry.computeVertexNormals();
  const badge = round(root, [.27, .27, .065], [-.065, -.43, .52], blue, .035);
  badge.rotation.z = Math.PI / 4;

  const head = new THREE.Group(); root.add(head);
  head.position.y = .65;
  ball(head, [1.18, .875, .65], [0, .105, 0], white);
  ball(head, [.87, .53, .235], [-.055, .16, .50], navy);
  ball(head, [.17, .32, .25], [-1.12, -.035, .015], blue);
  const nearEar = ball(head, [.255, .36, .30], [1.08, -.115, .245], blue);
  nearEar.rotation.z = -.13;
  const earRing = new THREE.Mesh(new THREE.TorusGeometry(.155, .032, 12, 32), cyan);
  earRing.position.set(1.17, -.12, .52); earRing.scale.set(.76, 1.13, 1);
  earRing.rotation.set(0, .3, -.13); head.add(earRing);

  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 512; faceCanvas.height = 256;
  const faceContext = faceCanvas.getContext('2d');
  const faceTexture = new THREE.CanvasTexture(faceCanvas);
  faceTexture.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.65, .92),
    new THREE.MeshBasicMaterial({ map: faceTexture, transparent: true, depthWrite: false }));
  face.position.set(-.055, .16, .74); head.add(face);

  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 64; shadowCanvas.height = 64;
  const shadowContext = shadowCanvas.getContext('2d');
  const shadowGradient = shadowContext.createRadialGradient(32, 32, 3, 32, 32, 32);
  shadowGradient.addColorStop(0, 'rgba(130, 160, 222, 0.14)');
  shadowGradient.addColorStop(1, 'rgba(130, 160, 222, 0)');
  shadowContext.fillStyle = shadowGradient; shadowContext.fillRect(0, 0, 64, 64);
  const shadowTexture = new THREE.CanvasTexture(shadowCanvas);
  shadowTexture.colorSpace = THREE.SRGBColorSpace;
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.1, .3),
    new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false }));
  shadow.position.set(0, -1.20, -.65); scene.add(shadow);

  const legs = [-1, 1].map(side => {
    const hip = new THREE.Group(); hip.position.set(side * .25, -.79, 0); root.add(hip);
    round(hip, [.33, .49, .38], [0, -.18, .045], bodyWhite, .15);
    return hip;
  });
  const boneGeometry = new THREE.CapsuleGeometry(.15, 1, 5, 12);
  const arms = [-1, 1].map(side => {
    // Extra lengthwise rings keep the idle oval round rather than pinched at the cap joins.
    const geometry = new THREE.CapsuleGeometry(.15, 1, 8, 20, 12);
    geometry.attributes.position.setUsage(THREE.DynamicDrawUsage);
    const template = geometry.attributes.position.array.slice();
    const upper = new THREE.Mesh(geometry, bodyWhite), lower = new THREE.Mesh(boneGeometry, bodyWhite);
    root.add(upper, lower);
    const elbow = ball(root, [.14, .14, .14], [0, 0, 0], bodyWhite);
    const hand = ball(root, [.17, .16, .17], [side * .6, -.63, .2], bodyWhite);
    return { side, geometry, template, upper, lower, elbow, hand };
  });
  const bodyParts = [torso, ...legs.flatMap(leg => leg.children),
    ...arms.flatMap(({ upper, lower, elbow, hand }) => [upper, lower, elbow, hand])];
  function updateBodyMaterial() {
    const material = themeRoot.dataset.workspaceTheme === 'dark' ? bodyWhite : lightBodyWhite;
    bodyParts.forEach(part => { part.material = material; });
    wake();
  }
  const parcel = new THREE.Group(); root.add(parcel);
  round(parcel, [1.06, .78, .65], [0, 0, 0], cardboard, .075);
  round(parcel, [.16, .785, .014], [0, 0, .333], tape, .005);
  round(parcel, [.16, .014, .65], [0, .396, 0], tape, .005);
  round(parcel, [.29, .19, .016], [.29, -.19, .343], white, .012);
  for (let index = 0; index < 9; index++) {
    round(parcel, [index % 3 === 0 ? .022 : .012, .13, .009], [.18 + index * .026, -.19, .359], navy, .002);
  }
  parcel.rotation.y = -.13;
  parcel.scale.setScalar(.95);

  const from = new THREE.Vector3(), to = new THREE.Vector3(), delta = new THREE.Vector3();
  const axis = new THREE.Vector3(0, 1, 0);
  function placeBone(mesh, start, end, thickness = 1) {
    from.set(...start); to.set(...end);
    mesh.position.copy(from).add(to).multiplyScalar(.5);
    delta.copy(to).sub(from);
    const length = delta.length();
    mesh.visible = length > .0001 && thickness > .001;
    if (!mesh.visible) return;
    mesh.quaternion.setFromUnitVectors(axis, delta.multiplyScalar(1 / length));
    mesh.scale.set(thickness, length / 1.3, thickness);
  }
  function poseArm(arm, shoulder, elbow, wrist, embrace) {
    if (arm.lastBend !== embrace) {
      const positions = arm.geometry.attributes.position;
      // Blend a single rounded idle arm into the bent holding and thinking poses.
      for (let index = 0; index < positions.count; index++) {
        const offset = index * 3, y = arm.template[offset + 1];
        const cap = Math.max(0, Math.abs(y) - .5);
        const radius = Math.sqrt(Math.max(0, .15 ** 2 - cap ** 2));
        const ovalRadius = .177 * (1 + .20 * y / .65) * Math.sqrt(Math.max(0, 1 - (y / .65) ** 2));
        const ratio = radius > .00001 ? ovalRadius / radius : 1;
        positions.setXYZ(index, arm.template[offset] * mix(ratio, 1, embrace), y,
          arm.template[offset + 2] * mix(ratio * .87, 1, embrace));
      }
      positions.needsUpdate = true;
      arm.geometry.computeVertexNormals(); arm.geometry.computeBoundingSphere();
      arm.lastBend = embrace;
    }
    placeBone(arm.upper, shoulder, elbow);
    placeBone(arm.lower, elbow, wrist, embrace);
    arm.elbow.position.set(...elbow); arm.hand.position.set(...wrist);
    arm.elbow.visible = arm.hand.visible = embrace > .001;
    arm.elbow.scale.setScalar(.14 * embrace);
    arm.hand.scale.set(.17 * embrace, .16 * embrace, .17 * embrace);
  }
  const mix = THREE.MathUtils.lerp;
  const smooth = value => THREE.MathUtils.smoothstep(value, 0, 1);
  let expression = 'idle', sitting = 0, thinking = 0, replying = 0, flying = 0, previousTime = 0;
  let frame = 0, visible = true, disposed = false;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  function drawFace(time) {
    const ctx = faceContext;
    ctx.clearRect(0, 0, 512, 256);
    ctx.strokeStyle = '#f6fdff'; ctx.fillStyle = '#f6fdff';
    ctx.lineWidth = 10; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.shadowColor = '#62ceff'; ctx.shadowBlur = 9;
    const blink = reduced.matches ? 1 : 1 - .92 * Math.pow(Math.max(0, Math.cos(time * 1.15)), 50);
    for (const center of [155, 357]) {
      ctx.globalAlpha = (1 - thinking) * (1 - replying);
      ctx.beginPath();
      ctx.ellipse(center, 117, 28, Math.max(3, 46 * blink), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = (1 - thinking) * replying;
      const direction = center < 256 ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(center - direction * 26, 97);
      ctx.lineTo(center + direction * 18, 120);
      ctx.lineTo(center - direction * 26, 143);
      ctx.stroke();
    }
    ctx.globalAlpha = 1 - thinking;
    ctx.beginPath(); ctx.moveTo(231, 163);
    ctx.quadraticCurveTo(256, 188 + replying * (reduced.matches ? 8 : 10 + Math.sin(time * 16) * 8), 281, 163);
    ctx.stroke();
    ctx.globalAlpha = thinking;
    for (let index = 0; index < 3; index++) {
      const pulse = reduced.matches ? 1 : .7 + .3 * Math.sin(time * 5 - index * .9);
      ctx.beginPath(); ctx.arc(196 + index * 60, 125, 10 * pulse, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1; faceTexture.needsUpdate = true;
  }
  function render(now) {
    frame = 0;
    if (disposed || !visible || document.visibilityState === 'hidden') return;
    const seconds = now / 1000;
    const dt = Math.min((now - previousTime) / 1000 || .016, .05); previousTime = now;
    const blend = reduced.matches ? 1 : 1 - Math.exp(-dt * 6);
    const target = expression === 'holding' ? 1 : 0;
    sitting = mix(sitting, target, blend);
    thinking = mix(thinking, expression === 'thinking' ? 1 : 0, blend);
    replying = mix(replying, expression === 'replying' || expression === 'holding' ? 1 : 0, blend);
    const sit = smooth(sitting), embrace = smooth(Math.min(1, sitting * 1.3));
    lightShading.illustrationShade.value.lerpColors(standingShade, seatedShading.illustrationShade.value, embrace);
    lightShading.illustrationContour.value = mix(standingContour, seatedShading.illustrationContour.value, embrace);
    lightShading.illustrationContourWidth.value = mix(standingContourWidth, seatedShading.illustrationContourWidth.value, embrace);
    flying = mix(flying, !reduced.matches && expression === 'flying' ? 1 : 0, blend);
    root.position.y = .21 * smooth(flying) - .2 * sit + (reduced.matches || expression === 'blink-only' ? 0 : Math.sin(seconds * 2) * .015);
    root.rotation.z = .12 * smooth(flying);
    head.rotation.y = -.035;
    head.rotation.x = .04 * sit;
    head.rotation.z = .02 - .03 * sit + thinking * (reduced.matches ? 0 : Math.sin(seconds * 1.7) * .035);
    legs.forEach(leg => { leg.rotation.x = -1.05 * sit; });
    for (const arm of arms) {
      const side = arm.side;
      const pondering = side === 1 ? smooth(thinking) * (1 - embrace) : 0;
      const idleHandX = side === 1 ? .77 : .72;
      const idleHandY = side === 1 ? -.66 : -.63;
      const shoulder = [side * mix(.44, .53, embrace), mix(-.11, -.18, embrace), mix(.14, .04, embrace)];
      const elbow = [side * mix(idleHandX, .70, embrace), mix(idleHandY, -.36, embrace), mix(.25, .52, embrace)];
      const wrist = [side * mix(idleHandX, .46, embrace), mix(idleHandY, -.50, embrace), mix(.25, 1.12, embrace)];
      wrist[0] = mix(wrist[0], .46, pondering);
      wrist[1] = mix(wrist[1], .25, pondering);
      wrist[2] = mix(wrist[2], .69, pondering);
      elbow[1] = mix(elbow[1], -.23, pondering);
      elbow[2] = mix(elbow[2], .45, pondering);
      poseArm(arm, shoulder, elbow, wrist, Math.max(embrace, pondering));
    }
    parcel.visible = sitting >= .62;
    parcel.position.set(0, -.42, .88);
    parcel.rotation.x = 0;
    drawFace(seconds);
    renderer.render(scene, camera);
    canvas.dataset.ready = 'true';
    canvas.dataset.sitting = sitting.toFixed(3);
    canvas.dataset.parcelVisible = String(parcel.visible);
    canvas.dataset.parcelY = String(parcel.position.y);
    canvas.dataset.expression = expression;
    if (!reduced.matches) frame = requestAnimationFrame(render);
  }
  function wake() {
    if (!disposed && !frame && visible && document.visibilityState !== 'hidden') frame = requestAnimationFrame(render);
  }
  function resize() {
    const box = canvas.getBoundingClientRect();
    renderer.setSize(Math.max(1, box.width), Math.max(1, box.height), false); wake();
  }
  const observer = new ResizeObserver(resize); observer.observe(canvas);
  const visibilityObserver = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; wake(); });
  visibilityObserver.observe(canvas);
  const themeObserver = new MutationObserver(updateBodyMaterial);
  themeObserver.observe(themeRoot, { attributes: true, attributeFilter: ['data-workspace-theme'] });
  document.addEventListener('visibilitychange', wake);
  reduced.addEventListener('change', wake);
  updateBodyMaterial();
  resize();
  return {
    setExpression(value) { expression = value; wake(); },
    dispose() {
      disposed = true; cancelAnimationFrame(frame);
      observer.disconnect(); visibilityObserver.disconnect(); themeObserver.disconnect();
      document.removeEventListener('visibilitychange', wake); reduced.removeEventListener('change', wake);
      const geometries = new Set(), materials = new Set([bodyWhite, lightBodyWhite]);
      scene.traverse(object => { if (object.geometry) geometries.add(object.geometry); if (object.material) materials.add(object.material); });
      geometries.forEach(geometry => geometry.dispose()); materials.forEach(material => material.dispose());
      faceTexture.dispose(); shadowTexture.dispose(); renderer.dispose();
    }
  };
}
