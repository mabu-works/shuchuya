using System;
using System.Text.Json;
using Shuchuya;

// ==========================================
// 🧪 しゅうちゅうや ― TimerLogic の簡易テストランナー
// 時刻を固定した FocusTimer でカウントダウン計算を検証する。
// 失敗があれば終了コード 1 を返す。
// ==========================================
internal static class LogicTestProgram
{
    private static int _failures = 0;
    private static int _checks = 0;

    private static void Eq<T>(T expected, T actual, string name)
    {
        _checks++;
        if (!Equals(expected, actual))
        {
            _failures++;
            Console.WriteLine($"FAIL: {name} — expected [{expected}], got [{actual}]");
        }
    }

    private static void True(bool condition, string name)
    {
        _checks++;
        if (!condition)
        {
            _failures++;
            Console.WriteLine($"FAIL: {name}");
        }
    }

    private static int Main()
    {
        // ---------- ⚙️ 設定の正規化 ----------
        var sanitized = TimerLogic.Sanitize(new AppData { Work = 300, Break = 0 });
        Eq(90, sanitized.Work, "Sanitize: work は上限 90 に丸める");
        Eq(1, sanitized.Break, "Sanitize: break は下限 1 に丸める");
        var low = TimerLogic.Sanitize(new AppData { Work = 3, Break = 45 });
        Eq(5, low.Work, "Sanitize: work は下限 5 に丸める");
        Eq(30, low.Break, "Sanitize: break は上限 30 に丸める");
        var nullStats = TimerLogic.Sanitize(new AppData { Stats = null! });
        True(nullStats.Stats != null, "Sanitize: Stats が null なら空辞書にする");

        // ---------- 📅 日付・整形 ----------
        Eq("2026-01-05", TimerLogic.DateKey(new DateTime(2026, 1, 5, 12, 0, 0)), "DateKey: ゼロ埋め");
        Eq("00:00", TimerLogic.FormatTime(0), "FormatTime: 0");
        Eq("01:05", TimerLogic.FormatTime(65), "FormatTime: 65");
        Eq("25:00", TimerLogic.FormatTime(1500), "FormatTime: 1500");
        Eq("90:00", TimerLogic.FormatTime(5400), "FormatTime: 5400");
        Eq(1, TimerLogic.RoundSeconds(1499), "RoundSeconds: 1499ms → 1");
        Eq(2, TimerLogic.RoundSeconds(1500), "RoundSeconds: 1500ms → 2（四捨五入）");
        Eq(3, TimerLogic.RoundSeconds(2500), "RoundSeconds: 2500ms → 3");

        // ---------- ⏱️ カウントダウン（固定時計） ----------
        var data = new AppData();
        var now = new DateTime(2026, 11, 28, 10, 0, 0);
        var timer = new FocusTimer(() => now, (p) => TimerLogic.PhaseDuration(data, p));
        Eq("work", timer.Phase, "初期フェーズは work");
        Eq(1500, timer.TotalSec, "初期 total は 25分");
        Eq(1500, timer.RemainSec, "初期 remain は 25分");
        True(!timer.Running, "初期状態は停止");

        timer.Start();
        now = now.AddSeconds(60);
        Eq<string?>(null, timer.Tick(), "60秒経過ではフェーズは終わらない");
        Eq(1440, timer.RemainSec, "60秒経過で残り 1440 秒");

        // 一時停止と再開
        now = now.AddSeconds(30);
        timer.Tick();
        timer.Pause();
        Eq(1410, timer.RemainSec, "一時停止で残り 1410 秒に確定");
        now = now.AddSeconds(600);
        Eq<string?>(null, timer.Tick(), "停止中は tick しても進まない");
        Eq(1410, timer.RemainSec, "停止中は残りが変わらない");
        timer.Start();
        now = now.AddSeconds(1410);
        Eq<string?>("work", timer.Tick(), "残りを使い切ると集中フェーズ終了");
        Eq("break", timer.Phase, "集中の次は休憩");
        Eq(300, timer.TotalSec, "休憩は 5分");
        Eq(300, timer.RemainSec, "休憩は自動開始で満タン");
        True(timer.Running, "次フェーズは自動で実行中");

        now = now.AddSeconds(300);
        Eq<string?>("break", timer.Tick(), "休憩が終わると break 終了");
        Eq("work", timer.Phase, "休憩の次は集中");
        Eq(1500, timer.TotalSec, "集中は 25分に戻る");

        // リセット
        now = now.AddSeconds(120);
        timer.Tick();
        timer.Reset();
        Eq("work", timer.Phase, "リセットで集中へ");
        Eq(1500, timer.RemainSec, "リセットで満タン");
        True(!timer.Running, "リセットで停止");

        // 実行中の設定変更は次フェーズから
        var data2 = new AppData();
        var now2 = new DateTime(2026, 11, 28, 10, 0, 0);
        var timer2 = new FocusTimer(() => now2, (p) => TimerLogic.PhaseDuration(data2, p));
        timer2.Start();
        now2 = now2.AddSeconds(10);
        data2.Work = 50;
        data2.Break = 10;
        timer2.ApplySettings();
        Eq(1500, timer2.TotalSec, "実行中の設定変更は現在のフェーズに影響しない");
        now2 = now2.AddSeconds(1490);
        Eq<string?>("work", timer2.Tick(), "集中終了");
        Eq(600, timer2.TotalSec, "休憩は新しい設定 10分");

        // 待機中の設定変更は即時反映
        var data3 = new AppData();
        var now3 = new DateTime(2026, 11, 28, 10, 0, 0);
        var timer3 = new FocusTimer(() => now3, (p) => TimerLogic.PhaseDuration(data3, p));
        data3.Work = 40;
        timer3.ApplySettings();
        Eq(2400, timer3.TotalSec, "待機中の設定変更は即時反映");
        Eq(2400, timer3.RemainSec, "待機中の設定変更で残りもリセット");

        // ---------- 📊 統計 ----------
        var stats = new AppData();
        var day = new DateTime(2026, 11, 28, 15, 0, 0);
        TimerLogic.RecordWorkSession(stats, day);
        Eq(1, stats.Stats["2026-11-28"].Sessions, "記録: セッション 1");
        Eq(25, stats.Stats["2026-11-28"].Minutes, "記録: 分数は設定値 25");
        stats.Work = 40;
        TimerLogic.RecordWorkSession(stats, day);
        Eq(2, stats.Stats["2026-11-28"].Sessions, "記録: セッション 2");
        Eq(65, stats.Stats["2026-11-28"].Minutes, "記録: 分数は完了時点の設定で加算");

        var weekData = new AppData();
        weekData.Stats["2026-11-22"] = new DayStat { Sessions = 1, Minutes = 25 };
        weekData.Stats["2026-11-27"] = new DayStat { Sessions = 2, Minutes = 50 };
        var week = TimerLogic.BuildWeek(weekData, new DateTime(2026, 11, 28, 12, 0, 0));
        Eq(7, week.Count, "直近7日は7件");
        Eq("11/22(日)", week[0].Label, "最古の日ラベル");
        Eq("11/28(土)", week[6].Label, "今日のラベル");
        True(week[6].IsToday, "最後が今日");
        Eq(50, week[5].Minutes, "昨日の分数");

        // ---------- 💾 保存形式 ----------
        string json = JsonSerializer.Serialize(new AppData());
        Eq("{\"Work\":25,\"Break\":5,\"Stats\":{}}", json, "保存 JSON の形（既定値）");
        var loaded = JsonSerializer.Deserialize<AppData>(
            "{\"Work\":30,\"Break\":10,\"Stats\":{\"2026-11-28\":{\"Sessions\":2,\"Minutes\":50}}}");
        True(loaded != null, "従来形式の JSON を読める");
        Eq(30, loaded!.Work, "読み込み: Work");
        Eq(10, loaded.Break, "読み込み: Break");
        Eq(2, loaded.Stats["2026-11-28"].Sessions, "読み込み: Sessions");
        Eq(50, loaded.Stats["2026-11-28"].Minutes, "読み込み: Minutes");

        Console.WriteLine($"checks: {_checks}, failures: {_failures}");
        if (_failures == 0)
        {
            Console.WriteLine("All logic tests passed.");
            return 0;
        }
        return 1;
    }
}
