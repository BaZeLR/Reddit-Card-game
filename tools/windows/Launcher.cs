using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Poker Lounge")]
[assembly: AssemblyProduct("Poker Lounge")]
[assembly: AssemblyDescription("Play Poker Lounge in your browser")]
[assembly: AssemblyVersion("1.0.0.0")]

internal static class Launcher
{
    private const string Title = "Poker Lounge";

    [STAThread]
    private static void Main(string[] args)
    {
        Application.EnableVisualStyles();
        try
        {
            // A second double-click should reopen the same server, including during startup.
            bool showBrowser = Array.IndexOf(args, "--no-browser") < 0;
            bool first;
            using (var open = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\PokerLounge.Open", out first))
            {
                if (!first)
                {
                    if (showBrowser) open.Set();
                    return;
                }
                var data = Path.Combine(Environment.GetEnvironmentVariable("LOCALAPPDATA"), Title);
                var runtime = Path.Combine(data, "runtime-" + Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(runtime);
                try
                {
                    using (var splash = new Form())
                    {
                        if (showBrowser) ShowStartup(splash);
                        using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("PokerLounge.zip"))
                        using (var archive = new ZipArchive(stream))
                            archive.ExtractToDirectory(runtime);
                    }
                    Run(data, runtime, open, showBrowser);
                }
                finally
                {
                    // Only this run's freshly created directory. Saves and logs are siblings.
                    Directory.Delete(runtime, true);
                }
            }
        }
        catch (Exception error)
        {
            MessageBox.Show(error.Message, Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private static void ShowStartup(Form splash)
    {
        splash.Text = Title;
        splash.FormBorderStyle = FormBorderStyle.None;
        splash.StartPosition = FormStartPosition.CenterScreen;
        splash.ShowInTaskbar = false;
        splash.ClientSize = new Size(338, 108);
        splash.BackColor = Color.FromArgb(12, 30, 46);
        splash.UseWaitCursor = true;
        splash.Paint += (s, e) =>
        {
            using (var chip = Icon.ExtractAssociatedIcon(Application.ExecutablePath))
            using (var name = new Font("Georgia", 29, FontStyle.Regular, GraphicsUnit.Pixel))
            using (var detail = new Font("Segoe UI", 15, FontStyle.Regular, GraphicsUnit.Pixel))
            using (var rim = new Pen(Color.FromArgb(168, 128, 67)))
            {
                e.Graphics.DrawRectangle(rim, 0, 0, splash.ClientSize.Width - 1, splash.ClientSize.Height - 1);
                e.Graphics.DrawIcon(chip, new Rectangle(30, 30, 48, 48));
                TextRenderer.DrawText(e.Graphics, Title, name, new Point(94, 21), Color.FromArgb(255, 222, 157));
                TextRenderer.DrawText(e.Graphics, "Opening your table...", detail, new Point(99, 62), Color.AliceBlue);
            }
        };
        splash.Show();
        splash.Refresh();
    }

    private static void Run(string data, string runtime, EventWaitHandle open, bool showBrowser)
    {
        var entry = Path.Combine(runtime, "server", "local.mjs");
        var start = new ProcessStartInfo(Path.Combine(runtime, "node.exe"), "\"" + entry + "\"")
        {
            WorkingDirectory = data,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true
        };
        start.EnvironmentVariables.Remove("NODE_OPTIONS");
        start.EnvironmentVariables.Remove("NODE_PATH");
        start.EnvironmentVariables.Remove("POKER_LOG_FILE");
        start.EnvironmentVariables["POKER_STANDALONE"] = "1";
        using (var server = Process.Start(start))
        {
            try
            {
                var errors = server.StandardError.ReadToEndAsync();
                var ready = server.StandardOutput.ReadLineAsync();
                int port;
                if (!ready.Wait(20000)) throw new TimeoutException("Poker Lounge took too long to start.");
                if (!Int32.TryParse(ready.Result, out port) || port < 1 || port > 65535)
                    throw new Exception("The game server could not start.\n" + (errors.IsCompleted ? errors.Result : ""));

                var url = "http://127.0.0.1:" + port + "/";
                var saves = Directory.CreateDirectory(Path.Combine(data, "local_saves"));
                using (var icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath))
                using (var menu = new ContextMenuStrip())
                using (var tray = new NotifyIcon { Icon = icon, Text = Title, ContextMenuStrip = menu })
                using (var timer = new System.Windows.Forms.Timer { Interval = 400 })
                {
                    menu.Items.Add("Open Poker Lounge", null, (s, e) => OpenBrowser(url));
                    menu.Items.Add("Open characters folder", null, (s, e) => Process.Start(Path.Combine(data, "Characters")));
                    menu.Items.Add("Open saves folder", null, (s, e) => Process.Start(saves.FullName));
                    menu.Items.Add(new ToolStripSeparator());
                    menu.Items.Add("Exit Poker Lounge", null, (s, e) => Application.ExitThread());
                    tray.DoubleClick += (s, e) => OpenBrowser(url);
                    timer.Tick += (s, e) =>
                    {
                        if (server.HasExited) Application.ExitThread();
                        else if (open.WaitOne(0)) OpenBrowser(url);
                    };
                    tray.Visible = true;
                    timer.Start();
                    if (open.WaitOne(0) || showBrowser) OpenBrowser(url);
                    Application.Run();
                    if (server.HasExited) throw new Exception("The game server stopped.\n" + errors.Result);
                }
            }
            finally
            {
                if (!server.HasExited)
                {
                    server.StandardInput.Close();
                    if (!server.WaitForExit(4000))
                    {
                        server.Kill();
                        server.WaitForExit();
                    }
                }
            }
        }
    }

    private static void OpenBrowser(string url)
    {
        foreach (var folder in new[] { "ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA" })
        {
            var root = Environment.GetEnvironmentVariable(folder);
            if (String.IsNullOrEmpty(root)) continue;
            var chrome = Path.Combine(root, @"Google\Chrome\Application\chrome.exe");
            if (File.Exists(chrome))
            {
                Process.Start(chrome, "--new-tab " + url);
                return;
            }
        }
        Process.Start(url);
    }
}
