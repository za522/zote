"use strict";

const tableLimits = { rows: 400, columns: 32 };

function tableRows(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > tableLimits.rows) return null;
  if (!rows.every(row => Array.isArray(row) && row.length <= tableLimits.columns &&
      row.every(value => typeof value === "string"))) return null;
  const width = Math.max(...rows.map(row => row.length));
  return width ? rows.map(row => [...row, ...Array(width - row.length).fill("")]) : null;
}

function emptyTable(rows, columns) {
  if (!Number.isInteger(rows) || !Number.isInteger(columns) ||
      rows < 1 || rows > tableLimits.rows || columns < 1 || columns > tableLimits.columns) return null;
  return Array.from({ length: rows }, () => Array(columns).fill(""));
}

function delimitedRows(text, delimiter) {
  const rows = [];
  let row = [], value = "", quoted = false;
  for (let index = 0; index < text.length; index++) {
    const key = text[index];
    if (quoted) {
      if (key === '"' && text[index + 1] === '"') { value += '"'; index++; }
      else if (key === '"') quoted = false;
      else value += key;
    } else if (key === '"' && !value) quoted = true;
    else if (key === delimiter) { row.push(value); value = ""; }
    else if (key === "\n") {
      row.push(value);
      rows.push(row);
      if (rows.length > tableLimits.rows || row.length > tableLimits.columns) return null;
      value = "";
      row = [];
    } else value += key;
  }
  if (quoted) return null;
  if (row.length || value) rows.push([...row, value]);
  return rows;
}

function pastedTable(html, plain) {
  if (html && /<table[\s>]/i.test(html)) {
    const content = document.createElement("template");
    content.innerHTML = html;
    const table = content.content.querySelector("table");
    if (table && table.rows.length <= tableLimits.rows) {
      const rows = [...table.rows].map(() => []);
      for (let index = 0; index < rows.length; index++) {
        let column = 0;
        for (const cell of table.rows[index].cells) {
          while (rows[index][column] !== undefined) column++;
          const width = cell.colSpan || 1;
          if (column + width > tableLimits.columns) return null;
          const height = Math.min(cell.rowSpan || 1, rows.length - index);
          cell.querySelectorAll("script,style,template,table").forEach(element => element.remove());
          cell.querySelectorAll("br").forEach(br => br.replaceWith("\n"));
          cell.querySelectorAll("p, div, li").forEach(block => block.after("\n"));
          rows[index][column] = cell.textContent.trim();
          for (let down = 0; down < height; down++) {
            for (let across = 0; across < width; across++) {
              if (down || across) rows[index + down][column + across] ??= "";
            }
          }
          column += width;
        }
      }
      const result = tableRows(rows.map(row => Array.from(row, cell => cell ?? "")));
      if (result) return result;
    }
  }

  const text = plain.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/^\n+|\n+$/g, "")
    .replace(/^```(?:markdown|md|tsv|csv)?[ \t]*\n([\s\S]*)\n```[ \t]*$/i, "$1");
  if (text.includes("\t")) {
    const rows = delimitedRows(text, "\t");
    if (rows?.length && rows.every(row => row.length >= 2)) return tableRows(rows);
  }

  const lines = text.split("\n");
  if (lines.length >= 2 && lines.every(line => line.includes("|"))) {
    const rows = lines.map(line => line.trim().replace(/^\||(?<!\\)\|$/g, "")
      .split(/(?<!\\)\|/).map(cell => cell.trim().replaceAll("\\|", "|")));
    const separator = rows[1].length === rows[0].length && rows[1].every(cell => /^:?-{3,}:?$/.test(cell));
    if (rows.every(row => row.length >= 2 && row.length === rows[0].length) &&
        (separator || lines.every(line => /^\s*\|.*\|\s*$/.test(line)))) {
      if (separator) rows.splice(1, 1);
      return tableRows(rows);
    }
  }

  for (const delimiter of [",", ";"]) {
    if (!text.includes(delimiter) || !text.includes("\n")) continue;
    const rows = delimitedRows(text, delimiter);
    if (rows?.length >= 2 && rows[0].length >= 2 && rows.every(row => row.length === rows[0].length)) {
      return tableRows(rows);
    }
  }
  return null;
}

function offerTable(rows, convert, pasteText) {
  const dialog = node("dialog", "naming-dialog");
  const content = node("div", "new-notebook");
  const title = node("h2", "", "Convert to a table?");
  title.id = "convert-table-title";
  dialog.setAttribute("aria-labelledby", title.id);
  const actions = node("div", "dialog-actions");
  let action;
  const plain = button("Paste as text", () => { action = pasteText; dialog.close(); });
  const table = button("Convert to table", () => { action = convert; dialog.close(); }, "primary");
  actions.append(plain, table);
  content.append(title, node("p", "", rows.length + " rows × " + rows[0].length + " columns"), actions);
  dialog.append(content);
  dialog.addEventListener("close", () => { dialog.remove(); action?.(); }, { once: true });
  main.append(dialog);
  dialog.showModal();
  table.focus();
}

function mountTablePicker(tools, getInsertion, signal) {
  const size = 8;
  const details = node("details", "table-picker");
  const summary = node("summary", "", "Table");
  const panel = node("div", "menu table-picker-menu");
  const label = node("div", "table-picker-size", "1 × 1");
  const grid = node("div", "table-picker-grid");
  grid.setAttribute("role", "group");
  grid.setAttribute("aria-label", "Choose table size");
  const squares = [];
  let start;

  function highlight(index) {
    const rows = Math.floor(index / size) + 1, columns = index % size + 1;
    label.textContent = rows + " × " + columns;
    squares.forEach((square, index) => {
      square.classList.toggle("filled", Math.floor(index / size) < rows && index % size < columns);
    });
    return [rows, columns];
  }
  function pick(index) {
    if (!details.open) return;
    const dimensions = highlight(index);
    details.open = false;
    const insert = start || getInsertion();
    start = null;
    insert(emptyTable(...dimensions));
  }
  for (let index = 0; index < size * size; index++) {
    const square = button("", () => pick(index), "table-picker-square");
    square.dataset.index = String(index);
    square.tabIndex = index === 0 ? 0 : -1;
    square.setAttribute("aria-label", (Math.floor(index / size) + 1) + " rows, " + (index % size + 1) + " columns");
    square.addEventListener("focus", () => highlight(index));
    square.addEventListener("pointerenter", () => highlight(index));
    square.addEventListener("keydown", event => {
      const step = { ArrowUp: -size, ArrowDown: size, ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!step) return;
      event.preventDefault();
      squares[Math.max(0, Math.min(squares.length - 1, index + step))].focus();
    });
    squares.push(square);
    grid.append(square);
  }
  let pointer;
  function indexAt(event) {
    const square = document.elementFromPoint(event.clientX, event.clientY)?.closest(".table-picker-square");
    return square && grid.contains(square) ? Number(square.dataset.index) : null;
  }
  grid.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    const index = indexAt(event);
    if (index === null) return;
    event.preventDefault();
    pointer = event.pointerId;
    grid.setPointerCapture(pointer);
    highlight(index);
  });
  grid.addEventListener("pointermove", event => {
    if (pointer !== event.pointerId) return;
    const index = indexAt(event);
    if (index !== null) highlight(index);
  });
  grid.addEventListener("pointerup", event => {
    if (pointer !== event.pointerId) return;
    pointer = null;
    const index = indexAt(event);
    if (index !== null) pick(index);
  });
  grid.addEventListener("lostpointercapture", () => { pointer = null; });
  summary.addEventListener("pointerdown", () => { if (!details.open) start = getInsertion(); });
  summary.addEventListener("keydown", event => {
    if (!details.open && [" ", "Enter"].includes(event.key)) start = getInsertion();
  });
  details.addEventListener("toggle", () => {
    if (details.open) {
      start ||= getInsertion();
      highlight(0);
    } else start = null;
  });
  document.addEventListener("pointerdown", event => {
    if (details.open && !details.contains(event.target)) details.open = false;
  }, { signal });
  panel.append(label, grid);
  details.append(summary, panel);
  tools.append(details);
}

function tableText(rows) {
  return rows.map(row => row.map(value => /[\t\n\r"]/.test(value)
    ? '"' + value.replaceAll('"', '""') + '"' : value).join("\t")).join("\n");
}
