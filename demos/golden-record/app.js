"use strict";

const { planes, resets, rate, ratio } = window.SIGNAL;
const byId = (id) => document.getElementById(id);
const choice = byId("choice");
const position = byId("position");
const strip = byId("strip");
const inspection = byId("inspection");
const scan = byId("scan");
const marker = byId("marker");
const planeNumber = (plane) => plane.file.slice(4, 7);
const label = (plane) => "Channel " + plane.channel + ", plane " + planeNumber(plane);

// Six divides each 78-plane channel evenly. Reuse these buttons while stepping
// inside a group so the keyboard focus and loaded thumbnails stay put.
const groupSize = 6;
let group = -1;
function showStrip(index) {
  const first = index - index % groupSize;
  if (group !== first) {
    group = first;
    const buttons = planes.slice(first, first + groupSize).map((plane, offset) => {
      const button = document.createElement("button");
      button.setAttribute("aria-label", label(plane));
      const thumbnail = document.createElement("img");
      thumbnail.width = 512;
      thumbnail.height = 343;
      thumbnail.alt = "";
      thumbnail.src = "assets/" + plane.file;
      button.append(thumbnail, planeNumber(plane));
      button.addEventListener("click", () => show(first + offset));
      return button;
    });
    strip.replaceChildren(...buttons);
  }
  for (const [offset, button] of Array.from(strip.children).entries()) {
    button.setAttribute("aria-current", String(first + offset === index));
  }
}

function showScan() {
  const column = Number(scan.value) - 1;
  const time = (resets[column] / rate).toFixed(6);
  marker.hidden = !inspection.open || inspection.hidden;
  marker.style.left = (100 * (column + 0.5) / resets.length) + "%";
  const name = "Scan " + (column + 1) + " of " + resets.length;
  byId("scan-label").textContent = name;
  byId("reset").textContent = "Detected reset at " + time + " s in the recording.";
  scan.setAttribute("aria-valuetext", name + ", " + time + " seconds");
}

function show(index) {
  const plane = planes[index];
  choice.value = position.value = String(index);
  position.setAttribute("aria-valuetext", label(plane));
  byId("previous").disabled = index === 0;
  byId("next").disabled = index === planes.length - 1;
  byId("visual").src = "assets/" + plane.file;
  byId("visual").alt = (index === 0 ? "Calibration circle. " : "Decoded grayscale image. ") + label(plane);
  byId("caption").textContent = index === 0 ? "Calibration circle" : label(plane);
  byId("interval").textContent = plane.start.toFixed(4) + "–" + plane.stop.toFixed(4) + " s";
  byId("duration").textContent = (plane.stop - plane.start).toFixed(4) + " s";
  byId("period").textContent = plane.period.toFixed(4) + " ms";
  byId("calibration").hidden = index !== 0;
  byId("other").hidden = index === 0;
  inspection.hidden = index !== 0;
  byId("origin").hidden = index === 0;
  if (index !== 0) inspection.open = false;
  showStrip(index);
  showScan();
}

planes.forEach((plane, index) => {
  const option = document.createElement("option");
  option.value = String(index);
  option.textContent = label(plane);
  choice.append(option);
});
byId("ratio").textContent = ratio.toFixed(4);
position.max = String(planes.length - 1);
position.addEventListener("input", () => show(Number(position.value)));
choice.addEventListener("change", () => show(Number(choice.value)));
byId("previous").addEventListener("click", () => show(Number(position.value) - 1));
byId("next").addEventListener("click", () => show(Number(position.value) + 1));
byId("origin").addEventListener("click", () => {
  show(0);
  inspection.querySelector("summary").focus();
});
inspection.addEventListener("toggle", showScan);
scan.addEventListener("input", showScan);
show(0);
