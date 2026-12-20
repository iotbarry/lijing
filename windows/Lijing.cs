using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Windows.Forms;

[assembly: AssemblyTitle("程序猿白瑞 街头立体画生成系统")]
[assembly: AssemblyProduct("程序猿白瑞 街头立体画生成系统")]
[assembly: AssemblyCompany("程序猿白瑞")]
[assembly: AssemblyCopyright("© 2026 白瑞")]

internal static class Lijing
{
    const string Name = "程序猿白瑞 街头立体画生成系统";

    [STAThread]
    static int Main()
    {
        try
        {
            string local = Environment.GetEnvironmentVariable("LOCALAPPDATA");
            if (String.IsNullOrWhiteSpace(local) || !Path.IsPathRooted(local))
                local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            if (String.IsNullOrWhiteSpace(local))
                throw new IOException("无法找到当前用户的本地应用目录。");

            string home = Path.Combine(Path.GetFullPath(local), "BaiRui", "Lijing");
            string html = PreparePage(home);
            if (OpenApp(home, html, "Edge", @"Microsoft\Edge\Application\msedge.exe") ||
                OpenApp(home, html, "Chrome", @"Google\Chrome\Application\chrome.exe"))
                return 0;

            // No supported app-window browser was found. Let Windows open the HTML.
            Process.Start(new ProcessStartInfo(html) { UseShellExecute = true, Verb = "open" });
            return 0;
        }
        catch (Exception ex)
        {
            MessageBox.Show("未能打开街头立体画生成系统。\n请检查当前用户的磁盘空间和目录权限，"
                + "并确认电脑已安装新版 Edge 或 Chrome。\n\n" + ex.Message, Name,
                MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    static bool SamePage(string path, byte[] content)
    {
        if (!File.Exists(path)) return false;
        FileInfo info = new FileInfo(path);
        if (info.Length != content.Length || (info.Attributes & FileAttributes.ReparsePoint) != 0)
            return false;
        using (var sha = SHA256.Create())
        using (var file = File.OpenRead(path))
            return Convert.ToBase64String(sha.ComputeHash(file)) ==
                Convert.ToBase64String(sha.ComputeHash(content));
    }

    static string PreparePage(string home)
    {
        Assembly app = Assembly.GetExecutingAssembly();
        string folder = Path.Combine(home, app.GetName().Version.ToString(3));
        Directory.CreateDirectory(folder);
        string html = Path.Combine(folder, "lijing.html");
        byte[] page;
        using (Stream data = app.GetManifestResourceStream("lijing.html"))
        using (var bytes = new MemoryStream())
        {
            data.CopyTo(bytes);
            page = bytes.ToArray();
        }
        if (SamePage(html, page)) return html;

        // Write to a unique file first, then switch atomically. A concurrent launch
        // may already have installed this exact page by the time we reach Move.
        string tmp = Path.Combine(folder, Guid.NewGuid().ToString("N") + ".tmp");
        try
        {
            using (var output = new FileStream(tmp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                output.Write(page, 0, page.Length);
            if (File.Exists(html)) File.Replace(tmp, html, null);
            else File.Move(tmp, html);
        }
        catch (IOException)
        {
            if (!SamePage(html, page)) throw;
        }
        finally { if (File.Exists(tmp)) File.Delete(tmp); }
        return html;
    }

    static bool OpenApp(string home, string html, string browser, string application)
    {
        string[] roots = {
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)
        };
        string profile = Path.Combine(home, browser);
        string url = new Uri(html).AbsoluteUri;
        foreach (string root in roots)
        {
            if (String.IsNullOrEmpty(root)) continue;
            string exe = Path.Combine(root, application);
            if (!File.Exists(exe)) continue;
            try
            {
                var start = new ProcessStartInfo(exe) {
                    UseShellExecute = false,
                    WorkingDirectory = Path.GetDirectoryName(exe),
                    Arguments = "--no-first-run --no-default-browser-check --disable-background-mode "
                        + "--disable-background-networking --disable-sync "
                        + "--user-data-dir=\"" + profile + "\" --app=\"" + url + "\""
                };
                using (var launched = Process.Start(start))
                    if (launched != null) return true;
            }
            catch (System.ComponentModel.Win32Exception) { /* try next installed browser */ }
        }
        return false;
    }
}
