"use strict";

// ==========================================
// 🧪 しゅうちゅうや ― timer-core.js の単体テスト
// 時刻はフェイク時計で固定し、カウントダウン計算を検証する。
// ==========================================

const test = require("node:test");
const assert = require("node:assert/strict");
const Core = require("../timer-core.js");

// 固定可能なフェイク時計（ミリ秒）
function fakeClock(startMs) {
  let now = startMs;
  return {
    now: () => now,
    advanceMs: (ms) => {
      now += ms;
    },
    advanceSec: (sec) => {
      now += sec * 1000;
    },
  };
}

function makeTimer(clock, settings) {
  const s = settings || { work: 25, break: 5 };
  return new Core.FocusTimer({
    now: clock.now,
    durationOf: (phase) => (phase === "work" ? s.work : s.break) * 60,
  });
}

// ---------- ⚙️ 設定の正規化 ----------

test("clampMinutes: 数値化できない値は fallback を返す", () => {
  assert.equal(Core.clampMinutes("abc", 5, 90, 25), 25);
  assert.equal(Core.clampMinutes(undefined, 5, 90, 25), 25);
  assert.equal(Core.clampMinutes(NaN, 1, 30, 5), 5);
});

test("clampMinutes: 四捨五入して範囲内に収める", () => {
  assert.equal(Core.clampMinutes(25.6, 5, 90, 25), 26);
  assert.equal(Core.clampMinutes(25.4, 5, 90, 25), 25);
  assert.equal(Core.clampMinutes(3, 5, 90, 25), 5);
  assert.equal(Core.clampMinutes(120, 5, 90, 25), 90);
  assert.equal(Core.clampMinutes("30", 5, 90, 25), 30);
});

test("parseSettings: 空・破損 JSON は既定値 25/5", () => {
  assert.deepEqual(Core.parseSettings(null), { work: 25, break: 5 });
  assert.deepEqual(Core.parseSettings(""), { work: 25, break: 5 });
  assert.deepEqual(Core.parseSettings("{broken"), { work: 25, break: 5 });
});

test("parseSettings: 保存値を読み、範囲外は丸める", () => {
  assert.deepEqual(Core.parseSettings('{"work":50,"break":15}'), { work: 50, break: 15 });
  assert.deepEqual(Core.parseSettings('{"work":300,"break":0}'), { work: 90, break: 1 });
  assert.deepEqual(Core.parseSettings('{"work":"abc"}'), { work: 25, break: 5 });
});

test("parseStats: 破損 JSON は空オブジェクト", () => {
  assert.deepEqual(Core.parseStats(null), {});
  assert.deepEqual(Core.parseStats("{broken"), {});
  assert.deepEqual(Core.parseStats('{"2026-11-28":{"sessions":2,"minutes":50}}'), {
    "2026-11-28": { sessions: 2, minutes: 50 },
  });
});

// ---------- 📅 日付・整形 ----------

test("dateKey: ローカル日付をゼロ埋めして返す", () => {
  assert.equal(Core.dateKey(new Date(2026, 0, 5, 12, 0, 0)), "2026-01-05");
  assert.equal(Core.dateKey(new Date(2026, 10, 28, 23, 59, 59)), "2026-11-28");
});

test("formatTime: MM:SS 形式", () => {
  assert.equal(Core.formatTime(0), "00:00");
  assert.equal(Core.formatTime(59), "00:59");
  assert.equal(Core.formatTime(60), "01:00");
  assert.equal(Core.formatTime(65), "01:05");
  assert.equal(Core.formatTime(1500), "25:00");
  assert.equal(Core.formatTime(5400), "90:00");
});

// ---------- ⏱️ カウントダウン（固定時計） ----------

test("初期状態は集中 25:00・待機中", () => {
  const clock = fakeClock(1_000_000);
  const timer = makeTimer(clock);
  assert.equal(timer.phase, "work");
  assert.equal(timer.totalSec, 1500);
  assert.equal(timer.remainSec, 1500);
  assert.equal(timer.running, false);
  assert.equal(timer.progressFraction(), 1);
});

test("カウントダウンは終了時刻ベースで進む", () => {
  const clock = fakeClock(1_000_000);
  const timer = makeTimer(clock);
  timer.start();
  clock.advanceSec(60);
  assert.equal(timer.tick(), null);
  assert.equal(timer.remainSec, 1440);
  // 0.5 秒単位の丸め: 開始から 61.5 秒後は残り 1439 秒（1500-61.5=1438.5 → 1439）
  clock.advanceMs(1500);
  assert.equal(timer.tick(), null);
  assert.equal(timer.remainSec, 1439);
});

test("一時停止で残り時間を確定し、再開すると続きから進む", () => {
  const clock = fakeClock(1_000_000);
  const timer = makeTimer(clock);
  timer.start();
  clock.advanceSec(30);
  timer.tick();
  timer.pause();
  assert.equal(timer.remainSec, 1470);
  assert.equal(timer.running, false);
  // 停止中に時間が流れても残りは変わらない
  clock.advanceSec(600);
  assert.equal(timer.tick(), null);
  assert.equal(timer.remainSec, 1470);
  // 再開して残りを使い切ると集中フェーズが終わる
  timer.start();
  clock.advanceSec(1470);
  assert.equal(timer.tick(), "work");
});

test("フェーズは 集中→休憩→集中 と自動で切り替わり続ける", () => {
  const clock = fakeClock(1_000_000);
  const timer = makeTimer(clock);
  timer.start();
  clock.advanceSec(1500);
  assert.equal(timer.tick(), "work");
  assert.equal(timer.phase, "break");
  assert.equal(timer.totalSec, 300);
  assert.equal(timer.remainSec, 300);
  assert.equal(timer.running, true); // 次フェーズは自動開始
  clock.advanceSec(300);
  assert.equal(timer.tick(), "break");
  assert.equal(timer.phase, "work");
  assert.equal(timer.totalSec, 1500);
  assert.equal(timer.remainSec, 1500);
});

test("リセットは集中フェーズの初期状態へ戻す", () => {
  const clock = fakeClock(1_000_000);
  const timer = makeTimer(clock);
  timer.start();
  clock.advanceSec(1500);
  timer.tick(); // 休憩へ
  clock.advanceSec(60);
  timer.tick();
  timer.reset();
  assert.equal(timer.phase, "work");
  assert.equal(timer.totalSec, 1500);
  assert.equal(timer.remainSec, 1500);
  assert.equal(timer.running, false);
  assert.equal(timer.tick(), null);
});

test("実行中の設定変更は次フェーズから反映される", () => {
  const clock = fakeClock(1_000_000);
  const settings = { work: 25, break: 5 };
  const timer = makeTimer(clock, settings);
  timer.start();
  clock.advanceSec(10);
  settings.work = 50;
  settings.break = 10;
  timer.applySettings(); // 実行中は何も変わらない
  assert.equal(timer.totalSec, 1500);
  clock.advanceSec(1490);
  assert.equal(timer.tick(), "work");
  assert.equal(timer.totalSec, 600); // 休憩は新しい設定 10 分
  clock.advanceSec(600);
  assert.equal(timer.tick(), "break");
  assert.equal(timer.totalSec, 3000); // 次の集中は新しい設定 50 分
});

test("待機・一時停止中の設定変更は現在のフェーズへ即時反映される", () => {
  const clock = fakeClock(1_000_000);
  const settings = { work: 25, break: 5 };
  const timer = makeTimer(clock, settings);
  timer.start();
  clock.advanceSec(30);
  timer.tick();
  timer.pause();
  settings.work = 40;
  timer.applySettings();
  assert.equal(timer.totalSec, 2400);
  assert.equal(timer.remainSec, 2400);
});

// ---------- 🏷️ ラベル ----------

test("stateLabel / startButtonLabel の3状態", () => {
  assert.equal(Core.stateLabel(true, 100, 1500), "実行中");
  assert.equal(Core.stateLabel(false, 100, 1500), "一時停止中");
  assert.equal(Core.stateLabel(false, 1500, 1500), "待機中");
  assert.equal(Core.startButtonLabel(true, 100, 1500), "⏸ 一時停止");
  assert.equal(Core.startButtonLabel(false, 100, 1500), "▶ 再開");
  assert.equal(Core.startButtonLabel(false, 1500, 1500), "▶ 開始");
});

test("tabTitle: 待機中だけ既定タイトル、それ以外は残り時間付き", () => {
  const def = "しゅうちゅうや｜集中タイマー";
  assert.equal(
    Core.tabTitle({ running: false, remainSec: 1500, totalSec: 1500, phase: "work" }, def),
    def,
  );
  assert.equal(
    Core.tabTitle({ running: true, remainSec: 1499, totalSec: 1500, phase: "work" }, def),
    "24:59 集中｜しゅうちゅうや",
  );
  assert.equal(
    Core.tabTitle({ running: true, remainSec: 61, totalSec: 300, phase: "break" }, def),
    "01:01 休憩｜しゅうちゅうや",
  );
});

test("chimeFrequencies: 集中終了は低→高、休憩終了は高→低", () => {
  assert.deepEqual(Core.chimeFrequencies("work"), [880, 1174.66]);
  assert.deepEqual(Core.chimeFrequencies("break"), [1174.66, 880]);
});

// ---------- 📊 統計 ----------

test("recordWorkSession: その日にセッションと分数を加算する", () => {
  const stats = {};
  const day = new Date(2026, 10, 28, 15, 0, 0);
  Core.recordWorkSession(stats, day, 25);
  assert.deepEqual(stats, { "2026-11-28": { sessions: 1, minutes: 25 } });
  Core.recordWorkSession(stats, day, 25);
  assert.deepEqual(stats["2026-11-28"], { sessions: 2, minutes: 50 });
  // 別の日は別エントリ
  Core.recordWorkSession(stats, new Date(2026, 10, 27, 9, 0, 0), 40);
  assert.deepEqual(stats["2026-11-27"], { sessions: 1, minutes: 40 });
  assert.deepEqual(stats["2026-11-28"], { sessions: 2, minutes: 50 });
});

test("todayStats: 記録のない日はゼロを返す", () => {
  assert.deepEqual(Core.todayStats({}, new Date(2026, 10, 28)), { sessions: 0, minutes: 0 });
});

test("buildWeek: 今日を含む7日分を古い順に返し、高さを最大値比で出す", () => {
  const today = new Date(2026, 10, 28, 12, 0, 0); // 2026-11-28 は土曜
  const stats = {
    "2026-11-22": { sessions: 1, minutes: 25 },
    "2026-11-27": { sessions: 2, minutes: 50 },
    "2026-11-28": { sessions: 1, minutes: 10 },
  };
  const week = Core.buildWeek(stats, today);
  assert.equal(week.length, 7);
  assert.equal(week[0].key, "2026-11-22");
  assert.equal(week[6].key, "2026-11-28");
  assert.equal(week[6].isToday, true);
  assert.equal(week[0].isToday, false);
  assert.equal(week[6].label, "11/28(土)");
  assert.equal(week[0].label, "11/22(日)");
  // 最大 50 分を 100% とする
  assert.equal(week[0].heightPct, 50);
  assert.equal(week[5].heightPct, 100);
  assert.equal(week[6].heightPct, 20);
  assert.equal(week[1].heightPct, 0);
  assert.equal(week[5].valueLabel, "50分");
  assert.equal(week[1].valueLabel, "");
});

test("buildWeek: 全日ゼロでも高さは 0 のまま（最大値は1で割る）", () => {
  const week = Core.buildWeek({}, new Date(2026, 10, 28));
  assert.ok(week.every((d) => d.heightPct === 0 && d.valueLabel === ""));
});

// ---------- 💾 保存形式 ----------

test("保存形式: 設定と統計の JSON 形が従来どおりである", () => {
  assert.equal(
    JSON.stringify(Core.parseSettings('{"work":25,"break":5}')),
    '{"work":25,"break":5}',
  );
  const stats = {};
  Core.recordWorkSession(stats, new Date(2026, 10, 28, 8, 0, 0), 25);
  assert.equal(JSON.stringify(stats), '{"2026-11-28":{"sessions":1,"minutes":25}}');
  assert.equal(Core.SETTINGS_KEY, "shuchuya-settings-v1");
  assert.equal(Core.STATS_KEY, "shuchuya-stats-v1");
  assert.equal(Core.THEME_KEY, "shuchuya-theme");
});
