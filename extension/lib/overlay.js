// Overlay "A decolando", portado de scripts/changelog-video/scene.html do app.
// As duas funções rodam DENTRO da página: precisam ser autocontidas.
//
// Não pode contaminar a leitura: o host fica fora do <body> (extract_design só
// percorre o body) e é aria-hidden (fica fora da árvore de acessibilidade).
export function showOverlay(label) {
  const running = globalThis.__acOverlay;
  if (running?.host.isConnected) {
    clearTimeout(running.removal);
    running.since = Date.now();
    running.text.textContent = label;
    return;
  }

  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText =
    "all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;opacity:0;transition:opacity .25s";
  const shadow = host.attachShadow({ mode: "closed" });
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
  const text = document.createElement("div");
  text.textContent = label;
  text.style.cssText =
    "position:absolute;left:50%;top:calc(50% + 130px);transform:translateX(-50%);white-space:nowrap;" +
    "font:500 15px Geist,system-ui,sans-serif;color:#ededed;background:#0a0a0a;padding:8px 14px;border-radius:999px";
  shadow.append(canvas, text);
  document.documentElement.append(host);

  const W = innerWidth, H = innerHeight, ratio = devicePixelRatio || 1;
  canvas.width = W * ratio;
  canvas.height = H * ratio;
  const x = canvas.getContext("2d");
  x.scale(ratio, ratio);

  const U = 24;
  const BODY = [[2, 0], [1, 1], [3, 1], [1, 2], [2, 2], [3, 2], [0, 3], [4, 3], [0, 4], [4, 4]];
  const dot = (cx, cy, r, a, rgb = "237,237,237") => {
    if (r <= 0 || a <= 0) return;
    x.beginPath();
    x.arc(cx, cy, r, 0, 7);
    x.fillStyle = `rgba(${rgb},${a})`;
    x.fill();
  };
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const puffs = [];
  let frame = 0, last = 0, scroll = 0;

  function draw(now) {
    if (!host.isConnected) return;
    const dt = Math.min(48, last ? now - last : 16);
    last = now;
    const speed = still ? 0 : 0.5;
    scroll += speed * dt;
    x.clearRect(0, 0, W, H);
    x.fillStyle = "rgba(10,10,10,.86)";
    x.fillRect(0, 0, W, H);

    // Grade que vira campo de estrelas, esticada em rastros.
    for (let gx = (W / 2) % U; gx <= W; gx += U) {
      for (let gy = -U; gy <= H + U; gy += U) {
        const y = gy + (scroll % U);
        const alpha = 0.22 * Math.max(0, 1.15 - Math.hypot((gx - W / 2) / (W / 2), (y - H / 2) / (H / 2)));
        if (alpha <= 0) continue;
        if (still) { dot(gx, y, 2, alpha); continue; }
        x.strokeStyle = `rgba(237,237,237,${alpha})`;
        x.lineWidth = 3;
        x.lineCap = "round";
        x.beginPath();
        x.moveTo(gx, y);
        x.lineTo(gx, y - 17);
        x.stroke();
      }
    }

    const cx = W / 2, cy = H / 2 - 20 + (still ? 0 : Math.sin(now / 260) * 3);
    if (!still) {
      puffs.push({ x: cx + (Math.random() - 0.5) * 10, y: cy + 70, r: 5 + Math.random() * 2, a: 0.9 });
      for (const q of puffs) {
        q.y += (speed + 0.07) * dt;
        q.r += 0.004 * dt;
        q.a -= 0.0018 * dt;
        dot(q.x, q.y, q.r, q.a * 0.8, "255,138,0");
      }
      while (puffs.length && puffs[0].a <= 0.02) puffs.shift();
      const f = 0.7 + 0.3 * Math.abs(Math.sin(now / 60));
      dot(cx, cy + 66, 5 + 3 * f, 1, "255,214,10");
      dot(cx, cy + 82, 3.5 + 2 * f, 0.85, "255,138,0");
    }
    for (const [j, k] of BODY) dot(cx - 48 + U * j, cy - 48 + U * k, 8, 1);
    if (!still) frame = requestAnimationFrame(draw);
  }

  frame = requestAnimationFrame(draw);
  requestAnimationFrame(() => (host.style.opacity = "1"));
  const state = { host, text, since: Date.now(), removal: 0 };
  state.remove = () => {
    host.style.opacity = "0";
    state.removal = setTimeout(() => {
      cancelAnimationFrame(frame);
      host.remove();
    }, 250);
  };
  // Rede de segurança: se a extensão cair, o overlay não fica preso na página.
  setTimeout(() => host.isConnected && state.remove(), 20000);
  globalThis.__acOverlay = state;
}

// Mantém o overlay por um tempo mínimo, para não virar um clarão.
export function hideOverlay(minimumMs) {
  const state = globalThis.__acOverlay;
  if (!state?.host.isConnected) return;
  clearTimeout(state.removal);
  state.removal = setTimeout(state.remove, Math.max(0, minimumMs - (Date.now() - state.since)));
}
