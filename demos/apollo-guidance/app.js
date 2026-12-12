"use strict";

const events = window.EVENTS;
const byId = (id) => document.getElementById(id);
const select = byId("choice");
const slider = byId("position");
const fields = { P: "Program", V: "Verb", N: "Noun", R1: "R1", R2: "R2", R3: "R3" };
const seconds = (cycle) => cycle * 12 / 1024000;
const address = (row) => row.bank + "," + row.pc;
const number = (n) => Number(n).toLocaleString("en-US");
const jumps = {
  entry: events.findIndex((event) => event.kind === "entry"),
  failure: events.findIndex((event) => event.kind === "branch"),
  alarm: events.findIndex((event) => event.kind === "branch" && address(event.trace) === "31,3733"),
  readout: events.findIndex((event) => event.kind === "readout"),
};

// Keep the loaded relay digits even while native instructions change underneath.
const dispatches = {
  "32,2776": ["P63 begins", "The emulator enters the braking program at P63LM. The program register is still blank. The next display write puts 63 there."],
  "31,3656": ["The solver takes BADROOT", "The time-to-go calculation takes its bad-return path. Step through six consecutive native instructions to follow the branch."],
  "31,0132": ["Return through RETROOT", "The trace passes through erasable address 0132. The next instruction is back in the guidance routine."],
  "31,3113": ["Index the next word", "The computer uses the current guidance phase to adjust the next instruction before executing it."],
  "31,3114": ["An indexed transfer", "The listing contains 12447. After INDEX, the executed word is 12446. The next trace row lands at address 2446."],
  "31,2446": ["Transfer to 1406POO", "The selected branch directs execution to address 3733 in bank 31. The program display still reads 63."],
  "31,3733": ["The alarm branch", "1406POO calls POODOO. The next word in the listing holds the alarm code 01406. The first register is still blank."],
};

function describe(event, index) {
  const { kind, state, trace, listing } = event;
  if (kind === "entry" || kind === "branch") {
    const [title, note] = dispatches[address(trace)];
    const source = listing ? "Listing  " + listing.word + "  " + listing.text : "Erasable memory";
    return { title, note, source };
  }
  if (kind === "start") return {
    title: "Initial state",
    note: "The display starts blank. The test harness begins entering the fresh-start command after three seconds.",
  };
  if (kind === "fixture") return {
    title: "Synthetic orbit loaded",
    note: "The harness writes the reference frame, position, velocity and timing values, then begins selecting program 63.",
    source: "V37E63E",
  };
  if (kind === "request") return {
    title: "Request the alarm codes",
    note: "The harness sends the final Enter key. The next three display writes fill R1, one or two digits at a time.",
    source: "V05N09E",
  };
  if (kind === "finish") return {
    title: "End of the run",
    note: "The last digits remain on the display. The test ends after 2,560,000 machine cycles.",
  };

  const source = "Channel 010    Relay word " + event.relay;
  if (kind === "readout") {
    const delay = seconds(event.cycle - events[jumps.alarm].cycle).toFixed(3);
    return {
      title: "R1 reads 01406",
      note: "The last two digits arrive " + delay + " seconds after the alarm branch. Step back to see R1 partway through the update, or jump to Bad return to follow the failure.",
      source,
    };
  }
  const previous = events[index - 1].state;
  const changed = Object.keys(fields).filter((key) => state[key] !== previous[key]);
  const updates = changed.map((key) => fields[key] +
    (state[key].trim() ? " reads " + state[key].trim() : " clears"));
  const field = changed[0];
  const digits = state[field].trim();
  let note;
  if (changed.length === 2) {
    note = "One relay word completes R2 and writes the first digit of R3.";
  } else if (field.startsWith("R")) {
    note = digits.length + " of the five digit positions in " + field + " are filled.";
    if (digits.length === 1) note = "Only the first digit has been written to " + field + ".";
  } else if (!digits) {
    note = "The previous value was " + previous[field].trim() + ". The relay now leaves both digit positions blank.";
  } else if (field === "P") {
    note = "The display catches up with the P63 entry. The verb and noun will clear in separate writes.";
  } else {
    note = digits.length === 1
      ? "The first digit is in place. The second position is still blank."
      : "The two digits are now in place. The register retains them until a later relay write.";
  }
  return { title: updates.join(", "), note, source };
}

function showTrace({ cycle, trace }) {
  byId("trace").hidden = !trace;
  if (!trace) {
    byId("sample").textContent = "No instruction has been recorded yet.";
    return;
  }
  const lag = cycle - Number(trace.cycle);
  byId("sample").textContent = lag === 0
    ? "Recorded at the selected cycle."
    : "Nearest preceding sample, " + number(lag) + " cycles earlier (" +
      (seconds(lag) * 1000).toFixed(3) + " ms).";
  byId("address").textContent = address(trace);
  byId("trace-cycle").textContent = number(trace.cycle);
  byId("instruction_count").textContent = number(trace.instruction_count);
  for (const key of ["word", "extended", "a", "l", "q"]) byId(key).textContent = trace[key];
}

const descriptions = events.map(describe);
function show(index) {
  const event = events[index];
  const { title, note, source } = descriptions[index];
  const time = seconds(event.cycle).toFixed(6) + " s";
  select.value = slider.value = String(index);
  slider.setAttribute("aria-valuetext", time + ", " + title);
  byId("counter").textContent = "Event " + (index + 1) + " of " + events.length;
  byId("previous").disabled = index === 0;
  byId("next").disabled = index === events.length - 1;
  for (const [id, target] of Object.entries(jumps)) {
    byId(id).setAttribute("aria-current", target === index ? "step" : "false");
  }
  for (const [key, label] of Object.entries(fields)) {
    const value = event.state[key];
    byId(key).textContent = value;
    byId(key).setAttribute("aria-label", label + " " + (value.trim() || "blank"));
  }
  byId("caption").textContent = title;
  byId("note").textContent = note;
  byId("source").textContent = source || "";
  byId("time").textContent = time;
  byId("cycle").textContent = "Cycle " + number(event.cycle);
  showTrace(event);
}

events.forEach((event, index) => {
  const option = document.createElement("option");
  option.value = String(index);
  option.textContent = seconds(event.cycle).toFixed(6) + " s  " + descriptions[index].title;
  select.append(option);
});
for (const [id, index] of Object.entries(jumps)) {
  const button = byId(id);
  button.querySelector("small").textContent = seconds(events[index].cycle).toFixed(6) + " s";
  button.addEventListener("click", () => show(index));
}
slider.max = String(events.length - 1);
slider.addEventListener("input", () => show(Number(slider.value)));
select.addEventListener("change", () => show(Number(select.value)));
byId("previous").addEventListener("click", () => show(Number(slider.value) - 1));
byId("next").addEventListener("click", () => show(Number(slider.value) + 1));
show(jumps.readout);
