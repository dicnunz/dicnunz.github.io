"use strict";

const { pages, bpm, strict, aligned } = window.SCORE;
const byId = (id) => document.getElementById(id);
const select = byId("choice");
const slider = byId("position");
const image = byId("visual");
const link = byId("caption");
const percent = (value) => (100 * value).toFixed(2) + "%";

byId("tempo").textContent = bpm;
byId("strict").textContent = percent(strict.pitch_onset);
byId("strict-duration").textContent = percent(strict.pitch_onset_duration);
byId("aligned").textContent = percent(aligned.pitch_onset);
byId("aligned-duration").textContent = percent(aligned.pitch_onset_duration);

// The eight scan pages, Verovio pagination and the performance timeline
// have different boundaries. A page change must never seek the recording.
function show(page) {
  select.value = slider.value = String(page);
  const label = "Page " + (page + 1) + " of " + pages.length;
  slider.setAttribute("aria-valuetext", label);
  byId("previous").disabled = page === 0;
  byId("next").disabled = page === pages.length - 1;
  image.src = pages[page];
  image.alt = "Recovered quartet notation. " + label + " of the engraving.";
  link.href = pages[page];
  link.textContent = "Open page " + (page + 1) + " at full size";
}

pages.forEach((_, page) => {
  const option = document.createElement("option");
  option.value = String(page);
  option.textContent = "Page " + (page + 1) + " of " + pages.length;
  select.append(option);
});
slider.max = String(pages.length - 1);
select.addEventListener("change", () => show(Number(select.value)));
slider.addEventListener("input", () => show(Number(slider.value)));
byId("previous").addEventListener("click", () => show(Number(slider.value) - 1));
byId("next").addEventListener("click", () => show(Number(slider.value) + 1));
show(0);
