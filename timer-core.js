"use strict";

// ==========================================
// 🍅 しゅうちゅうや ― 純粋ロジック
// DOM に触れない計算だけを集めたモジュール。
// ブラウザでは window.ShuchuyaCore、Node では module.exports として使う。
// ==========================================

const SETTINGS_KEY = "shuchuya-settings-v1";
const STATS_KEY = "shuchuya-stats-v1";
const THEME_KEY = "shuchuya-theme";

const WORK_MIN = 5;
const WORK_MAX = 90;
const WORK_DEFAULT = 25;
const BREAK_MIN = 1;
const BREAK_MAX = 30;
const BREAK_DEFAULT = 5;

const WEEKDAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"];

// ------------------------------------------
// ⚙️ 設定値の正規化
// 数値化できなければ fallback、できれば四捨五入して範囲内に収める。
// ------------------------------------------
function clampMinutes(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function sanitizeSettings(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    work: clampMinutes(src.work, WORK_MIN, WORK_MAX, WORK_DEFAULT),
    break: clampMinutes(src.break, BREAK_MIN, BREAK_MAX, BREAK_DEFAULT),
  };
}

// 💾 保存済み JSON 文字列から設定を読む。壊れていれば既定値を返す。
function parseSettings(jsonText) {
  try {
    return sanitizeSettings(JSON.parse(jsonText || "{}"));
  } catch (e) {
    return { work: WORK_DEFAULT, break: BREAK_DEFAULT };
  }
}

// 💾 保存済み JSON 文字列から統計を読む。壊れていれば空オブジェクトを返す。
function parseStats(jsonText) {
  try {
    const parsed = JSON.parse(jsonText || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (e) {
    return {};
  }
}

// ------------------------------------------
// 📅 日付
// ローカル日付を "YYYY-MM-DD" 形式のキーにする。
// ------------------------------------------
function dateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + d;
}

// ------------------------------------------
// ⏱️ 表示整形
// ------------------------------------------
function formatTime(totalSec) {
  const sec = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
}

// 📊 状態ラベル（実行中 / 一時停止中 / 待機中）
function stateLabel(running, remainSec, totalSec) {
  if (running) return "実行中";
  return remainSec < totalSec ? "一時停止中" : "待機中";
}

// 🔘 開始・一時停止ボタンのラベル
function startButtonLabel(running, remainSec, totalSec) {
  if (running) return "⏸ 一時停止";
  return remainSec < totalSec ? "▶ 再開" : "▶ 開始";
}

// 🏷️ タブタイトル。待機中（集中フェーズの初期状態）だけ既定タイトルに戻す。
function tabTitle(state, defaultTitle) {
  if (!state.running && state.remainSec === state.totalSec && state.phase === "work") {
    return defaultTitle;
  }
  const phaseName = state.phase === "break" ? "休憩" : "集中";
  return formatTime(state.remainSec) + " " + phaseName + "｜しゅうちゅうや";
}

// ------------------------------------------
// 🔔 通知音
// フェーズ終了音の周波数列。集中終了は低→高、休憩終了は高→低。
// ------------------------------------------
function chimeFrequencies(endedPhase) {
  return endedPhase === "work" ? [880, 1174.66] : [1174.66, 880];
}

// ------------------------------------------
// ⏱️ タイマー状態機械
// 終了時刻（endAt）ベースで残り時間を算出するので、
// タブがバックグラウンドでも誤差が蓄積しない。
// now はミリ秒を返す関数を注入する（テストで時刻を固定するため）。
// ------------------------------------------
class FocusTimer {
  constructor(options) {
    this._now = options.now;
    this._durationOf = options.durationOf; // (phase) => 秒
    this.phase = "work";
    this.totalSec = this._durationOf(this.phase);
    this.remainSec = this.totalSec;
    this.running = false;
    this.endAtMs = null;
  }

  start() {
    this.running = true;
    this.endAtMs = this._now() + this.remainSec * 1000;
  }

  pause() {
    this.running = false;
    if (this.endAtMs !== null) {
      this.remainSec = Math.max(0, Math.round((this.endAtMs - this._now()) / 1000));
    }
    this.endAtMs = null;
  }

  reset() {
    this.running = false;
    this.endAtMs = null;
    this.phase = "work";
    this.totalSec = this._durationOf(this.phase);
    this.remainSec = this.totalSec;
  }

  // 🧮 残り時間を再計算する。フェーズが終わっていたら次のフェーズへ
  // 自動で切り替えて開始し、終了したフェーズ名（"work" | "break"）を返す。
  // まだ終わっていなければ null を返す。
  tick() {
    if (this.endAtMs === null) return null;
    this.remainSec = Math.max(0, Math.round((this.endAtMs - this._now()) / 1000));
    if (this.remainSec > 0) return null;
    const ended = this.phase;
    this.phase = ended === "work" ? "break" : "work";
    this.totalSec = this._durationOf(this.phase);
    this.remainSec = this.totalSec;
    this.endAtMs = this._now() + this.remainSec * 1000;
    return ended;
  }

  // ⚙️ 設定変更の反映。待機・一時停止中は現在のフェーズの長さで
  // 残り時間をリセットし、実行中は次のフェーズから反映される。
  applySettings() {
    if (this.running) return;
    this.totalSec = this._durationOf(this.phase);
    this.remainSec = this.totalSec;
    this.endAtMs = null;
  }

  progressFraction() {
    return this.totalSec > 0 ? this.remainSec / this.totalSec : 0;
  }
}

// ------------------------------------------
// 📊 統計
// ------------------------------------------

// 🍅 集中セッション1回分をその日の記録へ加える。加算する分数は
// 完了時点の設定値（集中分数）を使う。
function recordWorkSession(stats, date, workMinutes) {
  const key = dateKey(date);
  if (!stats[key]) stats[key] = { sessions: 0, minutes: 0 };
  stats[key].sessions += 1;
  stats[key].minutes += workMinutes;
  return stats;
}

function todayStats(stats, date) {
  return stats[dateKey(date)] || { sessions: 0, minutes: 0 };
}

// 📅 今日を含む直近7日分を古い順に返す。棒グラフ用の高さ（%）付き。
function buildWeek(stats, today) {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today.getTime());
    d.setDate(d.getDate() - i);
    const entry = stats[dateKey(d)] || { sessions: 0, minutes: 0 };
    days.push({
      date: d,
      key: dateKey(d),
      minutes: entry.minutes,
      isToday: i === 0,
      label: d.getMonth() + 1 + "/" + d.getDate() + "(" + WEEKDAY_LABELS[d.getDay()] + ")",
    });
  }
  const max = Math.max(1, ...days.map((d) => d.minutes));
  for (const day of days) {
    day.heightPct = Math.round((day.minutes / max) * 100);
    day.valueLabel = day.minutes > 0 ? day.minutes + "分" : "";
  }
  return days;
}

const ShuchuyaCore = {
  SETTINGS_KEY,
  STATS_KEY,
  THEME_KEY,
  WORK_MIN,
  WORK_MAX,
  WORK_DEFAULT,
  BREAK_MIN,
  BREAK_MAX,
  BREAK_DEFAULT,
  WEEKDAY_LABELS,
  clampMinutes,
  sanitizeSettings,
  parseSettings,
  parseStats,
  dateKey,
  formatTime,
  stateLabel,
  startButtonLabel,
  tabTitle,
  chimeFrequencies,
  FocusTimer,
  recordWorkSession,
  todayStats,
  buildWeek,
};

if (typeof module !== "undefined" && module.exports) {
  module.exports = ShuchuyaCore;
}
if (typeof window !== "undefined") {
  window.ShuchuyaCore = ShuchuyaCore;
}
