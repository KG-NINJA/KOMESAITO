// #KGNINJA - Third-Person (chase camera) renderer using simple raycasting

function angleForDir(dir) {
  return [-Math.PI / 2, 0, Math.PI / 2, Math.PI][dir];
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}

export class Renderer3rd {
  constructor(canvas, opts) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D not available");
    this.canvas = canvas;
    this.ctx = ctx;
    this.opts = Object.assign(
      { fovDeg: 70, maxDepth: 20, step: 0.03 },
      opts || {},
    );
    this.shakeUntil = 0;
  }

  project(state, camX, camY, camAng) {
    const { canvas } = this;
    const W = canvas.width;
    const fov = (this.opts.fovDeg * Math.PI) / 180;
    return (wx, wy) => {
      const dx = wx - camX,
        dy = wy - camY;
      const ang = Math.atan2(dy, dx) - camAng;
      // normalize to [-PI, PI]
      let a = ang;
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      const sx = (a / fov + 0.5) * W; // screen x in pixels
      return sx;
    };
  }

  draw(state, prev, alpha, effects, viewTankId = 0) {
    const { ctx, canvas } = this;
    const W = canvas.width,
      H = canvas.height;
    // background
    const sky = ctx.createLinearGradient(0, 0, 0, H / 2);
    sky.addColorStop(0, "#101d1b");
    sky.addColorStop(1, "#51644b");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H / 2);
    const floor = ctx.createLinearGradient(0, H / 2, 0, H);
    floor.addColorStop(0, "#35452f");
    floor.addColorStop(1, "#17291f");
    ctx.fillStyle = floor;
    ctx.fillRect(0, H / 2, W, H / 2);
    ctx.strokeStyle = "#9bb87b1c";
    ctx.lineWidth = 1;
    for (let i = -8; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(W / 2 + i * 14, H / 2);
      ctx.lineTo(W / 2 + (i * W) / 7, H);
      ctx.stroke();
    }
    for (let i = 1; i < 12; i++) {
      const y = H / 2 + (H / 2) * (i / 12) ** 2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    const t = state.tanks[viewTankId];
    if (!t || t.hp <= 0) {
      ctx.fillStyle = "#0c1814bb";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#b3c3a4";
      ctx.font = "16px monospace";
      ctx.textAlign = "center";
      ctx.fillText("UNIT OFFLINE / SIGNAL LOST", W / 2, H / 2);
      ctx.textAlign = "left";
      return;
    }
    const pt =
      prev && prev.tanks ? prev.tanks.find((p) => p.id === t.id) : null;
    const cxTank = pt ? lerp(pt.x + 0.5, t.x + 0.5, alpha ?? 1) : t.x + 0.5;
    const cyTank = pt ? lerp(pt.y + 0.5, t.y + 0.5, alpha ?? 1) : t.y + 0.5;
    const pa = pt ? angleForDir(pt.dir) : angleForDir(t.dir);
    const ca = angleForDir(t.dir);
    let da = ca - pa;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    const dirAng = pa + (alpha ?? 1) * da;

    // camera a bit behind and above the tank
    const back = 0.7; // behind distance in grid cells
    const camX = cxTank - Math.cos(dirAng) * back;
    const camY = cyTank - Math.sin(dirAng) * back;
    const camAng = dirAng; // look forward along tank direction
    const fov = (this.opts.fovDeg * Math.PI) / 180;
    const step = this.opts.step,
      maxDepth = this.opts.maxDepth;

    // Raycast walls and enemies
    function tileAt(x, y) {
      if (x < 0 || y < 0 || x >= state.width || y >= state.height)
        return "wall";
      return state.grid[y | 0][x | 0];
    }
    function enemyAt(x, y) {
      for (const et of state.tanks) {
        if (
          et.hp > 0 &&
          et.id !== t.id &&
          (et.x | 0) === (x | 0) &&
          (et.y | 0) === (y | 0)
        )
          return et;
      }
      return null;
    }

    const rays = Math.ceil(W / 2); // Two-pixel columns reduce work in the small monitor.
    for (let i = 0; i < rays; i++) {
      const screen = i / (rays - 1) - 0.5;
      const ang = camAng + screen * fov;
      const dx = Math.cos(ang),
        dy = Math.sin(ang);
      let sx = camX,
        sy = camY;
      let dist = 0,
        shade = 0;
      let hitWall = false,
        hitEnemy = false;
      for (let steps = 0; steps < maxDepth / step; steps++) {
        sx += dx * step;
        sy += dy * step;
        dist += step;
        if (enemyAt(sx, sy)) {
          hitEnemy = true;
          break;
        }
        const tile = tileAt(sx, sy);
        if (tile === "wall") {
          hitWall = true;
          shade = Math.min(2, dist > 6 ? 2 : dist > 3 ? 1 : 0);
          break;
        }
      }
      const fisheye = Math.cos(screen * fov);
      const d = Math.max(0.0001, dist * fisheye);
      const colH = Math.min(H, (H / (d * 1.2)) | 0);
      const y0 = ((H - colH) / 2) | 0;
      if (hitEnemy) {
        ctx.fillStyle = viewTankId === 0 ? "#67d5cd" : "#fa8273";
        ctx.fillRect(i * 2, y0 + colH * 0.35, 2, colH * 0.65);
      } else if (hitWall) {
        const edgeX = sx - Math.floor(sx),
          edgeY = sy - Math.floor(sy);
        const seam = Math.min(edgeX, edgeY, 1 - edgeX, 1 - edgeY) < 0.035;
        const brightness = Math.max(20, 53 - d * 3) - (seam ? 11 : 0);
        ctx.fillStyle = `hsl(95, 13%, ${brightness}%)`;
        ctx.fillRect(i * 2, y0, 2, colH);
        ctx.fillStyle = "#c4d4a82b";
        ctx.fillRect(i * 2, y0, 2, Math.max(1, colH * 0.015));
        ctx.fillStyle = "#0b1a1850";
        ctx.fillRect(i * 2, y0 + colH * 0.78, 2, 2);
        ctx.fillRect(i * 2, y0 + colH * 0.3, 2, Math.max(1, colH * 0.015));
      }
    }

    // Armored chassis in the foreground, with tracks, turret and barrel.
    const bx = W / 2,
      by = H - 42,
      color = viewTankId === 0 ? "#fa8273" : "#67d5cd";
    ctx.fillStyle = "#08130dbb";
    ctx.beginPath();
    ctx.ellipse(bx, by + 18, 78, 19, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#101c16";
    ctx.fillRect(bx - 62, by - 12, 24, 42);
    ctx.fillRect(bx + 38, by - 12, 24, 42);
    ctx.strokeStyle = "#718267";
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const yy = by - 8 + i * 6;
      ctx.beginPath();
      ctx.moveTo(bx - 60, yy);
      ctx.lineTo(bx - 40, yy);
      ctx.moveTo(bx + 40, yy);
      ctx.lineTo(bx + 60, yy);
      ctx.stroke();
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(bx - 38, by - 25);
    ctx.lineTo(bx + 38, by - 25);
    ctx.lineTo(bx + 48, by + 22);
    ctx.lineTo(bx - 48, by + 22);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#1b2a2380";
    ctx.fillRect(bx - 31, by + 8, 62, 11);
    ctx.fillStyle = "#24382d";
    ctx.fillRect(bx - 23, by - 30, 46, 29);
    ctx.strokeStyle = color;
    ctx.strokeRect(bx - 23, by - 30, 46, 29);
    ctx.fillStyle = "#c1d4b2";
    ctx.fillRect(bx - 4, by - 61, 8, 43);
    ctx.fillStyle = "#293a2c";
    ctx.fillRect(bx - 3, by - 60, 4, 34);

    // Impact markers from effects (explosion)
    const projX = this.project(state, camX, camY, camAng);
    if (effects && effects.length) {
      const now = performance.now();
      for (const e of effects) {
        if (e.type !== "explosion") continue;
        const t = Math.max(0, Math.min(1, (now - e.start) / e.life));
        const sx = projX(e.x + 0.5, e.y + 0.5);
        const radius = 24 + 40 * (1 - t);
        const alphaI = 1 - t;
        ctx.strokeStyle = `rgba(255,180,60,${alphaI})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sx, H / 2, radius, 0, Math.PI * 2);
        ctx.stroke();
        // Vertical highlight band
        ctx.fillStyle = `rgba(255,220,120,${0.25 * alphaI})`;
        ctx.fillRect((sx | 0) - 2, 0, 4, H);
        // Screen shake for near impacts
        this.shakeUntil = Math.max(this.shakeUntil, now + 120);
      }
    }

    // Crosshair
    const vignette = ctx.createRadialGradient(
      W / 2,
      H / 2,
      H * 0.2,
      W / 2,
      H / 2,
      W * 0.6,
    );
    vignette.addColorStop(0, "#06130c00");
    vignette.addColorStop(1, "#06130ca6");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#c3ee8690";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 18, H / 2);
    ctx.lineTo(W / 2 - 6, H / 2);
    ctx.moveTo(W / 2 + 6, H / 2);
    ctx.lineTo(W / 2 + 18, H / 2);
    ctx.moveTo(W / 2, H / 2 - 18);
    ctx.lineTo(W / 2, H / 2 - 6);
    ctx.stroke();
    ctx.strokeStyle = "#c3ee8620";
    ctx.strokeRect(20, 20, W - 40, H - 40);

    // HUD
    ctx.fillStyle = "#b7cba0";
    ctx.font = "11px ui-monospace, monospace";
    ctx.fillText(`ARMOR ${t.hp}/5`, 32, H - 32);
    ctx.fillText(
      ["NORTH / 000°", "EAST / 090°", "SOUTH / 180°", "WEST / 270°"][t.dir],
      W - 145,
      H - 32,
    );
  }
}
