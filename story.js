// The scroll story: one dot per day spells the name, then the dots split and rearrange into one picture per chapter.
{
// The page is plain, readable text until the last lines here switch the story on. If the story then fails, it goes back to that.
const root = document.documentElement;
let failed = false;
const giveUp = (error) => { failed = true; root.classList.remove('js'); steps.forEach((el) => el.removeAttribute('style')); stage.removeAttribute('style'); console.error(error); };
const N = 14095;
const NAMES = ['Start', 'Virginia Tech', 'Internships', 'Old and new', 'Findings', 'New API', 'Judgment', 'AI tools'];
const story = document.getElementById('top'), stage = document.getElementById('stage');
const canvas = document.getElementById('dots');
const steps = [...document.querySelectorAll('.step')], rail = document.getElementById('rail'), bar = document.getElementById('bar');
const night = document.getElementById('ai');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const LAST = steps.length - 1, TICKETS = 3; // the ticket chapter has the longest text, so its picture is sized on its own
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (t) => t < 0.5 ? 4 * t ** 3 : 1 - ((-2 * t + 2) ** 3) / 2;

// repeatable random numbers, so the picture is the same on every visit
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const delay = Float32Array.from({ length: N }, rnd), spin = Float32Array.from({ length: N }, () => rnd() * 6.283);

let W = 0, H = 0, dpr = 1, shapes = [], size = 2, first = 2, shown = 0, target = 0, frame = 0, drawn = '';
const pointer = { x: -999, y: -999, power: 0, on: false };
const finger = { x: 0, y: 0, scroll: 0, down: false, gliding: false, timer: 0 };

// Days since the first day of classes, August 26, 2019, counting that day, by the date in US Eastern time
const today = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date()).map((p) => [p.type, +p.value]));
const DAYS = clamp(Math.round((Date.UTC(today.year, today.month - 1, today.day) - Date.UTC(2019, 7, 26)) / 864e5) + 1, 1, N);
document.getElementById('days').textContent = `${DAYS.toLocaleString('en-US')} `;

// A shape is x and y for every dot, plus a tint: 0 main, 1 coral, 2 faint
const blank = () => ({ x: new Float32Array(N), y: new Float32Array(N), c: new Uint8Array(N) });

function painted(draw) { // every pixel that draw() paints
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }); draw(g);
  const data = g.getImageData(0, 0, W, H).data, on = [];
  for (let i = 0; i < W * H; i++) if (data[i * 4 + 3] > 128) on.push(i);
  return [on, data];
}
function fromDrawing(draw) { // spread the dots evenly over whatever draw() paints
  const [on, data] = painted(draw), s = blank();
  if (!on.length) return s;
  for (let i = 0; i < N; i++) {
    const k = on[Math.min(on.length - 1, Math.floor((i + rnd()) / N * on.length))];
    s.x[i] = k % W + rnd(); s.y[i] = Math.floor(k / W) + rnd(); s.c[i] = data[k * 4] > 128 ? 1 : 0;
  }
  return s;
}

// Exactly DAYS separate dots over whatever draw() paints. The remaining dots hide exactly behind them until the first scroll.
function oneEach(draw) {
  const [on] = painted(draw), s = blank();
  if (on.length < DAYS) return s;
  for (let i = on.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), k = on[i]; on[i] = on[j]; on[j] = k; }
  let n = 0, gap = Math.sqrt(on.length / DAYS);
  for (; n < DAYS; gap *= 0.96) { // place dots at least this far apart, and tighten until they all fit
    const cols = Math.ceil(W / gap) + 1, cells = new Map(), put = (i) => { const k = Math.floor(s.y[i] / gap) * cols + Math.floor(s.x[i] / gap); cells.has(k) ? cells.get(k).push(i) : cells.set(k, [i]); };
    for (let i = 0; i < n; i++) put(i);
    for (const p of on) {
      if (n === DAYS) break;
      const x = p % W + 0.5, y = Math.floor(p / W) + 0.5, a = Math.floor(x / gap), b = Math.floor(y / gap);
      let free = true;
      for (let v = b - 1; free && v <= b + 1; v++) for (let u = a - 1; free && u <= a + 1; u++) for (const i of cells.get(v * cols + u) || []) if ((s.x[i] - x) ** 2 + (s.y[i] - y) ** 2 < gap * gap) { free = false; break; }
      if (free) { s.x[n] = x; s.y[n] = y; put(n++); }
    }
    first = gap * (W > 800 ? 0.72 : 0.85);
  }
  for (let i = DAYS; i < N; i++) { s.x[i] = s.x[i % DAYS]; s.y[i] = s.y[i % DAYS]; }
  return s;
}

// The graphics chip draws every dot in one go, as round points, so scrolling stays smooth.
function chipPen() {
  const gl = canvas.getContext('webgl', { antialias: false, failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  const data = new Float32Array(N * 3), ends = [], colors = [];
  let view, scale, color, n = 0;
  const setup = () => {
    const program = gl.createProgram();
    for (const [type, code] of [
      [gl.VERTEX_SHADER, 'attribute vec3 p;uniform vec2 view;uniform float scale;varying float r,s;void main(){r=p.z*scale*.5;s=ceil(r*2.+2.);gl_PointSize=s;gl_Position=vec4(p.x/view.x*2.-1.,1.-p.y/view.y*2.,0,1);}'],
      [gl.FRAGMENT_SHADER, 'precision mediump float;uniform vec3 color;varying float r,s;void main(){float a=clamp(r+.5-length(gl_PointCoord-.5)*s,0.,1.);gl_FragColor=vec4(color*a,a);}'],
    ]) { const shader = gl.createShader(type); gl.shaderSource(shader, code); gl.compileShader(shader); gl.attachShader(program, shader); }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    view = gl.getUniformLocation(program, 'view'); scale = gl.getUniformLocation(program, 'scale'); color = gl.getUniformLocation(program, 'color');
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    const p = gl.getAttribLocation(program, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 3, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  };
  setup();
  // the browser can take the chip away for a moment, after a sleep for instance
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { setup(); drawn = ''; wake(); });
  return {
    slow: false,
    begin() { n = 0; ends.length = 0; colors.length = 0; },
    tint(c) { if (colors.length) ends.push(n); colors.push(c); },
    dot(x, y, e) { data[n * 3] = x; data[n * 3 + 1] = y; data[n * 3 + 2] = e * 1.128; n++; }, // a circle with the same amount of ink as a square e wide
    end() {
      ends.push(n);
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(view, W, H); gl.uniform1f(scale, dpr);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, n * 3));
      colors.forEach((c, i) => { const from = i ? ends[i - 1] : 0; gl.uniform3f(color, c[0] / 255, c[1] / 255, c[2] / 255); gl.drawArrays(gl.POINTS, from, ends[i] - from); });
    },
  };
}
// Without it, the plain canvas draws them one by one, too slowly to round them on every frame.
function plainPen() {
  const ctx = canvas.getContext('2d');
  let batch = 0;
  const flush = () => { if (batch) ctx.fill(); ctx.beginPath(); batch = 0; };
  return {
    slow: true,
    begin() { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); ctx.beginPath(); batch = 0; },
    tint(c) { flush(); ctx.fillStyle = rgb(c); },
    dot(x, y, e, square) {
      if (square) { ctx.fillRect(x - e / 2, y - e / 2, e, e); return; }
      const radius = e * 0.564;
      ctx.moveTo(x + radius, y); ctx.arc(x, y, radius, 0, 2 * Math.PI);
      if (++batch === 50) flush(); // one huge path is slow
    },
    end: flush,
  };
}
const pen = chipPen() || plainPen();

function build() {
  const box = stage.getBoundingClientRect();
  W = Math.round(box.width); H = Math.round(box.height); dpr = Math.min(devicePixelRatio || 1, W <= 800 ? 3 : 2); // phones have sharper screens
  canvas.width = W * dpr; canvas.height = H * dpr;
  seed = 11;
  const phone = W <= 800;
  // on a phone the picture gets the space between the top bar and the tallest chapter's text
  const room = Math.min(H * 0.5, ...steps.filter((el, i) => i && i !== TICKETS).map((el) => el.firstElementChild.offsetTop - 76));
  const caps = steps.map((el) => el.querySelector('.cap')), wide = phone ? W - 24 : Math.min(W * 0.42, H * 0.70, 420);
  caps.forEach((cap) => { if (cap) cap.style.width = cap.style.maxWidth = `${wide}px`; });
  // how far each picture reaches below its centre, and how far down it may go on a phone to leave its caption clear of the text
  const low = [0, 0.51, 0.27, 0.43, 0.28, 0.42, 0.48, 0.3];
  const floor = steps.map((el, i) => caps[i] ? el.firstElementChild.offsetTop - caps[i].offsetHeight - 18 : H);
  const s = phone ? Math.max(96, Math.min(W * 0.84, room, ...floor.map((f, i) => i && i !== TICKETS ? (f - 62) / (0.5 + low[i]) : W))) : Math.min(W * 0.42, H * 0.70);
  const cx = phone ? W / 2 : W * 0.72, cy = phone ? Math.min(62 + room / 2, ...floor.map((f, i) => i === TICKETS ? H : f - low[i] * s)) : H * 0.48;
  size = clamp(s / 270, 1.25, 2.6);
  const each = (fn) => { const o = blank(); for (let i = 0; i < N; i++) fn(o, i); return o; };
  const L = cx - s / 2, T = cy - s / 2;

  const name = oneEach((g) => {
    // the name fills the space between the top bar and the text; two lines on a phone when they fit
    const words = steps[0].children[1].offsetTop - 18, space = words - 70;
    const lines = phone && space > 130 ? ['Brian', 'Bell'] : ['Brian Bell'], tall = 0.76 + (lines.length - 1) * 0.86;
    let f = 400; g.font = `800 ${f}px "Hanken Grotesk", system-ui, sans-serif`;
    const widest = Math.max(...lines.map((l) => g.measureText(l).width));
    f = Math.min(f * W * (phone ? 0.86 : 0.88) / widest, H * (phone ? 0.24 : 0.5), space / tall);
    g.font = `800 ${f}px "Hanken Grotesk", system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    const mid = Math.min(phone ? H * 0.34 : H * 0.42, words - f * tall / 2);
    lines.forEach((l, i) => g.fillText(l, W / 2, mid + f * 0.35 + (i - (lines.length - 1) / 2) * f * 0.86));
  });

  // 131 people, each one a small crowd of dots
  const spots = Array.from({ length: 131 }, (_, k) => { const r = Math.sqrt((k + 0.5) / 131) * s * 0.49, a = k * 2.39996; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
  const people = each((o, i) => { const [a, b] = spots[i % 131], r = Math.sqrt(rnd()) * s * 0.0285, t = rnd() * 6.283; o.x[i] = a + Math.cos(t) * r; o.y[i] = b + Math.sin(t) * r; o.c[i] = i % 131 === 0 ? 1 : 0; });

  const cloud = fromDrawing((g) => {
    const u = s / 100, disc = (x, y, r) => { g.beginPath(); g.arc(cx + x * u, cy + y * u, r * u, 0, 7); g.fill(); };
    disc(-27, 8, 19); disc(-6, -10, 27); disc(24, 2, 22); g.fillRect(cx - 27 * u, cy + 3 * u, 63 * u, 24 * u); disc(36, 14, 13);
  });

  // one small crowd per ticket completed through 2026: 95 for legacy applications on the left, 57 for new work on the right
  const CLASSIC = 95, FRESH = 57;
  const grid = (rows) => { // as many columns as those rows need, plus a gap one column wide
    const left = Math.ceil(CLASSIC / rows), right = Math.ceil(FRESH / rows), cols = left + right + 1;
    return { rows, left, right, cols, g: phone ? Math.min(W * 0.84 / cols, Math.max(20, floor[TICKETS] - 68) / rows) : s / 14 };
  };
  const fit = phone ? [12, 10, 8, 7, 6, 5].map(grid).reduce((a, b) => b.g > a.g * 1.02 ? b : a) : grid(12);
  const ticketY = phone ? Math.min(cy, floor[TICKETS] - fit.rows * fit.g / 2) : cy;
  const tickets = each((o, i) => {
    const k = i % (CLASSIC + FRESH), fresh = k >= CLASSIC, n = fresh ? k - CLASSIC : k, wide = fresh ? fit.right : fit.left, g = fit.g;
    const r = Math.sqrt(rnd()) * g * 0.36, a = rnd() * 6.283;
    o.x[i] = cx + (n % wide + 0.5 + (fresh ? fit.left + 1 : 0) - fit.cols / 2) * g + Math.cos(a) * r;
    o.y[i] = ticketY + (Math.floor(n / wide) + 0.5 - fit.rows / 2) * g + Math.sin(a) * r; o.c[i] = fresh ? 1 : 0;
  });

  // 298 test runs, one block each, with a scan line passing through them
  const runs = each((o, i) => {
    const k = i % 298, col = k % 23, row = Math.floor(k / 23), g = s / 23;
    if (i % 12 === 0) { o.x[i] = L + rnd() * s; o.y[i] = T + s * 0.2 + (7 + (rnd() - 0.5) * 0.34) * g; o.c[i] = 1; return; }
    o.x[i] = L + (col + 0.14 + rnd() * 0.72) * g; o.y[i] = T + s * 0.2 + (row + (row > 6 ? 0.34 : -0.34) + 0.14 + rnd() * 0.72) * g;
  });

  // five types of transactions on the left, the one API that takes them all on the right
  const parts = [0.16, 0.31, 0.11, 0.24, 0.18];
  const balance = each((o, i) => {
    const h = s * 0.84, w = s * 0.36; let u = rnd();
    if (i % 2) { o.x[i] = L + s * 0.6 + rnd() * w; o.y[i] = cy - h / 2 + u * h; o.c[i] = 1; return; }
    let top = 0, k = 0; while (u > top + parts[k] && k < 4) top += parts[k++];
    o.x[i] = L + s * 0.04 + rnd() * w; o.y[i] = cy - h / 2 + (top + 0.012 + (u - top) / parts[k] * (parts[k] - 0.024)) * h;
  });

  // a tick inside a ring. Both strokes of the tick end in the same slanted cut, so its bottom corner comes to a clean point
  const [start, foot, end] = [[-0.2, 0], [-0.06, 0.15], [0.22, -0.16]];
  const across = ([x1, y1], [x2, y2]) => { const len = Math.hypot(x2 - x1, y2 - y1); return [-(y2 - y1) / len, (x2 - x1) / len]; };
  const left = across(start, foot), right = across(foot, end), lean = 1 + left[0] * right[0] + left[1] * right[1];
  const cut = [(left[0] + right[0]) / lean, (left[1] + right[1]) / lean];
  const tick = each((o, i) => {
    if (i % 5 < 3) { const a = rnd() * 6.283, r = s * (0.42 + rnd() * 0.055); o.x[i] = cx + Math.cos(a) * r; o.y[i] = cy + Math.sin(a) * r; return; }
    const u = rnd(), v = (rnd() - 0.5) * 0.085, short = u < 0.33, t = short ? u / 0.33 : (u - 0.33) / 0.67;
    const [p, n, q, m] = short ? [start, left, foot, cut] : [foot, cut, end, right];
    o.x[i] = cx + ((p[0] + n[0] * v) * (1 - t) + (q[0] + m[0] * v) * t) * s;
    o.y[i] = cy + ((p[1] + n[1] * v) * (1 - t) + (q[1] + m[1] * v) * t) * s; o.c[i] = 1;
  });

  // three guides, for the three teams
  const guides = each((o, i) => {
    const k = i % 3, w = s * 0.29, h = s * 0.42, x0 = L + k * s * 0.355, y0 = cy - h / 2 + (k - 1) * s * 0.09, part = rnd();
    if (part < 0.3) { const e = rnd() * 2 * (w + h), j = rnd() * s * 0.006;
      if (e < w) { o.x[i] = x0 + e; o.y[i] = y0 + j; } else if (e < 2 * w) { o.x[i] = x0 + e - w; o.y[i] = y0 + h - j; }
      else if (e < 2 * w + h) { o.x[i] = x0 + j; o.y[i] = y0 + e - 2 * w; } else { o.x[i] = x0 + w - j; o.y[i] = y0 + e - 2 * w - h; }
    } else { const line = Math.floor(rnd() * 8), head = line === 0, long = head ? 0.5 : 0.5 + 0.28 * Math.abs(Math.sin(line * 1.9 + k));
      o.x[i] = x0 + w * (0.11 + rnd() * long); o.y[i] = y0 + h * (0.1 + line * 0.105 + rnd() * (head ? 0.055 : 0.03)); o.c[i] = head ? 1 : 0; }
  });
  shapes = [name, people, cloud, tickets, runs, balance, tick, guides];
  drawn = '';
  // each caption sits just under its picture
  caps.forEach((cap, i) => { // on wide screens the text column is centred, so measure from its left edge
    if (!cap) return;
    cap.style.left = `${cx - wide / 2 - steps[i].offsetLeft}px`; cap.style.top = `${Math.max(...shapes[i].y) + (phone ? 10 : 14)}px`;
  });
}

const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgb = (c) => `rgb(${c.join(' ')})`;
const PAPER = [255, 255, 255], INK = [17, 18, 22];

function draw() {
  const from = Math.min(LAST, Math.floor(shown)), to = Math.min(LAST, from + 1);
  const raw = clamp((shown - from - 0.22) / 0.56), dark = clamp((shown - LAST + 0.62) / 0.3);
  const ground = mix(PAPER, INK, dark), main = mix(INK, PAPER, dark);
  stage.style.background = rgb(ground); stage.style.color = dark > 0.5 ? '#fff' : '';
  stage.style.setProperty('--soft', dark > 0.5 ? '#b4b7c0' : '#5a5d66');
  const A = shapes[from], B = shapes[to], tints = [main, [255, 79, 56], mix(ground, main, 0.24)];
  const d = size, swirl = Math.min(W, H) * 0.12, reach = 95, push = pointer.power * 34;
  // while a picture is holding still, leave the canvas as it is rather than redraw it on every scroll
  const rough = pen.slow && !(shown === target && !finger.gliding && pointer.power === (pointer.on && !calm.matches ? 1 : 0)); // still on the move
  const still = push > 0.2 || (raw > 0 && raw < 1) ? '' : `${raw <= 0 ? from : to} ${dark}`;
  if (!still || (drawn !== still && !(rough && drawn === `${still} rough`))) {
  drawn = still && (rough ? `${still} rough` : still);
  pen.begin();
  for (let tint = 0; tint < 3; tint++) {
    pen.tint(tints[tint]);
    for (let i = 0; i < N; i++) {
      const u = raw * 1.45 - delay[i] * 0.45, t = u <= 0 ? 0 : u >= 1 ? 1 : ease(u);
      if ((t < 0.5 ? A.c[i] : B.c[i]) !== tint) continue;
      // the name has more particles than days; the spares sit exactly under a dot, and drawing them again squares off its edge
      if (!from && i >= DAYS && t < 0.02) continue;
      let x = A.x[i] + (B.x[i] - A.x[i]) * t, y = A.y[i] + (B.y[i] - A.y[i]) * t;
      if (t > 0 && t < 1) { const arc = Math.sin(t * Math.PI) * swirl; x += Math.cos(spin[i]) * arc; y += Math.sin(spin[i]) * arc; }
      if (push > 0.2) { const dx = x - pointer.x, dy = y - pointer.y, q = dx * dx + dy * dy;
        if (q < reach * reach) { const r = Math.sqrt(q) || 1, f = (1 - r / reach) ** 2 * push * 2; x += dx / r * f; y += dy / r * f; } }
      pen.dot(x, y, from ? d : first + (d - first) * t, rough); // the name's dots are bigger, because there are fewer of them
    }
  }
  pen.end();
  }
  steps.forEach((el, i) => {
    const away = shown - i, o = clamp(1.55 - Math.abs(away) * 3.6);
    el.style.opacity = o; el.classList.toggle('on', o > 0.5);
    el.style.transform = calm.matches ? '' : `translateY(${(-away * 90).toFixed(1)}px)`;
  });
  const now = Math.round(shown);
  buttons.forEach((b, i) => i === now ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'));
  rail.firstElementChild.style.transform = `scaleX(${clamp(shown / steps.length)})`;
}

function measure() {
  const r = story.getBoundingClientRect(), n = night.getBoundingClientRect();
  target = clamp(-r.top / (r.height - H)) * LAST;
  if (calm.matches) target = Math.round(target);
  bar.classList.toggle('dark', (target > LAST - 0.5 && r.bottom > 28) || (n.top < 28 && n.bottom > 28));
}
function tick() {
  frame = 0;
  const gap = target - shown, want = pointer.on && !calm.matches ? 1 : 0;
  shown = calm.matches || Math.abs(gap) < 0.0008 ? target : shown + gap * 0.14;
  if (finger.gliding) { // phones report a scrolling finger only a few times a second, so glide between reports
    const dx = finger.x - pointer.x, dy = finger.y - pointer.y;
    pointer.x += dx * 0.4; pointer.y += dy * 0.4;
    if (Math.abs(dx) + Math.abs(dy) < 0.5) finger.gliding = false;
  }
  pointer.power += (want - pointer.power) * 0.12;
  if (Math.abs(want - pointer.power) < 0.01) pointer.power = want;
  try { draw(); } catch (error) { return giveUp(error); }
  if (shown !== target || pointer.power !== want || finger.gliding) wake();
}
function wake() { if (!failed && !frame && shapes.length) frame = requestAnimationFrame(tick); }

const buttons = NAMES.map((label, i) => {
  const b = document.createElement('button'), s = document.createElement('span');
  b.type = 'button'; s.textContent = label; b.append(s); b.addEventListener('click', () => go(i)); rail.append(b); return b;
});
function go(i) { const r = story.getBoundingClientRect(); scrollTo({ top: scrollY + r.top + i / LAST * (r.height - H), behavior: calm.matches ? 'auto' : 'smooth' }); }
steps.forEach((el, i) => el.addEventListener('focusin', () => { if (Math.abs(target - i) > 0.3) go(i); }));

addEventListener('scroll', () => {
  // the page moves with the finger, so the scroll distance says where the finger is between reports
  if (finger.down) { finger.y -= scrollY - finger.scroll; finger.scroll = scrollY; finger.gliding = true; }
  measure(); const r = story.getBoundingClientRect(); if (r.bottom > -50) wake();
}, { passive: true });
stage.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; finger.gliding = false; const r = stage.getBoundingClientRect(); pointer.x = e.clientX - r.left; pointer.y = e.clientY - r.top; pointer.on = true; wake(); });
stage.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'mouse') return; pointer.on = false; wake(); });
// Touch events, unlike pointer events, keep coming while the finger scrolls the page. Passive, so scrolling is never held up.
function touch(e) {
  const r = stage.getBoundingClientRect(), t = e.targetTouches[0];
  clearTimeout(finger.timer);
  finger.x = t.clientX - r.left; finger.y = t.clientY - r.top; finger.scroll = scrollY; finger.down = finger.gliding = true;
  if (pointer.power < 0.05) { pointer.x = finger.x; pointer.y = finger.y; }
  pointer.on = true; wake();
}
function lift(e) {
  if (e.targetTouches.length) return;
  finger.down = false; clearTimeout(finger.timer);
  finger.timer = setTimeout(() => { pointer.on = false; wake(); }, 300); // long enough for a quick tap to show
}
stage.addEventListener('touchstart', touch, { passive: true });
stage.addEventListener('touchmove', touch, { passive: true });
stage.addEventListener('touchend', lift, { passive: true });
stage.addEventListener('touchcancel', lift, { passive: true });
calm.addEventListener('change', () => { measure(); wake(); });
const start = () => { if (failed || !stage.offsetWidth || !stage.offsetHeight) return; try { build(); } catch (error) { return giveUp(error); } measure(); shown = target; wake(); };
const sizes = new ResizeObserver(() => { const r = stage.getBoundingClientRect(); if (r.width && (Math.round(r.width) !== W || Math.abs(r.height - H) > 1)) start(); });
root.classList.add('js');
sizes.observe(stage);
document.fonts.load('800 80px "Hanken Grotesk"').then(start, start);
}
