"use strict";

const full = pinterGraph(18);
const smaller = pinterGraph(17);
let graph = full;
// Start with one solution on 17 vertices and add h₂ in blue. Keeping the
// other 17 colors fixed makes the effect of removing h₂ visible immediately.
let red = smaller.solutions[0];
const diagram = document.getElementById("diagram");
const edges = document.getElementById("edges");
const count = document.getElementById("count");
const statusText = document.getElementById("status");
const toggle = document.getElementById("toggle");
const next = document.getElementById("next");
const reset = document.getElementById("reset");
const narrow = matchMedia("(max-width: 39rem)");
const number = new Intl.NumberFormat("en-US");
const nodes = [];
const lines = [];

function layout() {
  // Mirror the copies across the bridge x₁–x₂. Stack them on small screens
  // to leave room for fingertip targets and avoid any crossing edges.
  const compact = narrow.matches;
  const [width, height] = compact ? [350, 392] : [1000, 296];
  const first = compact
    ? [[319, 92], [242, 34], [242, 150], [170, 34], [170, 150],
       [80, 34], [80, 150], [30, 92], [130, 92]]
    : [[453, 148], [362, 65], [362, 231], [272, 65], [272, 231],
       [127, 65], [127, 231], [48, 148], [206, 148]];
  const second = first.map(([x, y]) => compact ? [x, height - y] : [width - x, y]);
  const points = [...first, ...second];
  edges.setAttribute("viewBox", `0 0 ${width} ${height}`);
  graph.edges.forEach(([a, b], i) => {
    const [[x1, y1], [x2, y2]] = [points[a], points[b]];
    for (const [attr, value] of Object.entries({x1, y1, x2, y2})) {
      lines[i].setAttribute(attr, value);
    }
  });
  nodes.forEach((node, v) => {
    node.style.left = 100 * points[v][0] / width + "%";
    node.style.top = 100 * points[v][1] / height + "%";
  });
}

function draw() {
  edges.replaceChildren();
  for (const node of nodes) node.remove();
  nodes.length = lines.length = 0;
  graph.edges.forEach(() => {
    const line = document.createElementNS(edges.namespaceURI, "line");
    edges.append(line);
    lines.push(line);
  });
  graph.names.forEach((name, v) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = name;
    button.addEventListener("click", () => {
      red ^= 1 << v;
      update();
    });
    nodes.push(button);
    diagram.append(button);
  });
  layout();
  toggle.textContent = graph === full ? "Remove h₂" : "Restore h₂";
  next.hidden = graph === full;
  count.textContent = `${graph.solutions.length} of ${number.format(graph.total)} colorings work.`;
  update();
}

function update() {
  const mask = red & (graph.total - 1);
  const failure = graph.conflict(mask);
  const path = failure ? failure.path : [];
  const solution = graph.solutions.indexOf(mask);
  statusText.textContent = failure
    ? failure.message
    : `All three rules hold. Solution ${solution + 1} of ${graph.solutions.length}.`;
  nodes.forEach((node, i) => {
    const color = mask & (1 << i) ? "red" : "blue";
    node.className = "vertex " + color;
    node.classList.toggle("conflict", path.includes(i));
    const adjacent = graph.neighbors[i].map(v => graph.names[v]).join(", ");
    node.setAttribute("aria-label", `${graph.names[i]}, ${color}. Neighbors ${adjacent}. Change color.`);
  });
  graph.edges.forEach(([a, b], i) => {
    const j = path.indexOf(a);
    const highlighted = j >= 0 && (path[j - 1] === b || path[j + 1] === b);
    lines[i].classList.toggle("conflict", highlighted);
  });
}

toggle.addEventListener("click", () => {
  graph = graph === full ? smaller : full;
  draw();
});

reset.addEventListener("click", () => {
  red = smaller.solutions[0];
  update();
});

next.addEventListener("click", () => {
  const i = smaller.solutions.indexOf(red & (smaller.total - 1));
  const savedColor = red & (1 << 17);
  red = savedColor | smaller.solutions[(i + 1) % smaller.solutions.length];
  update();
});

narrow.addEventListener("change", layout);
draw();
document.getElementById("experiment").hidden = false;
