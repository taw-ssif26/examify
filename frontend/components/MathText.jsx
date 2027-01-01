"use client";

import katex from "katex";

const subscripts = { "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4", "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9" };
const superscripts = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁺": "+", "⁻": "-", "⁼": "=", "⁽": "(", "⁾": ")" };

function normalizeMath(value) {
  return value.replace(/[₀-₉]/g, (character) => `_{${subscripts[character]}}`)
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾]/g, (character) => `^{${superscripts[character]}}`);
}

function renderMath(value, displayMode = false) {
  try {
    return katex.renderToString(normalizeMath(value), {
      displayMode,
      throwOnError: false,
      strict: "ignore",
      trust: false,
      output: "html",
    });
  } catch {
    return null;
  }
}

// Match math fragments without treating ordinary identifiers such as
// question_id as TeX. KaTeX receives only its generated, escaped HTML.
function BareMath({ text, offset = 0 }) {
  const expression = /((?:\\begin\{[A-Za-z]+\}[\s\S]*?\\end\{[A-Za-z]+\})|(?:\\(?:frac|sqrt)(?:\s*\{[^{}]*\}){1,2})|(?:\\(?:alpha|beta|gamma|delta|theta|lambda|mu|pi|sigma|omega|infty|cdot|times|sum|int|left|right)(?:\s*\{[^{}]*\})?)|(?:[A-Za-z0-9]+[₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾]+[A-Za-z0-9]*)|(?:(?<![A-Za-z0-9_])(?:[A-Za-z0-9][\\^_](?:\{[^{}]*\}|[A-Za-z0-9+\-])|[A-Za-z0-9]+\^(?:\{[^{}]*\}|[A-Za-z0-9+\-]))(?:\s*[A-Za-z0-9]+[\\^_](?:\{[^{}]*\}|[A-Za-z0-9+\-]))*))/g;
  const nodes = [];
  let last = 0;
  let match;
  let key = 0;
  while ((match = expression.exec(text))) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const html = renderMath(match[0]);
    nodes.push(html ? <span key={`math-${offset}-${key++}`} className="math-inline" dangerouslySetInnerHTML={{ __html: html }} /> : match[0]);
    last = match.index + match[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export default function MathText({ text = "" }) {
  const value = String(text ?? "");
  const delimiter = /(\$\$[\s\S]+?\$\$|\$[^$\n]+\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\])/g;
  const nodes = [];
  let last = 0;
  let match;
  let key = 0;
  while ((match = delimiter.exec(value))) {
    if (match.index > last) nodes.push(<BareMath key={`text-${key++}`} text={value.slice(last, match.index)} offset={key} />);
    const token = match[0];
    const displayMode = token.startsWith("$$") || token.startsWith("\\[");
    const tex = token.startsWith("$$") ? token.slice(2, -2) : token.startsWith("$") ? token.slice(1, -1) : token.slice(2, -2);
    const html = renderMath(tex, displayMode);
    nodes.push(html ? <span key={`math-${key++}`} className={displayMode ? "math-display" : "math-inline"} dangerouslySetInnerHTML={{ __html: html }} /> : token);
    last = match.index + token.length;
  }
  if (last < value.length) nodes.push(<BareMath key={`text-${key++}`} text={value.slice(last)} offset={key} />);
  return <span className="math-text">{nodes.length ? nodes : value}</span>;
}
