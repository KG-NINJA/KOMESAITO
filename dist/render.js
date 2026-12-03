// Canvas-only tactical renderer. The simulation grid remains unchanged.
import { dirVec } from "./engine.js";

function angleForDir(dir) {
  return [-Math.PI / 2, 0, Math.PI / 2, Math.PI][dir];
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}
const COLORS = ["#fa8273", "#67d5cd"];

export class Renderer {
  constructor(canvas, opts) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    if (!this.ctx) throw new Error("Canvas 2D not available");
    this.opts = { cell: 48, ...opts };
    this.terrain = null;
  }

  drawTerrain(st) {
    // Terrain is static: cache the lighting, texture and architecture once.
    if (this.terrain && this.grid === st.grid) return;
    this.grid = st.grid;
    this.terrain = document.createElement("canvas");
    this.terrain.width = this.canvas.width;
    this.terrain.height = this.canvas.height;
    const c = this.terrain.getContext("2d"),
      s = this.opts.cell;
    const light = c.createLinearGradient(0, 0, 768, 768);
    light.addColorStop(0, "#263128");
    light.addColorStop(1, "#15221e");
    c.fillStyle = light;
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    for (let y = 0; y < st.height; y++) {
      for (let x = 0; x < st.width; x++) {
        const px = x * s,
          py = y * s;
        const hash = (x * 73 + y * 137) % 23;
        c.fillStyle = `rgba(169,190,142,${hash / 900})`;
        c.fillRect(px + 1, py + 1, s - 2, s - 2);
        c.strokeStyle = "#7a986d12";
        c.lineWidth = 1;
        c.strokeRect(px + 0.5, py + 0.5, s, s);
        c.fillStyle = "#97ae7e28";
        c.fillRect(px, py, 2, 2);
        // Deterministic aggregate speckles, not per-frame random noise.
        for (let i = 0; i < 5; i++) {
          c.fillStyle = i % 2 ? "#adc4940c" : "#07130f30";
          c.fillRect(
            px + ((hash * 7 + i * 19) % s),
            py + ((hash * 13 + i * 11) % s),
            2,
            1,
          );
        }
      }
    }
    // Subtle field markings make distances and starting positions readable.
    c.save();
    c.strokeStyle = "#a7bf7c19";
    c.lineWidth = 1.5;
    c.setLineDash([8, 8]);
    c.strokeRect(s * 1.5, s * 1.5, s * 13, s * 13);
    c.beginPath();
    c.arc(s * 8, s * 8, s * 2.3, 0, Math.PI * 2);
    c.stroke();
    c.beginPath();
    c.moveTo(s * 7.5, s * 8);
    c.lineTo(s * 8.5, s * 8);
    c.moveTo(s * 8, s * 7.5);
    c.lineTo(s * 8, s * 8.5);
    c.stroke();
    for (const [x, y, color, name] of [
      [2.5, 2.5, "#fa8273", "01"],
      [13.5, 13.5, "#67d5cd", "02"],
    ]) {
      c.strokeStyle = color + "35";
      c.beginPath();
      c.arc(x * s, y * s, s * 0.85, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = color + "24";
      c.font = `bold ${s * 0.35}px monospace`;
      c.textAlign = "center";
      c.fillText(name, x * s, (y + 1.3) * s);
    }
    c.restore();
    // Cast shadows first, then draw beveled concrete/metal blocks.
    for (let y = 0; y < st.height; y++)
      for (let x = 0; x < st.width; x++) {
        if (st.grid[y][x] !== "wall") continue;
        c.fillStyle = "#030b0860";
        c.fillRect(x * s + 8, y * s + 8, s, s);
      }
    for (let y = 0; y < st.height; y++)
      for (let x = 0; x < st.width; x++) {
        if (st.grid[y][x] !== "wall") continue;
        const px = x * s,
          py = y * s;
        c.fillStyle = "#18201c";
        c.fillRect(px + 2, py + 2, s - 3, s - 3);
        const g = c.createLinearGradient(px, py, px + s, py + s);
        g.addColorStop(0, "#52604a");
        g.addColorStop(1, "#344435");
        c.fillStyle = g;
        c.fillRect(px + 2, py + 2, s - 7, s - 9);
        c.strokeStyle = "#9aad7850";
        c.strokeRect(px + 2.5, py + 2.5, s - 8, s - 10);
        c.strokeStyle = "#111e1770";
        c.strokeRect(px + 7.5, py + 7.5, s - 18, s - 20);
        c.fillStyle = "#adb79150";
        for (const dx of [8, s - 13])
          for (const dy of [8, s - 15]) c.fillRect(px + dx, py + dy, 2, 2);
        // Recessed vents on internal obstacles.
        if (x > 0 && y > 0 && x < st.width - 1 && y < st.height - 1) {
          c.strokeStyle = "#18271bc0";
          c.lineWidth = 2;
          for (let i = 0; i < 4; i++) {
            c.beginPath();
            c.moveTo(px + 15, py + 15 + i * 4);
            c.lineTo(px + s - 17, py + 15 + i * 4);
            c.stroke();
          }
        }
      }
    const vignette = c.createRadialGradient(384, 384, 180, 384, 384, 550);
    vignette.addColorStop(0, "#00000000");
    vignette.addColorStop(1, "#020a0766");
    c.fillStyle = vignette;
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  drawTank(t, pt, alpha) {
    const c = this.ctx,
      s = this.opts.cell,
      color = COLORS[t.id] || COLORS[0];
    const x = lerp(pt.x, t.x, alpha),
      y = lerp(pt.y, t.y, alpha);
    const pa = angleForDir(pt.dir);
    let delta = angleForDir(t.dir) - pa;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    const cx = (x + 0.5) * s,
      cy = (y + 0.5) * s;
    c.save();
    c.translate(cx, cy);
    c.rotate(pa + delta * alpha);
    // Tank is authored facing right, then rotated along the interpolated heading.
    c.fillStyle = "#0008";
    c.fillRect(-s * 0.34 + 4, -s * 0.32 + 5, s * 0.7, s * 0.65);
    c.shadowColor = color + "40";
    c.shadowBlur = 15;
    c.fillStyle = "#111a16";
    c.fillRect(-s * 0.36, -s * 0.35, s * 0.65, s * 0.17);
    c.fillRect(-s * 0.36, s * 0.18, s * 0.65, s * 0.17);
    c.shadowBlur = 0;
    c.strokeStyle = "#63715a";
    c.lineWidth = 1.2;
    const moving = pt.x !== t.x || pt.y !== t.y;
    for (let i = 0; i < 6; i++) {
      const xx = -s * 0.32 + ((i + (moving ? alpha : 0)) % 6) * s * 0.1;
      c.beginPath();
      c.moveTo(xx, -s * 0.33);
      c.lineTo(xx, -s * 0.21);
      c.moveTo(xx, s * 0.21);
      c.lineTo(xx, s * 0.33);
      c.stroke();
    }
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(-s * 0.32, -s * 0.22);
    c.lineTo(s * 0.2, -s * 0.22);
    c.lineTo(s * 0.33, -s * 0.13);
    c.lineTo(s * 0.33, s * 0.13);
    c.lineTo(s * 0.2, s * 0.22);
    c.lineTo(-s * 0.32, s * 0.22);
    c.closePath();
    c.fill();
    c.fillStyle = "#17241f80";
    c.fillRect(-s * 0.28, -s * 0.15, s * 0.19, s * 0.3);
    c.fillStyle = "#151e19";
    c.fillRect(-s * 0.12, -s * 0.14, s * 0.31, s * 0.28);
    c.fillStyle = color;
    c.fillRect(-s * 0.1, -s * 0.14 - 2, s * 0.28, s * 0.25);
    c.strokeStyle = "#fff8";
    c.lineWidth = 1;
    c.strokeRect(-s * 0.09, -s * 0.14 - 1, s * 0.25, s * 0.23);
    c.fillStyle = "#14251d";
    c.fillRect(s * 0.07, -s * 0.045, s * 0.43, s * 0.09);
    c.fillStyle = "#dce7d0";
    c.fillRect(s * 0.11, -s * 0.045, s * 0.34, s * 0.035);
    c.fillStyle = "#fff7";
    c.fillRect(s * 0.25, -s * 0.18, 3, 4);
    c.fillRect(s * 0.25, s * 0.1, 3, 4);
    c.restore();
    // World-aligned selection corners and miniature armor segments.
    c.save();
    c.strokeStyle = color + "65";
    c.lineWidth = 1;
    for (const [dx, dy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      c.beginPath();
      c.moveTo(cx + dx * s * 0.48, cy + dy * s * 0.29);
      c.lineTo(cx + dx * s * 0.48, cy + dy * s * 0.48);
      c.lineTo(cx + dx * s * 0.29, cy + dy * s * 0.48);
      c.stroke();
    }
    for (let i = 0; i < 5; i++) {
      c.fillStyle = i < t.hp ? color : "#354337";
      c.fillRect(cx - 16 + i * 7, cy + s * 0.57, 5, 2);
    }
    if (t.scanBusy > 0) {
      const phase = (performance.now() / 450) % 1;
      c.strokeStyle = color + "70";
      c.beginPath();
      c.arc(cx, cy, s * (0.6 + phase), 0, Math.PI * 2);
      c.stroke();
    }
    c.restore();
  }

  drawProjectile(b, alpha, rocket = false) {
    const c = this.ctx,
      s = this.opts.cell,
      [dx, dy] = dirVec(b.dir);
    const f = rocket ? Math.max(0, Math.min(1, b.prog || 0)) : alpha;
    const x = (b.x - dx * (1 - f) + 0.5) * s,
      y = (b.y - dy * (1 - f) + 0.5) * s;
    c.save();
    c.translate(x, y);
    c.rotate(angleForDir(b.dir));
    const trail = c.createLinearGradient(-s * 0.65, 0, 6, 0);
    trail.addColorStop(0, "#ffd17600");
    trail.addColorStop(1, "#ffd176a0");
    c.fillStyle = trail;
    c.fillRect(-s * 0.65, -2, s * 0.65, 4);
    c.shadowColor = "#ffc375";
    c.shadowBlur = 15;
    c.fillStyle = rocket ? "#ff9d65" : "#fff1ba";
    c.fillRect(-5, rocket ? -4 : -2, rocket ? 13 : 9, rocket ? 8 : 4);
    c.restore();
  }

  draw(st, prev, alpha = 1, effects = []) {
    this.drawTerrain(st);
    const c = this.ctx,
      s = this.opts.cell;
    c.drawImage(this.terrain, 0, 0);
    for (const t of st.tanks)
      if (t.hp > 0)
        this.drawTank(t, prev?.tanks?.find((p) => p.id === t.id) || t, alpha);
    for (const b of st.bullets) this.drawProjectile(b, alpha);
    for (const r of st.rockets || []) this.drawProjectile(r, alpha, true);
    for (const e of effects) {
      const t = Math.max(
        0,
        Math.min(1, (performance.now() - e.start) / e.life),
      );
      const x = (e.x + 0.5) * s,
        y = (e.y + 0.5) * s;
      c.save();
      c.translate(x, y);
      c.globalAlpha = 1 - t;
      c.shadowColor = "#ffb45f";
      c.shadowBlur = 20;
      if (e.type === "explosion") {
        const radius = s * (0.15 + t * 0.8);
        c.strokeStyle = "#ffe1a4";
        c.lineWidth = 3 * (1 - t);
        c.beginPath();
        c.arc(0, 0, radius, 0, Math.PI * 2);
        c.stroke();
        c.fillStyle = "#ffd08a";
        for (let i = 0; i < 10; i++) {
          const a = (i * Math.PI) / 5;
          c.fillRect(Math.cos(a) * radius, Math.sin(a) * radius, 3, 3);
        }
      } else {
        c.fillStyle = "#fff0bf";
        c.beginPath();
        c.arc(0, 0, s * 0.18 * (1 - t), 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }
  }
}
