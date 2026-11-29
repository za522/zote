"use strict";

const MathField = customElements.get("math-field");
MathField.fontsDirectory = new URL("vendor/mathlive/fonts/", document.baseURI).href;
MathField.soundsDirectory = null;

const equationGreek = "alpha beta gamma delta epsilon theta lambda mu pi rho sigma tau phi psi omega".split(" ");
const equationNumbers = "zero one two three four five six seven eight nine ten".split(" ");
const equationFunctions = { ln: "ln", log: "log", sin: "sin", sine: "sin", cos: "cos", cosine: "cos", tan: "tan" };
const namedEquations = {
  "sample standard deviation": "s=\\sqrt{\\frac{\\sum_{i=1}^{n}(x_i-\\bar{x})^2}{n-1}}",
  "sample variance": "s^2=\\frac{\\sum_{i=1}^{n}(x_i-\\bar{x})^2}{n-1}",
  "standard error of the mean": "\\mathrm{SE}=\\frac{s}{\\sqrt{n}}",
  "simple return": "r_t=\\frac{P_t-P_{t-1}}{P_{t-1}}",
  "log return": "r_t=\\ln\\left(\\frac{P_t}{P_{t-1}}\\right)",
  "top level order book imbalance": "I=\\frac{Q_{\\mathrm{bid}}-Q_{\\mathrm{ask}}}{Q_{\\mathrm{bid}}+Q_{\\mathrm{ask}}}"
};
const forbiddenMathCommand = /\\(?:href|url|includegraphics|html\w*|htmlClass|cssId|class|style|def|gdef|edef|xdef|newcommand|renewcommand|input|include)(?![a-z])/i;

function unwrapMath(text) {
  return text.trim().replace(/^\$\$([\s\S]+)\$\$$|^\$([^$]+)\$$|^\\\[([\s\S]+)\\\]$|^\\\(([\s\S]+)\\\)$/u,
    (_, display, inline, bracket, paren) => display ?? inline ?? bracket ?? paren);
}

function translateEquation(source) {
  const input = unwrapMath(source);
  if (!input) throw Error("Type or dictate an equation first.");
  if (forbiddenMathCommand.test(input)) throw Error("This command cannot be used in an equation.");
  const spokenOperators = /\b(?:plus|minus|times|equals|over|root|squared|cubed|divided by|power of)\b/i;
  if (/\\[a-z]|[{}]/i.test(input) || !spokenOperators.test(input) && /[\^_]/.test(input)
      || /^[\p{N}\p{L}+*/=<>≤≥±√−×÷().,\s-]+$/u.test(input) &&
      !/[a-z]{2,}/i.test(input)) return { latex: input, already: true };

  const latex = input.split("\n").filter(line => line.trim()).map(spokenMathLine).join(" \\\\ ");
  return { latex: latex.includes(" \\\\ ") ? "\\begin{gathered}" + latex + "\\end{gathered}" : latex, already: false };
}

function spokenMathLine(line) {
  const source = line.trim().replace(/[.!?]+$/, "");
  const name = source.toLowerCase().replace(/^(?:(?:write|show) (?:me )?)?(?:the formula for |the )?/, "");
  if (Object.hasOwn(namedEquations, name)) return namedEquations[name];
  const fraction = /^(?:the )?fraction (?:of|with) (.+?) (?:over|divided by) (.+)$/i.exec(source);
  if (fraction) return "\\frac{" + spokenMathLine(fraction[1]) + "}{" + spokenMathLine(fraction[2]) + "}";
  const text = source
    .replace(/^(?:write|render|show)(?: me)?(?: the (?:equation|expression))?\s+/i, "")
    .replace(/\bopen (?:parenthesis|bracket)\b/gi, "(")
    .replace(/\bclose (?:parenthesis|bracket)\b/gi, ")")
    .replace(/\b(?:to the power of|raised to(?: the power of)?)\b/gi, " ^ ")
    .replace(/\bsquared\b/gi, " ^ 2 ").replace(/\bcubed\b/gi, " ^ 3 ")
    .replace(/\b(?:the )?square root(?: of)?\b/gi, " ROOT ")
    .replace(/\b(?:the )?cube root(?: of)?\b/gi, " CROOT ")
    .replace(/\bdot product of ([a-z]) and ([a-z])\b/gi, "$1 times $2")
    .replace(/\b(?:divided by|over)\b/gi, " OVER ")
    .replace(/\b(?:multiplied by|times)\b|[×*]/gi, " TIMES ")
    .replace(/\bplus or minus\b/gi, " PM ")
    .replace(/\bplus\b/gi, "+").replace(/\bminus\b/gi, "-")
    .replace(/\b(?:is equal to|equal to|equals)\b/gi, "=")
    .replace(/\b(?:greater than or equal to|at least)\b/gi, " GE ")
    .replace(/\b(?:less than or equal to|at most)\b/gi, " LE ")
    .replace(/\bgreater than\b/gi, ">").replace(/\bless than\b/gi, "<")
    .replace(/\b(?:the )?quantity\s+/gi, "")
    .replace(/\b([a-z]) sub(?:script)? (\w+)\b/gi, "$1 _ $2");
  const tokens = text.match(/[a-z]+|\d+(?:\.\d+)?|[^\s]/gi) || [];
  let cursor = 0;
  function atom() {
    const token = tokens[cursor++];
    if (token === "(") {
      const value = expression();
      if (tokens[cursor++] !== ")") throw Error("Close the parenthesis in the equation.");
      return "\\left(" + value + "\\right)";
    }
    if (token === "ROOT" || token === "CROOT") {
      return "\\sqrt" + (token === "CROOT" ? "[3]" : "") + "{" + power() + "}";
    }
    if (token === "+" || token === "-") return token + atom();
    if (/^(?:\d+(?:\.\d+)?|[a-z])$/i.test(token ?? "")) return token;
    const word = (token ?? "").toLowerCase();
    if (Object.hasOwn(equationFunctions, word)) {
      if (tokens[cursor]?.toLowerCase() === "of") cursor++;
      return "\\" + equationFunctions[word] + " " + power();
    }
    if (equationGreek.includes(word)) return "\\" + word;
    if (equationNumbers.includes(word)) return String(equationNumbers.indexOf(word));
    throw Error(token ? "I couldn’t translate “" + token + "”. Try a shorter equation or enter LaTeX." : "Finish the equation.");
  }
  function power() {
    let value = atom();
    while (["^", "_"].includes(tokens[cursor])) {
      const operator = tokens[cursor++];
      value += operator + "{" + atom() + "}";
    }
    return value;
  }
  const operators = { "+": "+", "-": "-", "=": "=", "<": "<", ">": ">", GE: "\\ge", LE: "\\le", PM: "\\pm" };
  function term() {
    let value = power();
    while (tokens[cursor] && tokens[cursor] !== ")" && !Object.hasOwn(operators, tokens[cursor])) {
      const operator = tokens[cursor];
      if (["OVER", "/", "TIMES"].includes(operator)) cursor++;
      const next = power();
      value = ["OVER", "/"].includes(operator) ? "\\frac{" + value + "}{" + next + "}"
        : value + (operator === "TIMES" ? " \\times " : " ") + next;
    }
    return value;
  }
  function expression() {
    let value = term();
    while (Object.hasOwn(operators, tokens[cursor])) value += " " + operators[tokens[cursor++]] + " " + term();
    return value;
  }
  return expression();
}
