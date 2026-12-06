using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

namespace LumenMusicLauncher
{
    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string appRoot = ResolveRoot(baseDir);

            if (appRoot == null)
            {
                MessageBox.Show(
                    "找不到 Lumen Music 工程目录或 Electron 运行时。\n请确保 Lumen Music.exe 位于项目根目录且已运行 npm install。",
                    "Lumen Music",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                return;
            }

            string electronExe = Path.Combine(appRoot, @"node_modules\electron\dist\electron.exe");
            string mainBundle = Path.Combine(appRoot, @"dist-electron\main.cjs");
            string rendererHtml = Path.Combine(appRoot, @"dist\index.html");

            if (!File.Exists(mainBundle) || !File.Exists(rendererHtml))
            {
                var buildInfo = new ProcessStartInfo
                {
                    FileName = "cmd.exe",
                    Arguments = "/c npm run build",
                    WorkingDirectory = appRoot,
                    UseShellExecute = false,
                    CreateNoWindow = true
                };
                using (var buildProc = Process.Start(buildInfo))
                {
                    if (buildProc != null) buildProc.WaitForExit();
                }
            }

            var startInfo = new ProcessStartInfo
            {
                FileName = electronExe,
                Arguments = "\"" + appRoot + "\"",
                WorkingDirectory = appRoot,
                UseShellExecute = false,
                CreateNoWindow = true
            };

            Process.Start(startInfo);
        }

        private static string ResolveRoot(string exeDir)
        {
            string trimmed = exeDir.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            DirectoryInfo parent = Directory.GetParent(trimmed);
            string[] candidates = new[]
            {
                trimmed,
                Directory.GetCurrentDirectory(),
                parent != null ? parent.FullName : null
            };
            foreach (string candidate in candidates)
            {
                if (!string.IsNullOrEmpty(candidate) &&
                    File.Exists(Path.Combine(candidate, @"node_modules\electron\dist\electron.exe")))
                {
                    return candidate;
                }
            }
            return null;
        }
    }
}
