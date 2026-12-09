"use strict";

// ==========================================
// 🖥️ しゅうちゅうや ― 画面との接続
// 計算は timer-core.js（ShuchuyaCore）に任せ、ここでは
// localStorage・音・DOM の入出力だけを扱う。
// ==========================================

const Core = window.ShuchuyaCore;
const DEFAULT_TITLE = document.title;
const RING_C = 2 * Math.PI * 88; // SVG 円の円周（r=88）

// ------------------------------------------
// 💾 保存（localStorage）
// ------------------------------------------
function readStored(key) {
  try {
    return localStorage.getItem(key);
  } catch (e) {
    return null;
  }
}

function writeStored(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (e) {
    /* 💾 保存できない環境ではそのまま続行する */
  }
}

const settings = Core.parseSettings(readStored(Core.SETTINGS_KEY));
const stats = Core.parseStats(readStored(Core.STATS_KEY));

function saveSettings() {
  writeStored(Core.SETTINGS_KEY, JSON.stringify(settings));
}

function saveStats() {
  writeStored(Core.STATS_KEY, JSON.stringify(stats));
}

// ------------------------------------------
// 🔔 通知音（Web Audio のサイン波2音チャイム、音源ファイルなし）
// ------------------------------------------
let audioCtx = null;

function ensureAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
}

function playChime(endedPhase) {
  ensureAudio();
  if (!audioCtx) return;
  const notes = Core.chimeFrequencies(endedPhase);
  const t0 = audioCtx.currentTime + 0.02;
  notes.forEach((freq, i) => {
    const osc = audioCtx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;
    const gain = audioCtx.createGain();
    const start = t0 + i * 0.22;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.22, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(start);
    osc.stop(start + 0.4);
  });
}

// ------------------------------------------
// ⏱️ タイマー本体と定期実行
// ------------------------------------------
const timer = new Core.FocusTimer({
  now: () => Date.now(),
  durationOf: (phase) => (phase === "work" ? settings.work : settings.break) * 60,
});

let tickId = null;

function startTicking() {
  if (tickId !== null) clearInterval(tickId);
  tickId = setInterval(onTick, 200);
}

function stopTicking() {
  if (tickId !== null) {
    clearInterval(tickId);
    tickId = null;
  }
}

function onTick() {
  const ended = timer.tick();
  if (ended === "work") {
    Core.recordWorkSession(stats, new Date(), settings.work);
    saveStats();
    renderStats();
  }
  if (ended !== null) playChime(ended);
  updateUI();
}

// ------------------------------------------
// 🖥️ 画面部品
// ------------------------------------------
const phaseLabel = document.getElementById("phaseLabel");
const timeText = document.getElementById("timeText");
const stateText = document.getElementById("stateText");
const ringFg = document.getElementById("ringFg");
const startPauseBtn = document.getElementById("startPauseBtn");
const resetBtn = document.getElementById("resetBtn");
const workInput = document.getElementById("workInput");
const breakInput = document.getElementById("breakInput");
const todaySessions = document.getElementById("todaySessions");
const todayMinutes = document.getElementById("todayMinutes");
const weekChart = document.getElementById("weekChart");

ringFg.style.strokeDasharray = String(RING_C);
ringFg.style.strokeDashoffset = "0";

function updateUI() {
  const isBreak = timer.phase === "break";
  phaseLabel.textContent = isBreak ? "休憩" : "集中";
  phaseLabel.classList.toggle("break", isBreak);
  ringFg.classList.toggle("break", isBreak);
  timeText.textContent = Core.formatTime(timer.remainSec);
  ringFg.style.strokeDashoffset = String(RING_C * (1 - timer.progressFraction()));
  stateText.textContent = Core.stateLabel(timer.running, timer.remainSec, timer.totalSec);
  startPauseBtn.textContent = Core.startButtonLabel(timer.running, timer.remainSec, timer.totalSec);
  document.title = Core.tabTitle(timer, DEFAULT_TITLE);
}

startPauseBtn.addEventListener("click", () => {
  if (timer.running) {
    timer.pause();
    stopTicking();
  } else {
    ensureAudio();
    timer.start();
    startTicking();
  }
  updateUI();
});

resetBtn.addEventListener("click", () => {
  timer.reset();
  stopTicking();
  document.title = DEFAULT_TITLE;
  updateUI();
});

// ------------------------------------------
// ⚙️ 設定 UI
// ------------------------------------------
function applySettingsFromInputs() {
  const next = Core.sanitizeSettings({ work: workInput.value, break: breakInput.value });
  settings.work = next.work;
  settings.break = next.break;
  workInput.value = String(settings.work);
  breakInput.value = String(settings.break);
  saveSettings();
  timer.applySettings();
  updateUI();
}

workInput.addEventListener("change", applySettingsFromInputs);
breakInput.addEventListener("change", applySettingsFromInputs);

// ------------------------------------------
// 📊 統計表示
// ------------------------------------------
function renderStats() {
  const today = Core.todayStats(stats, new Date());
  todaySessions.textContent = String(today.sessions);
  todayMinutes.textContent = today.minutes + "分";

  weekChart.innerHTML = "";
  for (const day of Core.buildWeek(stats, new Date())) {
    const col = document.createElement("div");
    col.className = "bar-col";

    const value = document.createElement("span");
    value.className = "bar-value";
    value.textContent = day.valueLabel;

    const bar = document.createElement("div");
    bar.className = "bar" + (day.isToday ? " today" : "");
    bar.style.height = day.heightPct + "%";

    const label = document.createElement("span");
    label.className = "bar-label";
    label.textContent = day.label;

    col.append(value, bar, label);
    weekChart.appendChild(col);
  }
}

// ------------------------------------------
// 🚀 初期化
// ------------------------------------------
workInput.value = String(settings.work);
breakInput.value = String(settings.break);
updateUI();
renderStats();

// ------------------------------------------
// 🌙 テーマ切り替え
// ------------------------------------------
(function initTheme() {
  const root = document.documentElement;
  function apply(theme) {
    root.setAttribute("data-theme", theme);
    const btn = document.getElementById("themeToggle");
    if (btn) btn.setAttribute("aria-pressed", theme === "light" ? "true" : "false");
  }
  let current = root.getAttribute("data-theme");
  if (current !== "light" && current !== "dark") {
    current = readStored(Core.THEME_KEY);
  }
  apply(current === "light" ? "light" : "dark");
  const btn = document.getElementById("themeToggle");
  if (btn) {
    btn.addEventListener("click", () => {
      const next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
      apply(next);
      writeStored(Core.THEME_KEY, next);
    });
  }
})();
