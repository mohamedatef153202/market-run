'use strict';
(function () {
  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d', { alpha: false });
  const $ = (id) => document.getElementById(id);

  let W = 0, H = 0, DPR = 1;
  let camX = 0;

  const LANE_W = 1.3, CAM_H = 1.7, PZ = 6.5;
  const GRAV = 26, JUMPV = 9.4, SLIDE_T = 0.72;
  const SPEED0 = 12, SPEEDMAX = 30;

  const S = {
    mode: 'menu', t: 0, dist: 0, speed: SPEED0, camZ: 0,
    lane: 1, laneX: 0, y: 0, vy: 0, air: false, slide: 0,
    shield: false, inv: 0, coins: 0, score: 0,
    best: 0, muted: false,
    obs: [], pick: [], parts: [], nextSpawn: 22,
    phase: 0, shake: 0, flash: 0
  };

  try {
    S.best = parseInt(localStorage.getItem('mr.best') || '0', 10) || 0;
    S.muted = localStorage.getItem('mr.muted') === '1';
  } catch (e) {}

  /* ---------------- audio ---------------- */
  let AC = null;
  function actx() {
    if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
    return AC;
  }
  function tone(f1, f2, dur, type, vol) {
    if (S.muted) return;
    const ac = actx(); if (!ac) return;
    if (ac.state === 'suspended') ac.resume();
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f1, ac.currentTime);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), ac.currentTime + dur);
    g.gain.setValueAtTime(vol || 0.1, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    o.connect(g); g.connect(ac.destination);
    o.start(); o.stop(ac.currentTime + dur + 0.03);
  }
  const sfxCoin = () => { tone(880, 1320, 0.09, 'triangle', 0.09); };
  const sfxJump = () => { tone(300, 620, 0.13, 'sine', 0.08); };
  const sfxSlide = () => { tone(420, 160, 0.18, 'sawtooth', 0.05); };
  const sfxHit = () => { tone(180, 55, 0.35, 'square', 0.13); };
  const sfxShield = () => { tone(520, 980, 0.22, 'triangle', 0.1); };

  /* ---------------- geometry ---------------- */
  const horizonY = () => H * 0.42;
  function proj(x, y, z) {
    const f = H * 0.95;
    const s = f / Math.max(z, 0.55);
    return { x: W * 0.5 + (x - camX) * s, y: horizonY() + (CAM_H - y) * s, s: s };
  }
  function poly(pts, fill) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function box3d(x, z, w, d, y0, y1, front, top, side) {
    const hw = w / 2, hd = d / 2;
    const zn = z - hd, zf = z + hd;
    if (zn < 1.1) return;
    const a = proj(x - hw, y1, zf), b = proj(x + hw, y1, zf);
    const e = proj(x - hw, y1, zn), f = proj(x + hw, y1, zn);
    const g = proj(x + hw, y0, zn), h = proj(x - hw, y0, zn);
    poly([e, f, b, a], top);
    if (side) {
      if (x > 0) poly([a, e, h, proj(x - hw, y0, zf)], side);
      else poly([f, b, proj(x + hw, y0, zf), g], side);
    }
    poly([e, f, g, h], front);
  }

  /* ---------------- backdrop ---------------- */
  let stars = [], blds = [], lamps = [];
  function buildBackdrop() {
    stars = [];
    for (let i = 0; i < 70; i++) {
      stars.push({ x: Math.random(), y: Math.random() * 0.42, r: Math.random() * 1.5 + 0.4, a: Math.random() * 0.6 + 0.2, p: Math.random() * 6.28 });
    }
    blds = [];
    for (let i = 0; i < 30; i++) {
      const side = i % 2 ? 1 : -1;
      blds.push({
        x: side * (3.6 + Math.random() * 8),
        z: 5 + Math.random() * 78,
        w: 2.0 + Math.random() * 3.4,
        h: 2.6 + Math.random() * 7.5,
        tone: 0.25 + Math.random() * 0.55,
        seed: Math.floor(Math.random() * 997)
      });
    }
    lamps = [];
    for (let i = 0; i < 16; i++) {
      lamps.push({ z: 4 + i * 5.2 + Math.random() * 2, ph: Math.random() * 6.28 });
    }
  }

  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2.5);
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    buildBackdrop();
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));

  /* ---------------- scenery draw ---------------- */
  function drawSky() {
    const hy = horizonY();
    const g = ctx.createLinearGradient(0, 0, 0, hy + 4);
    g.addColorStop(0, '#0a0718');
    g.addColorStop(0.55, '#1a1138');
    g.addColorStop(1, '#3d1f42');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, hy + 4);

    for (const s of stars) {
      const tw = 0.55 + 0.45 * Math.sin(S.t * 1.6 + s.p);
      ctx.globalAlpha = s.a * tw;
      ctx.fillStyle = '#fff6dd';
      ctx.beginPath(); ctx.arc(s.x * W, s.y * hy, s.r, 0, 6.2832); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // moon
    const mx = W * 0.78, my = hy * 0.28, mr = Math.min(W, H) * 0.055;
    const mg = ctx.createRadialGradient(mx, my, mr * 0.4, mx, my, mr * 3.2);
    mg.addColorStop(0, 'rgba(255,235,190,0.34)');
    mg.addColorStop(1, 'rgba(255,235,190,0)');
    ctx.fillStyle = mg;
    ctx.beginPath(); ctx.arc(mx, my, mr * 3.2, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#ffeec9';
    ctx.beginPath(); ctx.arc(mx, my, mr, 0, 6.2832); ctx.fill();
    ctx.fillStyle = 'rgba(215,190,150,0.45)';
    ctx.beginPath(); ctx.arc(mx - mr * 0.3, my - mr * 0.2, mr * 0.18, 0, 6.2832); ctx.fill();
    ctx.beginPath(); ctx.arc(mx + mr * 0.25, my + mr * 0.3, mr * 0.12, 0, 6.2832); ctx.fill();
  }

  function drawBuildings() {
    const list = blds.slice().sort((a, b) => b.z - a.z);
    for (const b of list) {
      const p = proj(b.x, 0, b.z);
      if (p.s <= 0) continue;
      const wpx = b.w * p.s, hpx = b.h * p.s;
      if (wpx < 1 || p.x < -wpx * 1.5 || p.x > W + wpx * 1.5) continue;
      const top = p.y - hpx;
      const col = Math.floor(26 + b.tone * 34);
      ctx.fillStyle = 'rgb(' + col + ',' + Math.floor(col * 0.72) + ',' + Math.floor(col * 0.95) + ')';
      ctx.fillRect(p.x - wpx / 2, top, wpx, hpx + 2);
      // windows
      const cols = Math.max(2, Math.round(b.w * 1.6));
      const rows = Math.max(3, Math.round(b.h * 1.5));
      const cw = wpx / cols, ch = hpx / rows;
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          const h2 = (b.seed + i * 37 + j * 91) % 13;
          if (h2 > 3) continue;
          const warm = h2 < 2 ? 'rgba(255,196,110,0.9)' : 'rgba(255,170,90,0.45)';
          ctx.fillStyle = warm;
          ctx.fillRect(p.x - wpx / 2 + i * cw + cw * 0.22, top + j * ch + ch * 0.22, cw * 0.5, ch * 0.42);
        }
      }
    }
  }

  function drawLamps() {
    for (const l of lamps) {
      const z = l.z;
      if (z < 7) continue;
      if (z > 60) continue;
      const a = proj(-3.5, 3.9, z), b = proj(3.5, 3.9, z);
      ctx.strokeStyle = 'rgba(255,220,170,0.20)';
      ctx.lineWidth = Math.max(1, a.s * 0.012);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      for (let i = -1; i <= 1; i++) {
        const sway = Math.sin(S.t * 1.1 + l.ph + i) * 0.05;
        const p = proj(i * 1.7 + sway, 3.45, z);
        const r = Math.min(H * 0.022, Math.max(1.2, p.s * 0.16));
        const gl = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 4);
        gl.addColorStop(0, 'rgba(255,180,80,0.55)');
        gl.addColorStop(1, 'rgba(255,150,60,0)');
        ctx.fillStyle = gl;
        ctx.beginPath(); ctx.arc(p.x, p.y, r * 4, 0, 6.2832); ctx.fill();
        ctx.fillStyle = '#ffcf7d';
        ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 0.8, r, 0, 0, 6.2832); ctx.fill();
        ctx.fillStyle = 'rgba(180,70,30,0.85)';
        ctx.fillRect(p.x - r * 0.85, p.y - r * 1.25, r * 1.7, r * 0.35);
      }
    }
  }

  function drawRoad() {
    const hy = horizonY();
    const edge = LANE_W * 1.62;
    // dusty ground everywhere below the horizon
    const gg = ctx.createLinearGradient(0, hy, 0, H);
    gg.addColorStop(0, '#33202f');
    gg.addColorStop(0.35, '#4a2f2c');
    gg.addColorStop(1, '#6b4630');
    ctx.fillStyle = gg;
    ctx.fillRect(0, hy, W, H - hy);

    // sidewalks
    for (const sd of [-1, 1]) {
      poly([
        proj(sd * edge, 0, 1.0), proj(sd * (edge + 1.4), 0, 1.0),
        proj(sd * (edge + 1.4), 0, 80), proj(sd * edge, 0, 80)
      ], 'rgba(158,116,84,0.55)');
    }

    const a = proj(-edge, 0, 1.0), b = proj(edge, 0, 1.0);
    const c = proj(edge, 0, 90), d = proj(-edge, 0, 90);
    // asphalt
    const g = ctx.createLinearGradient(0, hy, 0, H);
    g.addColorStop(0, '#241a2c');
    g.addColorStop(1, '#33262f');
    poly([a, b, c, d], g);

    // moving dashes
    const step = 4.2, dash = 2.1;
    const off = S.camZ % step;
    for (let z = 1.2 - off; z < 85; z += step) {
      const z0 = Math.max(z, 1.05), z1 = z + dash;
      if (z1 <= 1.05) continue;
      const alpha = Math.max(0.06, 0.32 - z0 * 0.003);
      for (const lx of [-LANE_W / 2, LANE_W / 2]) {
        poly([
          proj(lx - 0.045, 0, z0), proj(lx + 0.045, 0, z0),
          proj(lx + 0.045, 0, z1), proj(lx - 0.045, 0, z1)
        ], 'rgba(255,228,180,' + alpha.toFixed(3) + ')');
      }
    }
    // kerb line
    for (const sd of [-1, 1]) {
      poly([
        proj(sd * edge, 0, 1.0), proj(sd * (edge + 0.12), 0, 1.0),
        proj(sd * (edge + 0.12), 0, 90), proj(sd * edge, 0, 90)
      ], 'rgba(255,214,160,0.22)');
    }
    // glow near horizon
    const hg = ctx.createLinearGradient(0, hy - 2, 0, hy + H * 0.16);
    hg.addColorStop(0, 'rgba(255,160,90,0.22)');
    hg.addColorStop(1, 'rgba(255,160,90,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(0, hy - 2, W, H * 0.16);
  }

  /* ---------------- runner ---------------- */
  function drawRunner() {
    const p = proj(S.laneX, 0, PZ);
    const u = p.s;
    const jump = S.y * u;
    const baseY = p.y - jump;
    const sliding = S.slide > 0;
    const sq = sliding ? 0.58 : 1;
    const cx = p.x;

    // shadow
    const sh = Math.max(0.2, 1 - S.y * 0.45);
    ctx.globalAlpha = 0.38 * sh;
    ctx.fillStyle = '#0b0714';
    ctx.beginPath(); ctx.ellipse(cx, p.y + u * 0.02, u * 0.40 * sh, u * 0.11 * sh, 0, 0, 6.2832); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.restore();

    const run = S.phase;
    const swing = Math.sin(run) * (S.air ? 0.25 : 0.55);
    const swing2 = Math.sin(run + Math.PI) * (S.air ? 0.25 : 0.55);
    const hipY = baseY - u * 0.78 * sq;
    const shoulderY = baseY - u * 1.22 * sq;

    // legs
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#2b3b6b';
    ctx.lineWidth = u * 0.155;
    for (const sw of [swing, swing2]) {
      const footX = cx + sw * u * 0.42;
      const footY = S.air ? baseY - u * 0.12 : baseY - Math.max(0, Math.cos(sw + 1)) * u * 0.06;
      ctx.beginPath();
      ctx.moveTo(cx, hipY);
      ctx.quadraticCurveTo(cx + sw * u * 0.20, (hipY + footY) / 2, footX, footY);
      ctx.stroke();
    }
    // shoes
    ctx.fillStyle = '#f4f1e6';
    for (const sw of [swing, swing2]) {
      const footX = cx + sw * u * 0.42;
      const footY = S.air ? baseY - u * 0.10 : baseY - Math.max(0, Math.cos(sw + 1)) * u * 0.06;
      ctx.beginPath(); ctx.ellipse(footX, footY, u * 0.10, u * 0.055, 0, 0, 6.2832); ctx.fill();
    }

    // torso
    const tw = u * 0.46, th = u * 0.50 * sq;
    const tg = ctx.createLinearGradient(cx - tw / 2, shoulderY, cx + tw / 2, hipY);
    tg.addColorStop(0, '#2fd0b0');
    tg.addColorStop(1, '#178f7c');
    ctx.fillStyle = tg;
    roundRect(cx - tw / 2, shoulderY, tw, th, u * 0.14);
    ctx.fill();

    // backpack
    ctx.fillStyle = '#e8a33d';
    roundRect(cx - u * 0.16, shoulderY + u * 0.06 * sq, u * 0.32, u * 0.30 * sq, u * 0.07);
    ctx.fill();
    ctx.fillStyle = 'rgba(120,70,20,0.55)';
    ctx.fillRect(cx - u * 0.16, shoulderY + u * 0.16 * sq, u * 0.32, u * 0.035);

    // arms
    ctx.strokeStyle = '#25b79c';
    ctx.lineWidth = u * 0.125;
    for (const sw of [swing2, swing]) {
      ctx.beginPath();
      ctx.moveTo(cx + sw * u * 0.06, shoulderY + u * 0.06);
      ctx.quadraticCurveTo(cx + sw * u * 0.34, shoulderY + u * 0.26, cx + sw * u * 0.30, shoulderY + u * 0.48 * sq);
      ctx.stroke();
    }

    // scarf
    ctx.strokeStyle = '#e0453f';
    ctx.lineWidth = u * 0.10;
    ctx.beginPath();
    ctx.moveTo(cx - u * 0.06, shoulderY + u * 0.02);
    ctx.bezierCurveTo(cx - u * 0.42, shoulderY - u * 0.02 + Math.sin(S.t * 8) * u * 0.05,
      cx - u * 0.55, shoulderY + u * 0.22 + Math.cos(S.t * 7) * u * 0.06,
      cx - u * 0.68, shoulderY + u * 0.10);
    ctx.stroke();

    // head
    const headR = u * 0.155;
    const headY = shoulderY - headR * 0.85;
    ctx.fillStyle = '#e8b98c';
    ctx.beginPath(); ctx.arc(cx, headY, headR, 0, 6.2832); ctx.fill();
    // hair (back view)
    ctx.fillStyle = '#231a1a';
    ctx.beginPath();
    ctx.arc(cx, headY - headR * 0.12, headR * 1.02, Math.PI * 1.06, Math.PI * 1.94);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, headY - headR * 0.30, headR * 0.98, headR * 0.62, 0, 0, 6.2832);
    ctx.fill();
    // ears
    ctx.fillStyle = '#dfae82';
    ctx.beginPath(); ctx.arc(cx - headR * 0.95, headY + headR * 0.05, headR * 0.22, 0, 6.2832); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + headR * 0.95, headY + headR * 0.05, headR * 0.22, 0, 6.2832); ctx.fill();

    // shield bubble
    if (S.shield || S.inv > 0) {
      const r = u * 0.62;
      const gg = ctx.createRadialGradient(cx, baseY - u * 0.8, r * 0.2, cx, baseY - u * 0.8, r);
      gg.addColorStop(0, 'rgba(120,210,255,0.06)');
      gg.addColorStop(0.75, 'rgba(120,210,255,0.16)');
      gg.addColorStop(1, 'rgba(160,230,255,0.42)');
      ctx.fillStyle = gg;
      ctx.beginPath(); ctx.arc(cx, baseY - u * 0.8, r, 0, 6.2832); ctx.fill();
    }
  }

  function roundRect(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  /* ---------------- objects ---------------- */
  function drawObstacle(o) {
    if (o.z < 1.1) return;
    const x = o.laneX;
    if (o.type === 'crate') {
      box3d(x, o.z, 1.05, 0.95, 0, 0.88, '#9c5f2e', '#c98445', '#7a4620');
      const p = proj(x, 0.88, o.z - 0.47);
      ctx.strokeStyle = 'rgba(80,44,18,0.55)';
      ctx.lineWidth = Math.max(1, p.s * 0.02);
      ctx.beginPath(); ctx.moveTo(p.x - p.s * 0.5, p.y + p.s * 0.10); ctx.lineTo(p.x + p.s * 0.5, p.y + p.s * 0.10); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x - p.s * 0.5, p.y + p.s * 0.5); ctx.lineTo(p.x + p.s * 0.5, p.y + p.s * 0.5); ctx.stroke();
    } else if (o.type === 'stall') {
      box3d(x, o.z, 1.28, 1.0, 0, 1.55, '#6b4a7a', '#8a63a0', '#523a60');
      // awning
      const p = proj(x, 1.55, o.z);
      const w = p.s * 1.45, h = p.s * 0.34;
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = i % 2 ? '#f3e2c6' : '#d9483f';
        ctx.fillRect(p.x - w / 2 + (w / 5) * i, p.y - h, w / 5 + 0.5, h);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(p.x - w / 2, p.y - h * 0.12, w, h * 0.12);
      // hanging goods
      ctx.fillStyle = 'rgba(255,196,110,0.9)';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(p.x - w * 0.28 + i * w * 0.28, p.y + p.s * 0.42, Math.max(1, p.s * 0.055), 0, 6.2832);
        ctx.fill();
      }
    } else if (o.type === 'banner') {
      // posts
      box3d(x - 0.62, o.z, 0.10, 0.14, 0, 2.45, '#5b4a3a', '#6d5a46', null);
      box3d(x + 0.62, o.z, 0.10, 0.14, 0, 2.45, '#5b4a3a', '#6d5a46', null);
      // cloth
      const zn = o.z - 0.06;
      const a = proj(x - 0.58, 2.35, zn), b = proj(x + 0.58, 2.35, zn);
      const c = proj(x + 0.58, 1.10, zn), d = proj(x - 0.58, 1.10, zn);
      poly([a, b, c, d], '#c8443f');
      const rows = 3;
      for (let i = 1; i < rows; i++) {
        const y = 2.35 - (1.25 / rows) * i;
        const p1 = proj(x - 0.58, y, zn), p2 = proj(x + 0.58, y, zn);
        ctx.strokeStyle = 'rgba(255,235,205,0.55)';
        ctx.lineWidth = Math.max(1, p1.s * 0.012);
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      }
      const mid = proj(x, 1.72, zn);
      ctx.fillStyle = '#ffeccd';
      ctx.font = '700 ' + Math.max(7, mid.s * 0.20) + 'px Cairo, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('سوق الليل', mid.x, mid.y);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }
  }

  function drawPickup(p) {
    if (p.z < 1.1) return;
    const q = proj(p.laneX, p.y, p.z);
    const r = Math.max(2, q.s * 0.17);
    if (p.type === 'coin') {
      const gl = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r * 3.4);
      gl.addColorStop(0, 'rgba(255,190,90,0.55)');
      gl.addColorStop(1, 'rgba(255,150,60,0)');
      ctx.fillStyle = gl;
      ctx.beginPath(); ctx.arc(q.x, q.y, r * 3.4, 0, 6.2832); ctx.fill();
      ctx.fillStyle = '#ffcf7d';
      ctx.beginPath(); ctx.ellipse(q.x, q.y, r * 0.78, r, 0, 0, 6.2832); ctx.fill();
      ctx.fillStyle = 'rgba(150,60,20,0.8)';
      ctx.fillRect(q.x - r * 0.8, q.y - r * 1.2, r * 1.6, r * 0.3);
      ctx.fillRect(q.x - r * 0.8, q.y + r * 0.95, r * 1.6, r * 0.25);
    } else {
      const gl = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r * 3.2);
      gl.addColorStop(0, 'rgba(120,220,255,0.6)');
      gl.addColorStop(1, 'rgba(80,180,255,0)');
      ctx.fillStyle = gl;
      ctx.beginPath(); ctx.arc(q.x, q.y, r * 3.2, 0, 6.2832); ctx.fill();
      ctx.fillStyle = '#8fe6ff';
      ctx.beginPath();
      ctx.moveTo(q.x, q.y - r * 1.2);
      ctx.lineTo(q.x + r, q.y - r * 0.2);
      ctx.lineTo(q.x, q.y + r * 1.2);
      ctx.lineTo(q.x - r, q.y - r * 0.2);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.beginPath();
      ctx.moveTo(q.x, q.y - r * 1.2); ctx.lineTo(q.x + r, q.y - r * 0.2); ctx.lineTo(q.x, q.y + r * 0.1);
      ctx.closePath(); ctx.fill();
    }
  }

  function drawParticles() {
    for (const p of S.parts) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.col;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function burst(x, y, col, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.2832, sp = 40 + Math.random() * 150;
      S.parts.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
        r: 1.5 + Math.random() * 2.5, life: 0.55, max: 0.55, col: col
      });
    }
  }

  /* ---------------- game logic ---------------- */
  const laneX = (l) => (l - 1) * LANE_W;

  function reset() {
    S.dist = 0; S.speed = SPEED0; S.camZ = 0;
    S.lane = 1; S.laneX = 0; S.y = 0; S.vy = 0; S.air = false; S.slide = 0;
    S.shield = false; S.inv = 0; S.coins = 0; S.score = 0;
    S.obs = []; S.pick = []; S.parts = []; S.nextSpawn = 20;
    S.shake = 0; S.flash = 0; S.phase = 0;
    camX = 0;
  }

  function startGame() {
    reset();
    S.mode = 'playing';
    showScreen(null);
    $('hud').classList.remove('hidden');
    updateHud();
    actx();
  }

  function gameOver() {
    S.mode = 'over';
    S.shake = 1;
    sfxHit();
    if (S.score > S.best) {
      S.best = S.score;
      try { localStorage.setItem('mr.best', String(S.best)); } catch (e) {}
      $('record').classList.remove('hidden');
    } else {
      $('record').classList.add('hidden');
    }
    $('finalScore').textContent = S.score;
    $('finalCoins').textContent = S.coins;
    $('bestOver').textContent = S.best;
    $('hud').classList.add('hidden');
    showScreen('over');
  }

  function showScreen(name) {
    for (const id of ['start', 'pause', 'over', 'rotate']) {
      $(id).classList.toggle('hidden', id !== name);
    }
  }

  function updateHud() {
    $('score').textContent = S.score;
    $('coins').textContent = S.coins;
    $('shieldBadge').classList.toggle('hidden', !S.shield);
  }

  function moveLane(dir) {
    if (S.mode !== 'playing') return;
    const n = Math.max(0, Math.min(2, S.lane + dir));
    if (n !== S.lane) { S.lane = n; }
  }
  function jump() {
    if (S.mode !== 'playing') return;
    if (!S.air) { S.vy = JUMPV; S.air = true; S.slide = 0; sfxJump(); }
  }
  function slide() {
    if (S.mode !== 'playing') return;
    if (S.air) { S.vy = -Math.max(8, Math.abs(S.vy)); }
    S.slide = SLIDE_T;
    sfxSlide();
  }

  function spawnRow() {
    const z = 52;
    const r = Math.random();
    const pick = () => (Math.random() < 0.62 ? 'crate' : 'banner');
    if (r < 0.26) {
      const l = Math.floor(Math.random() * 3);
      S.obs.push({ type: pick(), lane: l, laneX: laneX(l), z: z });
      const other = (l + 1 + Math.floor(Math.random() * 2)) % 3;
      coinLine(other, z, 4);
    } else if (r < 0.52) {
      const free = Math.floor(Math.random() * 3);
      for (let l = 0; l < 3; l++) {
        if (l === free) continue;
        S.obs.push({ type: l === free ? 'crate' : 'stall', lane: l, laneX: laneX(l), z: z });
      }
      coinLine(free, z, 3);
    } else if (r < 0.70) {
      // banner across two lanes: must slide
      const free = Math.floor(Math.random() * 3);
      for (let l = 0; l < 3; l++) {
        if (l === free) continue;
        S.obs.push({ type: 'banner', lane: l, laneX: laneX(l), z: z });
      }
      coinLine(free, z, 3);
    } else if (r < 0.86) {
      const l = Math.floor(Math.random() * 3);
      coinLine(l, z, 6);
    } else {
      const l = Math.floor(Math.random() * 3);
      S.pick.push({ type: 'shield', lane: l, laneX: laneX(l), y: 0.85, z: z });
      S.obs.push({ type: 'crate', lane: (l + 2) % 3, laneX: laneX((l + 2) % 3), z: z });
    }
  }

  function coinLine(l, z, n) {
    for (let i = 0; i < n; i++) {
      S.pick.push({ type: 'coin', lane: l, laneX: laneX(l), y: 0.78, z: z + i * 1.6 });
    }
  }

  function update(dt) {
    S.t += dt;
    const playing = S.mode === 'playing';

    if (playing) {
      S.speed = Math.min(SPEEDMAX, SPEED0 + S.dist * 0.0075);
      S.dist += S.speed * dt;
      S.score = Math.floor(S.dist) + S.coins * 10;
      S.phase += dt * (6 + S.speed * 0.32);
    } else {
      S.phase += dt * 5;
    }
    S.camZ += (playing ? S.speed : 7) * dt;

    // lane smoothing
    const tx = laneX(S.lane);
    S.laneX += (tx - S.laneX) * Math.min(1, dt * 16);
    camX += (S.laneX * 0.55 - camX) * Math.min(1, dt * 9);

    // jump physics
    if (S.air) {
      S.vy -= GRAV * dt;
      S.y += S.vy * dt;
      if (S.y <= 0) { S.y = 0; S.vy = 0; S.air = false; }
    }
    if (S.slide > 0) S.slide = Math.max(0, S.slide - dt);
    if (S.inv > 0) S.inv = Math.max(0, S.inv - dt);

    // move objects
    const dz = (playing ? S.speed : 7) * dt;
    for (const o of S.obs) o.z -= dz;
    for (const p of S.pick) p.z -= dz;
    S.obs = S.obs.filter((o) => o.z > 0.9);
    S.pick = S.pick.filter((p) => p.z > 0.9);

    for (const p of S.parts) {
      p.life -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt;
    }
    S.parts = S.parts.filter((p) => p.life > 0);

    if (!playing) { if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 2); return; }

    // spawn
    S.nextSpawn -= S.speed * dt;
    if (S.nextSpawn <= 0) {
      spawnRow();
      const base = Math.max(11.5, 21 - S.speed * 0.26);
      S.nextSpawn = base + Math.random() * 7;
    }

    // collisions
    const py0 = S.y, py1 = S.y + (S.slide > 0 ? 0.60 : 1.58);
    const px = S.laneX;
    for (let i = S.obs.length - 1; i >= 0; i--) {
      const o = S.obs[i];
      const dims = o.type === 'crate' ? { w: 1.05, d: 0.95, y0: 0, y1: 0.88 }
        : o.type === 'banner' ? { w: 1.30, d: 0.45, y0: 1.05, y1: 2.45 }
          : { w: 1.28, d: 1.0, y0: 0, y1: 1.55 };
      const nearZ = PZ + 0.55, farZ = PZ - 0.55;
      const oz0 = o.z - dims.d / 2, oz1 = o.z + dims.d / 2;
      if (oz1 < farZ || oz0 > nearZ) continue;
      if (Math.abs(px - o.laneX) > (dims.w / 2 + 0.30)) continue;
      if (py1 < dims.y0 || py0 > dims.y1) continue;
      // hit
      if (S.inv > 0) continue;
      if (S.shield) {
        S.shield = false;
        S.inv = 1.2;
        sfxShield();
        burst(W * 0.5, H * 0.72, '#8fe6ff', 22);
        S.obs.splice(i, 1);
        updateHud();
        continue;
      }
      gameOver();
      return;
    }

    // pickups
    for (let i = S.pick.length - 1; i >= 0; i--) {
      const p = S.pick[i];
      if (Math.abs(p.z - PZ) > 0.85) continue;
      if (Math.abs(px - p.laneX) > 0.62) continue;
      if (p.type === 'coin') {
        if (S.y > 1.35) continue;
        S.coins++; sfxCoin();
        const q = proj(p.laneX, p.y, p.z);
        burst(q.x, q.y, '#ffcf7d', 6);
      } else {
        S.shield = true; sfxShield();
        const q = proj(p.laneX, p.y, p.z);
        burst(q.x, q.y, '#8fe6ff', 16);
      }
      S.pick.splice(i, 1);
      updateHud();
    }
    if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 2);
    updateHud();
  }

  /* ---------------- render ---------------- */
  function render() {
    ctx.save();
    if (S.shake > 0) {
      const m = S.shake * 7;
      ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
    }
    drawSky();
    drawRoad();
    drawBuildings();
    drawLamps();

    const items = [];
    for (const o of S.obs) items.push({ z: o.z, kind: 'obs', ref: o });
    for (const p of S.pick) items.push({ z: p.z, kind: 'pick', ref: p });
    items.sort((a, b) => b.z - a.z);
    for (const it of items) {
      if (it.kind === 'obs') drawObstacle(it.ref);
      else drawPickup(it.ref);
    }

    drawRunner();
    drawParticles();

    // speed vignette
    const v = ctx.createRadialGradient(W / 2, H * 0.55, H * 0.25, W / 2, H * 0.55, H * 0.85);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  /* ---------------- loop ---------------- */
  let last = 0;
  function frame(ts) {
    if (!last) last = ts;
    let dt = (ts - last) / 1000;
    last = ts;
    if (dt > 0.05) dt = 0.05;
    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  /* ---------------- input ---------------- */
  let sx = 0, sy = 0, st = 0, tracking = false;
  function down(x, y) { sx = x; sy = y; st = performance.now(); tracking = true; }
  function up(x, y) {
    if (!tracking) return;
    tracking = false;
    const dx = x - sx, dy = y - sy;
    const adx = Math.abs(dx), ady = Math.abs(dy);
    if (Math.max(adx, ady) < 22) return;
    if (adx > ady) moveLane(dx > 0 ? 1 : -1);
    else if (dy < 0) jump();
    else slide();
  }
  cv.addEventListener('touchstart', (e) => {
    const t = e.changedTouches[0];
    down(t.clientX, t.clientY);
    e.preventDefault();
  }, { passive: false });
  cv.addEventListener('touchend', (e) => {
    const t = e.changedTouches[0];
    up(t.clientX, t.clientY);
    e.preventDefault();
  }, { passive: false });
  cv.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

  cv.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') down(e.clientX, e.clientY); });
  cv.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch') up(e.clientX, e.clientY); });

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'arrowright' || k === 'd') { moveLane(1); e.preventDefault(); }
    else if (k === 'arrowleft' || k === 'a') { moveLane(-1); e.preventDefault(); }
    else if (k === 'arrowup' || k === 'w' || k === ' ') { jump(); e.preventDefault(); }
    else if (k === 'arrowdown' || k === 's') { slide(); e.preventDefault(); }
    else if (k === 'escape' || k === 'p') { togglePause(); }
  });

  function togglePause() {
    if (S.mode === 'playing') {
      S.mode = 'paused';
      showScreen('pause');
    } else if (S.mode === 'paused') {
      S.mode = 'playing';
      showScreen(null);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && S.mode === 'playing') togglePause();
  });

  /* ---------------- UI wiring ---------------- */
  $('btnPlay').addEventListener('click', startGame);
  $('btnAgain').addEventListener('click', startGame);
  $('btnResume').addEventListener('click', togglePause);
  $('btnPause').addEventListener('click', togglePause);
  $('btnQuit').addEventListener('click', () => { S.mode = 'menu'; reset(); showScreen('start'); $('hud').classList.add('hidden'); });
  $('btnHome').addEventListener('click', () => { S.mode = 'menu'; reset(); showScreen('start'); });
  $('btnHow').addEventListener('click', () => $('how').classList.toggle('hidden'));
  $('btnSound').addEventListener('click', () => {
    S.muted = !S.muted;
    try { localStorage.setItem('mr.muted', S.muted ? '1' : '0'); } catch (e) {}
    $('btnSound').textContent = S.muted ? '🔇 الصوت' : '🔊 الصوت';
  });
  $('btnSound').textContent = S.muted ? '🔇 الصوت' : '🔊 الصوت';
  $('bestStart').textContent = S.best;

  // APK download link only makes sense on the web version
  if (location.hostname !== 'app.local') {
    $('btnApk').classList.remove('hidden');
  }

  // install prompt
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    $('btnInstall').classList.remove('hidden');
  });
  $('btnInstall').addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    $('btnInstall').classList.add('hidden');
  });

  // service worker
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  /* ---------------- boot ---------------- */
  resize();
  showScreen('start');
  requestAnimationFrame(frame);

  // tiny dev hook for automated checks: ?demo=1 starts and plays itself
  const params = new URLSearchParams(location.search);
  if (params.has('demo')) {
    setTimeout(() => {
      startGame();
      setInterval(() => {
        const a = Math.random();
        if (a < 0.5) moveLane(Math.random() < 0.5 ? 1 : -1);
        else if (a < 0.8) jump();
        else slide();
      }, 650);
    }, 300);
  }
  window.__game = S;
})();
