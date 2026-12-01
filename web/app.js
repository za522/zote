"use strict";
const bar = document.querySelector("#bar"), main = document.querySelector("#main");
const status = document.querySelector("#status");
const desk = document.querySelector("#desk"), sidebar = document.querySelector("#page-sidebar");
const formatBar = document.querySelector("#format-bar");
const native = window.webkit?.messageHandlers?.notes;
const requests = new Map();
let state = { books: [], selected: null };
let timer;
let pagePull;
let zoomControls;
let viewer;
let finishPageArrival;
const visibleHistories = new Map();
const dictationTargets = new Map();
let voice = null;
const notebookHistories = new Map();
const notebookHistoryActions = new Map();
let trackpadPull = false;
window.pagePullPhase = active => {
  trackpadPull = active;
  if (!active) desk.dispatchEvent(new Event("pullrelease"));
};
new ResizeObserver(() => {
  document.body.style.setProperty("--toolbar-height", bar.offsetHeight + "px");
}).observe(bar);
const sheetEditors = new Map();
const runningCells = new Set();
const dirtySheets = new Set();
let flowQueued = false;
let composing = false;
let writingInk = "black";
let lastInkKey;
const mathSelections = new WeakMap();
let formattingTarget;
const id = () => crypto.randomUUID?.() || Math.random().toString(36).slice(2);
const block = (kind = "p", text = "") => ({ id: id(), kind, text });
const page = () => ({ id: id(), title: "Untitled page", paper: "blank", position: "portrait", blocks: [block()] });
const book = title => ({ id: id(), title, h2: false, current: null, pages: [] });
const activeBook = () => state.books.find(item => item.id === state.selected);
const bookTitle = notebook => notebook.title.trim() || "Untitled notebook";
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const sheetElement = id => document.getElementById("sheet-" + (id || "cover"));
function activeEditHistory() {
  const editor = document.activeElement;
  const paper = editor?.closest(".paper");
  if (document.querySelector("dialog[open]") || (!paper?.dataset.page && editor?.matches("input, textarea"))) return;
  return visibleHistories.get(paper?.id) || notebookHistoryActions.get(activeBook()?.id);
}
const numbered = notebook => notebook.pageNumbers !== false;

function contentsFor(notebook) {
  const headings = notebook.pages.flatMap((sheet, page) => sheet.blocks.flatMap((entry, index) =>
    ["h1", "h2"].includes(entry.kind) && entry.text.trim()
      ? [{ kind: entry.kind, text: entry.text.trim(), sheet: sheet.id, anchor: entry.id, page, index }]
      : []));
  const roots = headings.filter(entry => entry.kind === "h1");
  const named = notebook.pages.flatMap((sheet, page) => sheet.title.trim() && sheet.title !== "Untitled page"
    ? [{ kind: "h1", text: sheet.title.trim(), sheet: sheet.id, page, index: -1 }] : []);
  const sections = roots.length ? roots : named;
  const nested = headings.filter(entry => entry.kind === "h2");
  const entries = [...sections, ...nested].sort((a, b) => a.page - b.page || a.index - b.index);
  return entries.filter(entry => entry.kind !== "h2" || notebook.h2).map(entry => {
    const candidates = entry.kind === "h1" ? sections : entries;
    const next = candidates[candidates.indexOf(entry) + 1];
    const beforeNext = next && notebook.pages[next.page].blocks.slice(0, Math.max(0, next.index))
      .some(block => block.text.trim() || block.kind === "code");
    const end = next ? Math.max(entry.page, next.page - (beforeNext ? 0 : 1)) : notebook.pages.length - 1;
    return { ...entry, range: entry.page === end ? String(end + 1) : (entry.page + 1) + "–" + (end + 1) };
  });
}

function revealView(element, direction = 1) {
  if (!element || reducedMotion()) return;
  element.animate([
    { opacity: .28, transform: "translateY(" + 10 * direction + "px) scale(.992)" },
    { opacity: 1, transform: "none" }
  ], { duration: 230, easing: "cubic-bezier(.2,.75,.28,1)" });
}

function addPage(notebook, refreshContents, origin) {
  finishPageArrival?.();
  if (activeBook() !== notebook) return;
  const editor = sheetEditors.get(notebook.current) || sheetEditors.values().next().value;
  editor?.checkpoint();
  const item = page();
  notebook.pages.push(item);
  notebook.current = item.id;
  renderSheet(notebook, item, refreshContents, notebook.pages.length);
  refreshContents();
  viewer?.refresh();
  window.dispatchEvent(new Event("resize"));
  save();

  const paper = sheetElement(item.id);
  const title = paper.querySelector(".page-title");
  if (reducedMotion()) {
    paper.scrollIntoView({ block: "start", inline: "nearest" });
  } else {
    animateNewPage(paper, origin);
  }
  title.focus({ preventScroll: true });
  const range = document.createRange();
  range.selectNodeContents(title);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(range);
  message("Page " + notebook.pages.length + " added");
  return item;
}

function animateNewPage(paper, origin) {
  const root = desk;
  const target = paper.getBoundingClientRect();
  const startScroll = root.scrollTop;
  const margin = parseFloat(getComputedStyle(paper).scrollMarginTop) || 24;
  const endScroll = Math.min(root.scrollHeight - root.clientHeight,
    Math.max(0, startScroll + target.top - root.getBoundingClientRect().top - margin));
  const endTop = target.top + startScroll - endScroll;
  const start = origin || {
    left: target.left + target.width * .24,
    top: innerHeight - 40,
    width: target.width * .52
  };
  const layer = node("div", "sheet-arrival");
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, {
    left: target.left + "px", top: endTop + "px",
    width: target.width + "px", height: target.height + "px"
  });
  const plus = node("span", "pull-plus", "+");
  layer.append(plus);
  document.body.append(layer);
  paper.style.opacity = "0";
  const jump = (x, y, scale) => "translate(" + x + "px," + y + "px) scale(" + scale + ")";
  const scale = Math.min(1, start.width / target.width);
  const duration = 440;
  const motion = layer.animate([
    { transform: jump(start.left - target.left, start.top - endTop, scale), opacity: .62, borderRadius: "14px" },
    { transform: jump(-target.width * .007, -9, 1.014), opacity: 1, borderRadius: "4px", offset: .76 },
    { transform: jump(target.width * .002, 3, .996), opacity: 1, borderRadius: "1px", offset: .9 },
    { transform: "none", opacity: 1, borderRadius: "0" }
  ], { duration, easing: "cubic-bezier(.2,.66,.35,1)", fill: "both" });
  plus.animate([
    { opacity: start.opacity ?? .44, transform: "scale(" + (start.plusScale ?? .76) + ")" },
    { opacity: 1, transform: "scale(1.12)", offset: .59 },
    { opacity: 0, transform: "scale(1)", offset: .94 },
    { opacity: 0, transform: "scale(1)" }
  ], { duration, fill: "both" });
  let frame;
  const began = performance.now();
  finishPageArrival = (land = true) => {
    finishPageArrival = null;
    cancelAnimationFrame(frame);
    motion.onfinish = null;
    motion.cancel();
    layer.remove();
    paper.style.opacity = "";
    if (land) desk.scrollTo({ top: endScroll, behavior: "instant" });
  };
  function follow(now) {
    const progress = Math.min(1, (now - began) / duration);
    const position = 1 - (1 - progress) ** 3;
    if (progress === 1) { finishPageArrival?.(); return; }
    desk.scrollTo({ top: startScroll + (endScroll - startScroll) * position, behavior: "instant" });
    frame = requestAnimationFrame(follow);
  }
  motion.onfinish = () => finishPageArrival?.();
  frame = requestAnimationFrame(follow);
}

function bridge(action, data = {}) {
  if (!native) return Promise.reject(Error("Open Zote on your Mac."));
  const key = id();
  return new Promise((resolve, reject) => {
    requests.set(key, { resolve, reject });
    native.postMessage({ action, key, ...data });
  });
}
window.reply = (key, result, error) => {
  const request = requests.get(key);
  if (!request) return;
  requests.delete(key);
  if (error) request.reject(Error(error)); else request.resolve(result);
};
function message(text, persistent = false) {
  clearTimeout(timer);
  status.textContent = text;
  status.hidden = false;
  if (!reducedMotion()) {
    status.getAnimations().forEach(animation => animation.cancel());
    status.animate([{opacity: 0, translate: "0 4px"}, {opacity: 1, translate: "0 0"}],
      {duration: 160, easing: "ease-out"});
  }
  if (!persistent) timer = setTimeout(() => { status.hidden = true; }, 3200);
}
function save(confirm = false) {
  const data = JSON.stringify(state);
  if (confirm) return bridge("save", { data });
  native?.postMessage({ action: "save", data });
}
window.saveProblem = text => message(text, true);
window.showStatus = text => message(text);
function node(tag, className = "", text = "") {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}
function button(label, click, className = "") {
  const el = node("button", className, label);
  el.type = "button";
  el.addEventListener("click", click);
  return el;
}
function confirmNotebookDeletion(notebook, trigger) {
  const dialog = node("dialog", "naming-dialog");
  const title = node("h2", "", "Delete notebook?");
  title.id = "delete-notebook-title";
  dialog.setAttribute("aria-labelledby", title.id);
  const content = node("div", "new-notebook");
  const actions = node("div", "dialog-actions");
  const cancel = button("Cancel", () => dialog.close());
  const confirm = button("Move to Trash", () => {
    const index = state.books.indexOf(notebook);
    if (index < 0) return;
    state.trash ??= [];
    state.trash.push({ notebook, index });
    state.books.splice(index, 1);
    if (state.selected === notebook.id) state.selected = null;
    save();
    dialog.close();
    render();
    message("Notebook moved to Trash");
  }, "danger");
  actions.append(cancel, confirm);
  content.append(title, node("p", "", bookTitle(notebook)), actions);
  dialog.append(content);
  dialog.addEventListener("close", () => { dialog.remove(); if (trigger.isConnected) trigger.focus(); }, { once: true });
  main.append(dialog);
  dialog.showModal();
  if (!reducedMotion()) dialog.animate([{ opacity: 0, transform: "translateY(6px) scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 180, easing: "cubic-bezier(.2,0,0,1)" });
  cancel.focus();
}
function go(notebook, destination = null, anchor = null, confirmSave = false) {
  const switching = state.selected !== notebook.id;
  const rebuild = switching || !sheetElement(destination);
  finishPageArrival?.(false);
  notebook.current = destination;
  state.selected = notebook.id;
  const saved = save(confirmSave);
  if (rebuild) render();
  else viewer?.refresh();
  const target = anchor ? document.getElementById(anchor) : sheetElement(destination);
  target?.scrollIntoView({
    behavior: rebuild || reducedMotion() ? "instant" : "smooth",
    block: anchor ? "center" : "start",
    inline: "nearest"
  });
  if (switching) revealView(target);
  return saved;
}
function promptNewNotebook(trigger = document.activeElement) {
  const dialog = node("dialog", "naming-dialog");
  dialog.setAttribute("aria-labelledby", "new-notebook-title");
  const form = node("form", "new-notebook");
  const heading = node("h2", "", "New notebook");
  heading.id = "new-notebook-title";
  const name = node("input");
  name.setAttribute("aria-label", "New notebook name");
  name.placeholder = "Notebook name";
  name.maxLength = 100;
  name.required = true;
  const create = node("button", "primary", "Create");
  create.type = "submit";
  create.disabled = true;
  name.oninput = () => { create.disabled = !name.value.trim(); };
  dialog.onclose = () => {
    dialog.remove();
    if (trigger?.isConnected) trigger.focus();
  };
  form.onsubmit = event => {
    event.preventDefault();
    const title = name.value.trim();
    if (!title) return;
    const item = book(title);
    state.books.push(item);
    dialog.close();
    go(item);
  };
  const actions = node("div", "dialog-actions");
  actions.append(button("Cancel", () => dialog.close()), create);
  form.append(heading, name, actions);
  dialog.append(form);
  main.append(dialog);
  dialog.showModal();
  if (!reducedMotion()) dialog.animate([
    { transform: "translateY(8px) scale(.97)", opacity: 0 },
    { transform: "none", opacity: 1 }
  ], { duration: 180, easing: "cubic-bezier(.2,0,0,1)" });
  name.focus();
}
function showShelf() {
  const selected = state.selected;
  state.selected = null;
  save();
  render();
  desk.scrollTo({ top: 0, left: 0, behavior: "instant" });
  const library = main.querySelector(".library");
  for (const tile of library.querySelectorAll(".book")) {
    if (tile.dataset.notebook === selected) tile.focus({preventScroll: true});
  }
  revealView(library, -1);
}
function render() {
  finishPageArrival?.(false);
  if (voice) closeVoice(true);
  viewer?.controller.abort();
  viewer = null;
  visibleHistories.clear();
  sheetEditors.clear();
  dirtySheets.clear();
  flowQueued = false;
  composing = false;
  lastInkKey = null;
  formattingTarget = null;
  dictationTargets.clear();
  pagePull?.abort();
  zoomControls?.abort();
  main.style.minWidth = "";
  bar.replaceChildren();
  main.replaceChildren();
  sidebar.replaceChildren();
  sidebar.hidden = true;
  const notebook = activeBook();
  formatBar.hidden = !notebook;
  native?.postMessage({ action: "menuState", notebook: notebook?.id ?? "" });
  if (!notebook) {
    const mark = node("span", "z-mark");
    mark.setAttribute("aria-hidden", "true");
    const add = button("+", () => promptNewNotebook(add), "add-notebook");
    add.setAttribute("aria-label", "Add notebook");
    add.setAttribute("aria-haspopup", "dialog");
    bar.append(mark, node("strong", "", "Notebooks"));
    const library = node("section", "library");
    for (const item of state.books) {
      const slot = node("div", "book-slot");
      const tile = button("", () => go(item, item.current), "book leather");
      tile.dataset.notebook = item.id;
      tile.append(node("span", "pressed-title", bookTitle(item)));
      tile.append(node("small", "", item.pages.length + (item.pages.length === 1 ? " page" : " pages")));
      const remove = button("×", () => confirmNotebookDeletion(item, remove), "delete-notebook");
      remove.setAttribute("aria-label", "Delete " + bookTitle(item));
      slot.append(tile, remove);
      library.append(slot);
    }
    library.append(add);
    main.append(library);
    if (state.trash?.length) {
      const trash = node("details", "shelf-trash");
      trash.append(node("summary", "", "Trash"));
      for (const item of state.trash) {
        const row = node("div", "trash-row");
        const restore = button("Restore", () => {
          state.books.splice(Math.min(item.index, state.books.length), 0, item.notebook);
          state.trash.splice(state.trash.indexOf(item), 1);
          save();
          render();
          message("Notebook restored");
        });
        restore.setAttribute("aria-label", "Restore " + bookTitle(item.notebook));
        row.append(node("span", "", bookTitle(item.notebook)), restore);
        trash.append(row);
      }
      main.append(trash);
    }
    return;
  }
  const currentTitle = node("strong", "current-title", bookTitle(notebook));
  const notebookTools = node("div", "toolbar-group notebook-tools");
  notebookTools.append(button("‹ Notebooks", showShelf), button("Cover", () => go(notebook)), currentTitle);
  const pageTools = node("div", "toolbar-group page-tools");
  const actions = node("div", "toolbar-group notebook-actions");
  bar.append(notebookTools, pageTools, actions);
  const menu = node("details");
  menu.append(node("summary", "", "Export"));
  const formats = node("div", "menu");
  for (const [ext, label] of [["txt","Plain text"],["md","Markdown"],["pdf","PDF"],["docx","Word"]]) {
    formats.append(button(label, () => {
      menu.open = false;
      exportNotebook(notebook, ext).catch(error => message(error.message, true));
    }));
  }
  menu.append(formats);
  const refreshContents = renderCover(notebook, currentTitle);
  notebook.pages.forEach((sheet, index) => renderSheet(notebook, sheet, refreshContents, index + 1));
  const numbers = button("Numbers", () => {
    notebook.pageNumbers = !numbered(notebook);
    numbers.setAttribute("aria-pressed", String(numbered(notebook)));
    main.classList.toggle("hide-page-numbers", !numbered(notebook));
    refreshContents();
    save();
    notebook.pages.forEach(scheduleFlow);
  }, "number-toggle");
  numbers.setAttribute("aria-label", "Show page numbers");
  numbers.setAttribute("aria-pressed", String(numbered(notebook)));
  main.classList.toggle("hide-page-numbers", !numbered(notebook));
  numbers.textContent = "Page numbers";
  const dictate = button("Dictate", () => toggleVoice(), "dictation-control");
  dictate.title = "Hold Fn to speak, release to insert. Option+Shift+D toggles recording.";
  dictate.setAttribute("aria-keyshortcuts", "Alt+Shift+D");
  dictate.setAttribute("aria-pressed", "false");
  dictate.addEventListener("mousedown", event => event.preventDefault());
  actions.append(dictate, menu);
  mountPageNavigation(notebook, pageTools, numbers, refreshContents);
  mountTablePicker(pageTools, () => tableInsertionTarget(notebook, refreshContents), viewer.controller.signal);
  viewer.thumbnails = mountThumbnails(notebook, notebookTools, refreshContents, viewer.controller.signal);
  mountZoom(notebook, actions);
  mountPagePull(notebook, refreshContents);
}

function tableInsertionTarget(notebook, refreshContents) {
  const selection = window.getSelection();
  const focused = document.activeElement?.closest(".writing > *");
  const anchor = selection?.anchorNode;
  const element = (anchor instanceof Element ? anchor : anchor?.parentElement)?.closest(".writing > .editable");
  const reference = focused || element;
  const pageId = reference?.closest("[data-page]")?.dataset.page || notebook.current;
  const range = element && element === reference && selection.rangeCount && element.contains(selection.focusNode)
    ? selection.getRangeAt(0).cloneRange() : null;
  range?.collapse(false);
  return rows => {
    if (activeBook() !== notebook) return;
    const existing = notebook.pages.find(page => page.id === pageId) || notebook.pages[0];
    const sheet = existing || addPage(notebook, refreshContents);
    if (!sheet) return;
    if (existing && !pageId) go(notebook, sheet.id);
    const editor = sheetEditors.get(sheet.id);
    editor?.insertTable(rows, reference, range);
  };
}

function mountPageNavigation(notebook, tools, numbers, refreshContents) {
  const controller = new AbortController();
  let frame = 0;
  const index = () => notebook.pages.findIndex(page => page.id === notebook.current);
  const prev = button("‹", () => go(notebook, notebook.pages[index() - 1]?.id));
  const next = button("›", () => go(notebook, notebook.pages[index() + 1]?.id));
  prev.setAttribute("aria-label", "Previous page");
  next.setAttribute("aria-label", "Next page");
  const counter = node("span");
  counter.className = "page-counter";
  const navigation = node("div", "page-stepper");
  navigation.append(prev, counter, next);
  const panel = node("div", "paper-panel");
  panel.id = "paper-options";
  panel.hidden = true;
  panel.setAttribute("role", "group");
  panel.setAttribute("aria-label", "Paper settings");
  const settings = node("button", "paper-toggle", "Paper");
  settings.type = "button";
  settings.setAttribute("aria-controls", panel.id);
  const orientation = paperChoices("Orientation", [["portrait", "Portrait"], ["landscape", "Landscape"]], value => {
    const sheet = notebook.pages[index()];
    if (!sheet || sheet.position === value) return;
    sheetEditors.get(sheet.id)?.checkpoint();
    sheet.position = value;
    const paper = sheetElement(sheet.id);
    paper.classList.toggle("landscape", value === "landscape");
    window.dispatchEvent(new Event("resize"));
    revealView(paper);
    scheduleFlow(sheet);
    refresh();
    save();
  });
  const ruling = paperChoices("Ruling", [["blank", "Blank"], ["lines", "Lined"], ["grid", "Grid"]], value => {
    const sheet = notebook.pages[index()];
    if (!sheet || sheet.paper === value) return;
    sheetEditors.get(sheet.id)?.checkpoint();
    sheetElement(sheet.id).classList.replace(sheet.paper, value);
    sheet.paper = value;
    refresh();
    save();
  });
  panel.append(orientation.group, ruling.group, numbers);
  function placePanel() {
    const anchor = settings.getBoundingClientRect();
    const width = panel.offsetWidth;
    panel.style.left = Math.max(10, Math.min(innerWidth - width - 10,
      anchor.left + (anchor.width - width) / 2)) + "px";
    panel.style.top = anchor.bottom + 8 + "px";
  }
  function showPanel(open) {
    panel.hidden = !open;
    settings.setAttribute("aria-expanded", String(open));
    if (open) placePanel();
  }
  const { signal } = controller;
  showPanel(false);
  settings.addEventListener("click", () => showPanel(panel.hidden), { signal });
  document.addEventListener("pointerdown", event => {
    if (!panel.hidden && !panel.contains(event.target) && !settings.contains(event.target)) showPanel(false);
  }, { signal });
  window.addEventListener("keydown", event => {
    if (!panel.hidden && event.key === "Escape") {
      event.preventDefault();
      showPanel(false);
      settings.focus({ preventScroll: true });
    }
  }, { signal });
  window.addEventListener("resize", () => {
    if (!panel.hidden) placePanel();
  }, { signal });
  const add = button("", () => addPage(notebook, refreshContents), "add-page");
  add.append(node("span", "add-page-icon", "+"), document.createTextNode("Page"));
  add.setAttribute("aria-label", "Add page");
  tools.append(navigation, add, settings, panel);
  function refresh() {
    const position = index(), sheet = notebook.pages[position];
    prev.disabled = !sheet;
    next.disabled = position >= notebook.pages.length - 1;
    counter.textContent = sheet ? (position + 1) + " / " + notebook.pages.length
      : "Cover · " + notebook.pages.length + (notebook.pages.length === 1 ? " page" : " pages");
    orientation.update(sheet?.position);
    ruling.update(sheet?.paper);
    viewer?.thumbnails?.refresh();
  }

  desk.addEventListener("scroll", () => {
    if (!panel.hidden) showPanel(false);
    if (frame || finishPageArrival) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (finishPageArrival) return;
      const guide = desk.getBoundingClientRect().top + 32;
      const visible = [...main.querySelectorAll(".paper")].find(paper => paper.getBoundingClientRect().bottom > guide);
      const id = visible?.dataset.page || null;
      if (notebook.current !== id) { notebook.current = id; refresh(); save(); }
    });
  }, { passive: true, signal: controller.signal });
  controller.signal.addEventListener("abort", () => cancelAnimationFrame(frame), { once: true });
  viewer = { controller, refresh };
  refresh();
}

function paperChoices(label, choices, change) {
  const group = node("div", "paper-setting");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", label);
  group.append(node("div", "paper-label", label));
  const row = node("div", "paper-choices");
  const controls = choices.map(([value, name]) => {
    const control = button(name, () => change(value), "paper-choice");
    control.dataset.style = value;
    row.append(control);
    return [value, control];
  });
  group.append(row);
  return { group, update: selected => {
    for (const [value, control] of controls) {
      control.disabled = !selected;
      control.setAttribute("aria-pressed", String(value === selected));
    }
  } };
}

function mountZoom(notebook, actions) {
  zoomControls = new AbortController();
  const { signal } = zoomControls;
  const papers = () => [...main.querySelectorAll(".paper")];
  const root = desk;
  const group = node("div", "zoom-control");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "Page zoom");
  let level = Math.min(2.5, Math.max(0.5, notebook.zoom || 1));
  let target = level, raf = 0, saveTimer, anchor, lastPoint, pinch, safariPinch;
  let glide = false;
  const percentage = button("", () => requestZoom(1, lastPoint, true), "zoom-percentage");
  percentage.setAttribute("aria-label", "Reset zoom");
  const minus = button("−", () => step(-1));
  const plus = button("+", () => step(1));
  minus.setAttribute("aria-label", "Zoom out");
  plus.setAttribute("aria-label", "Zoom in");
  group.append(minus, percentage, plus);
  actions.prepend(group);
  function layout(value) {
    papers().forEach(paper => { paper.style.zoom = value; });
    main.style.minWidth = Math.max(root.clientWidth, ...papers().map(paper => Math.ceil(paper.getBoundingClientRect().width + 32))) + "px";
    percentage.textContent = Math.round(value * 100) + "%";
    minus.disabled = target <= 0.5;
    plus.disabled = target >= 2.5;
  }
  function frame() {
    raf = 0;
    const sheets = papers();
    const paper = sheets.find(item => item.getBoundingClientRect().bottom >= anchor.y) || sheets.at(-1);
    const before = paper.getBoundingClientRect();
    const x = (anchor.x - before.left) / level, y = (anchor.y - before.top) / level;
    const delta = target - level;
    level = !glide || Math.abs(delta) < 0.003 ? target : level + delta * 0.38;
    layout(level);
    const after = paper.getBoundingClientRect();
    desk.scrollBy({ left: after.left + x * level - anchor.x, top: after.top + y * level - anchor.y, behavior: "instant" });
    if (level !== target) raf = requestAnimationFrame(frame);
  }
  function requestZoom(value, point, animate = false) {
    target = Math.min(2.5, Math.max(0.5, value));
    const viewport = desk.getBoundingClientRect();
    anchor = point && point.x >= viewport.left && point.x <= viewport.right &&
      point.y >= viewport.top && point.y <= viewport.bottom ? point
      : { x: viewport.left + viewport.width / 2, y: viewport.top + viewport.height / 2 };
    glide = animate && !reducedMotion();
    notebook.zoom = target;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 240);
    if (!raf) raf = requestAnimationFrame(frame);
  }
  function step(direction) {
    requestZoom((Math.round(target * 10) + direction) / 10, lastPoint, true);
  }
  layout(level);
  main.addEventListener("pointermove", event => { lastPoint = { x: event.clientX, y: event.clientY }; }, { passive: true, signal });
  window.addEventListener("resize", () => layout(level), { signal });
  desk.addEventListener("wheel", event => {
    if (!(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    if (safariPinch !== undefined) return;
    requestZoom(target * Math.exp(-event.deltaY * 0.008), { x: event.clientX, y: event.clientY });
  }, { passive: false, signal });
  window.addEventListener("gesturestart", event => {
    event.preventDefault();
    safariPinch = target;
  }, { passive: false, signal });
  window.addEventListener("gesturechange", event => {
    event.preventDefault();
    if (safariPinch !== undefined && Number.isFinite(event.scale)) {
      const point = Number.isFinite(event.clientX) && Number.isFinite(event.clientY) ? { x: event.clientX, y: event.clientY } : lastPoint;
      requestZoom(safariPinch * event.scale, point);
    }
  }, { passive: false, signal });
  window.addEventListener("gestureend", event => { event.preventDefault(); safariPinch = undefined; }, { passive: false, signal });
  function pinchPosition(touches) {
    const [a, b] = touches;
    return { distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
      point: { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 } };
  }
  main.addEventListener("touchstart", event => {
    if (event.touches.length === 2) pinch = { distance: pinchPosition(event.touches).distance, level: target };
  }, { passive: true, signal });
  main.addEventListener("touchmove", event => {
    if (!pinch || event.touches.length !== 2) return;
    event.preventDefault();
    if (safariPinch !== undefined) return;
    const { distance, point } = pinchPosition(event.touches);
    if (pinch.distance) requestZoom(pinch.level * distance / pinch.distance, point);
  }, { passive: false, signal });
  main.addEventListener("touchend", () => { pinch = null; }, { signal });
  main.addEventListener("touchcancel", () => { pinch = null; }, { signal });
  window.addEventListener("keydown", event => {
    if (!(event.metaKey || event.ctrlKey) || !["+", "=", "-", "0"].includes(event.key)) return;
    event.preventDefault();
    if (event.key === "0") requestZoom(1, lastPoint, true);
    else step(event.key === "-" ? -1 : 1);
  }, { signal });
  window.addEventListener("notebookZoom", event => {
    if (event.detail === 0) requestZoom(1, lastPoint, true);
    else step(event.detail);
  }, { signal });
  signal.addEventListener("abort", () => {
    cancelAnimationFrame(raf);
    clearTimeout(saveTimer);
  }, { once: true });
}
function renderCover(notebook, currentTitle) {
  const paper = node("article", "paper cover leather");
  paper.id = "sheet-cover";
  const header = node("header");
  const title = node("textarea", "pressed-title cover-title");
  title.rows = 1;
  title.maxLength = 100;
  title.setAttribute("aria-label", "Notebook name");
  title.placeholder = "Notebook name";
  title.value = notebook.title;
  title.onkeydown = event => { if (event.key === "Enter") { event.preventDefault(); title.blur(); } };
  title.oninput = () => { notebook.title = title.value; currentTitle.textContent = bookTitle(notebook); resize(title); save(); };
  title.onblur = () => {
    notebook.title = bookTitle(notebook);
    title.value = notebook.title;
    currentTitle.textContent = notebook.title;
    resize(title);
    save();
  };
  requestAnimationFrame(() => { if (title.isConnected) resize(title); });
  const toggle = node("label", "toggle", "Show H2 ");
  const box = node("input");
  box.type = "checkbox";
  box.checked = notebook.h2;
  box.onchange = () => { notebook.h2 = box.checked; save(); fillContents(); };
  toggle.append(box);
  header.append(toggle);
  const contents = node("nav", "toc");
  contents.setAttribute("aria-label", "Contents");
  let lastContents = "";
  function fillContents() {
    const entries = contentsFor(notebook);
    const signature = JSON.stringify([numbered(notebook), entries]);
    viewer?.thumbnails?.refresh();
    if (signature === lastContents) return;
    lastContents = signature;
    contents.replaceChildren();
    if (!entries.length) contents.append(node("span", "empty-contents", "–"));
    for (const entry of entries) {
      const link = button("", () => go(notebook, entry.sheet, entry.anchor), entry.kind === "h1" ? "page-link" : "heading-2");
      link.append(node("span", "", entry.text));
      if (numbered(notebook)) link.append(node("span", "contents-range", entry.range));
      contents.append(link);
    }
  }
  fillContents();
  paper.append(title, header, contents);
  main.append(paper);
  return fillContents;
}

function mountPagePull(notebook, refreshContents) {
  pagePull = new AbortController();
  const { signal } = pagePull;
  const pull = node("div", "page-pull");
  pull.setAttribute("aria-hidden", "true");
  const preview = node("div", "page-preview");
  preview.append(node("span", "pull-plus", "+"));
  pull.append(preview);
  main.append(pull);

  const requiredPull = 1050;
  const minimumPullTime = 460;
  const reverseTolerance = 52;
  let distance = 0, reverse = 0, started = 0, touchY = null;
  const atBottom = () => {
    const root = desk;
    return root.scrollHeight - root.clientHeight - root.scrollTop <= 2;
  };
  function reset() {
    distance = 0;
    reverse = 0;
    started = 0;
    pull.classList.remove("pulling");
    pull.style.setProperty("--pull", "0");
  }
  function update(delta, event) {
    if (!atBottom() || !delta || finishPageArrival) return;
    if (delta < 0) {
      if (!distance) return;
      reverse += -delta;
      if (reverse >= reverseTolerance) { reset(); return; }
      if (event.cancelable) event.preventDefault();
      return;
    }
    if (event.cancelable) event.preventDefault();
    reverse = 0;
    const now = performance.now();
    if (!distance) started = now;
    distance = Math.min(requiredPull, distance + Math.min(26, delta));
    const progress = Math.min(distance / requiredPull, (now - started) / minimumPullTime);
    pull.classList.add("pulling");
    pull.style.setProperty("--pull", String(progress));
    if (progress < 1) return;

    const bounds = preview.getBoundingClientRect();
    addPage(notebook, refreshContents, {
      left: bounds.left, top: bounds.top, width: bounds.width,
      opacity: .9, plusScale: 1
    });
    reset();
  }
  desk.addEventListener("wheel", event => {
    if (!trackpadPull || event.ctrlKey || event.metaKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    if (event.target instanceof Element) {
      const inner = event.target.closest(".cell, .toc, .paper-panel, textarea, .voice-preview");
      if (inner && inner.scrollHeight > inner.clientHeight) return;
    }
    if (finishPageArrival) {
      if (event.cancelable) event.preventDefault();
      return;
    }
    const unit = event.deltaMode === 1 ? 15 : event.deltaMode === 2 ? innerHeight : 1;
    update(event.deltaY * unit, event);
  }, { passive: false, signal });
  desk.addEventListener("touchstart", event => {
    reset();
    touchY = event.touches.length === 1 ? event.touches[0].clientY : null;
  }, { passive: true, signal });
  desk.addEventListener("touchmove", event => {
    if (event.touches.length !== 1) { touchY = null; reset(); return; }
    const y = event.touches[0].clientY;
    const delta = touchY === null ? 0 : touchY - y;
    touchY = y;
    if (finishPageArrival) {
      if (event.cancelable) event.preventDefault();
      return;
    }
    update(delta, event);
  }, { passive: false, signal });
  function releaseTouch() { touchY = null; reset(); }
  desk.addEventListener("touchend", releaseTouch, { signal });
  desk.addEventListener("touchcancel", releaseTouch, { signal });
  desk.addEventListener("pullrelease", reset, { signal });
  desk.addEventListener("scroll", () => {
    if (!atBottom()) reset();
  }, { passive: true, signal });
  window.addEventListener("keydown", event => {
    if (event.key === "Escape" && distance) reset();
  }, { signal });
}
function focusEnd(el, atStart = false) {
  if (el.tagName === "SECTION") el = el.querySelector("math-field:not([hidden])") || el.querySelector("textarea, .table-entry") || el;
  el.focus();
  if (el.tagName === "MATH-FIELD") return;
  if (el.tagName === "TEXTAREA") { el.setSelectionRange(atStart ? 0 : el.value.length, atStart ? 0 : el.value.length); return; }
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(atStart);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}
function resize(area) {
  area.style.height = "auto";
  area.style.height = area.scrollHeight + "px";
}
function runNoteFormat(command) {
  if (noteColors[command]) {
    writingInk = command;
    for (const color of Object.keys(noteColors)) {
      formatBar.querySelector(".format-" + color).setAttribute("aria-pressed", String(color === writingInk));
    }
    formattingTarget?.(command);
  } else if (!formattingTarget?.(command)) message("Select note text or part of an equation.");
}
mountFormatting(formatBar);
document.addEventListener("keydown", event => {
  if ((!event.metaKey && !event.ctrlKey) || event.shiftKey || event.altKey || event.defaultPrevented) return;
  const command = { b: "bold", i: "italic", u: "underline" }[event.key.toLowerCase()];
  if (command && formattingTarget?.(command)) event.preventDefault();
});

function renumberList(notebook, entry) {
  const entries = notebook.pages.flatMap(sheet => sheet.blocks);
  const index = entries.indexOf(entry);
  const previous = entries[index - 1];
  let number = entry.list === "number" ? entry.number
    : previous?.list === "number" ? previous.number : 0;
  for (const item of entries.slice(index + 1)) {
    if (item.list !== "number") break;
    if (!item.listContinuation) number++;
    item.number = number;
    const marker = document.getElementById(item.id);
    if (marker && !item.listContinuation) marker.dataset.marker = number + ".";
  }
}

function scheduleFlow(sheet) {
  if (!sheet || !sheetEditors.has(sheet.id)) return;
  dirtySheets.add(sheet.id);
  if (flowQueued || composing) return;
  flowQueued = true;
  queueMicrotask(paginate);
}

function paginate() {
  flowQueued = false;
  const notebook = activeBook();
  if (!notebook || composing) return;
  let changed = false;
  const zoom = parseFloat(sheetElement(null).style.zoom) || 1;
  for (let index = 0; index < notebook.pages.length; index++) {
    const sheet = notebook.pages[index];
    if (!dirtySheets.delete(sheet.id)) continue;
    const editor = sheetEditors.get(sheet.id);
    const { writing } = editor;
    const bottom = writing.getBoundingClientRect().bottom;
    const children = [...writing.children];
    const overflow = children.findIndex(el => el.getBoundingClientRect().bottom > bottom + 0.5);
    if (overflow < 0) continue;

    const element = children[overflow];
    const sourceIndex = sheet.blocks.findIndex(entry => entry.id === element.id);
    const entry = sourceIndex < 0 ? editor.titleEntry : sheet.blocks[sourceIndex];
    const point = editor.selectionPoint();
    let split = 0;
    let continuation;
    if (element.classList.contains("editable") && (entry.kind === "p" || overflow === 0)) {
      split = fittingNoteLength(element, bottom);
      if (split) {
        const range = document.createRange();
        range.selectNodeContents(element);
        range.setStart(...notePoint(element, split));
        const content = node("div");
        content.append(range.extractContents());
        continuation = block(entry.kind === "title" ? "p" : entry.kind, content.textContent);
        continuation.rich = safeNoteHTML(content.innerHTML);
        if (entry.align) continuation.align = entry.align;
        if (entry.list) {
          continuation.list = entry.list;
          continuation.number = entry.number;
          continuation.listContinuation = true;
        }
        editor.storeProse(entry, element);
      }
    }

    // A single indivisible cell is kept whole even when its neighbours move.
    const preserve = split > 0 || overflow === 0 || sourceIndex < 0;
    const moved = sheet.blocks.splice(Math.max(0, sourceIndex + Number(preserve)));
    if (continuation) moved.unshift(continuation);
    if (!moved.length) continue;
    children.slice(overflow + Number(preserve)).forEach(el => el.remove());

    let next = notebook.pages[index + 1];
    if (!next) {
      next = { ...page(), title: "", continuation: true, paper: sheet.paper, position: sheet.position, blocks: [] };
      notebook.pages.push(next);
      renderSheet(notebook, next, editor.refreshContents, notebook.pages.length);
      sheetElement(next.id).style.zoom = zoom;
    }
    const destination = sheetEditors.get(next.id);
    next.blocks.unshift(...moved);
    const movedElements = moved.map(entry => destination.makeBlock(entry));
    if (next.continuation) destination.writing.prepend(...movedElements);
    else destination.writing.firstElementChild.after(...movedElements);
    if (continuation) destination.storeProse(continuation, movedElements[0]);
    dirtySheets.add(next.id);
    if (point?.id === entry.id && continuation && point.offset > split) {
      destination.restorePoint({ ...point, id: continuation.id, offset: point.offset - split, end: Math.max(0, (point.end ?? point.offset) - split) });
    } else if (point && moved.some(entry => entry.id === point.id)) {
      destination.restorePoint(point);
    } else if (point?.id === entry.id && continuation) {
      editor.restorePoint(point);
    }
    changed = true;
  }
  if (changed) {
    viewer?.refresh();
    sheetEditors.values().next().value?.refreshContents();
    save();
  }
}

function fittingNoteLength(element, bottom) {
  const length = noteLength(element);
  const range = document.createRange();
  const rect = element.getBoundingClientRect();
  if (rect.top >= bottom || length < 2) return 0;
  range.selectNodeContents(element);
  let low = 0, high = length;
  while (low + 1 < high) {
    const middle = Math.floor((low + high) / 2);
    range.setEnd(...notePoint(element, middle));
    const boxes = range.getClientRects();
    const fits = boxes.length > 0 && [...boxes].every(box => box.bottom <= bottom + 0.5);
    if (fits) low = middle;
    else high = middle;
  }
  const [item, offset] = notePoint(element, low);
  if (item.nodeType === Node.TEXT_NODE && /[\uDC00-\uDFFF]/.test(item.data[offset] || "")) low--;
  return Math.max(0, low);
}

function renderSheet(notebook, sheet, refreshContents, pageNumber) {
  const paper = node("article", "paper " + sheet.paper + " " + sheet.position);
  paper.id = "sheet-" + sheet.id;
  paper.dataset.page = sheet.id;
  const writing = node("div", "writing");
  const titleEntry = { id: sheet.id + "-title", kind: "title", text: sheet.title };
  if (!notebookHistories.has(notebook.id)) notebookHistories.set(notebook.id, { undo: [], redo: [], group: null });
  const history = notebookHistories.get(notebook.id);
  const indexOf = entry => sheet.blocks.indexOf(entry);
  function selectionPoint() {
    const el = document.activeElement;
    if (!writing.contains(el)) return null;
    if (el.tagName === "TEXTAREA") return { id: el.closest(".cell")?.id, offset: el.selectionStart, end: el.selectionEnd };
    if (el.tagName === "MATH-FIELD") return { id: el.closest(".cell")?.id, math: true };
    const point = el.classList.contains("table-entry")
      ? { id: el.closest(".cell").id, tableCell: el.dataset.tableCell } : { id: el.id };
    const selection = window.getSelection();
    if (!selection.rangeCount || !el.contains(selection.anchorNode) || !el.contains(selection.focusNode)) {
      return { ...point, offset: 0 };
    }
    const range = document.createRange();
    range.selectNodeContents(el);
    range.setEnd(selection.anchorNode, selection.anchorOffset);
    const offset = noteLength(range.cloneContents());
    range.selectNodeContents(el);
    range.setEnd(selection.focusNode, selection.focusOffset);
    return { ...point, offset, end: noteLength(range.cloneContents()) };
  }
  function checkpoint(group = null) {
    const now = Date.now();
    if (!group || history.group?.key !== group || now - history.group.at > 700) {
      history.undo.push(snapshot());
      if (history.undo.length > 60) history.undo.shift();
    }
    history.group = group ? { key: group, at: now } : null;
    history.redo.length = 0;
  }
  function snapshot() {
    const activeSheet = document.activeElement?.closest("[data-page]")?.dataset.page;
    return { pages: structuredClone(notebook.pages), current: notebook.current, point: sheetEditors.get(activeSheet)?.selectionPoint() };
  }
  function restorePoint(point) {
    const block = point && document.getElementById(point.id);
    if (!block) return;
    if (point.math && block.querySelector("math-field:not([hidden])")) {
      block.querySelector("math-field").focus();
      return;
    }
    const area = block.querySelector("textarea");
    if (area?.closest("[hidden]")) block.dispatchEvent(new Event("editEquation"));
    if (area) { area.focus(); area.setSelectionRange(point.offset, point.end ?? point.offset); return; }
    const target = point.tableCell === undefined ? block : [...block.querySelectorAll(".table-entry")]
      .find(cell => cell.dataset.tableCell === point.tableCell);
    if (!target) return;
    target.focus();
    const selection = window.getSelection();
    selection.setBaseAndExtent(...notePoint(target, point.offset), ...notePoint(target, point.end ?? point.offset));
  }
  function moveHistory(redo) {
    const from = redo ? history.redo : history.undo;
    const to = redo ? history.undo : history.redo;
    if (!from.length) return;
    to.push(snapshot());
    const previous = from.pop();
    notebook.pages = previous.pages;
    notebook.current = previous.current;
    history.group = null;
    render();
    sheetElement(notebook.current)?.scrollIntoView({ block: "start", inline: "nearest", behavior: "instant" });
    restorePoint(previous.point);
    save();
  }
  visibleHistories.set(paper.id, moveHistory);
  notebookHistoryActions.set(notebook.id, moveHistory);
  writing.addEventListener("beforeinput", event => {
    if (event.defaultPrevented) return;
    if (event.inputType === "historyUndo" || event.inputType === "historyRedo") {
      event.preventDefault();
      moveHistory(event.inputType === "historyRedo");
      return;
    }
    const entry = event.target.closest(".editable, .cell");
    if (entry) checkpoint(entry.id + (event.target.dataset.tableCell || "") +
      (event.inputType?.startsWith("delete") ? ":delete" : ":write"));
  });
  function storeProse(entry, el) {
    entry.text = el.innerText;
    if (entry.kind === "title") sheet.title = entry.text;
    else entry.rich = safeNoteHTML(el.innerHTML);
  }
  writing.addEventListener("focusin", event => {
    const el = event.target;
    const entry = sheet.blocks.find(item => item.id === (el.closest(".cell")?.id || el.id));
    if (!entry || entry.kind === "code" || el.tagName === "TEXTAREA") { formattingTarget = null; return; }
    if (el.tagName === "MATH-FIELD") {
      formattingTarget = command => {
        if (!el.isConnected || el.hidden) return false;
        const selection = el.selectionIsCollapsed ? mathSelections.get(el) : el.selection;
        if (!selection) return false;
        const color = noteColors[command];
        const style = color ? { color } : command === "bold" ? { fontSeries: "b" }
          : command === "italic" ? { fontShape: "it" } : null;
        if (!style) return false;
        checkpoint();
        el.dataset.styling = "true";
        try {
          for (const range of selection.ranges) el.applyStyle(style, { range, operation: color ? "set" : "toggle" });
        }
        finally { delete el.dataset.styling; }
        entry.text = entry.latex = el.value;
        const source = el.closest(".cell").querySelector("textarea");
        source.value = entry.text;
        save();
        return true;
      };
      return;
    }
    if (!el.classList.contains("editable")) { formattingTarget = null; return; }
    formattingTarget = command => {
      if (!el.isConnected) return false;
      const selection = window.getSelection();
      const range = selection.rangeCount && el.contains(selection.anchorNode) && el.contains(selection.focusNode)
        ? selection.getRangeAt(0).cloneRange() : null;
      if (!range && !noteAlignments.includes(command)) return false;
      if (noteColors[command] && range?.collapsed) {
        document.execCommand("foreColor", false, noteColors[command]);
        return true;
      }
      checkpoint();
      el.focus({ preventScroll: true });
      if (range) { selection.removeAllRanges(); selection.addRange(range); }
      if (noteAlignments.includes(command)) {
        entry.align = command;
        el.style.textAlign = command;
      } else {
        const color = noteColors[command];
        document.execCommand(color ? "foreColor" : command, false, color ?? null);
        storeProse(entry, el);
      }
      scheduleFlow(sheet);
      save();
      return true;
    };
  });
  function addAfter(entry, next, el) {
    sheet.blocks.splice(indexOf(entry) + 1, 0, next);
    const nextEl = makeBlock(next);
    el.after(nextEl);
    scheduleFlow(sheet);
    return nextEl;
  }
  function insertTable(rows, reference, range) {
    if (!rows) return;
    checkpoint();
    const entry = { ...block("table", tableText(rows)), rows };
    const at = reference?.parentElement === writing ? reference : writing.lastElementChild;
    const current = at?.id === titleEntry.id ? titleEntry : sheet.blocks.find(item => item.id === at?.id);
    let element;
    if (current && current.kind !== "title" && at.classList.contains("editable") && range &&
        at.contains(range.startContainer) && at.contains(range.endContainer)) {
      const before = document.createRange(), after = document.createRange();
      before.selectNodeContents(at); before.setEnd(range.startContainer, range.startOffset);
      after.selectNodeContents(at); after.setStart(range.endContainer, range.endOffset);
      const head = before.cloneContents();
      const tail = node("div");
      tail.append(after.cloneContents());
      if (!noteLength(head) && current.kind === "p") {
        sheet.blocks.splice(indexOf(current), 1, entry);
        element = makeBlock(entry);
        at.replaceWith(element);
      } else {
        at.replaceChildren(head);
        storeProse(current, at);
        element = addAfter(current, entry, at);
      }
      if (noteLength(tail)) {
        const paragraph = block("p", tail.textContent);
        paragraph.rich = safeNoteHTML(tail.innerHTML);
        const next = addAfter(entry, paragraph, element);
        storeProse(paragraph, next);
      }
    } else if (current) {
      if (current.kind === "p" && !current.text && !current.list) {
        sheet.blocks.splice(indexOf(current), 1, entry);
        element = makeBlock(entry);
        at.replaceWith(element);
      } else element = addAfter(current, entry, at);
    } else {
      sheet.blocks.push(entry);
      element = makeBlock(entry);
      writing.append(element);
    }
    if (!element.nextElementSibling || element.nextElementSibling.classList.contains("cell")) {
      addAfter(entry, block(), element);
    }
    focusEnd(element, true);
    scheduleFlow(sheet);
    refreshContents();
    save();
  }
  function makeTable(entry) {
    const cell = node("section", "cell note-table-block");
    cell.id = entry.id;
    const rows = tableRows(entry.rows) || [[""]];
    const table = node("table", "note-table");
    table.setAttribute("aria-label", "Table");
    table.style.minWidth = 72 * rows[0].length + "px";
    const tbody = node("tbody");
    const fields = [];
    rows.forEach((row, rowIndex) => {
      const tr = node("tr");
      row.forEach((value, columnIndex) => {
        const td = node("td");
        const field = node("div", "table-entry", value);
        field.contentEditable = "plaintext-only";
        field.setAttribute("role", "textbox");
        field.setAttribute("aria-multiline", "true");
        field.setAttribute("aria-label", "Row " + (rowIndex + 1) + ", column " + (columnIndex + 1));
        field.dataset.tableCell = String(fields.length);
        fields.push(field);
        td.append(field);
        tr.append(td);
      });
      tbody.append(tr);
    });
    cell.addEventListener("input", event => {
      const index = Number(event.target.dataset.tableCell);
      if (!Number.isInteger(index) || fields[index] !== event.target) return;
      rows[Math.floor(index / rows[0].length)][index % rows[0].length] = event.target.innerText;
      entry.rows = rows;
      entry.text = tableText(rows);
      scheduleFlow(sheet);
      refreshContents();
      save();
    });
    cell.addEventListener("keydown", event => {
      if (event.isComposing || !event.target.classList.contains("table-entry")) return;
      const index = Number(event.target.dataset.tableCell);
      const nextSheet = notebook.pages[notebook.pages.indexOf(sheet) + 1];
      const next = cell.nextElementSibling || sheetEditors.get(nextSheet?.id)?.writing.firstElementChild;
      let target;
      if (event.key === "Tab") target = fields[index + (event.shiftKey ? -1 : 1)] ||
        (event.shiftKey ? cell.previousElementSibling : next);
      else if (event.key === "Enter" && !event.shiftKey) target = fields[index + rows[0].length] || next;
      else if (event.key === "Escape") target = next;
      if (!target) return;
      event.preventDefault();
      focusEnd(target, true);
    });
    table.append(tbody);
    cell.append(table);
    return cell;
  }
  function outputFor(entry, cell) {
    cell.querySelectorAll("pre,img").forEach(el => el.remove());
    if (entry.output?.text) cell.append(node("pre", "", entry.output.text));
    for (const image of entry.output?.images || []) {
      const el = node("img");
      el.addEventListener("load", () => scheduleFlow(notebook.pages.find(page => page.blocks.includes(entry))), { once: true });
      el.src = "data:image/png;base64," + image;
      el.alt = "Python figure";
      cell.append(el);
    }
  }
  function makeBlock(entry) {
    if (entry.kind === "table") return makeTable(entry);
    if (entry.kind === "latex") {
      const cell = node("section", "cell equation-cell");
      cell.id = entry.id;
      const tools = node("header");
      const area = node("textarea");
      area.setAttribute("aria-label", "LaTeX source");
      area.spellcheck = false;
      area.value = entry.text;
      const lines = node("span", "equation-lines");
      lines.setAttribute("aria-hidden", "true");
      const editor = node("div", "equation-source");
      editor.append(lines, area);
      const math = document.createElement("math-field");
      math.setAttribute("aria-label", "Equation. Double-click or press Enter to edit LaTeX.");
      math.setAttribute("math-virtual-keyboard-policy", "manual");
      math.setAttribute("popover-policy", "off");
      math.setAttribute("smart-fence", "off");
      const notice = node("p", "equation-status");
      notice.setAttribute("role", "status");
      function updateArea() {
        lines.textContent = area.value.split("\n").map((_, index) => index + 1).join("\n");
        if (area.isConnected && !editor.hidden) { resize(area); scheduleFlow(sheet); }
      }
      function showSource(focus) {
        tools.hidden = editor.hidden = false;
        math.hidden = true;
        if (focus) {
          updateArea();
          area.focus();
          area.setSelectionRange(area.value.length, area.value.length);
        }
      }
      function showEquation() {
        tools.hidden = editor.hidden = true;
        math.hidden = false;
        scheduleFlow(sheet);
      }
      function translate() {
        try {
          const { latex, already } = translateEquation(area.value);
          const errors = MathLive.validateLatex(latex);
          if (errors.length) throw Error("Check the LaTeX syntax.");
          checkpoint();
          entry.text = entry.latex = area.value = latex;
          math.value = latex;
          delete notice.dataset.error;
          notice.textContent = already ? "Already in LaTeX" : "";
          showEquation();
          math.focus({ preventScroll: true });
          save();
        } catch (error) {
          notice.dataset.error = "";
          notice.textContent = error.message;
        }
      }
      tools.append(node("span", "", "LaTeX"), node("span", "push"), button("Translate to LaTeX", translate));
      area.addEventListener("scroll", () => { lines.scrollTop = area.scrollTop; });
      area.addEventListener("input", () => {
        entry.text = area.value;
        notice.textContent = "";
        updateArea();
        save();
      });
      area.addEventListener("keydown", event => {
        if (event.key === "Enter" && event.shiftKey) { event.preventDefault(); translate(); }
        if (event.key === "Escape") {
          event.preventDefault();
          if (entry.latex && entry.text === entry.latex) {
            showEquation();
            math.focus();
          } else {
            if (!cell.nextElementSibling) checkpoint();
            focusEnd(cell.nextElementSibling || addAfter(entry, block(), cell), true);
            save();
          }
        }
        if (event.key === "Backspace" && !area.value && !entry.latex) {
          event.preventDefault();
          checkpoint();
          const next = block();
          sheet.blocks.splice(indexOf(entry), 1, next);
          const replacement = makeBlock(next);
          cell.replaceWith(replacement);
          focusEnd(replacement);
          save();
        }
      });
      math.addEventListener("beforeinput", event => {
        if (!math.dataset.styling) event.preventDefault();
        event.stopPropagation();
      });
      math.addEventListener("contextmenu", event => event.preventDefault());
      math.addEventListener("selection-change", () => {
        if (!math.selectionIsCollapsed) mathSelections.set(math, structuredClone(math.selection));
        else if (document.activeElement === math) mathSelections.delete(math);
      });
      math.addEventListener("dblclick", event => { event.preventDefault(); showSource(true); });
      math.addEventListener("keydown", event => {
        if (event.key === "Enter") { event.preventDefault(); showSource(true); }
      });
      cell.addEventListener("editEquation", () => showSource(true));
      cell.append(tools, editor, math, notice);
      if (entry.latex && !forbiddenMathCommand.test(entry.latex)) math.value = entry.latex;
      if (entry.latex && entry.text === entry.latex && !forbiddenMathCommand.test(entry.latex)) showEquation();
      else showSource(false);
      requestAnimationFrame(updateArea);
      return cell;
    }
    if (entry.kind === "code") {
      const cell = node("section", "cell");
      cell.id = entry.id;
      const tools = node("header");
      const area = node("textarea");
      const editor = node("div", "python-editor");
      const colours = node("div", "python-colours");
      colours.setAttribute("aria-hidden", "true");
      area.setAttribute("aria-label", "Python code");
      area.spellcheck = false;
      area.value = entry.text;
      paintPython(colours, area.value);
      const run = button("Run", async () => {
        runningCells.add(entry.id);
        run.disabled = true;
        run.textContent = "Running…";
        try {
          entry.output = await bridge("run", { notebook: notebook.id, source: entry.text });
        } catch (error) { entry.output = { text: error.message }; }
        runningCells.delete(entry.id);
        const owner = notebook.pages.find(page => page.blocks.includes(entry));
        if (!owner) return;
        document.getElementById(entry.id)?.dispatchEvent(new Event("runComplete"));
        scheduleFlow(owner);
        save();
      });
      run.disabled = runningCells.has(entry.id);
      if (run.disabled) run.textContent = "Running…";
      cell.addEventListener("runComplete", () => {
        outputFor(entry, cell);
        run.disabled = false;
        run.textContent = "Run";
      });
      area.oninput = () => {
        entry.text = area.value;
        paintPython(colours, area.value);
        resize(area);
        scheduleFlow(sheet);
        save();
      };
      area.onscroll = () => { colours.scrollTop = area.scrollTop; colours.scrollLeft = area.scrollLeft; };
      area.onkeydown = event => {
        if (event.key === "Enter" && event.shiftKey) { event.preventDefault(); run.click(); }
        if (event.key === "Escape") {
          event.preventDefault();
          if (!cell.nextElementSibling) checkpoint();
          focusEnd(cell.nextElementSibling || addAfter(entry, block(), cell), true);
          save();
        }
        if (event.key === "Backspace" && !area.value && !entry.output?.text && !entry.output?.images?.length) {
          event.preventDefault();
          checkpoint();
          const next = block();
          sheet.blocks.splice(indexOf(entry), 1, next);
          const el = makeBlock(next);
          cell.replaceWith(el);
          focusEnd(el); save();
        }
      };
      tools.append(node("span", "", "Python"), node("span", "push"), run);
      editor.append(colours, area);
      cell.append(tools, editor);
      outputFor(entry, cell);
      requestAnimationFrame(() => { if (area.isConnected) { resize(area); scheduleFlow(sheet); } });
      return cell;
    }
    const isTitle = entry.kind === "title";
    const el = node(isTitle ? "div" : entry.kind === "p" ? "div" : entry.kind, "editable" + (isTitle ? " page-title" : ""), entry.text);
    el.id = entry.id;
    el.contentEditable = isTitle ? "plaintext-only" : "true";
    if (!isTitle && entry.rich) el.innerHTML = safeNoteHTML(entry.rich);
    if (noteAlignments.includes(entry.align)) el.style.textAlign = entry.align;
    el.setAttribute("aria-label", isTitle ? "Page title" : entry.kind === "p" ? "Paragraph" : entry.kind === "h1" ? "Heading 1" : "Heading 2");
    function showList() {
      el.dataset.list = entry.list || "";
      el.dataset.marker = entry.listContinuation ? "" : entry.list === "number" ? entry.number + "." : entry.list === "bullet" ? "•" : "";
    }
    showList();
    el.onbeforeinput = event => {
      if (isTitle || event.isComposing || event.inputType !== "insertText" || !window.getSelection().isCollapsed) return;
      const color = noteColors[writingInk];
      if (canonicalColors.get(document.queryCommandValue("foreColor")) !== color) {
        document.execCommand("foreColor", false, color);
      }
    };
    el.oninput = () => { storeProse(entry, el); scheduleFlow(sheet); save(); };
    el.onpaste = event => {
      event.preventDefault();
      const html = !isTitle && event.clipboardData.getData("text/html");
      const plain = event.clipboardData.getData("text/plain");
      const rows = !isTitle && pastedTable(html, plain);
      if (rows) {
        const selection = window.getSelection();
        const range = selection.rangeCount && el.contains(selection.anchorNode) && el.contains(selection.focusNode)
          ? selection.getRangeAt(0).cloneRange() : null;
        offerTable(rows, () => {
          if (el.isConnected) insertTable(rows, el, range);
        }, () => {
          if (!el.isConnected) return;
          if (range) {
            el.focus();
            selection.removeAllRanges();
            selection.addRange(range);
          } else focusEnd(el);
          document.execCommand("insertText", false, plain || tableText(rows));
        });
        return;
      }
      const rich = html ? safeNoteHTML(html) : "";
      if (rich) document.execCommand("insertHTML", false, rich);
      else document.execCommand("insertText", false, plain);
    };
    el.onkeydown = event => {
      if (event.isComposing) return;
      const selection = window.getSelection();
      const point = selectionPoint();
      const previousKey = lastInkKey;
      lastInkKey = null;
      if (!isTitle && !event.repeat && !event.metaKey && !event.altKey && !event.ctrlKey &&
          !event.shiftKey && inkKeys[event.key] && selection.isCollapsed && point) {
        if (previousKey?.id === entry.id && previousKey.key === event.key &&
            performance.now() - previousKey.time <= 300 && point.offset === previousKey.offset + 1) {
          const range = document.createRange();
          range.setStart(...notePoint(el, previousKey.offset));
          range.setEnd(...notePoint(el, point.offset));
          if (range.toString() === event.key) {
            event.preventDefault();
            range.deleteContents();
            range.collapse(true);
            selection.removeAllRanges();
            selection.addRange(range);
            storeProse(entry, el);
            runNoteFormat(inkKeys[event.key]);
            scheduleFlow(sheet);
            save();
            return;
          }
        }
        lastInkKey = { id: entry.id, key: event.key, offset: point.offset, time: performance.now() };
      }
      const marker = !isTitle && entry.kind === "p" && !entry.list && event.key === " " &&
        selection.isCollapsed && point?.offset === noteLength(el) && /^(?:-|[1-9][0-9]{0,5}[.)])$/.test(entry.text)
        ? entry.text : "";
      if (marker) {
        event.preventDefault();
        checkpoint();
        entry.list = marker === "-" ? "bullet" : "number";
        if (entry.list === "number") entry.number = parseInt(marker, 10);
        el.replaceChildren();
        storeProse(entry, el);
        showList();
        focusEnd(el);
        save();
        return;
      }
      if (entry.list && ((event.key === "Enter" && !event.shiftKey && !entry.text.trim()) ||
          (event.key === "Backspace" && selection.isCollapsed && point?.offset === 0) ||
          (event.key === "Tab" && event.shiftKey))) {
        event.preventDefault();
        checkpoint();
        delete entry.list;
        delete entry.number;
        delete entry.listContinuation;
        showList();
        renumberList(notebook, entry);
        scheduleFlow(sheet);
        save();
        return;
      }
      if (!event.shiftKey && selection.isCollapsed && point &&
          ((event.key === "ArrowLeft" && point.offset === 0 && el.previousElementSibling) ||
           (event.key === "ArrowRight" && point.offset === noteLength(el) && el.nextElementSibling))) {
        event.preventDefault();
        const forward = event.key === "ArrowRight";
        focusEnd(forward ? el.nextElementSibling : el.previousElementSibling, forward);
        return;
      }
      const dimensions = !isTitle && /^\/t-(\d+)-(\d+)$/i.exec(el.innerText.trim());
      if (dimensions && [" ", "Enter"].includes(event.key)) {
        event.preventDefault();
        const rows = emptyTable(Number(dimensions[1]), Number(dimensions[2]));
        if (!rows) { message("Use 1–" + tableLimits.rows + " rows and 1–" + tableLimits.columns + " columns."); return; }
        const range = document.createRange();
        range.selectNodeContents(el);
        insertTable(rows, el, range);
        return;
      }
      const command = /^\/(c|l|h1|h2)$/i.exec(el.innerText.trim());
      if (!isTitle && command && [" ", "Enter"].includes(event.key)) {
        event.preventDefault();
        checkpoint();
        entry.kind = { c: "code", l: "latex", h1: "h1", h2: "h2" }[command[1].toLowerCase()];
        entry.text = "";
        delete entry.rich;
        delete entry.align;
        delete entry.list;
        delete entry.number;
        delete entry.listContinuation;
        const replacement = makeBlock(entry);
        el.replaceWith(replacement);
        if (replacement.classList.contains("cell") && (!replacement.nextElementSibling || replacement.nextElementSibling.classList.contains("cell"))) addAfter(entry, block(), replacement);
        focusEnd(replacement);
        save();
      } else if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        if (!selection.rangeCount) return;
        const cursor = selection.getRangeAt(0);
        if (!el.contains(cursor.startContainer) || !el.contains(cursor.endContainer)) return;
        checkpoint();
        const before = document.createRange(), after = document.createRange();
        before.selectNodeContents(el); before.setEnd(cursor.startContainer, cursor.startOffset);
        after.selectNodeContents(el); after.setStart(cursor.endContainer, cursor.endOffset);
        const tail = block("p", after.toString());
        const tailContent = node("div");
        tailContent.append(after.cloneContents());
        tail.rich = safeNoteHTML(tailContent.innerHTML);
        if (entry.align) tail.align = entry.align;
        if (entry.list) {
          tail.list = entry.list;
          if (entry.list === "number") tail.number = entry.number + 1;
        }
        el.replaceChildren(before.cloneContents());
        storeProse(entry, el);
        focusEnd(addAfter(entry, tail, el), true);
        if (tail.list === "number") renumberList(notebook, tail);
        save();
      } else if (event.key === "Backspace" && !isTitle && selection.isCollapsed && point?.offset === 0) {
        const previousSheet = notebook.pages[notebook.pages.indexOf(sheet) - 1];
        const previous = el.previousElementSibling || sheetEditors.get(previousSheet?.id)?.writing.lastElementChild;
        if (!previous) return;
        if (!previous.classList.contains("editable") && entry.text) {
          event.preventDefault();
          focusEnd(previous);
          return;
        }
        event.preventDefault();
        checkpoint();
        const owner = el.previousElementSibling ? sheet : previousSheet;
        const precedingEntry = previous.id === titleEntry.id ? titleEntry : owner?.blocks.find(item => item.id === previous.id);
        const joinOffset = precedingEntry?.text.length ?? 0;
        if (previous.classList.contains("editable") && precedingEntry) {
          if (precedingEntry === titleEntry) previous.append(document.createTextNode(entry.text));
          else previous.append(...el.childNodes);
          storeProse(precedingEntry, previous);
        }
        sheet.blocks.splice(indexOf(entry), 1);
        el.remove();
        if (previous.classList.contains("editable")) restorePoint({ id: previous.id, offset: joinOffset });
        else focusEnd(previous);
        scheduleFlow(owner);
        scheduleFlow(sheet);
        save();
      }
    };
    return el;
  }
  function renderBlocks() {
    writing.replaceChildren(...(sheet.continuation ? [] : [makeBlock(titleEntry)]), ...sheet.blocks.map(makeBlock));
  }
  sheetEditors.set(sheet.id, { writing, makeBlock, checkpoint, selectionPoint, restorePoint, storeProse, titleEntry, refreshContents, insertTable });
  renderBlocks();
  writing.onclick = event => {
    if (event.target !== writing) return;
    const next = [...writing.children].find(el => event.clientY < el.getBoundingClientRect().top);
    if (next?.classList.contains("cell")) {
      checkpoint();
      const paragraph = block();
      sheet.blocks.splice(sheet.blocks.findIndex(entry => entry.id === next.id), 0, paragraph);
      const el = makeBlock(paragraph);
      next.before(el);
      focusEnd(el);
      save();
      return;
    }
    if (next) { focusEnd(next, true); return; }
    const last = sheet.blocks.at(-1);
    if (!writing.lastElementChild) {
      checkpoint();
      const entry = block();
      sheet.blocks.push(entry);
      writing.append(makeBlock(entry));
      focusEnd(writing.lastElementChild);
      scheduleFlow(sheet);
      save();
    } else if (last?.kind === "p") focusEnd(writing.lastElementChild);
    else { checkpoint(); focusEnd(addAfter(last || titleEntry, block(), writing.lastElementChild)); save(); }
  };
  dictationTargets.set(sheet.id, () => {
    const active = document.activeElement;
    if (writing.contains(active) && active.matches(".equation-source textarea")) {
      const entry = sheet.blocks.find(item => item.id === active.closest(".cell").id);
      const { selectionStart, selectionEnd, value } = active;
      return spoken => {
        if (!active.isConnected || !entry) return;
        checkpoint();
        const start = active.value === value ? selectionStart : active.value.length;
        const end = active.value === value ? selectionEnd : start;
        const prefix = start && !/\s/.test(active.value[start - 1]) ? " " : "";
        active.setRangeText(prefix + spoken, start, end, "end");
        active.focus();
        active.dispatchEvent(new Event("input", { bubbles: true }));
      };
    }
    const last = sheet.blocks.at(-1);
    const point = selectionPoint();
    const existing = writing.contains(active) && active.classList.contains("editable") && active !== writing.firstElementChild
      ? sheet.blocks.find(entry => entry.id === active.id && entry.kind === "p") : last?.kind === "p" ? last : null;
    const original = existing?.text;
    const offset = existing && point?.id === existing.id ? point.offset : original?.length;
    return spoken => {
      checkpoint();
      const entry = existing && sheet.blocks.includes(existing) ? existing : null;
      if (!entry) {
        const tail = sheet.blocks.at(-1) || titleEntry;
        if (writing.lastElementChild) focusEnd(addAfter(tail, block("p", spoken), writing.lastElementChild));
        else {
          const entry = block("p", spoken);
          sheet.blocks.push(entry);
          writing.append(makeBlock(entry));
          focusEnd(writing.lastElementChild);
        }
      } else {
        const insertion = original === entry.text ? offset : entry.text.length;
        const before = entry.text.slice(0, insertion), after = entry.text.slice(insertion);
        const left = before && !/\s$/.test(before) ? " " : "";
        const right = after && !/^\s/.test(after) ? " " : "";
        const el = document.getElementById(entry.id);
        const range = document.createRange();
        range.setStart(...notePoint(el, insertion));
        range.collapse(true);
        range.insertNode(document.createTextNode(left + spoken + right));
        storeProse(entry, el);
        restorePoint({ id: entry.id, offset: before.length + left.length + spoken.length });
      }
      refreshContents();
      scheduleFlow(sheet);
      save();
    };
  });
  paper.append(writing, node("footer", "sheet-number", String(pageNumber)));
  main.append(paper);
  scheduleFlow(sheet);
  writing.addEventListener("input", refreshContents);
  writing.addEventListener("compositionstart", () => { composing = true; lastInkKey = null; });
  writing.addEventListener("compositionend", () => { composing = false; scheduleFlow(sheet); });
  writing.addEventListener("keydown", () => queueMicrotask(refreshContents));
}
function formatDictation(text) {
  const ordinals = ["firstly", "secondly", "thirdly", "fourthly", "fifthly", "sixthly"];
  const markers = [...text.matchAll(/(?:^|(?<=[.;!?,])\s+)(firstly|secondly|thirdly|fourthly|fifthly|sixthly)\b[,:]?\s*/gi)];
  if (markers.length < 2 ||
      markers.some((marker, index) => marker[1].toLowerCase() !== ordinals[index])) return text;
  const parts = markers.map((mark, index) => {
    const end = markers[index + 1]?.index ?? text.length;
    const item = text.slice(mark.index + mark[0].length, end).trim();
    return item ? (index + 1) + ". " + item[0].toUpperCase() + item.slice(1) : "";
  });
  if (!parts.every(Boolean)) return text;
  const intro = text.slice(0, markers[0].index).trimEnd();
  return (intro ? intro + "\n\n" : "") + parts.join("\n");
}

function voiceCommand(command, token) {
  native?.postMessage({ action: "dictate", command, id: token });
}

function closeVoice(cancel) {
  if (!voice) return;
  const session = voice;
  voice = null;
  if (cancel) voiceCommand("cancel", session.id);
  if (session.button?.isConnected) session.button.setAttribute("aria-pressed", "false");
  if (reducedMotion()) session.bubble.remove();
  else {
    const exit = session.bubble.animate([{ opacity: 1 }, { opacity: 0, transform: "translate(-50%, 6px) scale(.98)" }],
      { duration: 130, easing: "cubic-bezier(.2,0,0,1)" });
    exit.onfinish = () => session.bubble.remove();
  }
}

function toggleVoice(held = false) {
  if (voice) {
    if (!held && voice.phase !== "finishing") voiceCommand("stop", voice.id);
    return;
  }
  const notebook = activeBook();
  const current = document.activeElement?.closest(".paper")?.dataset.page || notebook?.current;
  const target = dictationTargets.get(current);
  if (!target || document.querySelector("dialog[open]")) {
    if (notebook) message("Open a writing page to dictate.");
    return;
  }
  const token = id();
  const bubble = node("section", "voice-bubble");
  bubble.setAttribute("aria-label", "Zote dictation");
  const preview = node("p", "voice-preview");
  const cue = node("span", "voice-status", "Getting ready…");
  cue.setAttribute("role", "status");
  const meter = node("span", "voice-meter");
  meter.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 5; i++) meter.append(node("i"));
  const cancel = button("×", () => closeVoice(true), "voice-action");
  cancel.setAttribute("aria-label", "Cancel dictation");
  const done = button("✓", () => voiceCommand("stop", token), "voice-action voice-done");
  done.setAttribute("aria-label", "Finish dictation");
  const controls = node("div", "voice-controls");
  controls.append(meter, cue, node("span", "push"), cancel, done);
  bubble.append(preview, controls);
  document.body.append(bubble);
  if (!reducedMotion()) bubble.animate([{ opacity: 0, transform: "translate(-50%, 10px) scale(.96)" },
    { opacity: 1, transform: "translate(-50%, 0) scale(1)" }], { duration: 180, easing: "cubic-bezier(.2,0,0,1)" });
  const trigger = bar.querySelector(".dictation-control");
  trigger?.setAttribute("aria-pressed", "true");
  voice = { id: token, bubble, cue, preview, meter, done, held, button: trigger, insert: target(), phase: "preparing" };
  voiceCommand("start", token);
}

window.voiceReleased = () => {
  if (voice?.held && voice.phase !== "finishing") voiceCommand("stop", voice.id);
};
window.voiceFn = pressed => {
  if (!pressed) { window.voiceReleased(); return; }
  if (!voice) toggleVoice(true);
};
function updateVoiceMeter(meter, value) {
  const level = Math.min(1, Math.max(0, Number(value) || 0));
  [...meter.children].forEach((bar, i) => {
    bar.style.transform = "scaleY(" + (0.2 + level * [0.45, 0.78, 1.15, 0.85, 0.55][i]) + ")";
  });
}
window.voiceUpdate = (token, phase, text) => {
  if (voice?.id !== token) return;
  if (phase === "level") {
    updateVoiceMeter(voice.meter, text);
    return;
  }
  if (phase === "partial") {
    if (text && text !== voice.preview.textContent) {
      voice.preview.textContent = text;
      voice.preview.scrollTop = voice.preview.scrollHeight;
    }
    return;
  }
  voice.phase = phase;
  if (phase === "listening") voice.cue.textContent = voice.held ? "Listening · Release Fn to finish" : "Listening";
  if (phase === "finishing") {
    voice.cue.textContent = "Finishing…";
    updateVoiceMeter(voice.meter, 0);
    voice.done.disabled = true;
  }
  if (phase === "done") {
    const insert = voice.insert;
    closeVoice(false);
    if (text) insert(formatDictation(text)); else message("No speech detected");
  }
  if (phase === "cancelled" || phase === "error") {
    closeVoice(false);
    if (phase === "error") message(text, true);
  }
};
window.editHistory = redo => {
  const edit = activeEditHistory();
  if (edit) edit(redo);
  else document.execCommand(redo ? "redo" : "undo");
};
window.menuCommand = async (action, format) => {
  if (document.querySelector("dialog[open]")) return;
  const notebook = activeBook();
  try {
    if (action === "new") promptNewNotebook();
    else if (action === "save") {
      await save(true);
      message("Saved");
    } else if (notebook) {
      switch (action) {
        case "saveAs": {
          const data = JSON.stringify({ format: "zote-notebook", version: 1, notebook }, null, 2);
          const filename = await bridge("saveCopy", { title: bookTitle(notebook), data });
          if (filename) message("Saved " + filename);
          break;
        }
        case "shelf": showShelf(); break;
        case "cover": go(notebook); break;
        case "export": await exportNotebook(notebook, format); break;
        case "zoomIn":
        case "zoomOut":
        case "actualSize":
          window.dispatchEvent(new CustomEvent("notebookZoom", {
            detail: { zoomIn: 1, zoomOut: -1, actualSize: 0 }[action]
          }));
          break;
      }
    }
  } catch (error) { message(error.message, true); }
};

function readNotebookCopy(raw) {
  const invalid = () => Error("This file isn’t a supported Zote notebook.");
  let document;
  try { document = JSON.parse(raw); } catch { throw invalid(); }
  const source = document?.notebook;
  if (document?.format !== "zote-notebook" || document.version !== 1 ||
      typeof source?.title !== "string" || !Array.isArray(source.pages)) throw invalid();
  const notebook = book(source.title);
  notebook.h2 = source.h2 === true;
  notebook.pageNumbers = source.pageNumbers !== false;
  notebook.thumbnails = source.thumbnails === true;
  if (Number.isFinite(source.zoom)) notebook.zoom = Math.max(0.5, Math.min(source.zoom, 2.5));
  for (const sheet of source.pages) {
    if (typeof sheet?.id !== "string" || typeof sheet.title !== "string" ||
        !Array.isArray(sheet.blocks)) throw invalid();
    const copy = {
      ...page(), title: sheet.title, continuation: sheet.continuation === true,
      paper: ["lines", "grid"].includes(sheet.paper) ? sheet.paper : "blank",
      position: sheet.position === "landscape" ? "landscape" : "portrait",
      blocks: sheet.blocks.map(entry => {
        if (!["p", "h1", "h2", "code", "latex", "table"].includes(entry?.kind) || typeof entry.text !== "string") throw invalid();
        const item = block(entry.kind, entry.text);
        if (entry.kind === "table") {
          item.rows = tableRows(entry.rows);
          if (!item.rows) throw invalid();
          item.text = tableText(item.rows);
        }
        if (["p", "h1", "h2"].includes(entry.kind)) {
          if (typeof entry.rich === "string") item.rich = safeNoteHTML(entry.rich);
          if (noteAlignments.includes(entry.align)) item.align = entry.align;
          if (entry.kind === "p" && entry.list === "bullet") item.list = entry.list;
          if (entry.kind === "p" && entry.listContinuation === true) item.listContinuation = true;
          if (entry.kind === "p" && entry.list === "number" && Number.isSafeInteger(entry.number) && entry.number > 0) {
            item.list = entry.list;
            item.number = entry.number;
          }
        }
        if (entry.kind === "latex" && typeof entry.latex === "string" && !forbiddenMathCommand.test(entry.latex)) {
          item.latex = entry.latex;
        }
        if (entry.kind === "code" && entry.output) {
          item.output = {
            text: typeof entry.output.text === "string" ? entry.output.text : "",
            images: Array.isArray(entry.output.images)
              ? entry.output.images.filter(image => typeof image === "string" && /^[A-Za-z0-9+/=]+$/.test(image))
              : []
          };
        }
        return item;
      })
    };
    if (sheet.id === source.current) notebook.current = copy.id;
    notebook.pages.push(copy);
  }
  return notebook;
}
window.openNotebookCopy = async raw => {
  try {
    const notebook = readNotebookCopy(raw);
    state.books.push(notebook);
    await go(notebook, notebook.current, null, true);
    message("Opened " + bookTitle(notebook));
  } catch (error) { message(error.message, true); }
};
document.addEventListener("keydown", event => {
  if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z" || !activeEditHistory()) return;
  event.preventDefault();
  window.editHistory(event.shiftKey);
});
async function exportNotebook(notebook, ext) {
  const result = await bridge("export", { ext, title: notebook.title, ...exportsFor(notebook, ext) });
  if (result) message("Exported " + result);
}
function exportsFor(notebook, ext) {
  const escape = value => String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
  const markdown = ext === "md";
  const fence = String.fromCharCode(96).repeat(3);
  const heading = (value, size) => (markdown ? "#".repeat(size) + " " : "") + value;
  const plain = [heading(notebook.title, 1)];
  const contents = [];
  const cover = [{ kind: "title", text: notebook.title }];
  const sections = [{ position: "portrait", blocks: cover }];
  let html = "<!doctype html><html><head><meta charset='utf-8'><style>body{font:12pt -apple-system,sans-serif}h1,h2,h3{break-after:avoid}p,pre{white-space:pre-wrap;overflow-wrap:anywhere}img{max-width:100%}pre{font:10pt Menlo,monospace}section{break-before:page;page-break-before:always}table{border-collapse:collapse}td{border:1px solid #000;background:#fff;color:#000;padding:4px 7px;white-space:pre-wrap}</style></head><body><h1>" + escape(notebook.title) + "</h1>";
  for (const entry of contentsFor(notebook)) {
    const text = entry.text + (numbered(notebook) ? "  " + entry.range : "");
    contents.push("<p>" + (entry.kind === "h2" ? "&nbsp;&nbsp;" : "") + escape(text) + "</p>");
    cover.push({ kind: entry.kind === "h2" ? "p" : "h2", text });
  }
  if (!contents.length) { contents.push("<p>–</p>"); cover.push({ kind: "p", text: "–" }); }
  html += contents.join("");
  for (const sheet of notebook.pages) {
    const pdfBlocks = sheet.continuation ? [] : [{ kind: "title", text: sheet.title }];
    sections.push({ position: sheet.position, blocks: pdfBlocks });
    if (!sheet.continuation) plain.push(heading(sheet.title, 2));
    html += "<section>" + (sheet.continuation ? "" : "<h2>" + escape(sheet.title) + "</h2>");
    for (const entry of sheet.blocks) {
      if (entry.kind === "table") {
        const rows = tableRows(entry.rows) || [[""]];
        const markup = "<table>" + rows.map(row => "<tr>" + row.map(value =>
          "<td>" + escape(value).replaceAll("\n", "<br>") + "</td>").join("") + "</tr>").join("") + "</table>";
        plain.push(markdown ? markup : tableText(rows));
        html += markup;
        pdfBlocks.push({ kind: "code", text: tableText(rows) });
      } else if (entry.kind === "code") {
        pdfBlocks.push({ kind: "code", text: entry.text });
        if (entry.output?.text) pdfBlocks.push({ kind: "code", text: entry.output.text });
        for (const image of entry.output?.images || []) pdfBlocks.push({ kind: "image", text: image });
        let wrapper = fence;
        while (entry.text.includes(wrapper) || entry.output?.text?.includes(wrapper)) wrapper += fence[0];
        plain.push(markdown ? wrapper + "python\n" + entry.text + "\n" + wrapper : entry.text);
        html += "<pre>" + escape(entry.text) + "</pre>";
        if (entry.output?.text) {
          plain.push(markdown ? wrapper + "\n" + entry.output.text + "\n" + wrapper : entry.output.text);
          html += "<pre>" + escape(entry.output.text) + "</pre>";
        }
        for (const image of entry.output?.images || []) if (/^[A-Za-z0-9+/=]+$/.test(image)) html += "<img alt='Python figure' src='data:image/png;base64," + image + "'>";
      } else if (entry.kind === "latex") {
        const latex = entry.latex || entry.text;
        const text = markdown ? "$$\n" + latex + "\n$$" : latex;
        pdfBlocks.push({ kind: "code", text: latex });
        plain.push(text);
        html += "<p style='text-align:center'>" + escape(latex) + "</p>";
      } else {
        const marker = entry.listContinuation ? "" : entry.list === "bullet" ? "- " : entry.list === "number" ? entry.number + ". " : "";
        pdfBlocks.push({ kind: entry.kind, text: marker + entry.text });
        const size = entry.kind === "h1" ? 3 : entry.kind === "h2" ? 4 : 0;
        const element = size ? "h" + size : "p";
        plain.push(size ? heading(entry.text, size) : marker + entry.text);
        const align = noteAlignments.includes(entry.align) ? " style='text-align:" + entry.align + "'" : "";
        const rich = entry.rich ? safeNoteHTML(entry.rich) : "";
        if (markdown && (rich || align)) plain[plain.length - 1] = "<" + element + align + ">" + marker + (rich || escape(entry.text)) + "</" + element + ">";
        html += "<" + element + align + ">" + marker + (rich || escape(entry.text)) + "</" + element + ">";
      }
    }
    html += "</section>";
  }
  return { text: plain.join("\n\n") + "\n", html: html + "</body></html>", sections };
}
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && voice) {
    event.preventDefault();
    event.stopPropagation();
    closeVoice(true);
    return;
  }
  if (event.code === "KeyD" && event.altKey && event.shiftKey && !event.metaKey && !event.ctrlKey && !event.repeat) {
    event.preventDefault();
    toggleVoice();
  }
  if (event.key === "Escape") bar.querySelectorAll("details[open]").forEach(el => { el.open = false; el.querySelector("summary").focus(); });
}, true);
bridge("load").then(raw => {
  if (raw) state = JSON.parse(raw);
  render();
  if (activeBook()?.current) sheetElement(activeBook().current)?.scrollIntoView({ block: "start", inline: "nearest", behavior: "instant" });
}).catch(error => message(error.message, true));
