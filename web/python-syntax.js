"use strict";

const pythonKeywords = new Set(("and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield").split(" "));
const pythonBuiltins = new Set(("abs all any bool callable chr dict enumerate filter float format frozenset getattr hasattr int isinstance len list map max min next object open print range repr reversed round set sorted str sum super tuple type vars zip Exception ValueError").split(" "));
const pythonLexeme = /#[^\r\n]*|(?:[rRuUbBfFtT]{1,2})?(?:"""(?:\\[\s\S]|(?!"{3})[^\\])*(?:"""|$)|'''(?:\\[\s\S]|(?!'{3})[^\\])*(?:'''|$)|"(?:\\[^\r\n]|[^"\\\r\n])*"?|'(?:\\[^\r\n]|[^'\\\r\n])*'?)|(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.[\d_]+)(?:[eE][+-]?[\d_]+)?[jJ]?)|[\p{ID_Start}_][\p{ID_Continue}]*|[ \t\f]+|\r?\n|==|!=|<=|>=|:=|\+=|-=|\*=|\/=|[\s\S]/gu;
const pythonName = /^[\p{ID_Start}_][\p{ID_Continue}]*$/u;

function pythonTokens(source) {
  const tokens = source.match(pythonLexeme) || [];
  const after = [];
  let following = "";
  for (let i = tokens.length - 1; i >= 0; i--) {
    after[i] = following;
    if (!/^[ \t\f]+$/.test(tokens[i])) following = tokens[i];
  }
  let previous = "", importing = false, nesting = 0;
  return tokens.map((text, i) => {
    let kind = "";
    if (/^\r?\n$/.test(text)) {
      if (!nesting && previous !== "\\") importing = false;
    } else if (text === ";") importing = false;
    else if ("([{".includes(text)) nesting++;
    else if (")]}".includes(text)) nesting = Math.max(0, nesting - 1);
    else if (text.startsWith("#")) kind = "comment";
    else if (/^[rRuUbBfFtT]{0,2}["']/.test(text)) kind = "string";
    else if (/^(?:\d|\.\d)/.test(text)) kind = "number";
    else if (pythonName.test(text)) {
      if (text === "from" || text === "import") importing = true;
      if (pythonKeywords.has(text)) kind = "keyword";
      else if (["None", "True", "False"].includes(text)) kind = "constant";
      else if (importing) kind = previous === "as" ? "binding" : "module";
      else if (previous === "def" || previous === "class") kind = "definition";
      else if (["=", ":=", "+=", "-=", "*=", "/="].includes(after[i]) && previous !== ".") kind = "binding";
      else if (pythonBuiltins.has(text) && previous !== ".") kind = "builtin";
      else if (after[i] === "(") kind = "call";
    }
    if (!/^\s+$/.test(text) && kind !== "comment") previous = text;
    if (/^\r?\n$/.test(text)) previous = "";
    return { text, kind };
  });
}

function paintPython(layer, source) {
  const fragment = document.createDocumentFragment();
  for (const { text, kind } of pythonTokens(source)) {
    if (!kind) { fragment.append(text); continue; }
    const span = document.createElement("span");
    span.className = "py-" + kind;
    span.textContent = text;
    fragment.append(span);
  }
  if (!source || source.endsWith("\n")) fragment.append("\u200b");
  layer.replaceChildren(fragment);
}
