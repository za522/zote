"use strict";

function moveSelectedPages(pages, selected, target, after) {
  if (selected.has(target)) return pages;
  const moving = pages.filter(page => selected.has(page.id));
  const remaining = pages.filter(page => !selected.has(page.id));
  const index = remaining.findIndex(page => page.id === target);
  if (!moving.length || index < 0) return pages;
  remaining.splice(index + Number(after), 0, ...moving);
  return remaining.every((page, index) => page === pages[index]) ? pages : remaining;
}

function mountThumbnails(notebook, tools, refreshContents, signal) {
  const title = node("strong", "", "Pages");
  const list = node("div", "thumbnail-list");
  const heading = node("div", "thumbnail-header");
  const selected = new Set();
  let anchor, dragIds, dropRow;
  let rows = new Map();
  let order = [];
  const remove = button("Delete", deleteSelected, "delete-pages");
  const toggle = button("Pages", () => {
    notebook.thumbnails = sidebar.hidden;
    show();
    save();
  }, "thumbnail-toggle");
  toggle.setAttribute("aria-controls", sidebar.id);
  tools.insertBefore(toggle, tools.querySelector(".current-title"));
  heading.append(title, remove);
  sidebar.append(heading, list);
  show();

  function show() {
    sidebar.hidden = !notebook.thumbnails;
    toggle.setAttribute("aria-expanded", String(!sidebar.hidden));
    if (!sidebar.hidden) refresh();
    window.dispatchEvent(new Event("resize"));
  }

  function updateSelection() {
    for (const [id, row] of rows) {
      row.setAttribute("aria-pressed", String(selected.has(id)));
      if (notebook.current === id) row.setAttribute("aria-current", "page");
      else row.removeAttribute("aria-current");
    }
    remove.disabled = !selected.size;
    remove.textContent = selected.size > 1 ? "Delete " + selected.size : "Delete";
  }

  function choose(id, event) {
    if (event.shiftKey && anchor) {
      const first = order.indexOf(anchor);
      const last = order.indexOf(id);
      selected.clear();
      order.slice(Math.min(first, last), Math.max(first, last) + 1).forEach(id => selected.add(id));
    } else {
      if (event.metaKey || event.ctrlKey) {
        if (selected.has(id)) selected.delete(id);
        else selected.add(id);
      } else {
        selected.clear();
        selected.add(id);
      }
      anchor = id;
    }
    go(notebook, id);
    updateSelection();
  }

  function setPages(next, destination) {
    if (next === notebook.pages) return;
    const previous = notebook.pages;
    const keep = new Set(next.map(page => page.id));
    const editor = sheetEditors.get(notebook.current) || sheetEditors.values().next().value;
    editor?.checkpoint();
    for (const page of previous) {
      if (keep.has(page.id)) continue;
      sheetElement(page.id).remove();
      visibleHistories.delete("sheet-" + page.id);
      sheetEditors.delete(page.id);
      dictationTargets.delete(page.id);
      dirtySheets.delete(page.id);
      selected.delete(page.id);
    }
    notebook.pages = next;
    let preceding = sheetElement(null);
    next.forEach((page, index) => {
      const paper = sheetElement(page.id);
      if (preceding.nextElementSibling !== paper) preceding.after(paper);
      paper.querySelector(".sheet-number").textContent = String(index + 1);
      preceding = paper;
    });
    if (!keep.has(anchor)) anchor = null;
    window.dispatchEvent(new Event("resize"));
    go(notebook, destination);
    refreshContents();
    rows.get(destination)?.focus({ preventScroll: true });
  }

  function deleteSelected() {
    if (!selected.size) return;
    const old = notebook.pages;
    const nearby = old.findIndex(page => selected.has(page.id));
    const next = old.filter(page => !selected.has(page.id));
    const count = old.length - next.length;
    const destination = next.find(page => page.id === notebook.current)
      || next[Math.min(nearby, next.length - 1)];
    setPages(next, destination?.id || null);
    if (!destination) toggle.focus({ preventScroll: true });
    message(count === 1 ? "Page deleted · ⌘Z to undo" : count + " pages deleted · ⌘Z to undo");
  }

  function clearDrop() {
    dropRow?.removeAttribute("data-drop");
    dropRow = null;
  }

  function makeRow(id) {
    const row = button("", event => choose(id, event), "thumbnail-row");
    row.draggable = true;
    row.append(node("div", "thumbnail-sheet"), node("span", "thumbnail-label"));
    row.addEventListener("dragstart", event => {
      dragIds = selected.has(id) ? new Set(selected) : new Set([id]);
      if (!selected.has(id)) {
        selected.clear();
        selected.add(id);
        anchor = id;
        updateSelection();
      }
      event.dataTransfer.setData("text/plain", id);
      event.dataTransfer.effectAllowed = "move";
    });
    row.addEventListener("dragover", event => {
      if (!dragIds || dragIds.has(id)) { clearDrop(); return; }
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      clearDrop();
      dropRow = row;
      const bounds = row.getBoundingClientRect();
      row.dataset.drop = event.clientY > bounds.top + bounds.height / 2 ? "after" : "before";
    });
    row.addEventListener("drop", event => {
      if (!dragIds || dropRow !== row) return;
      event.preventDefault();
      const next = moveSelectedPages(notebook.pages, dragIds, id, row.dataset.drop === "after");
      const moved = [...dragIds][0];
      clearDrop();
      dragIds = null;
      setPages(next, moved);
    });
    row.addEventListener("dragend", () => { clearDrop(); dragIds = null; });
    return row;
  }

  function refresh() {
    if (sidebar.hidden) return;
    const nextOrder = notebook.pages.map(page => page.id);
    const changed = order.length !== nextOrder.length || order.some((id, index) => id !== nextOrder[index]);
    const before = new Map();
    if (changed && !reducedMotion()) {
      for (const [id, row] of rows) before.set(id, row.getBoundingClientRect().top);
    }
    const nextRows = new Map();
    for (const [index, page] of notebook.pages.entries()) {
      const row = rows.get(page.id) || makeRow(page.id);
      const heading = page.blocks.find(block => (block.kind === "h1" || block.kind === "h2") && block.text.trim());
      const name = page.title.trim() && page.title !== "Untitled page" ? page.title.trim() : heading?.text.trim() || "";
      const lines = page.blocks.filter(block => block.text.trim()).slice(0, 6);
      const signature = JSON.stringify([page.position, page.paper, name, lines.map(block => [block.kind, block.text.slice(0, 68)])]);
      if (row.dataset.preview !== signature) {
        row.dataset.preview = signature;
        const preview = row.firstElementChild;
        preview.className = "thumbnail-sheet " + page.position + " " + page.paper;
        preview.replaceChildren(...(name ? [node("strong", "", name)] : []));
        for (const block of lines) {
          if (block === heading && name === heading.text.trim()) continue;
          preview.append(node("span", "thumbnail-line " + block.kind, block.text.slice(0, 68)));
        }
      }
      row.lastElementChild.textContent = name ? (index + 1) + " · " + name : "Page " + (index + 1);
      row.setAttribute("aria-label", "Page " + (index + 1) + (name ? ", " + name : ""));
      nextRows.set(page.id, row);
    }
    if (changed) {
      const focused = document.activeElement;
      for (const [id, row] of rows) if (!nextRows.has(id)) row.remove();
      let preceding = null;
      for (const row of nextRows.values()) {
        if (preceding ? preceding.nextElementSibling !== row : list.firstElementChild !== row) {
          if (preceding) preceding.after(row); else list.prepend(row);
        }
        preceding = row;
      }
      if ([...nextRows.values()].includes(focused)) focused.focus({ preventScroll: true });
      for (const [id, row] of nextRows) {
        const old = before.get(id);
        if (old === undefined) continue;
        const shift = old - row.getBoundingClientRect().top;
        if (shift) row.animate([{ transform: "translateY(" + shift + "px)" }, { transform: "none" }],
          { duration: 190, easing: "ease-out" });
      }
    }
    rows = nextRows;
    order = nextOrder;
    updateSelection();
  }

  list.addEventListener("keydown", event => {
    const id = [...rows].find(([, row]) => row === event.target)?.[0];
    if (!id) return;
    if (event.key === "Delete" || event.key === "Backspace") {
      if (!selected.size) selected.add(id);
      event.preventDefault();
      deleteSelected();
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      const forward = event.key === "ArrowDown";
      const target = order[order.indexOf(id) + (forward ? 1 : -1)];
      if (!target) return;
      event.preventDefault();
      if (event.altKey) setPages(moveSelectedPages(notebook.pages, new Set([id]), target, forward), id);
      else rows.get(target)?.focus();
    }
  }, { signal });
  return { refresh };
}
