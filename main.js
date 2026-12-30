import "./style.css";
import { gsap } from "gsap";
import {
  createIcons,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Plus,
  Repeat,
  Scan,
  ArrowDownToLine,
  ArrowUpRight,
  X,
  Mail,
  Link,
  Download,
} from "lucide";
import peaks from "./peaks.json";
import { shoal } from "./shoal.js";
import { water } from "./water.js";

const $ = (s) => document.querySelector(s);
const audio = $("audio"),
  seek = $("#seek"),
  modal = $("dialog");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const icons = () =>
  createIcons({
    icons: {
      Play,
      Pause,
      Volume2,
      VolumeX,
      Plus,
      Repeat,
      Scan,
      ArrowDownToLine,
      ArrowUpRight,
      X,
      Mail,
      Link,
      Download,
    },
  });
icons();
function icon(selector, name, label) {
  const button = $(selector);
  button.innerHTML = '<i data-lucide="' + name + '"></i>';
  button.setAttribute("aria-label", label);
  icons();
}
function clock(s) {
  return Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
}
const peak = Math.max(...peaks);
function draw() {
  const svg = $("#bars"),
    w = Math.round(svg.clientWidth);
  const n = Math.min(peaks.length, Math.floor(w / 4));
  svg.setAttribute("viewBox", "0 0 " + w + " 100");
  let path = "";
  for (let i = 0; i < n; i++) {
    const sample = peaks[Math.floor((i * peaks.length) / n)];
    const height = Math.max(2, (49 * sample) / peak);
    path += "M" + ((i + 0.5) * w) / n + " " + (50 - height) + "v" + height * 2;
  }
  svg.innerHTML =
    '<defs><clipPath id="clip"><rect id="fill" height="100%" /></clipPath></defs><g stroke-width="2" stroke-linecap="round"><path id="wave" d="' +
    path +
    '" stroke="currentColor" opacity=".66"/><path d="' +
    path +
    '" stroke="var(--acid)" clip-path="url(#clip)"/></g>';
  progress();
}
function progress() {
  const t = audio.currentTime;
  seek.value = t;
  seek.setAttribute("aria-valuetext", clock(t) + " of " + clock(+seek.max));
  $("#elapsed").textContent = clock(t);
  $("#fill").setAttribute("width", (100 * t) / seek.max + "%");
}
draw();
new ResizeObserver(draw).observe($(".timeline"));
audio.onloadedmetadata = () => {
  seek.max = audio.duration;
  $("#duration").textContent = clock(audio.duration);
};
if (audio.readyState) audio.onloadedmetadata();
audio.ontimeupdate = progress;
seek.oninput = () => {
  audio.currentTime = +seek.value;
  progress();
};
let timer;
function toast(message) {
  const box = $("[role=status]");
  box.textContent = message;
  clearTimeout(timer);
  timer = setTimeout(() => (box.textContent = ""), 3200);
}
function toggle() {
  if (audio.paused)
    audio.play().catch(() => toast("Playback failed. Try reloading the page."));
  else audio.pause();
}
$("#play").onclick = toggle;
audio.onplay = () => icon("#play", "pause", "Pause");
audio.onpause = () => icon("#play", "play", "Play");
$("#sound").onclick = () => {
  audio.muted = !audio.muted;
  icon(
    "#sound",
    audio.muted ? "volume-x" : "volume-2",
    audio.muted ? "Unmute" : "Mute",
  );
};
$("#loop").onclick = () =>
  $("#loop").setAttribute("aria-pressed", (audio.loop = !audio.loop));
$("#immerse").onclick = () => {
  const deep = document.body.classList.toggle("deep");
  $("#immerse").setAttribute(
    "aria-label",
    deep ? "Exit immersive mode" : "Immersive mode",
  );
  $("#immerse").setAttribute("aria-pressed", deep);
  $("#immerse span").textContent = deep
    ? "Exit immersive mode"
    : "Immersive mode";
  if (deep && audio.paused) toggle();
};
document.addEventListener("keydown", (e) => {
  if (
    document.querySelector("dialog[open]") ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey
  )
    return;
  if (e.code === "Escape" && document.body.classList.contains("deep"))
    $("#immerse").click();
  if (e.code === "Space" && !e.target.closest("button,a,input")) {
    e.preventDefault();
    if (!e.repeat) toggle();
  }
});
function openPanel(share) {
  $("#details").hidden = share;
  $("#links").hidden = !share;
  $("#heading").textContent = share ? "SHARE" : "UNDERTOW";
  modal.showModal();
  if (!reduced.matches)
    gsap.fromTo(
      modal,
      { opacity: 0, y: 14 },
      { opacity: 1, y: 0, duration: 0.25 },
    );
}
$("#credits").onclick = () => openPanel(false);
$("#share").onclick = () => openPanel(true);
$("#close").onclick = () => modal.close();
modal.onclick = (e) => {
  if (e.target === modal && !modal.matches(":hover")) modal.close();
};
const shareURL =
  location.protocol === "file:" || location.hostname === "localhost"
    ? "https://veerhooda.github.io/undertow/"
    : location.href.split("#")[0];
const message = encodeURIComponent("Undertow by Nera — " + shareURL);
$("#wa").href = "https://wa.me/?text=" + message;
$("#mail").href = "mailto:?subject=Undertow%20by%20Nera&body=" + message;
$("#copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(shareURL);
    $("#copy").firstChild.textContent = "Link copied";
    setTimeout(() => ($("#copy").firstChild.textContent = "Copy link"), 2000);
  } catch {
    window.prompt("Copy this link", shareURL);
  }
};
if (!reduced.matches) {
  gsap.from(".identity > *, .deck", {
    y: 24,
    opacity: 0,
    stagger: 0.09,
    duration: 0.85,
    ease: "power3.out",
    clearProps: "all",
  });
  water($("canvas"), $(".art"), audio, peaks, peak, reduced).catch(
    () => ($("canvas").hidden = true),
  );
}

// Turn the record by hand. A full turn scrubs through thirty seconds.
const vinyl = $(".vinyl"),
  label = $(".label");
let drag,
  rotation = 0,
  lastTime = 0;
function spin() {
  const t = audio.currentTime;
  if (!reduced.matches || drag) rotation += (t - lastTime) * 12;
  lastTime = t;
  label.style.transform = "rotate(" + rotation + "deg)";
}
audio.addEventListener("play", () => gsap.ticker.add(spin));
audio.addEventListener("pause", () => gsap.ticker.remove(spin));
audio.addEventListener("seeked", spin);
function angle(e) {
  const r = vinyl.getBoundingClientRect();
  return Math.atan2(
    e.clientY - r.top - r.height / 2,
    e.clientX - r.left - r.width / 2,
  );
}
vinyl.onpointerdown = (e) => {
  if (e.button !== 0 || drag || !Number.isFinite(audio.duration)) return;
  drag = {
    angle: angle(e),
    moving: false,
    resume: !audio.paused,
    id: e.pointerId,
  };
  vinyl.setPointerCapture(e.pointerId);
};
vinyl.onpointermove = (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  const a = angle(e),
    diff = a - drag.angle;
  const step = Math.atan2(Math.sin(diff), Math.cos(diff));
  if (!drag.moving && Math.abs(step) < 0.025) return;
  drag.moving = true;
  audio.pause();
  audio.currentTime = Math.max(
    0,
    Math.min(audio.duration, audio.currentTime + (step * 15) / Math.PI),
  );
  drag.angle = a;
  progress();
  spin();
};
vinyl.onlostpointercapture = (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  if (!drag.moving || (drag.resume && audio.currentTime < audio.duration))
    toggle();
  drag = null;
};
audio.addEventListener("play", () => document.body.classList.add("playing"));
audio.addEventListener("ended", () =>
  document.body.classList.remove("playing"),
);

const sleeve = $(".sleeve"),
  front = $(".front"),
  reverse = $(".reverse");
let flipping = false;
function flip(show) {
  if (flipping) return;
  flipping = true;
  const swap = () => {
    front.hidden = show;
    reverse.hidden = !show;
    (show ? $("#back") : front).focus({ preventScroll: true });
  };
  if (reduced.matches) {
    swap();
    flipping = false;
    return;
  }
  gsap
    .timeline({
      onComplete: () => {
        flipping = false;
      },
    })
    .to(sleeve, {
      transformPerspective: 1000,
      rotationY: 90,
      rotationX: 0,
      scale: 1.05,
      duration: 0.28,
      ease: "power2.in",
    })
    .call(swap)
    .set(sleeve, { rotationY: -90 })
    .to(sleeve, { rotationY: 0, scale: 1, duration: 0.38, ease: "power2.out" });
}
front.onclick = () => flip(true);
$("#back").onclick = () => flip(false);
sleeve.onpointermove = (e) => {
  if (flipping || reduced.matches || e.pointerType !== "mouse") return;
  const r = sleeve.getBoundingClientRect(),
    x = (e.clientX - r.left) / r.width,
    y = (e.clientY - r.top) / r.height;
  sleeve.style.setProperty("--x", 100 * x + "%");
  sleeve.style.setProperty("--y", 100 * y + "%");
  gsap.to(sleeve, {
    transformPerspective: 1000,
    rotationY: (x - 0.5) * 12,
    rotationX: (0.5 - y) * 12,
    duration: 0.35,
    overwrite: "auto",
  });
};
sleeve.onpointerleave = () => {
  if (!flipping)
    gsap.to(sleeve, {
      rotationY: 0,
      rotationX: 0,
      duration: 0.45,
      overwrite: "auto",
    });
};
const cues = [
  [0, "Surface"],
  [15, "First swell"],
  [60, "Drift"],
  [75, "Undertow"],
  [105, "Afterglow"],
];
const chapters = cues.map(([at, name]) => {
  const btn = document.createElement("button");
  btn.innerHTML = "<span>" + name + "</span><time>" + clock(at) + "</time>";
  btn.onclick = () => {
    audio.currentTime = at;
    progress();
    if (audio.paused) toggle();
  };
  $(".chapters").append(btn);
  return btn;
});
function markChapter() {
  const active = cues.findLastIndex(([at]) => at <= audio.currentTime);
  chapters.forEach((btn, i) => btn.setAttribute("aria-current", i === active));
}
audio.addEventListener("timeupdate", markChapter);
markChapter();

// The fixed, local recording stays in a single audio graph throughout a dive.
const ocean = $(".ocean"),
  dive = $(".dive"),
  meter = $(".depth output");
const scene = shoal($("#shoal"), ocean, reduced);
const diveText = $(".dive span");
let ctx,
  echo,
  wet,
  filter,
  depth = 0,
  target = 0,
  raf = 0,
  then = 0;
function updateDepth(now) {
  const dt = Math.min(0.05, (now - then) / 1000);
  then = now;
  depth = Math.max(0, Math.min(1, depth + dt * (target ? 1 / 3.6 : -1 / 2.3)));
  if (Math.abs(depth - target) < 0.003) depth = target;
  ocean.dataset.depth = depth;
  dive.style.setProperty("--stroke", 100 - depth * 100);
  document.body.classList.toggle("bottom", depth === 1);
  diveText.textContent = target
    ? depth === 1
      ? "Move to guide"
      : "Release to surface"
    : "Hold to dive";
  scene(depth);
  if (wet) wet.gain.setTargetAtTime(depth * depth * 0.23, ctx.currentTime, 0.1);

  meter.value = String(Math.round(depth * 40)).padStart(2, "0") + " M";
  document.body.style.setProperty("--darkness", depth * 0.24);
  document.body.style.setProperty(
    "--zoom",
    reduced.matches ? 1 : 1 + depth * 0.14,
  );
  if (filter)
    filter.frequency.setTargetAtTime(
      20000 * Math.pow(0.032, depth),
      ctx.currentTime,
      0.045,
    );
  raf = target !== depth ? requestAnimationFrame(updateDepth) : 0;
}
function diving(on) {
  if (on && !document.body.classList.contains("deep")) return;
  if (on && window.AudioContext && !ctx) {
    try {
      ctx = new AudioContext();
      filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.Q.value = -3;
      filter.frequency.value = 20000;
      filter.connect(ctx.destination);
      echo = ctx.createDelay();
      echo.delayTime.value = 0.34;
      wet = ctx.createGain();
      wet.gain.value = 0;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.28;
      filter.connect(echo).connect(wet).connect(ctx.destination);
      echo.connect(feedback).connect(echo);
      ctx.createMediaElementSource(audio).connect(filter);
    } catch {
      filter = null;
    }
  }
  if (on) ctx?.resume().catch(() => {});
  target = on ? 1 : 0;
  document.body.classList.toggle("diving", on);

  if (!raf) {
    then = performance.now();
    raf = requestAnimationFrame(updateDepth);
  }
}
ocean.onpointerdown = (e) => {
  if (!e.isPrimary || e.button !== 0) return;
  ocean.setPointerCapture(e.pointerId);
  diving(true);
};
ocean.onlostpointercapture = () => diving(false);
window.addEventListener("blur", () => {
  if (target) diving(false);
});
document.addEventListener("keydown", (e) => {
  if (
    document.querySelector("dialog[open]") ||
    e.repeat ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey
  )
    return;
  if (
    e.code === "KeyD" ||
    (e.target === dive && ["Space", "Enter"].includes(e.code))
  ) {
    e.preventDefault();
    diving(true);
  }
});
document.addEventListener("keyup", (e) => {
  if (["KeyD", "Space", "Enter"].includes(e.code) && target) diving(false);
});
$("#immerse").addEventListener("click", () => {
  if (!document.body.classList.contains("deep")) diving(false);
});

// A dedication travels in the fragment. Never inject sender text as HTML.
const post = $("#post"),
  compose = $("#compose"),
  moment = $("#moment"),
  letter = $(".letter");
let note = null,
  previewing = false;
const timing = () => ($("#stampTime").value = clock(+moment.value));
moment.oninput = timing;
function openPost(gift) {
  compose.hidden = !!gift;
  $("#invite").hidden = !gift;
  $("#postTitle").textContent = gift ? "For " + gift.to : "For someone";
  post.showModal();
  if (gift) $("#listen").focus();
}
$("#dedicate").onclick = () => {
  if (!$("#words").value) moment.value = Math.round(audio.currentTime) || 15;
  timing();
  openPost();
};
$("#cancel").onclick = () => post.close();
function showNote() {
  const reveal = !!note && audio.currentTime >= note.at;
  if (reveal === !letter.hidden) return;
  letter.hidden = !reveal;
  if (reveal && !reduced.matches)
    gsap.fromTo(
      ".letter > *",
      { opacity: 0, y: 12 },
      { opacity: 1, y: 0, duration: 1.15, stagger: 0.38, ease: "power2.out" },
    );
}
function playNote(item, preview) {
  previewing = preview;
  note = item;
  post.close();
  $(".letter span").textContent = "For " + item.to;
  $(".letter p").textContent = item.words;
  $(".letter small").textContent = item.from ? "— " + item.from : "";
  audio.currentTime = item.at - 5;
  showNote();
  if (!document.body.classList.contains("deep")) $("#immerse").click();
  if (preview) {
    $("#immerse").setAttribute("aria-label", "Return to dedication");
    $("#immerse span").textContent = "Edit note";
  }
}
audio.addEventListener("timeupdate", showNote);
$("#immerse").addEventListener("click", () => {
  if (!note || document.body.classList.contains("deep")) return;
  note = null;
  showNote();
  if (previewing) {
    audio.pause();
    openPost();
  }
  previewing = false;
});
compose.onsubmit = async (e) => {
  e.preventDefault();
  const item = {
    to: $("#to").value.trim(),
    from: $("#from").value.trim(),
    words: $("#words").value.trim(),
    at: +moment.value,
  };
  if (!item.to || !item.words) {
    $(item.to ? "#words" : "#to").focus();
    return;
  }
  if (e.submitter === $("#preview")) return playNote(item, true);
  const payload = btoa(
    String.fromCharCode(...new TextEncoder().encode(JSON.stringify(item))),
  );
  const url = shareURL + "#for=" + payload;
  try {
    await navigator.clipboard.writeText(url);
    $("#make").textContent = "Link copied ✓";
    setTimeout(() => ($("#make").textContent = "Copy dedication link"), 2500);
  } catch {
    window.prompt("Copy your dedication link", url);
  }
};
function readGift() {
  if (!location.hash.startsWith("#for=")) return;
  try {
    if (location.hash.length > 2200) throw Error();
    const gift = JSON.parse(
      new TextDecoder().decode(
        Uint8Array.from(atob(location.hash.slice(5)), (c) => c.charCodeAt(0)),
      ),
    );
    if (
      !Number.isInteger(gift.at) ||
      gift.at < 5 ||
      gift.at > 108 ||
      !["to", "from", "words"].every(
        (k) =>
          typeof gift[k] === "string" &&
          gift[k].length <= (k === "words" ? 140 : 24),
      )
    )
      throw Error();
    $("#listen").onclick = () => playNote(gift, false);
    openPost(gift);
  } catch {
    toast("This note link is incomplete.");
  }
}
readGift();
