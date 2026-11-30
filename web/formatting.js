"use strict";

const noteColors = { black: "#161616", blue: "#2665b8", red: "#bd4050", green: "#25804d" };
const inkKeys = { i: "black", o: "blue", p: "red", "[": "green" };
const canonicalColors = new Map();
const colorSample = document.createElement("span");
// Preserve ink in notebooks written with the original palette.
for (const [input, output] of [
  ...Object.values(noteColors).map(color => [color, color]),
  ["#174f9b", noteColors.blue],
  ["#a33843", noteColors.red]
]) {
  colorSample.style.color = input;
  canonicalColors.set(input, output);
  canonicalColors.set(colorSample.style.color, output);
}
const noteAlignments = ["left", "center", "right"];
const formatNames = { bold: "Bold", italic: "Italic", underline: "Underline", left: "Align left", center: "Center", right: "Align right" };

function safeNoteHTML(html) {
  const input = document.createElement("template");
  input.innerHTML = html;
  const result = document.createElement("div");
  function copy(source, target) {
    if (source.nodeType === Node.TEXT_NODE) {
      target.append(document.createTextNode(source.data));
      return;
    }
    const tag = source.tagName;
    if (!tag || ["SCRIPT", "STYLE", "IFRAME", "OBJECT", "SVG", "MATH"].includes(tag)) return;
    if (tag === "BR") { target.append(document.createElement("br")); return; }
    if (["DIV", "P", "LI"].includes(tag) && target.childNodes.length) target.append(document.createElement("br"));
    const style = source.style;
    const wrappers = [];
    if (["B", "STRONG"].includes(tag) || /^(bold|[6-9]00)$/.test(style?.fontWeight)) wrappers.push("b");
    if (["I", "EM"].includes(tag) || style?.fontStyle === "italic") wrappers.push("i");
    if (tag === "U" || /underline/.test(style?.textDecorationLine || style?.textDecoration)) wrappers.push("u");
    for (const wrapper of wrappers) {
      const child = document.createElement(wrapper);
      target.append(child);
      target = child;
    }
    const color = style?.color || source.getAttribute("color");
    if (color) {
      const canonical = canonicalColors.get(color.toLowerCase());
      if (canonical) {
        const child = document.createElement("span");
        child.style.color = canonical;
        target.append(child);
        target = child;
      }
    }
    for (const child of source.childNodes) copy(child, target);
  }
  for (const child of input.content.childNodes) copy(child, result);
  return result.innerHTML;
}

function noteLength(fragment) {
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let length = 0;
  while (walker.nextNode()) {
    const item = walker.currentNode;
    length += item.nodeType === Node.TEXT_NODE ? item.length : item.tagName === "BR" ? 1 : 0;
  }
  return length;
}

function notePoint(element, offset) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  while (walker.nextNode()) {
    const item = walker.currentNode;
    if (item.nodeType === Node.TEXT_NODE) {
      if (offset <= item.length) return [item, offset];
      offset -= item.length;
    } else if (item.tagName === "BR") {
      if (offset <= 1) return [item.parentNode, Array.prototype.indexOf.call(item.parentNode.childNodes, item) + offset];
      offset--;
    }
  }
  return [element, element.childNodes.length];
}

function mountFormatting(toolbar) {
  const commands = [
    ["bold", "B"], ["italic", "I"], ["underline", "U"],
    ["left", "≡"], ["center", "≡"], ["right", "≡"],
    ...Object.keys(noteColors).map(color => [color, ""])
  ];
  toolbar.replaceChildren();
  for (const [command, label] of commands) {
    const control = button(label, () => runNoteFormat(command), "format-" + command);
    const name = formatNames[command] || command[0].toUpperCase() + command.slice(1) + " ink";
    control.setAttribute("aria-label", name);
    const shortcut = Object.keys(inkKeys).find(key => inkKeys[key] === command);
    if (shortcut) {
      control.classList.add("ink-swatch");
      const dot = node("span", "ink-dot");
      dot.setAttribute("aria-hidden", "true");
      control.append(dot);
      control.style.setProperty("--swatch", noteColors[command]);
      control.setAttribute("aria-pressed", String(command === writingInk));
    }
    control.title = shortcut ? name + " (" + shortcut.repeat(2) + ")" : name;
    control.addEventListener("mousedown", event => event.preventDefault());
    toolbar.append(control);
  }
}
