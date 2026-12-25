import * as THREE from 'three';

function finishColorTex(canvas: HTMLCanvasElement, maxAniso: number, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

export function createRoadTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // Base worn asphalt
  ctx.fillStyle = '#3c4048';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle speckle noise
  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 45 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Dusty road shoulders
  const gradL = ctx.createLinearGradient(0, 0, 68, 0);
  gradL.addColorStop(0, 'rgba(138, 114, 86, 0.78)');
  gradL.addColorStop(1, 'rgba(138, 114, 86, 0)');
  ctx.fillStyle = gradL;
  ctx.fillRect(0, 0, 68, 512);

  const gradR = ctx.createLinearGradient(512, 0, 444, 0);
  gradR.addColorStop(0, 'rgba(138, 114, 86, 0.78)');
  gradR.addColorStop(1, 'rgba(138, 114, 86, 0)');
  ctx.fillStyle = gradR;
  ctx.fillRect(444, 0, 68, 512);

  // Dashed yellow center divider
  ctx.fillStyle = '#f2c94c';
  for (let y = 16; y < 512; y += 128) {
    ctx.fillRect(249, y, 14, 72);
  }

  // Side faded white edge lines
  ctx.fillStyle = 'rgba(241, 245, 249, 0.45)';
  ctx.fillRect(36, 0, 8, 512);
  ctx.fillRect(468, 0, 8, 512);

  return finishColorTex(c, maxAniso, 1, 9);
}

export function createGroundTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#b99c79';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 1 + Math.random() * 2.5;
    const shade = Math.random() > 0.5 ? 'rgba(145,112,78,0.22)' : 'rgba(218,195,160,0.2)';
    ctx.fillStyle = shade;
    ctx.fillRect(x, y, r, r);
  }

  // Subtle paving stone lines
  ctx.strokeStyle = 'rgba(92, 72, 52, 0.16)';
  ctx.lineWidth = 2;
  for (let y = 0; y < 256; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  for (let x = 0; x < 256; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }

  return finishColorTex(c, maxAniso, 14, 18);
}

export function createBrickTexture(maxAniso: number, baseHex: string, mortarHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = mortarHex;
  ctx.fillRect(0, 0, 256, 256);

  const bw = 64;
  const bh = 32;
  for (let row = 0; row < 8; row++) {
    const offset = row % 2 === 0 ? 0 : bw / 2;
    for (let col = -1; col < 5; col++) {
      ctx.fillStyle = baseHex;
      ctx.fillRect(col * bw + offset + 2, row * bh + 2, bw - 4, bh - 4);
      // Slight plaster variation
      ctx.fillStyle = (row + col) % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
      ctx.fillRect(col * bw + offset + 2, row * bh + 2, bw - 4, bh - 4);
    }
  }
  return finishColorTex(c, maxAniso, 1, 1);
}

export function createStripedAwningTexture(maxAniso: number, colA: string, colB: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const stripes = 8;
  const sw = c.width / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? colA : colB;
    ctx.fillRect(i * sw, 0, sw, c.height);
  }
  // Subtle woven fabric shade
  const g = ctx.createLinearGradient(0, 0, 0, c.height);
  g.addColorStop(0, 'rgba(0,0,0,0.12)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.05)');
  g.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, c.width, c.height);
  return finishColorTex(c, maxAniso);
}

export function createStallSignTexture(maxAniso: number, title: string, emoji: string, bgColor: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#fff9eb';
  ctx.fillRect(0, 0, 512, 128);

  // Decorative colored border
  ctx.strokeStyle = bgColor;
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 498, 114);

  // Inner thin gold trim
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 3;
  ctx.strokeRect(20, 20, 472, 88);

  ctx.fillStyle = '#1e293b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 46px "DM Sans", sans-serif';
  ctx.fillText(`${emoji} ${title}`, 256, 66);

  return finishColorTex(c, maxAniso);
}

export function createThailaTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d95b43';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#f3d28f';
  for (let x = 0; x < 128; x += 16) {
    ctx.fillRect(x, 0, 4, 128);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  for (let y = 0; y < 128; y += 16) {
    ctx.fillRect(0, y, 128, 3);
  }
  return finishColorTex(c, maxAniso);
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
  grad.addColorStop(0, 'rgba(15, 20, 30, 0.45)');
  grad.addColorStop(1, 'rgba(15, 20, 30, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export interface FaceOptions {
  skinHex?: string;
  bindi?: boolean;
  mustache?: boolean;
  glasses?: boolean;
  smile?: 'warm' | 'big' | 'calm';
  hairHex?: string;
}

/**
 * Generates an equirectangular head texture with the face centered at u = 0.25 (+Z on SphereGeometry
 * rotated -Math.PI / 2 around Y, or directly visible when SphereGeometry is oriented forward).
 */
export function createFaceTexture(maxAniso: number, opts: FaceOptions = {}): THREE.CanvasTexture {
  const skin = opts.skinHex ?? '#d2956e';
  const hair = opts.hairHex ?? '#1c1917';
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  // Base warm skin fill
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle top hairline around upper dome
  ctx.fillStyle = hair;
  ctx.fillRect(0, 0, 512, 62);
  // Side hairline curve leaving forehead open
  ctx.beginPath();
  ctx.arc(256, 132, 118, Math.PI * 1.15, Math.PI * 1.85);
  ctx.lineTo(512, 0);
  ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.fill();

  // Face center coordinates (middle of canvas = u: 0.5)
  const cx = 256;
  const eyeY = 122;
  const eyeSep = 36;

  // Rosy cheeks
  ctx.fillStyle = 'rgba(225, 92, 92, 0.28)';
  ctx.beginPath();
  ctx.ellipse(cx - 52, 152, 18, 11, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + 52, 152, 18, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyebrows
  ctx.strokeStyle = hair;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - eyeSep - 18, eyeY - 22);
  ctx.quadraticCurveTo(cx - eyeSep, eyeY - 30, cx - eyeSep + 16, eyeY - 21);
  ctx.moveTo(cx + eyeSep - 16, eyeY - 21);
  ctx.quadraticCurveTo(cx + eyeSep, eyeY - 30, cx + eyeSep + 18, eyeY - 22);
  ctx.stroke();

  // Eyes (sclera + iris + pupil + bright catchlight)
  for (const side of [-1, 1]) {
    const ex = cx + side * eyeSep;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, 15, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eyeliner / upper lid line
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(ex, eyeY - 1, 15, 11, 0, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();

    // Dark warm brown iris
    ctx.fillStyle = '#3b2416';
    ctx.beginPath();
    ctx.arc(ex, eyeY + 1, 8, 0, Math.PI * 2);
    ctx.fill();

    // Pupil
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(ex, eyeY + 1, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Catchlight sparkle
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 2.5, eyeY - 2, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Optional bindi for Mummy, Sita Didi, Meera Aunty
  if (opts.bindi) {
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(cx, 92, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(cx - 1.5, 90.5, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle nose bridge shadow
  ctx.strokeStyle = 'rgba(92, 52, 32, 0.45)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, 124);
  ctx.quadraticCurveTo(cx - 5, 148, cx + 6, 150);
  ctx.stroke();

  // Optional glasses
  if (opts.glasses) {
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.roundRect(cx - eyeSep - 21, eyeY - 17, 42, 33, 8);
    ctx.roundRect(cx + eyeSep - 21, eyeY - 17, 42, 33, 8);
    ctx.moveTo(cx - eyeSep + 21, eyeY - 2);
    ctx.lineTo(cx + eyeSep - 21, eyeY - 2);
    ctx.stroke();
  }

  // Optional mustache
  if (opts.mustache) {
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.moveTo(cx, 162);
    ctx.quadraticCurveTo(cx - 24, 155, cx - 38, 174);
    ctx.quadraticCurveTo(cx - 14, 174, cx, 168);
    ctx.quadraticCurveTo(cx + 14, 174, cx + 38, 174);
    ctx.quadraticCurveTo(cx + 24, 155, cx, 162);
    ctx.fill();
  }

  // Expressive smiling mouth
  ctx.strokeStyle = '#7f1d1d';
  ctx.lineWidth = 5;
  ctx.beginPath();
  if (opts.smile === 'big') {
    ctx.fillStyle = '#991b1b';
    ctx.arc(cx, 176, 20, 0.08 * Math.PI, 0.92 * Math.PI);
    ctx.fill();
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(cx - 13, 176, 26, 6);
  } else if (opts.smile === 'calm') {
    ctx.moveTo(cx - 16, 176);
    ctx.quadraticCurveTo(cx, 184, cx + 16, 176);
    ctx.stroke();
  } else {
    ctx.moveTo(cx - 20, 174);
    ctx.quadraticCurveTo(cx, 194, cx + 20, 174);
    ctx.stroke();
  }

  return finishColorTex(c, maxAniso);
}
