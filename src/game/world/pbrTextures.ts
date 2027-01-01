import * as THREE from "three";

interface TextureBundle {
  asphaltMap: THREE.CanvasTexture;
  asphaltNormal: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  asphaltDryRoughness: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  shutterMap: THREE.CanvasTexture;
  facadeMap: THREE.CanvasTexture;
  facadeEmissiveMap: THREE.CanvasTexture;
  zebraMap: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  foliageMap: THREE.CanvasTexture;
  lightPoolMap: THREE.CanvasTexture;
  parkLawnMap: THREE.CanvasTexture;
  sandstoneMap: THREE.CanvasTexture;
  plasterWallMap: THREE.CanvasTexture;
  commercialFacadeMap: THREE.CanvasTexture;
  commercialEmissiveMap: THREE.CanvasTexture;
  awningStripTex: THREE.CanvasTexture;
  awningTealTex: THREE.CanvasTexture;
  concreteViaductMap: THREE.CanvasTexture;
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

export function getPbrTextures(): TextureBundle | null {
  if (typeof document === "undefined") return null;
  if (cachedBundle) return cachedBundle;

  // 1. Realistic Weathered Charcoal-Slate Delhi Asphalt
  const [aCanvas, aCtx] = makeCanvas(512, 512);
  aCtx.fillStyle = "#2E333B";
  aCtx.fillRect(0, 0, 512, 512);

  // Fine granite aggregate speckle & dust variation
  for (let i = 0; i < 12000; i++) {
    const x = (i * 73) % 512;
    const y = (i * 137) % 512;
    const v = 38 + (i % 38);
    aCtx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    aCtx.fillRect(x, y, 2, 2);
  }

  // Subtle dusty kerbside silt wash
  const dustL = aCtx.createLinearGradient(0, 0, 62, 0);
  dustL.addColorStop(0, "rgba(156, 138, 112, 0.24)");
  dustL.addColorStop(1, "rgba(156, 138, 112, 0.0)");
  aCtx.fillStyle = dustL;
  aCtx.fillRect(0, 0, 62, 512);
  const dustR = aCtx.createLinearGradient(450, 0, 512, 0);
  dustR.addColorStop(0, "rgba(156, 138, 112, 0.0)");
  dustR.addColorStop(1, "rgba(156, 138, 112, 0.24)");
  aCtx.fillStyle = dustR;
  aCtx.fillRect(450, 0, 62, 512);

  // Darker worn rubber tire tracks
  aCtx.fillStyle = "rgba(18, 21, 26, 0.34)";
  aCtx.fillRect(96, 0, 38, 512);
  aCtx.fillRect(172, 0, 38, 512);
  aCtx.fillRect(302, 0, 38, 512);
  aCtx.fillRect(378, 0, 38, 512);

  // Subtle tar-sealed hairline cracks
  aCtx.strokeStyle = "rgba(14, 17, 22, 0.55)";
  aCtx.lineWidth = 1.6;
  aCtx.beginPath();
  aCtx.moveTo(140, 40);
  aCtx.lineTo(158, 120);
  aCtx.lineTo(146, 195);
  aCtx.lineTo(162, 260);
  aCtx.moveTo(352, 240);
  aCtx.lineTo(368, 330);
  aCtx.lineTo(356, 420);
  aCtx.stroke();

  // Slightly weathered painted lane edge lines
  aCtx.fillStyle = "#D4D8DF";
  aCtx.fillRect(14, 0, 8, 512);
  aCtx.fillRect(490, 0, 8, 512);

  // Weathered Delhi amber dashed center divider
  aCtx.fillStyle = "#D8AA28";
  for (let y = 16; y < 512; y += 96) {
    aCtx.fillRect(252, y, 8, 52);
  }

  // Cast-iron manhole cover
  aCtx.fillStyle = "#3E4550";
  aCtx.beginPath();
  aCtx.arc(62, 256, 15, 0, Math.PI * 2);
  aCtx.fill();
  aCtx.strokeStyle = "#1B2028";
  aCtx.lineWidth = 3;
  aCtx.stroke();

  const asphaltMap = new THREE.CanvasTexture(aCanvas);
  asphaltMap.colorSpace = THREE.SRGBColorSpace;
  asphaltMap.wrapS = THREE.RepeatWrapping;
  asphaltMap.wrapT = THREE.RepeatWrapping;
  asphaltMap.repeat.set(1, 18);
  asphaltMap.anisotropy = 8;

  // 2. Asphalt Normal Map (fine grain micro-bump)
  const [nCanvas, nCtx] = makeCanvas(256, 256);
  nCtx.fillStyle = "rgb(128,128,255)";
  nCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    const x = (i * 61) % 256;
    const y = (i * 113) % 256;
    const nx = 110 + (i % 36);
    const ny = 110 + ((i * 7) % 36);
    nCtx.fillStyle = `rgb(${nx},${ny},255)`;
    nCtx.fillRect(x, y, 2, 2);
  }
  const asphaltNormal = new THREE.CanvasTexture(nCanvas);
  asphaltNormal.wrapS = THREE.RepeatWrapping;
  asphaltNormal.wrapT = THREE.RepeatWrapping;
  asphaltNormal.repeat.set(2, 36);

  // 3. Wet Asphalt Roughness Map (monsoon puddles)
  const [rCanvas, rCtx] = makeCanvas(256, 256);
  rCtx.fillStyle = "#BDBDBD";
  rCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 16; i++) {
    const px = ((i * 53) % 200) + 28;
    const py = ((i * 97) % 200) + 28;
    const rad = 18 + (i % 24);
    const grad = rCtx.createRadialGradient(px, py, 2, px, py, rad);
    grad.addColorStop(0, "#141414");
    grad.addColorStop(1, "#BDBDBD");
    rCtx.fillStyle = grad;
    rCtx.beginPath();
    rCtx.arc(px, py, rad, 0, Math.PI * 2);
    rCtx.fill();
  }
  const asphaltRoughness = new THREE.CanvasTexture(rCanvas);
  asphaltRoughness.wrapS = THREE.RepeatWrapping;
  asphaltRoughness.wrapT = THREE.RepeatWrapping;
  asphaltRoughness.repeat.set(1, 18);

  // 3b. Dry Asphalt Roughness Map (subtle worn tire-track variation under golden-hour sun)
  const [drCanvas, drCtx] = makeCanvas(256, 256);
  drCtx.fillStyle = "#EAEAEA";
  drCtx.fillRect(0, 0, 256, 256);
  drCtx.fillStyle = "#C8C8C8";
  drCtx.fillRect(48, 0, 20, 256);
  drCtx.fillRect(86, 0, 20, 256);
  drCtx.fillRect(150, 0, 20, 256);
  drCtx.fillRect(188, 0, 20, 256);
  for (let i = 0; i < 2000; i++) {
    const x = (i * 41) % 256;
    const y = (i * 89) % 256;
    const v = 185 + (i % 55);
    drCtx.fillStyle = `rgb(${v},${v},${v})`;
    drCtx.fillRect(x, y, 2, 2);
  }
  const asphaltDryRoughness = new THREE.CanvasTexture(drCanvas);
  asphaltDryRoughness.wrapS = THREE.RepeatWrapping;
  asphaltDryRoughness.wrapT = THREE.RepeatWrapping;
  asphaltDryRoughness.repeat.set(1, 18);

  // 4. Warm Weathered Delhi Concrete / Sandstone Sidewalk Pavers
  const [sCanvas, sCtx] = makeCanvas(256, 256);
  sCtx.fillStyle = "#7D7A74";
  sCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      const shade = ((x * 3 + y * 5) % 16) - 8;
      sCtx.fillStyle = `rgb(${152 + shade},${146 + shade},${138 + shade})`;
      sCtx.fillRect(x + 2, y + 2, 28, 28);
    }
  }
  const sidewalkMap = new THREE.CanvasTexture(sCanvas);
  sidewalkMap.colorSpace = THREE.SRGBColorSpace;
  sidewalkMap.wrapS = THREE.RepeatWrapping;
  sidewalkMap.wrapT = THREE.RepeatWrapping;
  sidewalkMap.repeat.set(24, 24);

  // 5. Corrugated Metal Shop Shutter (with subtle dust bottom gradient)
  const [shCanvas, shCtx] = makeCanvas(256, 256);
  shCtx.fillStyle = "#5B6470";
  shCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 12) {
    shCtx.fillStyle = "#8C96A3";
    shCtx.fillRect(0, y, 256, 5);
    shCtx.fillStyle = "#363E49";
    shCtx.fillRect(0, y + 5, 256, 3);
  }
  const shutterGrad = shCtx.createLinearGradient(0, 175, 0, 256);
  shutterGrad.addColorStop(0, "rgba(120, 96, 72, 0.0)");
  shutterGrad.addColorStop(1, "rgba(120, 96, 72, 0.30)");
  shCtx.fillStyle = shutterGrad;
  shCtx.fillRect(0, 175, 256, 81);
  const shutterMap = new THREE.CanvasTexture(shCanvas);
  shutterMap.colorSpace = THREE.SRGBColorSpace;

  // 6. Architectural Plaster Facade + Reflective Daytime Windows + Room-by-Room Night Interiors
  const [fCanvas, fCtx] = makeCanvas(256, 256);
  fCtx.fillStyle = "#ECEAE4";
  fCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2200; i++) {
    const gx = (i * 59) % 256;
    const gy = (i * 97) % 256;
    fCtx.fillStyle = i % 2 === 0 ? "rgba(40,35,30,0.045)" : "rgba(255,255,255,0.07)";
    fCtx.fillRect(gx, gy, 2, 2);
  }
  // Subtle lower damp/dust weathering gradient
  const wallWeath = fCtx.createLinearGradient(0, 180, 0, 256);
  wallWeath.addColorStop(0, "rgba(75, 65, 55, 0.0)");
  wallWeath.addColorStop(1, "rgba(75, 65, 55, 0.16)");
  fCtx.fillStyle = wallWeath;
  fCtx.fillRect(0, 180, 256, 76);

  // Concrete floor-band ledges
  fCtx.fillStyle = "rgba(35, 32, 28, 0.18)";
  fCtx.fillRect(0, 118, 256, 9);
  fCtx.fillRect(0, 246, 256, 10);

  const [feCanvas, feCtx] = makeCanvas(256, 256);
  feCtx.fillStyle = "#000000";
  feCtx.fillRect(0, 0, 256, 256);

  const roomStates = [
    { lit: true, colorTop: "#FEF3C7", colorBot: "#D97706", curtain: true },
    { lit: false, colorTop: "#000000", colorBot: "#000000", curtain: false },
    { lit: true, colorTop: "#E0F2FE", colorBot: "#64748B", curtain: false }, // Indian tubelight room
    { lit: true, colorTop: "#FDE68A", colorBot: "#B45309", curtain: false },
    { lit: false, colorTop: "#000000", colorBot: "#000000", curtain: false },
    { lit: true, colorTop: "#FED7AA", colorBot: "#9A3412", curtain: true },
  ];

  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const wx = 26 + col * 76;
      const wy = 24 + row * 124;

      // Top concrete sun-shade chhajja / lintel + cast shadow
      fCtx.fillStyle = "rgba(255, 250, 240, 0.55)";
      fCtx.fillRect(wx - 5, wy - 6, 58, 6);
      fCtx.fillStyle = "rgba(20, 20, 25, 0.25)";
      fCtx.fillRect(wx - 3, wy, 54, 4);

      // Outer recessed frame & sill
      fCtx.fillStyle = "#2A3038";
      fCtx.fillRect(wx, wy, 48, 64);
      fCtx.fillStyle = "#4A525D";
      fCtx.fillRect(wx - 4, wy + 62, 56, 5);

      // Sky-reflective daytime glass panes (NOT flat dead black rectangles!)
      for (const px of [wx + 4, wx + 26]) {
        const glassGrad = fCtx.createLinearGradient(px, wy + 4, px, wy + 60);
        glassGrad.addColorStop(0, "#5C7D9B");
        glassGrad.addColorStop(0.55, "#2F465E");
        glassGrad.addColorStop(1, "#1F2E3E");
        fCtx.fillStyle = glassGrad;
        fCtx.fillRect(px, wy + 4, 18, 56);

        // Diagonal golden-sky window reflection highlight
        fCtx.fillStyle = "rgba(255, 241, 214, 0.22)";
        fCtx.beginPath();
        fCtx.moveTo(px + 2, wy + 18);
        fCtx.lineTo(px + 14, wy + 6);
        fCtx.lineTo(px + 17, wy + 14);
        fCtx.lineTo(px + 2, wy + 29);
        fCtx.closePath();
        fCtx.fill();

        // Subtle inner curtain hint in daytime
        if ((row + col) % 2 === 0) {
          fCtx.fillStyle = "rgba(226, 212, 188, 0.18)";
          fCtx.fillRect(px, wy + 4, 6, 56);
        }
      }

      // Security grille thin horizontal bars (authentic Delhi apartment detail!)
      fCtx.fillStyle = "rgba(20, 24, 30, 0.35)";
      for (let by = wy + 16; by < wy + 58; by += 14) {
        fCtx.fillRect(wx + 4, by, 40, 1.5);
      }

      const rs = roomStates[row * 3 + col];
      if (rs.lit) {
        const grad = feCtx.createLinearGradient(0, wy + 4, 0, wy + 60);
        grad.addColorStop(0, rs.colorTop);
        grad.addColorStop(1, rs.colorBot);
        feCtx.fillStyle = grad;
        feCtx.fillRect(wx + 4, wy + 4, 18, 56);
        feCtx.fillRect(wx + 26, wy + 4, 18, 56);
        if (rs.curtain) {
          feCtx.fillStyle = "rgba(15, 23, 42, 0.58)";
          feCtx.fillRect(wx + 4, wy + 4, 8, 56);
          feCtx.fillRect(wx + 36, wy + 4, 8, 56);
        }
      }
    }
  }
  const facadeMap = new THREE.CanvasTexture(fCanvas);
  facadeMap.colorSpace = THREE.SRGBColorSpace;
  const facadeEmissiveMap = new THREE.CanvasTexture(feCanvas);
  facadeEmissiveMap.colorSpace = THREE.SRGBColorSpace;

  // 7. Zebra Crossing
  const [zCanvas, zCtx] = makeCanvas(256, 128);
  zCtx.fillStyle = "#2E333B";
  zCtx.fillRect(0, 0, 256, 128);
  zCtx.fillStyle = "#E5E7EB";
  for (let x = 12; x < 256; x += 36) {
    zCtx.fillRect(x, 12, 20, 104);
  }
  const zebraMap = new THREE.CanvasTexture(zCanvas);
  zebraMap.colorSpace = THREE.SRGBColorSpace;

  // 8. Tree Bark Texture
  const [bCanvas, bCtx] = makeCanvas(128, 128);
  bCtx.fillStyle = "#5C4033";
  bCtx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 6) {
    bCtx.fillStyle = x % 12 === 0 ? "#4A3228" : "#6E4E3D";
    bCtx.fillRect(x, 0, 3, 128);
  }
  const barkMap = new THREE.CanvasTexture(bCanvas);
  barkMap.colorSpace = THREE.SRGBColorSpace;

  // 9. Leaf Foliage Texture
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

  // 10. Soft Radial Ground Light Pool Texture (replaces hard-edged polygon discs/cones!)
  const [lpCanvas, lpCtx] = makeCanvas(128, 128);
  const lpGrad = lpCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
  lpGrad.addColorStop(0, "rgba(255, 240, 195, 0.85)");
  lpGrad.addColorStop(0.35, "rgba(253, 214, 130, 0.36)");
  lpGrad.addColorStop(0.75, "rgba(250, 195, 95, 0.08)");
  lpGrad.addColorStop(1, "rgba(250, 195, 95, 0.0)");
  lpCtx.fillStyle = lpGrad;
  lpCtx.fillRect(0, 0, 128, 128);
  const lightPoolMap = new THREE.CanvasTexture(lpCanvas);
  lightPoolMap.colorSpace = THREE.SRGBColorSpace;

  // 11. Natural Delhi Park Lawn Texture (varied olive-green grass blades, never flat neon plane)
  const [gCanvas, gCtx] = makeCanvas(256, 256);
  gCtx.fillStyle = "#486B36";
  gCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6000; i++) {
    const gx = (i * 53 + (i >> 4) * 19) % 256;
    const gy = (i * 97 + (i >> 3) * 11) % 256;
    const pick = i % 5;
    gCtx.fillStyle =
      pick === 0 ? "#3B592C" : pick === 1 ? "#587D3E" : pick === 2 ? "#4F7238" : pick === 3 ? "#6D8247" : "#3E5D30";
    gCtx.fillRect(gx, gy, 2, 3);
  }
  const parkLawnMap = new THREE.CanvasTexture(gCanvas);
  parkLawnMap.colorSpace = THREE.SRGBColorSpace;
  parkLawnMap.wrapS = THREE.RepeatWrapping;
  parkLawnMap.wrapT = THREE.RepeatWrapping;
  parkLawnMap.repeat.set(4, 4);

  // 12. Warm Delhi Agra Sandstone / Dholpur Pavers (India Gate, roundabout kerb, park paths)
  const [ssCanvas, ssCtx] = makeCanvas(256, 256);
  ssCtx.fillStyle = "#B58A63";
  ssCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    const off = (row % 2) * 32;
    for (let col = -1; col < 5; col++) {
      const shade = ((row * 17 + col * 29) % 22) - 11;
      ssCtx.fillStyle = `rgb(${182 + shade},${138 + shade},${98 + shade})`;
      ssCtx.fillRect(col * 64 + off + 2, row * 32 + 2, 60, 28);
    }
  }
  for (let i = 0; i < 1800; i++) {
    ssCtx.fillStyle = i % 2 === 0 ? "rgba(65,38,22,0.08)" : "rgba(255,235,205,0.08)";
    ssCtx.fillRect((i * 47) % 256, (i * 83) % 256, 2, 2);
  }
  const sandstoneMap = new THREE.CanvasTexture(ssCanvas);
  sandstoneMap.colorSpace = THREE.SRGBColorSpace;
  sandstoneMap.wrapS = THREE.RepeatWrapping;
  sandstoneMap.wrapT = THREE.RepeatWrapping;
  sandstoneMap.repeat.set(3, 3);

  // 13. Weathered Residential Plaster Compound Wall Texture (warm grit + base damp)
  const [pwCanvas, pwCtx] = makeCanvas(256, 128);
  pwCtx.fillStyle = "#E4DCCB";
  pwCtx.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 1800; i++) {
    pwCtx.fillStyle = i % 2 === 0 ? "rgba(50,42,32,0.05)" : "rgba(255,255,255,0.08)";
    pwCtx.fillRect((i * 67) % 256, (i * 37) % 128, 2, 2);
  }
  const pwGrad = pwCtx.createLinearGradient(0, 74, 0, 128);
  pwGrad.addColorStop(0, "rgba(70,60,48,0)");
  pwGrad.addColorStop(1, "rgba(70,60,48,0.28)");
  pwCtx.fillStyle = pwGrad;
  pwCtx.fillRect(0, 74, 256, 54);
  // Decorative horizontal plinth band
  pwCtx.fillStyle = "rgba(110,92,72,0.25)";
  pwCtx.fillRect(0, 102, 256, 6);
  const plasterWallMap = new THREE.CanvasTexture(pwCanvas);
  plasterWallMap.colorSpace = THREE.SRGBColorSpace;
  plasterWallMap.wrapS = THREE.RepeatWrapping;
  plasterWallMap.wrapT = THREE.ClampToEdgeWrapping;
  plasterWallMap.repeat.set(2, 1);

  // 14. Commercial Glass Curtain-Wall Office Facade + Evening Lit Floors
  const [cfCanvas, cfCtx] = makeCanvas(256, 256);
  cfCtx.fillStyle = "#CBD5E1";
  cfCtx.fillRect(0, 0, 256, 256);
  const [ceCanvas, ceCtx] = makeCanvas(256, 256);
  ceCtx.fillStyle = "#000000";
  ceCtx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 4; r++) {
    const fy = r * 64;
    cfCtx.fillStyle = "#94A3B8";
    cfCtx.fillRect(0, fy, 256, 14);
    for (let c = 0; c < 4; c++) {
      const fx = c * 64 + 6;
      const gGrad = cfCtx.createLinearGradient(fx, fy + 16, fx, fy + 60);
      gGrad.addColorStop(0, "#6E92B2");
      gGrad.addColorStop(0.55, "#36506B");
      gGrad.addColorStop(1, "#223447");
      cfCtx.fillStyle = gGrad;
      cfCtx.fillRect(fx, fy + 16, 52, 42);
      // Glare stripe
      cfCtx.fillStyle = "rgba(255,244,218,0.18)";
      cfCtx.fillRect(fx + 6, fy + 18, 10, 38);
      // Vertical mullion
      cfCtx.fillStyle = "#475569";
      cfCtx.fillRect(fx + 25, fy + 16, 2, 42);

      // Lit evening office pattern (varied warm & cool-white LED bays)
      const h = (r * 7 + c * 13) % 5;
      if (h === 0 || h === 2) {
        ceCtx.fillStyle = h === 0 ? "#E0F2FE" : "#FEF3C7";
        ceCtx.fillRect(fx + 2, fy + 18, 48, 38);
      } else if (h === 3) {
        ceCtx.fillStyle = "#FDE68A";
        ceCtx.fillRect(fx + 2, fy + 18, 22, 38);
      }
    }
  }
  const commercialFacadeMap = new THREE.CanvasTexture(cfCanvas);
  commercialFacadeMap.colorSpace = THREE.SRGBColorSpace;
  commercialFacadeMap.wrapS = THREE.RepeatWrapping;
  commercialFacadeMap.wrapT = THREE.RepeatWrapping;
  const commercialEmissiveMap = new THREE.CanvasTexture(ceCanvas);
  commercialEmissiveMap.colorSpace = THREE.SRGBColorSpace;
  commercialEmissiveMap.wrapS = THREE.RepeatWrapping;
  commercialEmissiveMap.wrapT = THREE.RepeatWrapping;

  // 15. Striped Indian Market Bazaar Awnings (Terracotta/Cream & Teal/Cream)
  const makeAwning = (c1: string, c2: string) => {
    const [ac, ax] = makeCanvas(128, 64);
    for (let x = 0; x < 128; x += 16) {
      ax.fillStyle = (x / 16) % 2 === 0 ? c1 : c2;
      ax.fillRect(x, 0, 16, 64);
    }
    ax.fillStyle = "rgba(0,0,0,0.16)";
    ax.fillRect(0, 52, 128, 12);
    const t = new THREE.CanvasTexture(ac);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  };
  const awningStripTex = makeAwning("#B94A2F", "#EFE6D5");
  const awningTealTex = makeAwning("#1E6F72", "#EFE6D5");

  // 16. Weathered Concrete Metro Viaduct Texture (formwork seams + subtle water streaks)
  const [cvCanvas, cvCtx] = makeCanvas(256, 256);
  cvCtx.fillStyle = "#9A9FA6";
  cvCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    cvCtx.fillStyle = i % 2 === 0 ? "rgba(40,45,52,0.06)" : "rgba(255,255,255,0.05)";
    cvCtx.fillRect((i * 71) % 256, (i * 113) % 256, 2, 3);
  }
  cvCtx.fillStyle = "rgba(50,55,62,0.18)";
  for (let x = 0; x < 256; x += 64) {
    cvCtx.fillRect(x, 0, 2, 256);
  }
  cvCtx.fillStyle = "rgba(60,56,48,0.14)";
  for (let i = 0; i < 12; i++) {
    cvCtx.fillRect((i * 23) % 256, 0, 6, 48 + (i % 4) * 18);
  }
  const concreteViaductMap = new THREE.CanvasTexture(cvCanvas);
  concreteViaductMap.colorSpace = THREE.SRGBColorSpace;
  concreteViaductMap.wrapS = THREE.RepeatWrapping;
  concreteViaductMap.wrapT = THREE.RepeatWrapping;
  concreteViaductMap.repeat.set(8, 1);

  // 17. Connaught Place Boutique Shopfront Window (Glass Mullions + Shelving + Warm Evening Glow)
  const [sfCanvas, sfCtx] = makeCanvas(256, 128);
  const sfGrad = sfCtx.createLinearGradient(0, 0, 0, 128);
  sfGrad.addColorStop(0, "#4F6B85");
  sfGrad.addColorStop(0.55, "#2C3E50");
  sfGrad.addColorStop(1, "#1B2632");
  sfCtx.fillStyle = sfGrad;
  sfCtx.fillRect(0, 0, 256, 128);

  const [sfeCanvas, sfeCtx] = makeCanvas(256, 128);
  sfeCtx.fillStyle = "#18100A";
  sfeCtx.fillRect(0, 0, 256, 128);

  // Interior warm ceiling wash & back display shelves
  const glowGrad = sfeCtx.createLinearGradient(0, 0, 0, 128);
  glowGrad.addColorStop(0, "#FDE68A");
  glowGrad.addColorStop(0.5, "#D97706");
  glowGrad.addColorStop(1, "#451A03");
  sfeCtx.fillStyle = glowGrad;
  sfeCtx.fillRect(10, 10, 236, 108);

  // Subtle shelf bands & framed shop doorway
  for (const [cx, cw] of [[18, 60], [92, 72], [178, 60]]) {
    sfCtx.fillStyle = "rgba(255, 236, 195, 0.14)";
    sfCtx.fillRect(cx, 16, cw, 92);
    // Display shelves inside glass
    sfCtx.fillStyle = "rgba(18, 22, 28, 0.55)";
    sfeCtx.fillStyle = "rgba(20, 12, 8, 0.65)";
    for (const sy of [46, 74, 98]) {
      sfCtx.fillRect(cx + 6, sy, cw - 12, 5);
      sfeCtx.fillRect(cx + 6, sy, cw - 12, 5);
    }
    // Display mannequin / merchandise silhouettes
    sfCtx.fillRect(cx + 18, 56, 12, 42);
    sfeCtx.fillRect(cx + 18, 56, 12, 42);
    sfCtx.fillRect(cx + 36, 62, 10, 36);
    sfeCtx.fillRect(cx + 36, 62, 10, 36);
  }
  // Dark bronze-wood window mullions & diagonal sky glare
  sfCtx.fillStyle = "#1E2228";
  sfeCtx.fillRect(82, 0, 6, 128);
  sfCtx.fillRect(168, 0, 6, 128);
  sfeCtx.fillStyle = "#0F1216";
  sfeCtx.fillRect(82, 0, 6, 128);
  sfeCtx.fillRect(168, 0, 6, 128);
  sfCtx.fillStyle = "rgba(255, 245, 220, 0.22)";
  sfCtx.beginPath();
  sfCtx.moveTo(14, 104);
  sfCtx.lineTo(54, 14);
  sfCtx.lineTo(68, 14);
  sfCtx.lineTo(28, 104);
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
    shutterMap,
    facadeMap,
    facadeEmissiveMap,
    zebraMap,
    barkMap,
    foliageMap,
    lightPoolMap,
    parkLawnMap,
    sandstoneMap,
    plasterWallMap,
    commercialFacadeMap,
    commercialEmissiveMap,
    awningStripTex,
    awningTealTex,
    concreteViaductMap,
    cpShopfrontMap,
    cpShopfrontEmissiveMap,
  };

  return cachedBundle;
}
