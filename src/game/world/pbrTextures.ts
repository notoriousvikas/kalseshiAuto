import * as THREE from "three";

export interface TextureBundle {
  asphaltMap: THREE.CanvasTexture;
  asphaltNormal: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  asphaltDryRoughness: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  sidewalkNormal: THREE.CanvasTexture;
  shutterMap: THREE.CanvasTexture;
  facadeMap: THREE.CanvasTexture;
  facadeNormal: THREE.CanvasTexture;
  facadeEmissiveMap: THREE.CanvasTexture;
  zebraMap: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  foliageMap: THREE.CanvasTexture;
  lightPoolMap: THREE.CanvasTexture;
  parkLawnMap: THREE.CanvasTexture;
  sandstoneMap: THREE.CanvasTexture;
  sandstoneNormal: THREE.CanvasTexture;
  plasterWallMap: THREE.CanvasTexture;
  commercialFacadeMap: THREE.CanvasTexture;
  commercialEmissiveMap: THREE.CanvasTexture;
  awningStripTex: THREE.CanvasTexture;
  awningTealTex: THREE.CanvasTexture;
  concreteViaductMap: THREE.CanvasTexture;
  concreteNormal: THREE.CanvasTexture;
  cpShopfrontMap: THREE.CanvasTexture;
  cpShopfrontEmissiveMap: THREE.CanvasTexture;
}

let cachedBundle: TextureBundle | null = null;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  return [canvas, ctx];
}

/** Smooth a grayscale heightfield canvas with a separable Gaussian-like 3x3 weighted pass (zero grazing-angle blockiness!) */
function blurHeightCanvas(srcCanvas: HTMLCanvasElement, passes = 2): HTMLCanvasElement {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const [outCanvas, outCtx] = makeCanvas(w, h);
  let cur = srcCanvas.getContext("2d")!.getImageData(0, 0, w, h);
  const tmp = outCtx.createImageData(w, h);
  const weights = [1, 2, 1];

  for (let p = 0; p < passes; p++) {
    const s = cur.data;
    const t = tmp.data;
    // Horizontal pass
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let k = -1; k <= 1; k++) {
          const xx = (x + k + w) % w;
          sum += s[(y * w + xx) * 4] * weights[k + 1];
        }
        const v = sum >> 2;
        const i = (y * w + x) * 4;
        t[i] = v; t[i + 1] = v; t[i + 2] = v; t[i + 3] = 255;
      }
    }
    // Vertical pass back into cur
    const dst = cur.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let k = -1; k <= 1; k++) {
          const yy = (y + k + h) % h;
          sum += t[(yy * w + x) * 4] * weights[k + 1];
        }
        const v = sum >> 2;
        const i = (y * w + x) * 4;
        dst[i] = v; dst[i + 1] = v; dst[i + 2] = v; dst[i + 3] = 255;
      }
    }
  }
  outCtx.putImageData(cur, 0, 0);
  return outCanvas;
}

/** Convert a heightfield grayscale canvas (0..255) into a crisp tangent-space normal map */
function heightToNormalTex(
  hCanvas: HTMLCanvasElement,
  strength: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const w = hCanvas.width;
  const h = hCanvas.height;
  const srcCtx = hCanvas.getContext("2d")!;
  const src = srcCtx.getImageData(0, 0, w, h).data;
  const [nCanvas, nCtx] = makeCanvas(w, h);
  const dst = nCtx.createImageData(w, h);
  const d = dst.data;

  const sample = (x: number, y: number) => {
    const cx = ((x % w) + w) % w;
    const cy = ((y % h) + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x - 1, y) - sample(x + 1, y)) * strength;
      const dy = (sample(x, y - 1) - sample(x, y + 1)) * strength;
      const invLen = 1 / Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      d[i] = Math.round(((dx * invLen) * 0.5 + 0.5) * 255);
      d[i + 1] = Math.round(((dy * invLen) * 0.5 + 0.5) * 255);
      d[i + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      d[i + 3] = 255;
    }
  }
  nCtx.putImageData(dst, 0, 0);
  const tex = new THREE.CanvasTexture(nCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

function seededRand(seed0: number) {
  let s = seed0 >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function getPbrTextures(): TextureBundle | null {
  if (typeof document === "undefined") return null;
  if (cachedBundle) return cachedBundle;

  // ── 1. Weathered Delhi Bitumen Asphalt (aggregate, patch repairs, tire wear, oil, silt, cracks) ──
  const [aCanvas, aCtx] = makeCanvas(512, 512);
  const [ahCanvas, ahCtx] = makeCanvas(512, 512);
  const randA = seededRand(90123);

  aCtx.fillStyle = "#34373D";
  aCtx.fillRect(0, 0, 512, 512);
  ahCtx.fillStyle = "#808080";
  ahCtx.fillRect(0, 0, 512, 512);

  // Subtle broad bitumen tonal mottling
  for (let i = 0; i < 42; i++) {
    const mx = randA() * 512;
    const my = randA() * 512;
    const mr = 36 + randA() * 88;
    const g = aCtx.createRadialGradient(mx, my, 4, mx, my, mr);
    const darker = randA() > 0.45;
    g.addColorStop(0, darker ? "rgba(28,30,34,0.28)" : "rgba(76,74,70,0.2)");
    g.addColorStop(1, "rgba(52,55,61,0)");
    aCtx.fillStyle = g;
    aCtx.beginPath();
    aCtx.arc(mx, my, mr, 0, Math.PI * 2);
    aCtx.fill();
  }

  // Authentic rectangular cold-tar patch repairs (instant Delhi road realism!)
  const patches = [
    { x: 74, y: 88, w: 68, h: 94, c: "rgba(30,32,36,0.62)" },
    { x: 312, y: 292, w: 86, h: 112, c: "rgba(27,29,33,0.58)" },
    { x: 184, y: 374, w: 54, h: 68, c: "rgba(38,40,45,0.55)" },
  ];
  for (const p of patches) {
    aCtx.fillStyle = p.c;
    aCtx.fillRect(p.x, p.y, p.w, p.h);
    aCtx.strokeStyle = "rgba(18,19,22,0.82)";
    aCtx.lineWidth = 3;
    aCtx.strokeRect(p.x, p.y, p.w, p.h);
    ahCtx.fillStyle = "#929292";
    ahCtx.fillRect(p.x, p.y, p.w, p.h);
    ahCtx.strokeStyle = "#4A4A4A";
    ahCtx.lineWidth = 4;
    ahCtx.strokeRect(p.x, p.y, p.w, p.h);
  }

  // Multi-scale crushed-granite aggregate speckle (subtle natural bitumen grain!)
  for (let i = 0; i < 18000; i++) {
    const x = Math.floor(randA() * 512);
    const y = Math.floor(randA() * 512);
    const v = 40 + Math.floor(randA() * 34);
    const warm = randA() > 0.65 ? 3 : 0;
    aCtx.fillStyle = `rgb(${v + warm},${v + Math.floor(warm / 2)},${v + 2})`;
    aCtx.fillRect(x, y, 1, 1);
    const hv = 114 + Math.floor(randA() * 28);
    ahCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    ahCtx.fillRect(x, y, 2, 2);
  }

  // Dusty ochre-sand kerbside silt accumulation (stronger near both curbs!)
  const dustL = aCtx.createLinearGradient(0, 0, 88, 0);
  dustL.addColorStop(0, "rgba(166, 144, 114, 0.36)");
  dustL.addColorStop(0.45, "rgba(156, 136, 108, 0.14)");
  dustL.addColorStop(1, "rgba(156, 136, 108, 0)");
  aCtx.fillStyle = dustL;
  aCtx.fillRect(0, 0, 88, 512);
  const dustR = aCtx.createLinearGradient(424, 0, 512, 0);
  dustR.addColorStop(0, "rgba(156, 136, 108, 0)");
  dustR.addColorStop(0.55, "rgba(156, 136, 108, 0.14)");
  dustR.addColorStop(1, "rgba(166, 144, 114, 0.36)");
  aCtx.fillStyle = dustR;
  aCtx.fillRect(424, 0, 88, 512);

  // Dark rubber tire-polish tracks + subtle center oil sheen
  for (const tx of [94, 174, 302, 382]) {
    const tg = aCtx.createLinearGradient(tx - 18, 0, tx + 18, 0);
    tg.addColorStop(0, "rgba(18,20,24,0)");
    tg.addColorStop(0.5, "rgba(16,18,22,0.44)");
    tg.addColorStop(1, "rgba(18,20,24,0)");
    aCtx.fillStyle = tg;
    aCtx.fillRect(tx - 18, 0, 36, 512);
  }
  const oilG = aCtx.createLinearGradient(128, 0, 148, 0);
  oilG.addColorStop(0, "rgba(15,17,20,0)");
  oilG.addColorStop(0.5, "rgba(12,14,18,0.22)");
  oilG.addColorStop(1, "rgba(15,17,20,0)");
  aCtx.fillStyle = oilG;
  aCtx.fillRect(128, 0, 20, 512);

  // Tar-sealed hairline & branching alligator cracks
  const drawCrack = (pts: [number, number][], w: number) => {
    aCtx.strokeStyle = "rgba(14,15,18,0.78)";
    aCtx.lineWidth = w;
    aCtx.beginPath();
    aCtx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) aCtx.lineTo(pts[i][0], pts[i][1]);
    aCtx.stroke();

    ahCtx.strokeStyle = "#2E2E2E";
    ahCtx.lineWidth = w + 1.5;
    ahCtx.beginPath();
    ahCtx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ahCtx.lineTo(pts[i][0], pts[i][1]);
    ahCtx.stroke();
  };
  drawCrack([[138, 22], [156, 98], [142, 184], [164, 248], [152, 312]], 2.2);
  drawCrack([[142, 184], [116, 212], [102, 240]], 1.4);
  drawCrack([[354, 14], [372, 118], [358, 198], [380, 274]], 1.9);
  drawCrack([[362, 404], [336, 448], [344, 496]], 1.7);

  // Slightly chipped/weathered white lane edge lines & amber center divider
  aCtx.fillStyle = "#D4D7DC";
  aCtx.fillRect(14, 0, 8, 512);
  aCtx.fillRect(490, 0, 8, 512);
  aCtx.fillStyle = "#D4A324";
  for (let y = 16; y < 512; y += 96) {
    aCtx.fillRect(252, y, 8, 52);
  }
  // Faint scuff speckles chipping painted stripes naturally
  aCtx.fillStyle = "rgba(52,55,61,0.45)";
  for (let i = 0; i < 120; i++) {
    const sy = Math.floor(randA() * 512);
    aCtx.fillRect(14 + Math.floor(randA() * 8), sy, 2, 2);
    aCtx.fillRect(490 + Math.floor(randA() * 8), sy, 2, 2);
    aCtx.fillRect(252 + Math.floor(randA() * 8), sy, 2, 2);
  }

  const asphaltMap = new THREE.CanvasTexture(aCanvas);
  asphaltMap.colorSpace = THREE.SRGBColorSpace;
  asphaltMap.wrapS = THREE.RepeatWrapping;
  asphaltMap.wrapT = THREE.RepeatWrapping;
  asphaltMap.repeat.set(1, 18);
  asphaltMap.anisotropy = 8;

  // 2. Smooth Gaussian-blurred Tangent-Space Asphalt Normal Map (silky at grazing angles!)
  const asphaltNormal = heightToNormalTex(blurHeightCanvas(ahCanvas, 2), 0.72, 1, 18);

  // 3. Wet Asphalt Roughness Map (monsoon puddles)
  const [rCanvas, rCtx] = makeCanvas(256, 256);
  rCtx.fillStyle = "#B8B8B8";
  rCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 18; i++) {
    const px = ((i * 53) % 200) + 28;
    const py = ((i * 97) % 200) + 28;
    const rad = 18 + (i % 26);
    const grad = rCtx.createRadialGradient(px, py, 2, px, py, rad);
    grad.addColorStop(0, "#101010");
    grad.addColorStop(1, "#B8B8B8");
    rCtx.fillStyle = grad;
    rCtx.beginPath();
    rCtx.arc(px, py, rad, 0, Math.PI * 2);
    rCtx.fill();
  }
  const asphaltRoughness = new THREE.CanvasTexture(rCanvas);
  asphaltRoughness.wrapS = THREE.RepeatWrapping;
  asphaltRoughness.wrapT = THREE.RepeatWrapping;
  asphaltRoughness.repeat.set(1, 18);

  // 3b. Smooth Dry Asphalt Roughness Map (worn semi-gloss tire polish + zero blocky specks!)
  const [drCanvas, drCtx] = makeCanvas(256, 256);
  drCtx.fillStyle = "#E4E4E4";
  drCtx.fillRect(0, 0, 256, 256);
  for (const tx of [47, 87, 151, 191]) {
    const tg = drCtx.createLinearGradient(tx - 12, 0, tx + 12, 0);
    tg.addColorStop(0, "#E4E4E4");
    tg.addColorStop(0.5, "#B0B0B0");
    tg.addColorStop(1, "#E4E4E4");
    drCtx.fillStyle = tg;
    drCtx.fillRect(tx - 12, 0, 24, 256);
  }
  // Slightly smoother aged tar patch repairs
  drCtx.fillStyle = "#9C9C9C";
  drCtx.fillRect(37, 44, 34, 47);
  drCtx.fillRect(156, 146, 43, 56);
  for (let i = 0; i < 1600; i++) {
    const x = Math.floor(randA() * 256);
    const y = Math.floor(randA() * 256);
    const v = 192 + Math.floor(randA() * 44);
    drCtx.fillStyle = `rgb(${v},${v},${v})`;
    drCtx.fillRect(x, y, 1, 1);
  }
  const asphaltDryRoughness = new THREE.CanvasTexture(blurHeightCanvas(drCanvas, 2));
  asphaltDryRoughness.wrapS = THREE.RepeatWrapping;
  asphaltDryRoughness.wrapT = THREE.RepeatWrapping;
  asphaltDryRoughness.repeat.set(1, 18);

  // ── 4. Interlocking Delhi Terracotta & Grey Sidewalk Pavers + Normal Map ──
  const [sCanvas, sCtx] = makeCanvas(512, 512);
  const [shHCanvas, shHCtx] = makeCanvas(512, 512);
  const randS = seededRand(44117);
  sCtx.fillStyle = "#625C54";
  sCtx.fillRect(0, 0, 512, 512);
  shHCtx.fillStyle = "#484848";
  shHCtx.fillRect(0, 0, 512, 512);

  for (let row = 0; row < 16; row++) {
    const off = (row % 2) * 32;
    for (let col = -1; col < 9; col++) {
      const x = col * 64 + off;
      const y = row * 32;
      const isAccent = (row + col) % 5 === 0;
      const shade = Math.floor(randS() * 22) - 11;
      sCtx.fillStyle = isAccent
        ? `rgb(${156 + shade},${122 + shade},${106 + shade})`
        : `rgb(${152 + shade},${146 + shade},${138 + shade})`;
      sCtx.fillRect(x + 2, y + 2, 60, 28);
      shHCtx.fillStyle = `rgb(${198 + Math.floor(shade * 0.8)},${198 + Math.floor(shade * 0.8)},${198 + Math.floor(shade * 0.8)})`;
      shHCtx.fillRect(x + 2, y + 2, 60, 28);
    }
  }
  // Grit, dust patches & fallen dry leaf flecks
  for (let i = 0; i < 6500; i++) {
    const px = Math.floor(randS() * 512);
    const py = Math.floor(randS() * 512);
    sCtx.fillStyle = randS() > 0.5 ? "rgba(65,55,45,0.12)" : "rgba(235,225,210,0.12)";
    sCtx.fillRect(px, py, 2, 2);
  }
  for (let i = 0; i < 24; i++) {
    sCtx.fillStyle = randS() > 0.5 ? "rgba(116,96,52,0.45)" : "rgba(88,104,48,0.4)";
    sCtx.fillRect(Math.floor(randS() * 512), Math.floor(randS() * 512), 4, 2);
  }
  const sidewalkMap = new THREE.CanvasTexture(sCanvas);
  sidewalkMap.colorSpace = THREE.SRGBColorSpace;
  sidewalkMap.wrapS = THREE.RepeatWrapping;
  sidewalkMap.wrapT = THREE.RepeatWrapping;
  sidewalkMap.repeat.set(22, 22);
  sidewalkMap.anisotropy = 4;
  const sidewalkNormal = heightToNormalTex(shHCanvas, 1.8, 22, 22);

  // ── 5. Corrugated Metal Shop Shutter (weathered steel + stencil mark hint + base dust) ──
  const [shCanvas, shCtx] = makeCanvas(256, 256);
  shCtx.fillStyle = "#5B6470";
  shCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 12) {
    shCtx.fillStyle = "#8C96A3";
    shCtx.fillRect(0, y, 256, 5);
    shCtx.fillStyle = "#363E49";
    shCtx.fillRect(0, y + 5, 256, 3);
  }
  const shutterGrad = shCtx.createLinearGradient(0, 165, 0, 256);
  shutterGrad.addColorStop(0, "rgba(120, 96, 72, 0)");
  shutterGrad.addColorStop(1, "rgba(110, 84, 58, 0.42)");
  shCtx.fillStyle = shutterGrad;
  shCtx.fillRect(0, 165, 256, 91);
  // Subtle lock bar
  shCtx.fillStyle = "#272E37";
  shCtx.fillRect(0, 226, 256, 10);
  const shutterMap = new THREE.CanvasTexture(shCanvas);
  shutterMap.colorSpace = THREE.SRGBColorSpace;

  // ── 6. High-Detail Architectural Plaster Facade + Weathering + Normal Map + Night Interiors ──
  const [fCanvas, fCtx] = makeCanvas(512, 512);
  const [fhCanvas, fhCtx] = makeCanvas(512, 512);
  const [feCanvas, feCtx] = makeCanvas(512, 512);
  const randF = seededRand(77519);

  fCtx.fillStyle = "#ECE7DC";
  fCtx.fillRect(0, 0, 512, 512);
  fhCtx.fillStyle = "#B8B8B8";
  fhCtx.fillRect(0, 0, 512, 512);
  feCtx.fillStyle = "#000000";
  feCtx.fillRect(0, 0, 512, 512);

  // Fine hand-troweled Delhi lime plaster mottling (zero polka-dot speckles!)
  for (let i = 0; i < 6500; i++) {
    const gx = Math.floor(randF() * 512);
    const gy = Math.floor(randF() * 512);
    fCtx.fillStyle = randF() > 0.5 ? "rgba(58,48,38,0.022)" : "rgba(255,252,244,0.032)";
    fCtx.fillRect(gx, gy, 2, 1);
  }
  // Monsoon damp & dust weathering gradient near base
  const wallWeath = fCtx.createLinearGradient(0, 340, 0, 512);
  wallWeath.addColorStop(0, "rgba(75, 65, 55, 0)");
  wallWeath.addColorStop(1, "rgba(72, 60, 48, 0.24)");
  fCtx.fillStyle = wallWeath;
  fCtx.fillRect(0, 340, 512, 172);

  // Protruding concrete floor-band ledges + cornice shadow
  for (const fy of [236, 492]) {
    fCtx.fillStyle = "rgba(255,250,240,0.45)";
    fCtx.fillRect(0, fy - 4, 512, 5);
    fCtx.fillStyle = "rgba(55,50,44,0.28)";
    fCtx.fillRect(0, fy, 512, 14);
    fCtx.fillStyle = "rgba(20,18,15,0.2)";
    fCtx.fillRect(0, fy + 14, 512, 8);
    fhCtx.fillStyle = "#E8E8E8";
    fhCtx.fillRect(0, fy - 4, 512, 18);
  }

  const roomStates = [
    { lit: true, colorTop: "#FEF3C7", colorBot: "#D97706", curtain: true },
    { lit: false, colorTop: "#000000", colorBot: "#000000", curtain: false },
    { lit: true, colorTop: "#E0F2FE", colorBot: "#64748B", curtain: false },
    { lit: true, colorTop: "#FDE68A", colorBot: "#B45309", curtain: false },
    { lit: false, colorTop: "#000000", colorBot: "#000000", curtain: false },
    { lit: true, colorTop: "#FED7AA", colorBot: "#9A3412", curtain: true },
  ];

  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const wx = 52 + col * 152;
      const wy = 48 + row * 248;

      // Rainwater drip streaks under concrete sun-shade (instant lived-in Delhi realism!)
      const streak = fCtx.createLinearGradient(0, wy + 128, 0, wy + 188);
      streak.addColorStop(0, "rgba(62,56,48,0.26)");
      streak.addColorStop(1, "rgba(62,56,48,0)");
      fCtx.fillStyle = streak;
      fCtx.fillRect(wx - 4, wy + 128, 12, 54);
      fCtx.fillRect(wx + 88, wy + 128, 12, 60);

      // Top concrete sun-shade chhajja / lintel + crisp underside shadow
      fCtx.fillStyle = "#DDD6C8";
      fCtx.fillRect(wx - 12, wy - 16, 120, 14);
      fCtx.fillStyle = "rgba(18,18,22,0.34)";
      fCtx.fillRect(wx - 8, wy - 2, 112, 10);
      fhCtx.fillStyle = "#F4F4F4";
      fhCtx.fillRect(wx - 12, wy - 16, 120, 16);

      // Recessed window frame + protruding sill
      fCtx.fillStyle = "#252B33";
      fCtx.fillRect(wx, wy, 96, 128);
      fCtx.fillStyle = "#68645E";
      fCtx.fillRect(wx - 8, wy + 124, 112, 10);
      fhCtx.fillStyle = "#484848";
      fhCtx.fillRect(wx, wy, 96, 128);
      fhCtx.fillStyle = "#ECECEC";
      fhCtx.fillRect(wx - 8, wy + 124, 112, 12);

      // Sky-reflective double glass panes + inner curtain folds
      for (const px of [wx + 8, wx + 52]) {
        const glassGrad = fCtx.createLinearGradient(px, wy + 8, px, wy + 120);
        glassGrad.addColorStop(0, "#769CBF");
        glassGrad.addColorStop(0.5, "#36526E");
        glassGrad.addColorStop(1, "#1C2A3A");
        fCtx.fillStyle = glassGrad;
        fCtx.fillRect(px, wy + 8, 36, 112);

        // Specular diagonal sky glare
        fCtx.fillStyle = "rgba(255,244,218,0.28)";
        fCtx.beginPath();
        fCtx.moveTo(px + 4, wy + 38);
        fCtx.lineTo(px + 28, wy + 10);
        fCtx.lineTo(px + 34, wy + 24);
        fCtx.lineTo(px + 4, wy + 58);
        fCtx.closePath();
        fCtx.fill();

        if ((row + col) % 2 === 0) {
          fCtx.fillStyle = "rgba(232,216,188,0.24)";
          fCtx.fillRect(px, wy + 8, 12, 112);
          fCtx.fillStyle = "rgba(20,24,30,0.22)";
          fCtx.fillRect(px + 12, wy + 8, 3, 112);
        }
      }

      // Security grille bars
      fCtx.fillStyle = "rgba(18,22,28,0.42)";
      for (let by = wy + 30; by < wy + 116; by += 26) {
        fCtx.fillRect(wx + 8, by, 80, 3);
      }

      // Room-level night illumination
      const rs = roomStates[row * 3 + col];
      if (rs.lit) {
        const grad = feCtx.createLinearGradient(0, wy + 8, 0, wy + 120);
        grad.addColorStop(0, rs.colorTop);
        grad.addColorStop(1, rs.colorBot);
        feCtx.fillStyle = grad;
        feCtx.fillRect(wx + 8, wy + 8, 36, 112);
        feCtx.fillRect(wx + 52, wy + 8, 36, 112);
        if (rs.curtain) {
          feCtx.fillStyle = "rgba(15,23,42,0.58)";
          feCtx.fillRect(wx + 8, wy + 8, 16, 112);
          feCtx.fillRect(wx + 72, wy + 8, 16, 112);
        }
      }
    }
  }
  const facadeMap = new THREE.CanvasTexture(fCanvas);
  facadeMap.colorSpace = THREE.SRGBColorSpace;
  facadeMap.anisotropy = 4;
  const facadeNormal = heightToNormalTex(fhCanvas, 2.4, 1, 1);
  const facadeEmissiveMap = new THREE.CanvasTexture(feCanvas);
  facadeEmissiveMap.colorSpace = THREE.SRGBColorSpace;

  // ── 7. Zebra Crossing ──
  const [zCanvas, zCtx] = makeCanvas(256, 128);
  zCtx.fillStyle = "#32363C";
  zCtx.fillRect(0, 0, 256, 128);
  zCtx.fillStyle = "#E4E6EB";
  for (let x = 12; x < 256; x += 36) {
    zCtx.fillRect(x, 10, 20, 108);
  }
  // Subtle rubber scuff lines over white bars
  zCtx.fillStyle = "rgba(42,46,52,0.22)";
  for (let x = 0; x < 256; x += 64) {
    zCtx.fillRect(x + 22, 0, 10, 128);
  }
  const zebraMap = new THREE.CanvasTexture(zCanvas);
  zebraMap.colorSpace = THREE.SRGBColorSpace;

  // ── 8. Tree Bark Texture ──
  const [bCanvas, bCtx] = makeCanvas(128, 128);
  bCtx.fillStyle = "#5C4033";
  bCtx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 6) {
    bCtx.fillStyle = x % 12 === 0 ? "#4A3228" : "#6E4E3D";
    bCtx.fillRect(x, 0, 3, 128);
  }
  const barkMap = new THREE.CanvasTexture(bCanvas);
  barkMap.colorSpace = THREE.SRGBColorSpace;

  // ── 9. Leaf Foliage Texture ──
  const [lCanvas, lCtx] = makeCanvas(128, 128);
  lCtx.fillStyle = "#166534";
  lCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 180; i++) {
    const lx = (i * 47) % 128;
    const ly = (i * 83) % 128;
    lCtx.fillStyle = i % 3 === 0 ? "#22C55E" : i % 2 === 0 ? "#15803D" : "#14532D";
    lCtx.beginPath();
    lCtx.arc(lx, ly, 6 + (i % 5), 0, Math.PI * 2);
    lCtx.fill();
  }
  const foliageMap = new THREE.CanvasTexture(lCanvas);
  foliageMap.colorSpace = THREE.SRGBColorSpace;

  // ── 10. Soft Radial Ground Light Pool Texture ──
  const [lpCanvas, lpCtx] = makeCanvas(128, 128);
  const lpGrad = lpCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
  lpGrad.addColorStop(0, "rgba(255, 240, 195, 0.9)");
  lpGrad.addColorStop(0.35, "rgba(253, 214, 130, 0.38)");
  lpGrad.addColorStop(0.75, "rgba(250, 195, 95, 0.09)");
  lpGrad.addColorStop(1, "rgba(250, 195, 95, 0)");
  lpCtx.fillStyle = lpGrad;
  lpCtx.fillRect(0, 0, 128, 128);
  const lightPoolMap = new THREE.CanvasTexture(lpCanvas);
  lightPoolMap.colorSpace = THREE.SRGBColorSpace;

  // ── 11. Organic Delhi Park Lawn Texture (varied sun-dappled turf patches, zero neon flatness!) ──
  const [gCanvas, gCtx] = makeCanvas(512, 512);
  const randG = seededRand(55801);
  gCtx.fillStyle = "#486935";
  gCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 65; i++) {
    const gx = randG() * 512;
    const gy = randG() * 512;
    const gr = 28 + randG() * 64;
    const gg = gCtx.createRadialGradient(gx, gy, 4, gx, gy, gr);
    gg.addColorStop(0, randG() > 0.45 ? "rgba(104,138,68,0.28)" : "rgba(42,68,30,0.28)");
    gg.addColorStop(1, "rgba(72,105,53,0)");
    gCtx.fillStyle = gg;
    gCtx.beginPath();
    gCtx.arc(gx, gy, gr, 0, Math.PI * 2);
    gCtx.fill();
  }
  for (let i = 0; i < 12000; i++) {
    const gx = Math.floor(randG() * 512);
    const gy = Math.floor(randG() * 512);
    const pick = i % 5;
    gCtx.fillStyle =
      pick === 0 ? "#385529" : pick === 1 ? "#597D3F" : pick === 2 ? "#4F7238" : pick === 3 ? "#708448" : "#3E5C2F";
    gCtx.fillRect(gx, gy, 2, 3);
  }
  const parkLawnMap = new THREE.CanvasTexture(gCanvas);
  parkLawnMap.colorSpace = THREE.SRGBColorSpace;
  parkLawnMap.wrapS = THREE.RepeatWrapping;
  parkLawnMap.wrapT = THREE.RepeatWrapping;
  parkLawnMap.repeat.set(6, 6);

  // ── 12. Carved Agra / Dholpur Sandstone Ashlar Masonry + Normal Map ──
  const [ssCanvas, ssCtx] = makeCanvas(512, 512);
  const [sshCanvas, sshCtx] = makeCanvas(512, 512);
  const randSS = seededRand(61231);
  ssCtx.fillStyle = "#8C6344";
  ssCtx.fillRect(0, 0, 512, 512);
  sshCtx.fillStyle = "#525252";
  sshCtx.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 12; row++) {
    const off = (row % 2) * 42;
    for (let col = -1; col < 8; col++) {
      const x = col * 85 + off;
      const y = row * 43;
      const shade = Math.floor(randSS() * 28) - 14;
      ssCtx.fillStyle = `rgb(${194 + shade},${146 + shade},${106 + shade})`;
      ssCtx.fillRect(x + 2, y + 2, 81, 39);
      sshCtx.fillStyle = `rgb(${205 + Math.floor(shade * 0.7)},${205 + Math.floor(shade * 0.7)},${205 + Math.floor(shade * 0.7)})`;
      sshCtx.fillRect(x + 2, y + 2, 81, 39);
    }
  }
  for (let i = 0; i < 6500; i++) {
    ssCtx.fillStyle = randSS() > 0.5 ? "rgba(65,38,22,0.1)" : "rgba(255,235,205,0.1)";
    ssCtx.fillRect(Math.floor(randSS() * 512), Math.floor(randSS() * 512), 2, 2);
  }
  const sandstoneMap = new THREE.CanvasTexture(ssCanvas);
  sandstoneMap.colorSpace = THREE.SRGBColorSpace;
  sandstoneMap.wrapS = THREE.RepeatWrapping;
  sandstoneMap.wrapT = THREE.RepeatWrapping;
  sandstoneMap.repeat.set(3, 3);
  sandstoneMap.anisotropy = 4;
  const sandstoneNormal = heightToNormalTex(sshCanvas, 2.2, 3, 3);

  // ── 13. Weathered Residential Plaster Compound Wall Texture ──
  const [pwCanvas, pwCtx] = makeCanvas(256, 128);
  pwCtx.fillStyle = "#E4DCCB";
  pwCtx.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 2200; i++) {
    pwCtx.fillStyle = i % 2 === 0 ? "rgba(50,42,32,0.06)" : "rgba(255,255,255,0.08)";
    pwCtx.fillRect((i * 67) % 256, (i * 37) % 128, 2, 2);
  }
  const pwGrad = pwCtx.createLinearGradient(0, 68, 0, 128);
  pwGrad.addColorStop(0, "rgba(70,60,48,0)");
  pwGrad.addColorStop(1, "rgba(66,54,42,0.34)");
  pwCtx.fillStyle = pwGrad;
  pwCtx.fillRect(0, 68, 256, 60);
  pwCtx.fillStyle = "rgba(110,92,72,0.28)";
  pwCtx.fillRect(0, 102, 256, 6);
  const plasterWallMap = new THREE.CanvasTexture(pwCanvas);
  plasterWallMap.colorSpace = THREE.SRGBColorSpace;
  plasterWallMap.wrapS = THREE.RepeatWrapping;
  plasterWallMap.wrapT = THREE.ClampToEdgeWrapping;
  plasterWallMap.repeat.set(2, 1);

  // ── 14. Commercial Glass Curtain-Wall Office Facade + Evening Lit Floors ──
  const [cfCanvas, cfCtx] = makeCanvas(512, 512);
  cfCtx.fillStyle = "#CBD5E1";
  cfCtx.fillRect(0, 0, 512, 512);
  const [ceCanvas, ceCtx] = makeCanvas(512, 512);
  ceCtx.fillStyle = "#000000";
  ceCtx.fillRect(0, 0, 512, 512);
  for (let r = 0; r < 4; r++) {
    const fy = r * 128;
    cfCtx.fillStyle = "#8C9AAB";
    cfCtx.fillRect(0, fy, 512, 26);
    cfCtx.fillStyle = "rgba(30,41,59,0.25)";
    cfCtx.fillRect(0, fy + 24, 512, 4);
    for (let c = 0; c < 4; c++) {
      const fx = c * 128 + 12;
      const gGrad = cfCtx.createLinearGradient(fx, fy + 30, fx, fy + 120);
      gGrad.addColorStop(0, "#769CBF");
      gGrad.addColorStop(0.55, "#36506B");
      gGrad.addColorStop(1, "#1D2D3F");
      cfCtx.fillStyle = gGrad;
      cfCtx.fillRect(fx, fy + 30, 104, 86);
      cfCtx.fillStyle = "rgba(255,244,218,0.22)";
      cfCtx.fillRect(fx + 10, fy + 34, 22, 76);
      cfCtx.fillStyle = "#475569";
      cfCtx.fillRect(fx + 50, fy + 30, 4, 86);

      const h = (r * 7 + c * 13) % 5;
      if (h === 0 || h === 2) {
        ceCtx.fillStyle = h === 0 ? "#E0F2FE" : "#FEF3C7";
        ceCtx.fillRect(fx + 4, fy + 34, 96, 78);
      } else if (h === 3) {
        ceCtx.fillStyle = "#FDE68A";
        ceCtx.fillRect(fx + 4, fy + 34, 44, 78);
      }
    }
  }
  const commercialFacadeMap = new THREE.CanvasTexture(cfCanvas);
  commercialFacadeMap.colorSpace = THREE.SRGBColorSpace;
  commercialFacadeMap.wrapS = THREE.RepeatWrapping;
  commercialFacadeMap.wrapT = THREE.RepeatWrapping;
  commercialFacadeMap.anisotropy = 4;
  const commercialEmissiveMap = new THREE.CanvasTexture(ceCanvas);
  commercialEmissiveMap.colorSpace = THREE.SRGBColorSpace;
  commercialEmissiveMap.wrapS = THREE.RepeatWrapping;
  commercialEmissiveMap.wrapT = THREE.RepeatWrapping;

  // ── 15. Striped Indian Market Bazaar Awnings ──
  const makeAwning = (c1: string, c2: string) => {
    const [ac, ax] = makeCanvas(128, 64);
    for (let x = 0; x < 128; x += 16) {
      ax.fillStyle = (x / 16) % 2 === 0 ? c1 : c2;
      ax.fillRect(x, 0, 16, 64);
    }
    ax.fillStyle = "rgba(0,0,0,0.2)";
    ax.fillRect(0, 50, 128, 14);
    const t = new THREE.CanvasTexture(ac);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  };
  const awningStripTex = makeAwning("#B94A2F", "#EFE6D5");
  const awningTealTex = makeAwning("#1E6F72", "#EFE6D5");

  // ── 16. Precast Concrete Metro Viaduct Texture + Normal Map (formwork seams, bolt holes, rain drips) ──
  const [cvCanvas, cvCtx] = makeCanvas(512, 512);
  const [cvhCanvas, cvhCtx] = makeCanvas(512, 512);
  const randC = seededRand(88203);
  cvCtx.fillStyle = "#9A9EA6";
  cvCtx.fillRect(0, 0, 512, 512);
  cvhCtx.fillStyle = "#9E9E9E";
  cvhCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 6500; i++) {
    const cx = Math.floor(randC() * 512);
    const cy = Math.floor(randC() * 512);
    cvCtx.fillStyle = randC() > 0.5 ? "rgba(38,42,48,0.08)" : "rgba(255,255,255,0.06)";
    cvCtx.fillRect(cx, cy, 3, 4);
  }
  // Precast segment expansion joints & formwork tie-rod dimples
  for (let x = 0; x < 512; x += 128) {
    cvCtx.fillStyle = "rgba(34,38,44,0.38)";
    cvCtx.fillRect(x, 0, 4, 512);
    cvhCtx.fillStyle = "#3E3E3E";
    cvhCtx.fillRect(x, 0, 6, 512);
    for (let y = 64; y < 512; y += 128) {
      cvCtx.fillStyle = "rgba(32,36,42,0.4)";
      cvCtx.fillRect(x + 28, y, 5, 5);
      cvCtx.fillRect(x + 94, y, 5, 5);
      cvhCtx.fillStyle = "#4A4A4A";
      cvhCtx.fillRect(x + 28, y, 5, 5);
      cvhCtx.fillRect(x + 94, y, 5, 5);
    }
  }
  // Rain runoff grime streaks
  for (let i = 0; i < 22; i++) {
    const sx = Math.floor(randC() * 512);
    const sh = 64 + Math.floor(randC() * 140);
    const sg = cvCtx.createLinearGradient(0, 0, 0, sh);
    sg.addColorStop(0, "rgba(56,50,42,0.28)");
    sg.addColorStop(1, "rgba(56,50,42,0)");
    cvCtx.fillStyle = sg;
    cvCtx.fillRect(sx, 0, 6 + Math.floor(randC() * 8), sh);
  }
  const concreteViaductMap = new THREE.CanvasTexture(cvCanvas);
  concreteViaductMap.colorSpace = THREE.SRGBColorSpace;
  concreteViaductMap.wrapS = THREE.RepeatWrapping;
  concreteViaductMap.wrapT = THREE.RepeatWrapping;
  concreteViaductMap.repeat.set(8, 1);
  concreteViaductMap.anisotropy = 4;
  const concreteNormal = heightToNormalTex(cvhCanvas, 2.0, 8, 1);

  // ── 17. Connaught Place Boutique Shopfront Window (Glass Mullions + Shelving + Warm Evening Glow) ──
  const [sfCanvas, sfCtx] = makeCanvas(512, 256);
  const sfGrad = sfCtx.createLinearGradient(0, 0, 0, 256);
  sfGrad.addColorStop(0, "#5B7B99");
  sfGrad.addColorStop(0.55, "#2C3E50");
  sfGrad.addColorStop(1, "#18222E");
  sfCtx.fillStyle = sfGrad;
  sfCtx.fillRect(0, 0, 512, 256);

  const [sfeCanvas, sfeCtx] = makeCanvas(512, 256);
  sfeCtx.fillStyle = "#18100A";
  sfeCtx.fillRect(0, 0, 512, 256);
  const glowGrad = sfeCtx.createLinearGradient(0, 0, 0, 256);
  glowGrad.addColorStop(0, "#FEF3C7");
  glowGrad.addColorStop(0.5, "#D97706");
  glowGrad.addColorStop(1, "#451A03");
  sfeCtx.fillStyle = glowGrad;
  sfeCtx.fillRect(20, 20, 472, 216);

  for (const [cx, cw] of [[36, 120], [184, 144], [356, 120]]) {
    sfCtx.fillStyle = "rgba(255, 236, 195, 0.16)";
    sfCtx.fillRect(cx, 32, cw, 184);
    sfCtx.fillStyle = "rgba(18, 22, 28, 0.55)";
    sfeCtx.fillStyle = "rgba(20, 12, 8, 0.65)";
    for (const sy of [92, 148, 196]) {
      sfCtx.fillRect(cx + 12, sy, cw - 24, 10);
      sfeCtx.fillRect(cx + 12, sy, cw - 24, 10);
    }
    sfCtx.fillRect(cx + 36, 112, 24, 84);
    sfeCtx.fillRect(cx + 36, 112, 24, 84);
    sfCtx.fillRect(cx + 72, 124, 20, 72);
    sfeCtx.fillRect(cx + 72, 124, 20, 72);
  }
  sfCtx.fillStyle = "#1E2228";
  sfCtx.fillRect(164, 0, 12, 256);
  sfCtx.fillRect(336, 0, 12, 256);
  sfeCtx.fillStyle = "#0F1216";
  sfeCtx.fillRect(164, 0, 12, 256);
  sfeCtx.fillRect(336, 0, 12, 256);
  sfCtx.fillStyle = "rgba(255, 245, 220, 0.24)";
  sfCtx.beginPath();
  sfCtx.moveTo(28, 208);
  sfCtx.lineTo(108, 28);
  sfCtx.lineTo(136, 28);
  sfCtx.lineTo(56, 208);
  sfCtx.closePath();
  sfCtx.fill();

  const cpShopfrontMap = new THREE.CanvasTexture(sfCanvas);
  cpShopfrontMap.colorSpace = THREE.SRGBColorSpace;
  const cpShopfrontEmissiveMap = new THREE.CanvasTexture(sfeCanvas);
  cpShopfrontEmissiveMap.colorSpace = THREE.SRGBColorSpace;

  cachedBundle = {
    asphaltMap,
    asphaltNormal,
    asphaltRoughness,
    asphaltDryRoughness,
    sidewalkMap,
    sidewalkNormal,
    shutterMap,
    facadeMap,
    facadeNormal,
    facadeEmissiveMap,
    zebraMap,
    barkMap,
    foliageMap,
    lightPoolMap,
    parkLawnMap,
    sandstoneMap,
    sandstoneNormal,
    plasterWallMap,
    commercialFacadeMap,
    commercialEmissiveMap,
    awningStripTex,
    awningTealTex,
    concreteViaductMap,
    concreteNormal,
    cpShopfrontMap,
    cpShopfrontEmissiveMap,
  };

  return cachedBundle;
}
