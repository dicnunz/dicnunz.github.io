"use strict";

// Pintér, arXiv:2605.04706, §2. Number each copy in the paper's x, a, …, h
// order. The last bit is h₂, so removing h₂ preserves every other index.
function pinterGraph(order) {
  if (order !== 17 && order !== 18) throw new RangeError("Expected 17 or 18 vertices");
  const letters = "xabcdefgh";
  const names = ["₁", "₂"].flatMap(s => [...letters].map(v => v + s)).slice(0, order);
  const edges = [[0, 9]];
  for (const offset of [0, 9]) {
    for (const pair of ["xa", "xb", "ac", "bd", "cd", "ce", "df", "eg", "eh", "fg", "fh"]) {
      const [a, b] = [...pair].map(v => letters.indexOf(v) + offset);
      if (a < order && b < order) edges.push([a, b]);
    }
  }

  const neighbors = names.map(() => []);
  for (const [a, b] of edges) {
    neighbors[a].push(b);
    neighbors[b].push(a);
  }

  // Each forbidden local pattern specifies the vertices to inspect and which
  // of them must be red. A coloring fails if it matches any one pattern.
  const patterns = [];
  const bits = vertices => vertices.reduce((mask, v) => mask | (1 << v), 0);
  for (const [v, adjacent] of neighbors.entries()) {
    for (const a of adjacent) {
      for (const b of adjacent) {
        if (a < b) patterns.push({
          mask: bits([a, v, b]), red: 0, path: [a, v, b],
          message: `${names[v]} has blue neighbors ${names[a]} and ${names[b]}.`
        });
      }
    }
    patterns.push({
      mask: bits([v, ...adjacent]), red: 1 << v, path: [v],
      message: `${names[v]} is red and has no red neighbor.`
    });
  }
  // Choose the middle edge once. Endpoints can be adjacent to each other:
  // the rule prohibits all simple four-vertex paths, even with extra edges.
  for (const [b, c] of edges) {
    for (const a of neighbors[b]) {
      for (const d of neighbors[c]) {
        if (a === c || d === b || d === a) continue;
        const path = [a, b, c, d];
        patterns.push({
          mask: bits(path), red: bits(path), path,
          message: `${path.map(v => names[v]).join(" → ")} is a path of four red vertices.`
        });
      }
    }
  }

  function conflict(red) {
    for (const pattern of patterns) {
      if ((red & pattern.mask) === pattern.red) return pattern;
    }
    return null;
  }

  const total = 2 ** order;
  const solutions = [];
  for (let red = 0; red < total; red++) {
    if (!conflict(red)) solutions.push(red);
  }
  return {names, edges, neighbors, conflict, solutions, total};
}

if (typeof module !== "undefined") module.exports = {pinterGraph};
