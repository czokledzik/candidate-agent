// After sign-in: an app without page scrolling. The chat phone stays on screen; the other sections live in
// tabs in the top bar. On narrow screens the chat is a tab too. Sections are moved, not copied, so their listeners
// and live regions keep working.

import { L } from "./i18n.js";

// A tab can hold several sections (stacked). The job post opens first: it answers "does he fit?" fastest.
const SECTIONS = [
  ["chat", L("Chat", "Czat"), [".phone"]],
  ["fit", L("Job post", "Ogłoszenie"), [".fit"]],
  ["skills", L("Skills & gaps", "Umiejętności i braki"), [".skills", ".gaps"], L("Skills", "Umiejętności")],
  ["inside", L("Under the hood", "Pod maską"), [".evals", ".pipe", ".api", ".gh"]],
];
const TAB_KEY = "candidate-agent-app-tab";
const narrow = matchMedia("(max-width: 900px)");

function h(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "text") n.textContent = v;
    else n.setAttribute(k, v === true ? "" : v);
  }
  n.append(...kids.filter(Boolean));
  return n;
}

export function setupTabs() {
  const stage = document.querySelector(".stage3");
  const bar = document.querySelector(".mast__bar");
  const items = SECTIONS.map(([id, label, sels, short]) => ({ id, label, short, secs: sels.map((x) => document.querySelector(x)).filter(Boolean) })).filter((x) => x.secs.length);
  if (!stage || !bar || items.length < 2) return null;

  const tabs = h("div", { class: "apptabs", role: "tablist", "aria-label": L("Sections", "Sekcje") });
  // Phones: a "more tabs" arrow at the right end while tabs are scrolled out of view (pointer only; keyboard uses arrows).
  const more = h("button", { class: "apptabs__more", type: "button", tabindex: "-1", "aria-hidden": "true", text: "›" });
  const wrap = h("div", { class: "apptabs-wrap" }, tabs, more);
  const brand = bar.querySelector(".brand");
  if (brand) brand.after(wrap); else bar.prepend(wrap);
  const syncMore = () => { more.hidden = tabs.scrollLeft + tabs.clientWidth >= tabs.scrollWidth - 8; };
  more.addEventListener("click", () => tabs.scrollBy({ left: tabs.clientWidth * 0.6, behavior: "smooth" }));
  tabs.addEventListener("scroll", syncMore, { passive: true });
  addEventListener("resize", syncMore);
  if ("ResizeObserver" in window) new ResizeObserver(syncMore).observe(tabs);
  const panes = h("div", { class: "panes" });
  stage.append(panes);

  for (const it of items) {
    it.tab = h("button", { class: `apptab${it.id === "chat" ? " apptab--chat" : ""}`, role: "tab", type: "button", id: `app-tab-${it.id}`, "aria-selected": "false", tabindex: "-1" },
      h("span", { class: it.short ? "apptab__long" : null, text: it.label }),
      // Phones show a shorter name; the full one stays the accessible name.
      it.short ? h("span", { class: "apptab__short", "aria-hidden": "true", text: it.short }) : null);
    if (it.id === "chat") {
      it.panel = it.secs[0]; // the phone is its own panel and never moves
    } else {
      it.panel = h("div", { class: "pane", role: "tabpanel", tabindex: "0", hidden: true }, ...it.secs);
      panes.append(it.panel);
    }
    it.panel.id ||= `app-panel-${it.id}`;
    it.tab.setAttribute("aria-controls", it.panel.id);
    // The phone keeps its own label (its chat title); it is a tab panel only on narrow screens (see syncChatRole).
    if (it.id !== "chat") it.panel.setAttribute("aria-labelledby", it.tab.id);
    if (it.id === "map") {
      it.badge = h("span", { class: "apptab__badge", "aria-hidden": "true" });
      it.badgeSr = h("span", { class: "sr" });
      it.tab.append(it.badge, it.badgeSr);
    }
    it.tab.addEventListener("click", () => show(it.id));
    tabs.append(it.tab);
  }
  // Emptied wrappers would leave gaps.
  for (const sel of [".side", ".grid"]) document.querySelector(sel)?.setAttribute("hidden", "");

  tabs.addEventListener("keydown", (e) => {
    const visible = items.filter((x) => x.tab.offsetParent !== null);
    const i = visible.findIndex((x) => x.tab === document.activeElement);
    if (i < 0) return;
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: visible.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    show(visible[(to + visible.length) % visible.length].id, { focus: true });
  });

  const chat = items.find((x) => x.id === "chat");
  function syncChatRole() {
    if (!chat) return;
    if (narrow.matches) chat.panel.setAttribute("role", "tabpanel");
    else chat.panel.removeAttribute("role");
  }

  // Scroll only the tab row (scrollIntoView would also scroll the body sideways, though it has overflow: hidden).
  function revealTab(tab) {
    const l = tab.getBoundingClientRect().left - tabs.getBoundingClientRect().left + tabs.scrollLeft, r = l + tab.offsetWidth;
    if (l < tabs.scrollLeft) tabs.scrollLeft = l;
    else if (r > tabs.scrollLeft + tabs.clientWidth - 52) tabs.scrollLeft = r - tabs.clientWidth + 52; // clear of the "›" arrow
  }

  let current = null;
  const scrolls = {};
  let lastPane = "fit"; // what the right-hand side shows when the chat has its own column
  function show(id, { focus = false } = {}) {
    // On wide screens the chat is always visible beside the panes: "chat" just keeps the last pane.
    if (id === "chat" && !narrow.matches) id = lastPane;
    if (id !== "chat") lastPane = id;
    if (current && current !== "chat") scrolls[current] = panes.scrollTop; // come back to the same place
    current = id;
    for (const it of items) {
      const on = it.id === id;
      it.tab.setAttribute("aria-selected", String(on));
      it.tab.tabIndex = on ? 0 : -1;
      if (it.id !== "chat") it.panel.hidden = !on;
      if (on && focus) it.tab.focus();
      if (on) revealTab(it.tab);
    }
    document.documentElement.dataset.tab = id;
    if (id !== "chat") panes.scrollTop = scrolls[id] || 0;
    try { localStorage.setItem(TAB_KEY, id); } catch { /* storage blocked */ }
  }
  narrow.addEventListener("change", () => { syncChatRole(); show(narrow.matches ? current : current === "chat" ? lastPane : current); });
  syncChatRole();
  requestAnimationFrame(syncMore);

  // Map progress on its tab, so unlocks show while another tab is open.
  const count = document.querySelector("#level-count");
  const mapItem = items.find((x) => x.id === "map");
  if (count && mapItem?.badge) {
    let last = "";
    const sync = () => {
      const t = count.textContent.replace(/\s/g, "");
      if (t === last) return;
      const grew = last && parseInt(t, 10) > parseInt(last, 10);
      last = t;
      mapItem.badge.textContent = t;
      const [found, all] = t.split("/");
      mapItem.badgeSr.textContent = L(`, ${found} of ${all} topics found`, `, znaleziono ${found} z ${all} tematów`);
      if (grew) { mapItem.tab.classList.remove("is-bumped"); void mapItem.tab.offsetWidth; mapItem.tab.classList.add("is-bumped"); }
    };
    new MutationObserver(sync).observe(count, { childList: true, characterData: true, subtree: true });
    sync();
  }

  let saved = null;
  try { saved = localStorage.getItem(TAB_KEY); } catch { /* storage blocked */ }
  if (saved && saved !== "chat" && items.some((x) => x.id === saved)) lastPane = saved;
  show(narrow.matches ? "chat" : lastPane);
  return { show, sync: syncMore, get current() { return current; }, get narrow() { return narrow.matches; } };
}
