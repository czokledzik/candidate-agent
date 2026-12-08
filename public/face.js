// The agent's own face: a paper CV sheet with eyes, not the candidate's photo, because the agent speaks *about*
// Patryk and must not look like Patryk speaking. His photos appear only on the sign-in screen.
// States: idle (blinks), listening (glances at the input), thinking (a magnifier hops over its own lines),
// talking (a cut-out puppet jaw: the bottom of the sheet drops over a dark mouth), plus short reactions after an
// answer: "found" (played before talking starts: the lens stops on a line, the line lights up, sparks burst, it smiles) and "shrug" ("I don't
// know"). With prefers-reduced-motion the jaw stays shut and nothing loops. Motion lives in style.css.

const NS = "http://www.w3.org/2000/svg";
function svg(tag, attrs = {}, ...children) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  for (const c of children) n.append(c);
  return n;
}

// A scissor-cut sheet with a folded corner. The jaw is everything below y = CUT.
const SHEET = "M24 13 L66 12 L80 26 L79 89 L23 90 Z";
const CUT = 63;
const JAW_OPEN = [0, 3, 5.5, 8]; // jaw drop in viewBox units (the badge is 100 units wide)
let uid = 0;

function character() {
  const id = `fc${++uid}`;
  const ink = { stroke: "currentColor", "stroke-width": 2.6, "stroke-linejoin": "round", "stroke-linecap": "round" };
  const line = (d, extra = {}) => svg("path", { d, fill: "none", ...ink, "stroke-width": 2.2, ...extra });
  const sheet = (clip) => svg("path", { d: SHEET, class: "f-paper", ...ink, ...(clip ? { "clip-path": `url(#${id}-${clip})` } : {}) });
  const spark = (a) => {
    const c = Math.cos((a * Math.PI) / 180), s = Math.sin((a * Math.PI) / 180), d = `M${(c * 17).toFixed(1)} ${(s * 17).toFixed(1)} L${(c * 26).toFixed(1)} ${(s * 26).toFixed(1)}`;
    return svg("g", {}, svg("path", { d, ...ink, "stroke-width": 6 }), svg("path", { d, class: "f-neon-stroke", "stroke-width": 2.6, "stroke-linecap": "round" }));
  };
  return svg("svg", { viewBox: "0 0 100 100", class: "f-svg", "aria-hidden": "true" },
    svg("defs", {},
      svg("clipPath", { id: `${id}-up` }, svg("rect", { x: 0, y: 0, width: 100, height: CUT })),
      svg("clipPath", { id: `${id}-low` }, svg("rect", { x: 0, y: CUT, width: 100, height: 100 - CUT }))),
    svg("g", { class: "f-body" },
      sheet(), // stays behind: the sides of the gap show paper, so only the middle opens
      svg("rect", { class: "f-mouth", x: 37, y: CUT - 3, width: 26, height: 14, rx: 6 }),
      sheet("up"),
      svg("path", { class: "f-paper", d: "M66 12 L66 26 L80 26", ...ink, "stroke-width": 2.2 }), // folded corner
      line("M31 21 L52 21 M31 26 L46 26"),
      svg("g", { class: "f-jaw" }, sheet("low"),
        svg("rect", { class: "f-hl", x: 30, y: 71, width: 40, height: 8 }), // lit up when the answer is found
        line("M32 75 L68 75 M32 81 L60 81", { opacity: 0.55, "stroke-width": 2 })),
      svg("path", { class: "f-lip", d: `M40 ${CUT} Q50 ${CUT + 3} 60 ${CUT}`, fill: "none", ...ink, "stroke-width": 2.4 }),
      svg("path", { class: "f-grin", d: `M40 ${CUT - 2} Q50 ${CUT + 7} 60 ${CUT - 2}`, fill: "none", ...ink, "stroke-width": 2.8 }),
      svg("g", { class: "f-brows", ...ink, "stroke-width": 2.4, fill: "none" },
        svg("path", { class: "f-brow-l", d: "M33 35 L44 34" }), svg("path", { class: "f-brow-r", d: "M57 34 L68 35" })),
      svg("g", { class: "f-eyes" },
        svg("g", { class: "f-eyes-open" },
          svg("ellipse", { cx: 39, cy: 46, rx: 5.2, ry: 6.4, class: "f-eye" }),
          svg("ellipse", { cx: 63, cy: 46, rx: 5.2, ry: 6.4, class: "f-eye" }),
          svg("g", { class: "f-glints" }, svg("circle", { cx: 40.8, cy: 43.6, r: 1.7 }), svg("circle", { cx: 64.8, cy: 43.6, r: 1.7 }))),
        svg("g", { class: "f-eyes-happy", ...ink, "stroke-width": 3, fill: "none" },
          svg("path", { d: "M33.5 48 Q39 39 44.5 48" }), svg("path", { d: "M57.5 48 Q63 39 68.5 48" }))),
      svg("g", { class: "f-huh" }, svg("text", { x: 84, y: 40, "text-anchor": "middle" }, "?")),
      // sparks burst from where the lens stops (60, 74) when the answer is found
      svg("g", { transform: "translate(60 74)" }, svg("g", { class: "f-sparks" }, ...[0, 60, 120, 180, 240, 300].map(spark))),
      // the magnifier: CSS moves .f-lens between the lines (thinking) and pulses .f-lz (found)
      svg("g", { class: "f-lens" }, svg("g", { class: "f-lz" },
        svg("line", { x1: 9, y1: 9, x2: 19, y2: 19, ...ink, "stroke-width": 7 }),
        svg("line", { x1: 9, y1: 9, x2: 19, y2: 19, class: "f-neon-stroke", "stroke-width": 2.6, "stroke-linecap": "round" }),
        svg("circle", { class: "f-glass", r: 12, ...ink, "stroke-width": 4 }),
        svg("path", { d: "M-6 -4 Q-5 -7 -2 -8", fill: "none", class: "f-glint", "stroke-width": 2.2, "stroke-linecap": "round" })))));
}

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function createFace(container) {
  container.replaceChildren(character());
  const jaw = container.querySelector(".f-jaw");
  let timer = 0;
  const stop = () => { clearTimeout(timer); timer = 0; jaw.style.transform = ""; };
  let open = 0;
  const flap = () => {
    // Shut, then a random opening: syllables read as separate beats.
    open = open ? 0 : 1 + Math.floor(Math.random() * 3);
    jaw.style.transform = `translateY(${JAW_OPEN[open]}px)`;
    timer = setTimeout(flap, 90 + Math.random() * 90);
  };
  const api = {
    /** @param {"idle"|"listening"|"thinking"|"talking"} state */
    set(state) {
      stop();
      delete container.dataset.react;
      container.dataset.state = state;
      if (state === "talking" && !reduced()) flap();
    },
    /** Start talking after a short reaction ("found"): search → sparkle → talk. The text can already be appearing. */
    intro(kind, ms = 750) {
      stop();
      container.dataset.state = "talking";
      container.dataset.react = kind;
      timer = setTimeout(() => {
        delete container.dataset.react;
        if (!reduced()) flap();
      }, ms);
    },
    /** A short reaction after an answer ("found" | "shrug"), only from idle, then back to idle. */
    react(kind, ms = 2200) {
      if (container.dataset.state !== "idle") return;
      stop();
      container.dataset.react = kind;
      timer = setTimeout(() => api.set("idle"), ms);
    },
    get state() {
      return container.dataset.state;
    },
    /** Return to idle after a pause (used for "listening"). */
    settle(ms) {
      stop();
      timer = setTimeout(() => api.set("idle"), ms);
    },
  };
  api.set(container.dataset.state || "idle");
  return api;
}
