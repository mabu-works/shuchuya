using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Media;
using System.Text.Json;
using System.Windows.Forms;

namespace Shuchuya
{
    internal static class Program
    {
        [STAThread]
        private static void Main()
        {
            ApplicationConfiguration.Initialize();
            Application.Run(new MainForm());
        }
    }

    // ==========================================
    // ⭕ 進捗リング（Web版の SVG リングを GDI+ で描画）
    // ==========================================
    internal sealed class RingPanel : Panel
    {
        public string PhaseText = "集中";
        public string TimeText = "25:00";
        public string StateText = "待機中";
        public double Fraction = 1.0;
        public bool IsBreak = false;

        private static readonly Color TrackColor = Color.FromArgb(38, 54, 80);
        private static readonly Color AccentColor = Color.FromArgb(106, 141, 255);
        private static readonly Color BreakColor = Color.FromArgb(45, 212, 191);
        private static readonly Color TextColor = Color.FromArgb(236, 241, 248);
        private static readonly Color MutedColor = Color.FromArgb(157, 177, 199);

        public RingPanel()
        {
            DoubleBuffered = true;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            var g = e.Graphics;
            g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;

            int size = Math.Min(Width, Height) - 24;
            var rect = new Rectangle((Width - size) / 2, (Height - size) / 2, size, size);

            using (var pen = new Pen(TrackColor, 12))
            {
                g.DrawEllipse(pen, rect);
            }
            float sweep = (float)(360.0 * Math.Max(0.0, Math.Min(1.0, Fraction)));
            if (sweep > 0.01f)
            {
                using (var pen = new Pen(IsBreak ? BreakColor : AccentColor, 12))
                {
                    g.DrawArc(pen, rect, -90f, sweep);
                }
            }

            var center = new StringFormat { Alignment = StringAlignment.Center };
            using (var font = new Font("Yu Gothic UI", 13F, FontStyle.Bold))
            using (var brush = new SolidBrush(IsBreak ? BreakColor : AccentColor))
            {
                g.DrawString(PhaseText, font, brush, new RectangleF(0, Height / 2 - 58, Width, 26), center);
            }
            using (var font = new Font("Yu Gothic UI", 34F, FontStyle.Bold))
            using (var brush = new SolidBrush(TextColor))
            {
                g.DrawString(TimeText, font, brush, new RectangleF(0, Height / 2 - 34, Width, 56), center);
            }
            using (var font = new Font("Yu Gothic UI", 10F))
            using (var brush = new SolidBrush(MutedColor))
            {
                g.DrawString(StateText, font, brush, new RectangleF(0, Height / 2 + 28, Width, 24), center);
            }
        }
    }

    // ==========================================
    // 📊 直近7日の棒グラフ
    // ==========================================
    internal sealed class WeekChartPanel : Panel
    {
        public List<WeekDay> Days = new List<WeekDay>();

        private static readonly Color BarColor = Color.FromArgb(56, 76, 120);
        private static readonly Color TodayColor = Color.FromArgb(106, 141, 255);
        private static readonly Color TextColor = Color.FromArgb(236, 241, 248);
        private static readonly Color MutedColor = Color.FromArgb(157, 177, 199);

        public WeekChartPanel()
        {
            DoubleBuffered = true;
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            if (Days.Count == 0) return;
            var g = e.Graphics;

            int max = 1;
            foreach (var d in Days) max = Math.Max(max, d.Minutes);

            float colW = (float)Width / Days.Count;
            const int top = 22;
            const int bottom = 28;
            int barAreaH = Height - top - bottom;
            var center = new StringFormat { Alignment = StringAlignment.Center };

            using (var valueFont = new Font("Yu Gothic UI", 8.5F))
            using (var labelFont = new Font("Yu Gothic UI", 8.5F))
            {
                for (int i = 0; i < Days.Count; i++)
                {
                    var day = Days[i];
                    float colX = i * colW;
                    float barW = Math.Min(44f, colW - 18f);
                    float barX = colX + (colW - barW) / 2;
                    int barH = (int)Math.Round((double)day.Minutes / max * barAreaH);
                    float barY = top + (barAreaH - barH);

                    if (barH > 0)
                    {
                        using (var brush = new SolidBrush(day.IsToday ? TodayColor : BarColor))
                        {
                            g.FillRectangle(brush, barX, barY, barW, barH);
                        }
                    }
                    if (day.Minutes > 0)
                    {
                        using (var brush = new SolidBrush(TextColor))
                        {
                            g.DrawString(day.Minutes + "分", valueFont, brush, new RectangleF(colX, 2, colW, 18), center);
                        }
                    }
                    using (var brush = new SolidBrush(MutedColor))
                    {
                        g.DrawString(day.Label, labelFont, brush, new RectangleF(colX, Height - bottom + 6, colW, 18), center);
                    }
                }
            }
        }
    }

    // ==========================================
    // 🖥️ メイン画面
    // ==========================================
    internal sealed class MainForm : Form
    {
        private static readonly Color BgColor = Color.FromArgb(10, 15, 28);
        private static readonly Color SurfaceColor = Color.FromArgb(17, 26, 44);
        private static readonly Color Surface2Color = Color.FromArgb(24, 38, 66);
        private static readonly Color TextColor = Color.FromArgb(236, 241, 248);
        private static readonly Color MutedColor = Color.FromArgb(157, 177, 199);
        private static readonly Color AccentColor = Color.FromArgb(106, 141, 255);

        private const string DefaultTitle = "しゅうちゅうや for Windows｜集中タイマー";

        private readonly RingPanel _ring;
        private readonly Button _startPauseBtn;
        private readonly NumericUpDown _workInput;
        private readonly NumericUpDown _breakInput;
        private readonly Label _todaySessionsLabel;
        private readonly Label _todayMinutesLabel;
        private readonly WeekChartPanel _weekChart;
        private readonly Timer _timer = new Timer { Interval = 200 };

        private readonly AppData _data;
        private readonly FocusTimer _focus;

        public MainForm()
        {
            _data = LoadData();
            _focus = new FocusTimer(() => DateTime.Now, (phase) => TimerLogic.PhaseDuration(_data, phase));

            Text = DefaultTitle;
            ClientSize = new Size(480, 730);
            MinimumSize = new Size(496, 769);
            BackColor = BgColor;
            ForeColor = TextColor;
            Font = new Font("Yu Gothic UI", 10F);

            Controls.Add(new Label
            {
                Text = "しゅうちゅうや｜集中タイマー",
                Font = new Font("Yu Gothic UI", 15F, FontStyle.Bold),
                ForeColor = TextColor,
                Location = new Point(20, 12),
                AutoSize = true,
            });

            _ring = new RingPanel
            {
                Location = new Point(120, 52),
                Size = new Size(240, 240),
                BackColor = BgColor,
            };
            Controls.Add(_ring);

            _startPauseBtn = new Button
            {
                Text = "▶ 開始",
                Font = new Font("Yu Gothic UI", 11F, FontStyle.Bold),
                BackColor = AccentColor,
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat,
                Location = new Point(90, 306),
                Size = new Size(150, 40),
            };
            _startPauseBtn.FlatAppearance.BorderSize = 0;
            _startPauseBtn.Click += (s, e) =>
            {
                if (_focus.Running)
                {
                    _focus.Pause();
                    _timer.Stop();
                }
                else
                {
                    _focus.Start();
                    _timer.Start();
                }
                UpdateUI();
            };
            Controls.Add(_startPauseBtn);

            var resetBtn = new Button
            {
                Text = "リセット",
                BackColor = Surface2Color,
                ForeColor = TextColor,
                FlatStyle = FlatStyle.Flat,
                Location = new Point(252, 306),
                Size = new Size(130, 40),
            };
            resetBtn.Click += (s, e) =>
            {
                _focus.Reset();
                _timer.Stop();
                UpdateUI();
            };
            Controls.Add(resetBtn);

            Controls.Add(MakeLabel("設定", 20, 366));
            Controls.Add(MakeLabel("集中（分）", 20, 394));
            _workInput = new NumericUpDown
            {
                Minimum = TimerLogic.WorkMin,
                Maximum = TimerLogic.WorkMax,
                Value = _data.Work,
                Location = new Point(110, 390),
                Width = 80,
                BackColor = Surface2Color,
                ForeColor = TextColor,
            };
            _workInput.ValueChanged += (s, e) => ApplySettings();
            Controls.Add(_workInput);

            Controls.Add(MakeLabel("休憩（分）", 230, 394));
            _breakInput = new NumericUpDown
            {
                Minimum = TimerLogic.BreakMin,
                Maximum = TimerLogic.BreakMax,
                Value = _data.Break,
                Location = new Point(320, 390),
                Width = 80,
                BackColor = Surface2Color,
                ForeColor = TextColor,
            };
            _breakInput.ValueChanged += (s, e) => ApplySettings();
            Controls.Add(_breakInput);

            Controls.Add(MakeLabel("今日の実績", 20, 440));
            _todaySessionsLabel = new Label { ForeColor = TextColor, Location = new Point(20, 466), AutoSize = true };
            Controls.Add(_todaySessionsLabel);
            _todayMinutesLabel = new Label { ForeColor = TextColor, Location = new Point(230, 466), AutoSize = true };
            Controls.Add(_todayMinutesLabel);

            Controls.Add(MakeLabel("直近7日", 20, 500));
            _weekChart = new WeekChartPanel
            {
                Location = new Point(20, 526),
                Size = new Size(440, 150),
                BackColor = SurfaceColor,
            };
            Controls.Add(_weekChart);

            _timer.Tick += (s, e) => OnTick();

            UpdateUI();
            RenderStats();
        }

        private Label MakeLabel(string text, int x, int y)
        {
            return new Label { Text = text, ForeColor = MutedColor, Location = new Point(x, y), AutoSize = true };
        }

        // ==========================================
        // ⏱️ 進行
        // ==========================================
        private void OnTick()
        {
            string? ended = _focus.Tick();
            if (ended == "work")
            {
                TimerLogic.RecordWorkSession(_data, DateTime.Now);
                SaveData();
                RenderStats();
                SystemSounds.Exclamation.Play();
            }
            else if (ended == "break")
            {
                SystemSounds.Asterisk.Play();
            }
            UpdateUI();
        }

        private void ApplySettings()
        {
            _data.Work = (int)_workInput.Value;
            _data.Break = (int)_breakInput.Value;
            SaveData();
            _focus.ApplySettings();
            UpdateUI();
        }

        // ==========================================
        // 🖥️ UI 更新
        // ==========================================
        private void UpdateUI()
        {
            bool isBreak = _focus.Phase == "break";
            _ring.PhaseText = isBreak ? "休憩" : "集中";
            _ring.IsBreak = isBreak;
            _ring.TimeText = TimerLogic.FormatTime(_focus.RemainSec);
            _ring.Fraction = _focus.ProgressFraction();
            _ring.StateText = _focus.Running ? "実行中" : (_focus.RemainSec < _focus.TotalSec ? "一時停止中" : "待機中");
            _ring.Invalidate();

            _startPauseBtn.Text = _focus.Running ? "⏸ 一時停止" : (_focus.RemainSec < _focus.TotalSec ? "▶ 再開" : "▶ 開始");

            // 🕐 タイトルバーに残り時間を表示（待機中は既定タイトル）
            if (!_focus.Running && _focus.RemainSec == _focus.TotalSec && _focus.Phase == "work")
            {
                Text = DefaultTitle;
            }
            else
            {
                Text = TimerLogic.FormatTime(_focus.RemainSec) + " " + (isBreak ? "休憩" : "集中") + "｜しゅうちゅうや";
            }
        }

        // ==========================================
        // 📊 統計
        // ==========================================
        private void RenderStats()
        {
            var today = TimerLogic.TodayStats(_data, DateTime.Now);
            _todaySessionsLabel.Text = "セッション: " + today.Sessions + " 回";
            _todayMinutesLabel.Text = "集中時間: " + today.Minutes + "分";
            _weekChart.Days = TimerLogic.BuildWeek(_data, DateTime.Now);
            _weekChart.Invalidate();
        }

        // ==========================================
        // 💾 保存・読み込み
        // ==========================================
        private static string DataPath()
        {
            string dir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Shuchuya");
            Directory.CreateDirectory(dir);
            return Path.Combine(dir, "data.json");
        }

        private static AppData LoadData()
        {
            try
            {
                string path = DataPath();
                if (File.Exists(path))
                {
                    var loaded = JsonSerializer.Deserialize<AppData>(File.ReadAllText(path));
                    if (loaded != null) return TimerLogic.Sanitize(loaded);
                }
            }
            catch (Exception)
            {
                // 📥 読み込めない場合は既定値で始める（Web版と同じ扱い）
            }
            return new AppData();
        }

        private void SaveData()
        {
            try
            {
                File.WriteAllText(DataPath(), JsonSerializer.Serialize(_data));
            }
            catch (Exception)
            {
                // 💾 保存できない環境では無視する
            }
        }
    }
}
