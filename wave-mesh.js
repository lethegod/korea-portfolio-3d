/* 웨이브 메시 — 수평선까지 깔린 점들의 바다.
   포인터가 땅을 짚으면 그 자리가 부풀고, 클릭하면 파문이 퍼진다.
   React 컴포넌트(WaveMesh)를 이 프로젝트의 정적 구조에 맞게 옮긴 바닐라 버전.
   사용: mountWaveMesh(el, { colors: ["#fffaf0", "#0b0a08", "#ff4d8b"] }) */
window.mountWaveMesh = function mountWaveMesh(host, opts = {}) {
  if (!host) return () => {};
  const colors = opts.colors ?? ["#fffaf0", "#0b0a08", "#ff4d8b"];
  const crests = opts.crests ?? false;
  const alpha = opts.alpha ?? 1;

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
  host.prepend(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => canvas.remove();

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = !matchMedia("(hover: hover) and (pointer: fine)").matches;
  const dpr = Math.min(devicePixelRatio, opts.maxDpr || 2);  // 저사양은 1배로 그려 부담을 줄임
  const hex = h => {
    const n = parseInt(h.slice(1), 16);
    return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
  };
  const dot = hex(colors[1]), accent = hex(colors[2]);

  const CAM = 0.62, NEAR = 0.35, FAR = 3.4;
  let W = 0, H = 0, cols = 0, rows = 0, f = 0, hz = 0;
  let raf = 0, visible = true, last = 0;
  const t0 = performance.now();
  const ptr = { x: 0, z: 1.4, s: 0, tx: 0, tz: 1.4, ts: 0 };
  const rings = [];

  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (w === W && h === H) return;
    W = w; H = h;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    f = Math.max(W, H * 1.2) * 0.55;      // 초점 거리
    hz = H * 0.3;                          // 수평선
    cols = Math.round(Math.min(150, Math.max(56, W / 9)));
    rows = Math.round(Math.min(90, Math.max(48, H / 9.5)));
  };
  const half = () => (W / 2 / f) * FAR * 1.05;

  const height = (x, z, t) => {
    let y = 0.085 * Math.sin(x * 2.2 + t * 0.7) +
            0.07 * Math.sin(z * 2.9 - t * 0.9 + x * 0.8) +
            0.03 * Math.sin((x + z) * 6.1 + t * 1.6);
    if (ptr.s > 0.01) {
      const d2 = (x - ptr.x) ** 2 + (z - ptr.z) ** 2;
      y += 0.24 * ptr.s * Math.exp(-d2 / 0.07);
    }
    for (const r of rings) {
      const age = t - r.t, d = Math.hypot(x - r.x, z - r.z), front = age * 1.15;
      y += 0.2 * Math.exp(-((d - front) ** 2) / 0.014) * Math.exp(-age * 0.75);
    }
    return y;
  };

  const frame = t => {
    ctx.clearRect(0, 0, W, H);
    ptr.x += (ptr.tx - ptr.x) * 0.1;
    ptr.z += (ptr.tz - ptr.z) * 0.1;
    ptr.s += (ptr.ts - ptr.s) * 0.06;
    while (rings.length && t - rings[0].t > 5) rings.shift();
    const hw = half();
    const hot = [];
    for (let j = 0; j < rows; j++) {
      // 깊이 방향으로 기하급수 간격 → 화면에서는 고르게 앉는다
      const z = FAR * Math.pow(NEAR / FAR, j / (rows - 1));
      const fog = Math.pow(1 - (z - NEAR) / (FAR - NEAR), 1.25);
      const size = Math.max(0.8, Math.min(3.2, 2.3 / z));
      ctx.fillStyle = `rgba(${dot},${((0.12 + fog * 0.85) * alpha).toFixed(3)})`;
      for (let i = 0; i < cols; i++) {
        const x = -hw + (i / (cols - 1)) * hw * 2;
        const y = height(x, z, t);
        const sx = W / 2 + (x / z) * f;
        if (sx < -4 || sx > W + 4) continue;
        const sy = hz + ((CAM - y) / z) * f;
        if (crests && y > 0.12) { hot.push(sx, sy, size, fog); continue; }
        ctx.fillRect(sx - size / 2, sy - size / 2, size, size);
      }
    }
    for (let k = 0; k < hot.length; k += 4) {
      ctx.fillStyle = `rgba(${accent},${((0.2 + hot[k + 3] * 0.8) * alpha).toFixed(3)})`;
      const s = hot[k + 2] * 1.15;
      ctx.fillRect(hot[k] - s / 2, hot[k + 1] - s / 2, s, s);
    }
  };

  const now = () => (performance.now() - t0) / 1000;
  const loop = ms => {
    if (!visible || document.hidden) { raf = 0; return; }
    raf = requestAnimationFrame(loop);
    if (coarse && ms - last < 30) return;
    last = ms;
    resize();
    frame(now());
  };
  const wake = () => {
    if (!reduced && !raf && visible && !document.hidden) raf = requestAnimationFrame(loop);
  };

  // 화면 좌표 → 지면 좌표 (파도는 무시)
  const ground = e => {
    const r = host.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    if (sx < 0 || sy < 0 || sx > r.width || sy > r.height || sy <= hz + 4) return null;
    const z = Math.min(FAR, Math.max(NEAR, (CAM * f) / (sy - hz)));
    return { x: ((sx - W / 2) * z) / f, z };
  };
  const onMove = e => {
    const g = ground(e);
    if (g) {
      ptr.tx = g.x; ptr.tz = g.z;
      if (ptr.s < 0.05) { ptr.x = g.x; ptr.z = g.z; }
    }
    ptr.ts = g ? 1 : 0;
  };
  const onDown = e => {
    const g = ground(e);
    if (g) rings.push({ x: g.x, z: g.z, t: now() });
  };

  resize();
  frame(reduced ? 3 : 0);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); });
  io.observe(host);
  const ro = new ResizeObserver(() => { if (reduced) { resize(); frame(3); } });
  ro.observe(host);
  document.addEventListener("visibilitychange", wake);
  if (!reduced) {
    wake();
    if (!coarse) window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
  }
  return () => {
    cancelAnimationFrame(raf); raf = 0;
    io.disconnect(); ro.disconnect();
    document.removeEventListener("visibilitychange", wake);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerdown", onDown);
    canvas.remove();
  };
}

