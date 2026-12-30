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
  if (modal.open || e.ctrlKey || e.metaKey || e.altKey) return;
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
const message = encodeURIComponent("Undertow by Nera — " + location.href);
$("#wa").href = "https://wa.me/?text=" + message;
$("#mail").href = "mailto:?subject=Undertow%20by%20Nera&body=" + message;
$("#copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    $("#copy").firstChild.textContent = "Link copied";
    setTimeout(() => ($("#copy").firstChild.textContent = "Copy link"), 2000);
  } catch {
    window.prompt("Copy this link", location.href);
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
gsap.ticker.add(spin);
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
