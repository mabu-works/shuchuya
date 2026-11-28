using System;
using System.Collections.Generic;

namespace Shuchuya
{
    // ==========================================
    // 💾 保存データ（Web版の localStorage の代わりに JSON ファイルで保持）
    // JSON の形は {"Work":..,"Break":..,"Stats":{"YYYY-MM-DD":{"Sessions":..,"Minutes":..}}}
    // ==========================================
    public sealed class DayStat
    {
        public int Sessions { get; set; }
        public int Minutes { get; set; }
    }

    public sealed class AppData
    {
        public int Work { get; set; } = TimerLogic.WorkDefault;
        public int Break { get; set; } = TimerLogic.BreakDefault;
        public Dictionary<string, DayStat> Stats { get; set; } = new Dictionary<string, DayStat>();
    }

    // 直近7日の1日分（グラフ表示用）
    public sealed class WeekDay
    {
        public string Label { get; set; } = "";
        public int Minutes { get; set; }
        public bool IsToday { get; set; }
    }

    // ==========================================
    // 🧮 純粋ロジック（画面に依存しない計算）
    // Web版 timer-core.js と同じ仕様を保つ。
    // ==========================================
    public static class TimerLogic
    {
        public const int WorkMin = 5;
        public const int WorkMax = 90;
        public const int WorkDefault = 25;
        public const int BreakMin = 1;
        public const int BreakMax = 30;
        public const int BreakDefault = 5;

        private static readonly string[] WeekdayLabels = { "日", "月", "火", "水", "木", "金", "土" };

        public static int Clamp(int value, int min, int max)
        {
            return Math.Min(max, Math.Max(min, value));
        }

        // 読み込んだ設定を範囲内に収め、統計の欠けを補う
        public static AppData Sanitize(AppData data)
        {
            data.Work = Clamp(data.Work, WorkMin, WorkMax);
            data.Break = Clamp(data.Break, BreakMin, BreakMax);
            data.Stats ??= new Dictionary<string, DayStat>();
            return data;
        }

        public static int PhaseDuration(AppData data, string phase)
        {
            return (phase == "work" ? data.Work : data.Break) * 60;
        }

        public static string FormatTime(int totalSec)
        {
            int sec = Math.Max(0, totalSec);
            return (sec / 60).ToString("D2") + ":" + (sec % 60).ToString("D2");
        }

        public static string DateKey(DateTime date)
        {
            return date.ToString("yyyy-MM-dd");
        }

        // ミリ秒を秒へ四捨五入する（Web版の Math.round と同じ）
        public static int RoundSeconds(double milliseconds)
        {
            return (int)Math.Floor(milliseconds / 1000.0 + 0.5);
        }

        // 集中セッション1回分をその日の記録へ加える
        public static void RecordWorkSession(AppData data, DateTime now)
        {
            string key = DateKey(now);
            if (!data.Stats.TryGetValue(key, out var entry))
            {
                entry = new DayStat();
                data.Stats[key] = entry;
            }
            entry.Sessions += 1;
            entry.Minutes += data.Work;
        }

        public static DayStat TodayStats(AppData data, DateTime now)
        {
            return data.Stats.TryGetValue(DateKey(now), out var entry) ? entry : new DayStat();
        }

        // 今日を含む直近7日分を古い順に返す
        public static List<WeekDay> BuildWeek(AppData data, DateTime today)
        {
            var days = new List<WeekDay>();
            for (int i = 6; i >= 0; i--)
            {
                var d = today.Date.AddDays(-i);
                var entry = data.Stats.TryGetValue(DateKey(d), out var e) ? e : new DayStat();
                days.Add(new WeekDay
                {
                    Label = $"{d.Month}/{d.Day}({WeekdayLabels[(int)d.DayOfWeek]})",
                    Minutes = entry.Minutes,
                    IsToday = i == 0,
                });
            }
            return days;
        }
    }

    // ==========================================
    // ⏱️ タイマー状態機械
    // 終了時刻（EndAt）ベースで残り時間を算出する。
    // 時刻は Func<DateTime> で注入する（テストで固定するため）。
    // ==========================================
    public sealed class FocusTimer
    {
        private readonly Func<DateTime> _now;
        private readonly Func<string, int> _durationOf;

        public string Phase { get; private set; } = "work";
        public int TotalSec { get; private set; }
        public int RemainSec { get; private set; }
        public bool Running { get; private set; }
        public DateTime? EndAt { get; private set; }

        public FocusTimer(Func<DateTime> now, Func<string, int> durationOf)
        {
            _now = now;
            _durationOf = durationOf;
            TotalSec = _durationOf(Phase);
            RemainSec = TotalSec;
        }

        public void Start()
        {
            Running = true;
            EndAt = _now().AddSeconds(RemainSec);
        }

        public void Pause()
        {
            Running = false;
            if (EndAt.HasValue)
            {
                RemainSec = Math.Max(0, TimerLogic.RoundSeconds((EndAt.Value - _now()).TotalMilliseconds));
            }
            EndAt = null;
        }

        public void Reset()
        {
            Running = false;
            EndAt = null;
            Phase = "work";
            TotalSec = _durationOf(Phase);
            RemainSec = TotalSec;
        }

        // 残り時間を再計算する。フェーズが終わっていたら次のフェーズへ
        // 自動で切り替えて開始し、終了したフェーズ名を返す。まだなら null。
        public string? Tick()
        {
            if (!EndAt.HasValue) return null;
            RemainSec = Math.Max(0, TimerLogic.RoundSeconds((EndAt.Value - _now()).TotalMilliseconds));
            if (RemainSec > 0) return null;
            string ended = Phase;
            Phase = ended == "work" ? "break" : "work";
            TotalSec = _durationOf(Phase);
            RemainSec = TotalSec;
            EndAt = _now().AddSeconds(RemainSec);
            return ended;
        }

        // 設定変更の反映。待機・一時停止中は現在のフェーズの長さで
        // 残り時間をリセットし、実行中は次のフェーズから反映される。
        public void ApplySettings()
        {
            if (Running) return;
            TotalSec = _durationOf(Phase);
            RemainSec = TotalSec;
            EndAt = null;
        }

        public double ProgressFraction()
        {
            return TotalSec > 0 ? (double)RemainSec / TotalSec : 0;
        }
    }
}
