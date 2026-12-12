"use strict";

const byId = id => document.getElementById(id);
const examples = document.querySelectorAll("[data-point]");
const modes = document.querySelectorAll("[data-mode]");
const probe = byId("probe"), canvas = byId("terrain"), angle = byId("angle");
const offset = byId("offset");
const percent = value => ((value + 0.5) * 100 / 1024) + "%";
const clampPixel = x => Math.max(0, Math.min(1023, x));
let data, render, scheduled = false;
let mode = "right", x = 522, y = 407;

function mark(element, column) {
  element.hidden = column === null;
  if (!element.hidden) {
    element.style.left = percent(column);
    element.style.top = percent(y);
  }
}

function showSample() {
  const point = Stereo.measure(data, x, y);
  byId("pixel").textContent = x + ", " + y;
  byId("shift").textContent = point ? point.shift + " px" : "No match";
  byId("depth").textContent = point ? point.depth.toFixed(2) + " m" : "Unknown";
  byId("sample").textContent = point
    ? "Matched at (" + point.right + ", " + y + ") in the right image."
    : "No accepted match at this pixel. Try a textured patch farther inside the frame.";
  for (const b of examples) b.setAttribute("aria-pressed", b.dataset.point === x + "," + y);
  mark(byId("leftMark"), x);
  mark(byId("rightMark"), mode === "disparity" ? x : mode === "right" && point ? point.right : null);
  offset.hidden = mode !== "right" || !point;
  if (!offset.hidden) {
    offset.style.left = percent(point.right);
    offset.style.top = percent(y);
    offset.style.width = point.shift * 100 / 1024 + "%";
  }
}

function drawTerrain() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    if (mode !== "terrain" || !render) return;
    const pixels = render(Number(angle.value));
    canvas.getContext("2d").putImageData(new ImageData(pixels, canvas.width, canvas.height), 0, 0);
  });
}

function view(name) {
  mode = name;
  for (const b of modes) b.setAttribute("aria-pressed", b.dataset.mode === name);
  byId("right").hidden = name !== "right";
  byId("disparity").hidden = name !== "disparity";
  if (name === "terrain" && !render && canvas.getContext("2d")) {
    render = terrainRenderer(Stereo.mesh(data), canvas.width);
  }
  canvas.hidden = byId("orbit").hidden = name !== "terrain" || !render;
  byId("still").hidden = name !== "terrain" || !!render;
  byId("viewNote").textContent = {
    right: "The dashed line runs from the match to its original column.",
    disparity: "Blue to red shows increasing shift, capped at 100 px. Black marks rejected pixels.",
    terrain: render ? "Drag to rotate the mesh about the boulder. Every third pixel was sampled. Gaps remain open."
                    : "Static preview. This browser could not draw the mesh."
  }[name];
  if (name === "terrain") drawTerrain();
  showSample();
}

function pick(event) {
  const r = probe.getBoundingClientRect();
  x = clampPixel(Math.floor((event.clientX - r.left) * 1024 / r.width));
  y = clampPixel(Math.floor((event.clientY - r.top) * 1024 / r.height));
  showSample();
}

function start(measurements) {
  data = measurements;
  byId("accepted").textContent = window.STEREO.count.toLocaleString("en-US");
  for (const b of examples) b.onclick = () => {
    [x, y] = b.dataset.point.split(",").map(Number);
    showSample();
  };
  for (const b of modes) b.onclick = () => view(b.dataset.mode);
  probe.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary) return;
    probe.setPointerCapture(e.pointerId);
    pick(e);
  };
  probe.onpointermove = e => {
    if (probe.hasPointerCapture(e.pointerId)) pick(e);
  };
  probe.onkeydown = e => {
    const step = e.shiftKey ? 10 : 1;
    if (e.key === "ArrowRight") x = clampPixel(x + step);
    else if (e.key === "ArrowLeft") x = clampPixel(x - step);
    else if (e.key === "ArrowUp") y = clampPixel(y - step);
    else if (e.key === "ArrowDown") y = clampPixel(y + step);
    else return;
    e.preventDefault();
    showSample();
  };

  let anchor, startAngle;
  canvas.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    anchor = e.clientX;
    startAngle = Number(angle.value);
  };
  canvas.onpointermove = e => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    angle.value = Math.round(startAngle + (e.clientX - anchor) * 60 / canvas.clientWidth);
    drawTerrain();
  };
  angle.oninput = drawTerrain;
  byId("align").onclick = () => { angle.value = 0; drawTerrain(); };
  view("right");
}

Stereo.decode(window.STEREO).then(start).catch(error => {
  byId("instructions").textContent = "The depth data could not be opened. Try a current browser or inspect the source files.";
  document.querySelector("dl").hidden = true;
  for (const b of [...examples, ...modes]) b.disabled = true;
  probe.removeAttribute("tabindex");
  probe.style.touchAction = "auto";
  console.error(error);
});
