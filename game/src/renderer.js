// High-craft top-down 2D Canvas renderer for Granite & Broom:
// Procedural pebbled ice sheet, regulation WCF markings, glossy swept brush trails,
// animated dual sweeper brooms, speckled granite stones with rotating 3D handles,
// curved aim trajectory preview, impact shockwaves, and live zoomed House tactical inset.

import { SHEET, TEAMS, getWeightZone } from './config.js';
import { evaluateHouse } from './scoring.js';

export class RinkRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.iceCache = null;
    this.viewport = { ox: 0, oy: 0, scale: 1, w: 1280, h: 600, sheetPxW: 1200, sheetPxH: 380 };
  }

  resize(cssWidth, cssHeight, dpr = window.devicePixelRatio || 1) {
    const w = Math.max(320, Math.floor(cssWidth));
    const h = Math.max(240, Math.floor(cssHeight));
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const padX = 24;
    const padY = 16;
    const scale = Math.min((w - padX * 2) / SHEET.length, (h - padY * 2) / SHEET.width);
    const sheetPxW = SHEET.length * scale;
    const sheetPxH = SHEET.width * scale;
    this.viewport = {
      ox: (w - sheetPxW) * 0.5,
      oy: (h - sheetPxH) * 0.5,
      scale,
      w,
      h,
      sheetPxW,
      sheetPxH,
    };

    this._buildIceCache(w, h);
  }

  worldToScreen(wx, wy) {
    const { ox, oy, scale } = this.viewport;
    return { x: ox + wx * scale, y: oy + wy * scale };
  }

  screenToWorld(sx, sy) {
    const { ox, oy, scale } = this.viewport;
    return { x: (sx - ox) / scale, y: (sy - oy) / scale };
  }

  _buildIceCache(w, h) {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const c = off.getContext('2d');
    const { ox, oy, scale, sheetPxW, sheetPxH } = this.viewport;

    // 1. Deep Winter Arena backdrop
    const bgGrad = c.createRadialGradient(w * 0.55, h * 0.5, 40, w * 0.5, h * 0.5, w * 0.72);
    bgGrad.addColorStop(0, '#16253b');
    bgGrad.addColorStop(1, '#0a111d');
    c.fillStyle = bgGrad;
    c.fillRect(0, 0, w, h);

    c.strokeStyle = 'rgba(130, 175, 225, 0.045)';
    c.lineWidth = 1;
    for (let y = 12; y < h; y += 24) {
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(w, y);
      c.stroke();
    }

    // 2. Outer Rink Boards with soft drop shadow
    c.save();
    c.shadowColor = 'rgba(0, 0, 0, 0.6)';
    c.shadowBlur = 24;
    c.shadowOffsetY = 8;
    this._roundRect(c, ox - 8, oy - 8, sheetPxW + 16, sheetPxH + 16, 14);
    const boardGrad = c.createLinearGradient(ox, oy - 8, ox, oy + sheetPxH + 8);
    boardGrad.addColorStop(0, '#2b3d54');
    boardGrad.addColorStop(0.5, '#1b283a');
    boardGrad.addColorStop(1, '#121b28');
    c.fillStyle = boardGrad;
    c.fill();
    c.restore();

    this._roundRect(c, ox - 2, oy - 2, sheetPxW + 4, sheetPxH + 4, 10);
    c.strokeStyle = 'rgba(190, 225, 255, 0.35)';
    c.lineWidth = 2;
    c.stroke();

    // 3. Clip to ice surface
    c.save();
    this._roundRect(c, ox, oy, sheetPxW, sheetPxH, 8);
    c.clip();

    const iceGrad = c.createLinearGradient(ox, oy, ox, oy + sheetPxH);
    iceGrad.addColorStop(0, '#d7eaf7');
    iceGrad.addColorStop(0.18, '#eaf5fc');
    iceGrad.addColorStop(0.5, '#f4fbff');
    iceGrad.addColorStop(0.82, '#e8f4fb');
    iceGrad.addColorStop(1, '#d4e8f6');
    c.fillStyle = iceGrad;
    c.fillRect(ox, oy, sheetPxW, sheetPxH);

    for (let i = 0; i < 4; i++) {
      const lx = ox + sheetPxW * (0.14 + i * 0.24);
      const lg = c.createRadialGradient(lx, oy + sheetPxH * 0.5, 10, lx, oy + sheetPxH * 0.5, sheetPxH * 0.72);
      lg.addColorStop(0, 'rgba(255, 255, 255, 0.36)');
      lg.addColorStop(1, 'rgba(255, 255, 255, 0)');
      c.fillStyle = lg;
      c.fillRect(ox, oy, sheetPxW, sheetPxH);
    }

    // Procedural pebbled ice micro-texture
    let seed = 42197;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 3400; i++) {
      const px = ox + rand() * sheetPxW;
      const py = oy + rand() * sheetPxH;
      const r = 0.5 + rand() * 1.05;
      c.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.45)' : 'rgba(130, 175, 210, 0.12)';
      c.beginPath();
      c.arc(px, py, r, 0, Math.PI * 2);
      c.fill();
    }

    c.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    c.lineWidth = 1;
    for (let i = 0; i < 18; i++) {
      const sy = oy + (i + 0.5) * (sheetPxH / 18);
      c.beginPath();
      c.moveTo(ox, sy);
      c.lineTo(ox + sheetPxW, sy);
      c.stroke();
    }

    const fgzX1 = ox + SHEET.farHogX * scale;
    const fgzX2 = ox + SHEET.teeX * scale;
    c.fillStyle = 'rgba(56, 152, 236, 0.045)';
    c.fillRect(fgzX1, oy, fgzX2 - fgzX1, sheetPxH);

    c.save();
    c.fillStyle = 'rgba(38, 79, 122, 0.075)';
    c.font = '700 ' + Math.round(scale * 0.62) + 'px system-ui, -apple-system, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('GRANITE & BROOM', ox + 10.1 * scale, oy + SHEET.centerY * scale);
    c.restore();

    // 4. Regulation Curling House Rings
    const tx = ox + SHEET.teeX * scale;
    const ty = oy + SHEET.centerY * scale;

    c.beginPath();
    c.arc(tx, ty, SHEET.house12R * scale, 0, Math.PI * 2);
    c.fillStyle = '#1d63b8';
    c.fill();
    c.strokeStyle = 'rgba(18, 52, 99, 0.45)';
    c.lineWidth = 1.5;
    c.stroke();

    c.beginPath();
    c.arc(tx, ty, SHEET.house8R * scale, 0, Math.PI * 2);
    c.fillStyle = '#eef7fd';
    c.fill();

    c.beginPath();
    c.arc(tx, ty, SHEET.house4R * scale, 0, Math.PI * 2);
    c.fillStyle = '#cf3043';
    c.fill();

    c.beginPath();
    c.arc(tx, ty, SHEET.buttonR * scale, 0, Math.PI * 2);
    c.fillStyle = '#f9fdff';
    c.fill();
    c.strokeStyle = 'rgba(25, 45, 75, 0.35)';
    c.lineWidth = 1;
    c.stroke();

    // 5. Regulation Ice Lines
    const drawVLine = (wx, color, lw) => {
      const lx = ox + wx * scale;
      c.strokeStyle = color;
      c.lineWidth = lw;
      c.beginPath();
      c.moveTo(lx, oy);
      c.lineTo(lx, oy + sheetPxH);
      c.stroke();
    };

    c.strokeStyle = 'rgba(28, 58, 92, 0.35)';
    c.lineWidth = 1.25;
    c.beginPath();
    c.moveTo(ox + SHEET.hackX * scale, ty);
    c.lineTo(ox + SHEET.backX * scale, ty);
    c.stroke();

    drawVLine(SHEET.nearHogX, 'rgba(205, 42, 58, 0.72)', Math.max(3, scale * 0.14));
    drawVLine(SHEET.farHogX, 'rgba(205, 42, 58, 0.78)', Math.max(3, scale * 0.14));
    drawVLine(SHEET.teeX, 'rgba(28, 58, 92, 0.55)', 1.5);
    drawVLine(SHEET.backX, 'rgba(28, 58, 92, 0.55)', 1.5);

    c.beginPath();
    c.arc(tx, ty, 2.5, 0, Math.PI * 2);
    c.fillStyle = '#1a3556';
    c.fill();

    c.fillStyle = 'rgba(31, 61, 95, 0.58)';
    c.font = '700 ' + Math.max(9, Math.round(scale * 0.25)) + 'px system-ui, -apple-system, sans-serif';
    c.textAlign = 'center';
    c.fillText('HOG', ox + SHEET.nearHogX * scale, oy + 14);
    c.fillText('HOG LINE', ox + SHEET.farHogX * scale, oy + 14);
    c.fillText('FREE GUARD ZONE', ox + (SHEET.farHogX + 2.8) * scale, oy + sheetPxH - 10);
    c.fillText('TEE', ox + SHEET.teeX * scale, oy + 14);
    c.fillText('BACK', ox + SHEET.backX * scale, oy + 14);

    const hx = ox + SHEET.hackX * scale;
    c.fillStyle = '#223449';
    this._roundRect(c, hx - 7, ty - 14, 10, 9, 2);
    c.fill();
    this._roundRect(c, hx - 7, ty + 5, 10, 9, 2);
    c.fill();

    const edgeGrad = c.createLinearGradient(ox, oy, ox, oy + 14);
    edgeGrad.addColorStop(0, 'rgba(18, 42, 70, 0.18)');
    edgeGrad.addColorStop(1, 'rgba(18, 42, 70, 0)');
    c.fillStyle = edgeGrad;
    c.fillRect(ox, oy, sheetPxW, 14);

    c.restore();
    this.iceCache = off;
  }

  render(state) {
    const c = this.ctx;
    const { w, h, ox, oy, scale, sheetPxW, sheetPxH } = this.viewport;

    if (this.iceCache) {
      c.drawImage(this.iceCache, 0, 0, w, h);
    }

    c.save();
    this._roundRect(c, ox, oy, sheetPxW, sheetPxH, 8);
    c.clip();

    this._drawBrushTrails(c, state.brushTrails);

    if (state.phase === 'AIMING' && state.previewPath && state.previewPath.length > 1) {
      this._drawAimPreview(c, state);
    }

    for (const sw of state.shockwaves) {
      const p = this.worldToScreen(sw.x, sw.y);
      const r = sw.radius * scale;
      c.save();
      c.beginPath();
      c.arc(p.x, p.y, r, 0, Math.PI * 2);
      c.strokeStyle = 'rgba(255, 255, 255, ' + (sw.alpha * 0.85) + ')';
      c.lineWidth = 2.5 * sw.alpha + 1;
      c.stroke();
      c.restore();
    }

    const houseEval = evaluateHouse(state.stones);
    const rankMap = new Map();
    houseEval.ranked.forEach((entry, idx) => rankMap.set(entry.id, idx + 1));

    for (const stone of state.stones) {
      if (!stone.active) continue;
      this._drawStone(c, stone, {
        isActiveShot: stone.id === state.activeStoneId && state.phase === 'SLIDING',
        houseRank: rankMap.get(stone.id) || null,
        scoringTeam: houseEval.scoringTeam,
        scoringCount: houseEval.points,
      });
    }

    if (state.phase === 'AIMING') {
      this._drawStone(
        c,
        {
          id: -1,
          team: state.currentTeam,
          x: SHEET.releaseX,
          y: SHEET.centerY,
          angle: state.aim.spin > 0 ? -0.35 : 0.35,
          spin: state.aim.spin,
          flash: 0,
        },
        { isActiveShot: true, houseRank: null }
      );
    }

    if (state.phase === 'SLIDING' && state.isSweeping && state.activeStoneId) {
      const active = state.stones.find((s) => s.id === state.activeStoneId && s.active);
      if (active && active.inMotion && active.x >= SHEET.nearHogX - 0.5) {
        this._drawSweeperBrooms(c, active, state.time);
      }
    }
    this._drawParticles(c, state.particles);

    c.restore();

    this._drawHouseInset(c, state.stones, houseEval);
    this._drawOnIceHUD(c, state);
  }

  _drawBrushTrails(c, trails) {
    if (!trails || trails.length < 2) return;
    const { scale } = this.viewport;

    // Group continuous trail points by shotId for silky, non-beaded polished ice ribbons
    const groups = [];
    let cur = null;
    for (const pt of trails) {
      if (!cur || cur.shotId !== pt.shotId) {
        cur = { shotId: pt.shotId, pts: [pt] };
        groups.push(cur);
      } else {
        cur.pts.push(pt);
      }
    }

    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (const g of groups) {
      if (g.pts.length < 2) continue;
      const newest = g.pts[g.pts.length - 1];
      const alpha = Math.max(0.22, (1 - newest.age / 45) * 0.78) * newest.intensity;

      const trace = () => {
        c.beginPath();
        g.pts.forEach((pt, idx) => {
          const p = this.worldToScreen(pt.x, pt.y);
          if (idx === 0) c.moveTo(p.x, p.y);
          else c.lineTo(p.x, p.y);
        });
      };

      // Outer glossy ice-blue melted-pebble halo
      trace();
      c.strokeStyle = 'rgba(64, 184, 255, ' + (alpha * 0.36) + ')';
      c.lineWidth = scale * 0.78;
      c.stroke();

      // Inner bright polished ice track
      trace();
      c.strokeStyle = 'rgba(224, 246, 255, ' + (alpha * 0.72) + ')';
      c.lineWidth = scale * 0.42;
      c.stroke();

      // Crisp specular center streak
      trace();
      c.strokeStyle = 'rgba(255, 255, 255, ' + (alpha * 0.85) + ')';
      c.lineWidth = scale * 0.14;
      c.stroke();

      // Subtle angled broom bristle strokes along the swept track
      for (let i = 1; i < g.pts.length; i += 2) {
        const b = g.pts[i];
        const pb = this.worldToScreen(b.x, b.y);
        const nx = -b.uy;
        const ny = b.ux;
        const half = scale * 0.32;
        c.strokeStyle = 'rgba(255, 255, 255, ' + (alpha * 0.55) + ')';
        c.lineWidth = 1.4;
        c.beginPath();
        c.moveTo(pb.x - nx * half, pb.y - ny * half);
        c.lineTo(pb.x + nx * half, pb.y + ny * half);
        c.stroke();
      }
    }
    c.restore();
  }

  _drawAimPreview(c, state) {
    const { scale } = this.viewport;
    const pts = state.previewPath;
    const zone = getWeightZone(state.aim.speed);

    c.save();
    c.beginPath();
    pts.forEach((pt, idx) => {
      const p = this.worldToScreen(pt.x, pt.y);
      if (idx === 0) c.moveTo(p.x, p.y);
      else c.lineTo(p.x, p.y);
    });
    c.strokeStyle = 'rgba(18, 42, 74, 0.28)';
    c.lineWidth = 6;
    c.setLineDash([10, 8]);
    c.stroke();

    c.strokeStyle = zone.color;
    c.lineWidth = 2.8;
    c.setLineDash([10, 8]);
    c.stroke();
    c.setLineDash([]);

    const last = pts[pts.length - 1];
    const lp = this.worldToScreen(last.x, last.y);
    const sr = SHEET.stoneR * scale;
    c.beginPath();
    c.arc(lp.x, lp.y, sr, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255, 255, 255, 0.22)';
    c.fill();
    c.strokeStyle = zone.color;
    c.lineWidth = 2.2;
    c.stroke();

    c.beginPath();
    c.moveTo(lp.x - 5, lp.y);
    c.lineTo(lp.x + 5, lp.y);
    c.moveTo(lp.x, lp.y - 5);
    c.lineTo(lp.x, lp.y + 5);
    c.stroke();

    const sp = this.worldToScreen(SHEET.releaseX, SHEET.centerY);
    c.strokeStyle = TEAMS[state.currentTeam].primary;
    c.lineWidth = 2.2;
    c.beginPath();
    if (state.aim.spin > 0) {
      c.arc(sp.x, sp.y, sr * 1.55, -0.7, 0.85, false);
    } else {
      c.arc(sp.x, sp.y, sr * 1.55, 0.7, -0.85, true);
    }
    c.stroke();
    c.restore();
  }

  _drawStone(c, stone, { isActiveShot = false, houseRank = null, scoringTeam = null, scoringCount = 0 } = {}) {
    const { scale } = this.viewport;
    const p = this.worldToScreen(stone.x, stone.y);
    const r = SHEET.stoneR * scale;
    const team = TEAMS[stone.team];

    c.save();
    c.translate(p.x, p.y);

    if (isActiveShot) {
      c.beginPath();
      c.arc(0, 0, r * 1.28, 0, Math.PI * 2);
      c.strokeStyle = team.highlight;
      c.lineWidth = 2.2;
      c.globalAlpha = 0.7;
      c.stroke();
      c.globalAlpha = 1;
    }

    c.beginPath();
    c.arc(1.5, 2.5, r * 1.02, 0, Math.PI * 2);
    c.fillStyle = 'rgba(10, 25, 45, 0.28)';
    c.fill();

    const granGrad = c.createRadialGradient(-r * 0.28, -r * 0.28, r * 0.1, 0, 0, r);
    granGrad.addColorStop(0, '#a9b7c4');
    granGrad.addColorStop(0.55, '#6f7d8b');
    granGrad.addColorStop(0.88, '#4b5763');
    granGrad.addColorStop(1, '#2f3842');
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fillStyle = granGrad;
    c.fill();

    c.beginPath();
    c.arc(0, 0, r * 0.9, 0, Math.PI * 2);
    c.strokeStyle = 'rgba(225, 238, 250, 0.38)';
    c.lineWidth = Math.max(1, r * 0.08);
    c.stroke();

    c.beginPath();
    c.arc(0, 0, r * 0.68, 0, Math.PI * 2);
    c.fillStyle = team.primary;
    c.fill();
    c.strokeStyle = team.dark;
    c.lineWidth = Math.max(1, r * 0.09);
    c.stroke();

    const domeGrad = c.createRadialGradient(-r * 0.18, -r * 0.18, 1, 0, 0, r * 0.48);
    domeGrad.addColorStop(0, '#dfe8f0');
    domeGrad.addColorStop(1, '#8c9aa8');
    c.beginPath();
    c.arc(0, 0, r * 0.46, 0, Math.PI * 2);
    c.fillStyle = domeGrad;
    c.fill();

    c.save();
    c.rotate(stone.angle);
    c.strokeStyle = 'rgba(0, 0, 0, 0.32)';
    c.lineWidth = Math.max(2.6, r * 0.28);
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-r * 0.42, 1.4);
    c.lineTo(r * 0.46, 1.4);
    c.stroke();

    c.strokeStyle = team.highlight;
    c.lineWidth = Math.max(2.2, r * 0.24);
    c.beginPath();
    c.moveTo(-r * 0.44, 0);
    c.lineTo(r * 0.44, 0);
    c.stroke();

    c.beginPath();
    c.arc(-r * 0.38, 0, Math.max(1.8, r * 0.16), 0, Math.PI * 2);
    c.fillStyle = '#ffffff';
    c.fill();
    c.restore();

    if (stone.flash > 0.01) {
      c.beginPath();
      c.arc(0, 0, r * 1.05, 0, Math.PI * 2);
      c.fillStyle = 'rgba(255, 255, 255, ' + (stone.flash * 0.65) + ')';
      c.fill();
    }

    if (houseRank && stone.team === scoringTeam && houseRank <= scoringCount) {
      const bx = r * 0.85;
      const by = -r * 0.85;
      c.beginPath();
      c.arc(bx, by, 7.5, 0, Math.PI * 2);
      c.fillStyle = '#0e1a2b';
      c.fill();
      c.strokeStyle = team.highlight;
      c.lineWidth = 1.5;
      c.stroke();
      c.fillStyle = '#ffffff';
      c.font = '800 9px system-ui, -apple-system, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(houseRank), bx, by + 0.5);
    }

    c.restore();
  }

  _drawSweeperBrooms(c, stone, time) {
    const { scale } = this.viewport;
    const speed = Math.hypot(stone.vx, stone.vy) || 1;
    const ux = stone.vx / speed;
    const uy = stone.vy / speed;
    const heading = Math.atan2(uy, ux);

    const frontX = stone.x + ux * (SHEET.stoneR + 0.52);
    const frontY = stone.y + uy * (SHEET.stoneR + 0.52);
    const p = this.worldToScreen(frontX, frontY);
    const scrub = Math.sin(time * 28) * scale * 0.34;

    c.save();
    c.translate(p.x, p.y);
    c.rotate(heading);

    c.fillStyle = 'rgba(130, 224, 255, 0.38)';
    c.beginPath();
    c.ellipse(0, 0, scale * 0.28, scale * 0.62, 0, 0, Math.PI * 2);
    c.fill();

    for (const side of [-1, 1]) {
      const padY = side * scale * 0.14 + scrub * side * 0.7;
      c.strokeStyle = '#162436';
      c.lineWidth = 3.5;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(scale * 0.15, padY);
      c.lineTo(scale * 0.85, padY + side * scale * 1.05);
      c.stroke();

      c.strokeStyle = '#7dd3fc';
      c.lineWidth = 1.3;
      c.beginPath();
      c.moveTo(scale * 0.35, padY + side * scale * 0.28);
      c.lineTo(scale * 0.7, padY + side * scale * 0.82);
      c.stroke();

      c.fillStyle = TEAMS[stone.team].primary;
      this._roundRect(c, -scale * 0.13, padY - scale * 0.26, scale * 0.26, scale * 0.52, 4);
      c.fill();
      c.strokeStyle = '#ffffff';
      c.lineWidth = 1.2;
      c.stroke();
    }

    c.restore();
  }

  _drawParticles(c, particles) {
    if (!particles || particles.length === 0) return;
    c.save();
    for (const pt of particles) {
      const p = this.worldToScreen(pt.x, pt.y);
      c.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      c.fillStyle = pt.color;
      c.beginPath();
      c.arc(p.x, p.y, pt.size, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  _drawHouseInset(c, stones, houseEval) {
    const { ox, oy, sheetPxH } = this.viewport;
    const size = Math.min(156, Math.max(118, sheetPxH * 0.37));
    const x = ox + 12;
    const y = oy + sheetPxH - size - 12;
    const cx = x + size * 0.5;
    const cy = y + size * 0.5;
    const insetScale = (size * 0.44) / SHEET.house12R;

    c.save();
    c.shadowColor = 'rgba(0, 0, 0, 0.45)';
    c.shadowBlur = 14;
    this._roundRect(c, x, y, size, size, 12);
    c.fillStyle = 'rgba(13, 24, 39, 0.86)';
    c.fill();
    c.shadowBlur = 0;
    c.strokeStyle = 'rgba(155, 205, 245, 0.35)';
    c.lineWidth = 1.5;
    c.stroke();

    this._roundRect(c, x + 2, y + 2, size - 4, size - 4, 10);
    c.clip();

    c.fillStyle = '#e8f5fc';
    c.beginPath();
    c.arc(cx, cy, SHEET.house12R * insetScale + 8, 0, Math.PI * 2);
    c.fill();

    const rings = [
      { r: SHEET.house12R, color: '#1d63b8' },
      { r: SHEET.house8R, color: '#eef7fd' },
      { r: SHEET.house4R, color: '#cf3043' },
      { r: SHEET.buttonR, color: '#ffffff' },
    ];
    for (const ring of rings) {
      c.beginPath();
      c.arc(cx, cy, ring.r * insetScale, 0, Math.PI * 2);
      c.fillStyle = ring.color;
      c.fill();
    }

    c.strokeStyle = 'rgba(25, 50, 82, 0.38)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(cx - size * 0.48, cy);
    c.lineTo(cx + size * 0.48, cy);
    c.moveTo(cx, cy - size * 0.48);
    c.lineTo(cx, cy + size * 0.48);
    c.stroke();

    if (houseEval.shotRock) {
      c.beginPath();
      c.arc(cx, cy, houseEval.shotRock.dist * insetScale, 0, Math.PI * 2);
      c.strokeStyle = TEAMS[houseEval.shotRock.team].highlight;
      c.lineWidth = 1.4;
      c.setLineDash([4, 3]);
      c.stroke();
      c.setLineDash([]);
    }

    for (const s of stones) {
      if (!s.active) continue;
      const dx = s.x - SHEET.teeX;
      const dy = s.y - SHEET.centerY;
      if (Math.hypot(dx, dy) > SHEET.house12R + 1.1) continue;
      const sx = cx + dx * insetScale;
      const sy = cy + dy * insetScale;
      const sr = SHEET.stoneR * insetScale;
      c.beginPath();
      c.arc(sx, sy, sr, 0, Math.PI * 2);
      c.fillStyle = '#5b6977';
      c.fill();
      c.beginPath();
      c.arc(sx, sy, sr * 0.68, 0, Math.PI * 2);
      c.fillStyle = TEAMS[s.team].primary;
      c.fill();
      c.beginPath();
      c.arc(sx, sy, sr * 0.28, 0, Math.PI * 2);
      c.fillStyle = '#ffffff';
      c.fill();
    }

    c.fillStyle = 'rgba(13, 24, 39, 0.85)';
    c.fillRect(x, y, size, 18);
    c.fillStyle = '#cde5ff';
    c.font = '700 9.5px system-ui, -apple-system, sans-serif';
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText('HOUSE CAM', x + 8, y + 9.5);

    if (houseEval.scoringTeam) {
      c.textAlign = 'right';
      c.fillStyle = TEAMS[houseEval.scoringTeam].highlight;
      c.fillText(TEAMS[houseEval.scoringTeam].short + ' +' + houseEval.points, x + size - 8, y + 9.5);
    } else {
      c.textAlign = 'right';
      c.fillStyle = '#8aa5c2';
      c.fillText('OPEN', x + size - 8, y + 9.5);
    }

    c.restore();
  }

  _drawOnIceHUD(c, state) {
    const { w, oy } = this.viewport;

    if (state.banner && state.banner.timer > 0) {
      const alpha = Math.min(1, state.banner.timer * 2.2);
      c.save();
      c.globalAlpha = alpha;
      const text = state.banner.text;
      c.font = '800 13px system-ui, -apple-system, sans-serif';
      const tw = c.measureText(text).width + 34;
      const bx = (w - tw) * 0.5;
      const by = oy + 24;
      this._roundRect(c, bx, by, tw, 30, 15);
      c.fillStyle = state.banner.bg || 'rgba(13, 24, 39, 0.88)';
      c.fill();
      c.strokeStyle = state.banner.border || 'rgba(125, 211, 252, 0.65)';
      c.lineWidth = 1.5;
      c.stroke();
      c.fillStyle = '#ffffff';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(text, w * 0.5, by + 15.5);
      c.restore();
    }

    if (state.phase === 'SLIDING' && state.isHumanTurn) {
      const active = state.stones.find((s) => s.id === state.activeStoneId && s.active);
      if (active && active.inMotion) {
        const text = state.isSweeping
          ? 'SWEEPING HARD! (Less Friction · Straighter Line)'
          : 'HOLD SPACE OR CLICK TO SWEEP';
        c.save();
        c.font = '700 12px system-ui, -apple-system, sans-serif';
        const tw = c.measureText(text).width + 28;
        const bx = (w - tw) * 0.5;
        const by = this.viewport.oy + this.viewport.sheetPxH - 48;
        this._roundRect(c, bx, by, tw, 26, 13);
        c.fillStyle = state.isSweeping ? 'rgba(14, 116, 144, 0.92)' : 'rgba(13, 24, 39, 0.8)';
        c.fill();
        c.strokeStyle = state.isSweeping ? '#7dd3fc' : 'rgba(180, 215, 250, 0.4)';
        c.lineWidth = 1.2;
        c.stroke();
        c.fillStyle = '#ffffff';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(text, w * 0.5, by + 13.5);
        c.restore();
      }
    }
  }

  _roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }
}
