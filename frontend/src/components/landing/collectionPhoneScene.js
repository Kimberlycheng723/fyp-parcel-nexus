import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export function createCollectionPhone(accentColor = '#2563eb') {
  const group = new THREE.Group();
  const material = color => new THREE.MeshStandardMaterial({ color, roughness: .72 });
  const skin = material('#ec9b7e'), thumb = material('#f2b196');
  const sleeve = material(accentColor);
  const frame = material('#27242e');
  function rounded(size, position, surface, radius = .06) {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(...size, 4, Math.min(radius, ...size.map(value => value / 2))), surface);
    mesh.position.set(...position); group.add(mesh); return mesh;
  }

  rounded([.44, .72, .26], [-.37, .54, -.08], skin, .12).rotation.z = -.24;
  rounded([.32, .44, .23], [-.47, .1, -.08], skin, .1).rotation.z = -.4;
  rounded([.38, .24, .28], [-.54, -.1, -.05], sleeve, .035).rotation.z = -.4;
  rounded([.42, .63, .28], [.36, .43, -.07], skin, .12).rotation.z = .3;
  rounded([.3, .43, .24], [.48, .08, -.04], skin, .09).rotation.z = .6;
  rounded([.43, .25, .3], [.58, -.1, -.02], sleeve, .035).rotation.z = .6;
  rounded([.15, .24, .16], [-.46, 1.23, -.03], thumb, .065).rotation.z = .12;
  rounded([.15, .27, .16], [.46, .96, -.03], thumb, .065).rotation.z = -.15;

  rounded([.96, 1.7, .18], [0, 1, .05], frame, .085);
  rounded([.82, 1.54, .026], [0, 1, .156], new THREE.MeshBasicMaterial({ color: '#fffdf8' }), .012);
  rounded([.34, .065, .03], [0, 1.72, .18], frame, .025);
  rounded([.18, .017, .012], [0, .3, .176], frame, .006);
  rounded([.13, .37, .14], [.45, .76, .2], thumb, .06).rotation.z = -.15;
  rounded([.14, .33, .14], [-.43, .79, .2], thumb, .06).rotation.z = .18;

  const image = document.createElement('canvas'); image.width = image.height = 256;
  const context = image.getContext('2d');
  const screen = '#fffdf8';
  context.fillStyle = screen; context.fillRect(0, 0, 256, 256);
  context.fillStyle = '#17151c';
  const tile = 14;
  const block = (x, y, w, h) => context.fillRect(16 + x * tile, 16 + y * tile, w * tile, h * tile);
  // Use only two finder-like squares and decorative blocks, with no encoded data.
  for (const [x, y] of [[0, 0], [11, 11]]) {
    context.fillStyle = '#17151c'; block(x, y, 5, 5);
    context.fillStyle = screen; block(x + 1, y + 1, 3, 3);
    context.fillStyle = '#17151c'; block(x + 2, y + 2, 1, 1);
  }
  for (const dimensions of [
    [8, 0, 2, 2], [12, 1, 4, 1], [12, 2, 1, 3], [15, 4, 1, 2],
    [7, 4, 3, 1], [7, 5, 1, 3], [1, 7, 3, 2], [4, 8, 2, 1],
    [10, 6, 2, 2], [13, 8, 3, 1], [8, 9, 2, 1], [9, 10, 1, 3],
    [0, 11, 2, 2], [3, 14, 3, 2], [5, 11, 2, 2], [7, 15, 3, 1]
  ]) block(...dimensions);
  const texture = new THREE.CanvasTexture(image); texture.colorSpace = THREE.SRGBColorSpace;
  const qr = new THREE.Mesh(new THREE.PlaneGeometry(.66, .66), new THREE.MeshBasicMaterial({ map: texture }));
  qr.position.set(0, 1.02, .181); group.add(qr);
  for (let index = 0; index < 3; index++) {
    rounded([.035, .17, .035], [.64 + index * .11, 1.79 - index * .11, .03], sleeve, .014).rotation.z = -.35 - index * .4;
  }
  return { group, qr };
}
