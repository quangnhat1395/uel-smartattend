// UEL SmartAttend - trình khởi chạy .exe
//
// File .exe chứa sẵn app.zip (giao diện web, server.ps1, cloudflared.exe). Khi chạy:
//   1. Giải nén vào %LOCALAPPDATA%\UEL-SmartAttend\app-<mã phiên bản> (chỉ lần đầu của mỗi phiên bản).
//   2. Chạy server.ps1 bằng PowerShell có sẵn của Windows, dữ liệu lưu ở ...\UEL-SmartAttend\data.
//   3. Gắn PowerShell và cloudflared vào một Job Object: đóng cửa sổ là tắt hết, không sót tiến trình.
//
// Build: packaging\build.ps1 (dùng csc.exe của .NET Framework 4.x có sẵn trong Windows).
using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

[assembly: AssemblyTitle("UEL SmartAttend")]
[assembly: AssemblyDescription("Diem danh sinh vien bang ma QR dong")]
[assembly: AssemblyProduct("UEL SmartAttend")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

static class Launcher
{
    const string AppName = "UEL-SmartAttend";

    static int Main(string[] args)
    {
        try { Console.OutputEncoding = Encoding.UTF8; } catch { }
        Console.Title = "UEL SmartAttend - Diem danh QR dong";

        bool createdNew;
        using (var mutex = new Mutex(true, "Local\\UEL-SmartAttend-Server", out createdNew))
        {
            if (!createdNew)
            {
                Console.WriteLine("Phan mem dang chay o mot cua so khac. Dang mo lai trang giang vien...");
                try { Process.Start("http://localhost:8080"); } catch { }
                Thread.Sleep(2500);
                return 0;
            }
            return Run(args);
        }
    }

    static int Run(string[] args)
    {
        // UEL_SMARTATTEND_HOME: đổi nơi giải nén + lưu dữ liệu (ví dụ chạy từ USB, hoặc để thử nghiệm).
        string root = Environment.GetEnvironmentVariable("UEL_SMARTATTEND_HOME");
        if (string.IsNullOrEmpty(root))
        {
            root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), AppName);
        }
        string dataDir = Path.Combine(root, "data");
        Directory.CreateDirectory(dataDir);

        // Mã chương trình (không phải dữ liệu) có thể giải nén ở chỗ khác nếu chỗ đầu bị chặn ghi
        // (diệt virus, quyền thư mục...). Dữ liệu lớp vẫn luôn ở dataDir.
        var appRoots = new System.Collections.Generic.List<string> { root };
        appRoots.Add(Path.Combine(Path.GetTempPath(), AppName));
        try { appRoots.Add(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, AppName + "-app")); } catch { }

        string appDir = null;
        var errors = new System.Text.StringBuilder();
        foreach (string candidate in appRoots)
        {
            try
            {
                Directory.CreateDirectory(candidate);
                appDir = ExtractApp(candidate);
                break;
            }
            catch (Exception ex)
            {
                errors.AppendLine(" - " + candidate + ": " + ex.GetType().Name + ": " + ex.Message);
                if (appDir == null && candidate != appRoots[appRoots.Count - 1])
                    Console.WriteLine("Khong giai nen duoc vao " + candidate + " - thu cho khac...");
            }
        }
        if (appDir == null)
        {
            Console.ForegroundColor = ConsoleColor.Red;
            Console.WriteLine("Khong giai nen duoc phan mem:");
            Console.WriteLine(errors.ToString());
            Console.ResetColor();
            Pause();
            return 1;
        }

        string powershell = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System),
            "WindowsPowerShell\\v1.0\\powershell.exe");
        if (!File.Exists(powershell)) powershell = "powershell.exe";

        var psi = new ProcessStartInfo
        {
            FileName = powershell,
            Arguments = "-NoProfile -ExecutionPolicy Bypass -File \"" + Path.Combine(appDir, "server.ps1") +
                        "\" -DataDir \"" + dataDir + "\"" + (args.Length > 0 ? " " + string.Join(" ", args) : ""),
            UseShellExecute = false,
            WorkingDirectory = appDir
        };

        IntPtr job = CreateKillOnCloseJob();
        int exitCode;
        using (Process server = Process.Start(psi))
        {
            if (job != IntPtr.Zero) AssignProcessToJobObject(job, server.Handle);
            server.WaitForExit();
            exitCode = server.ExitCode;
        }
        if (exitCode != 0)
        {
            Console.WriteLine();
            Console.WriteLine("May chu da dung (ma loi " + exitCode + ").");
            Pause();
        }
        return exitCode;
    }

    /// Giải nén app.zip nhúng trong .exe; mỗi phiên bản một thư mục, xóa các phiên bản cũ.
    static string ExtractApp(string root)
    {
        byte[] zip;
        using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("app.zip"))
        {
            if (s == null) throw new InvalidOperationException("Thieu app.zip trong file .exe");
            using (var ms = new MemoryStream())
            {
                s.CopyTo(ms);
                zip = ms.ToArray();
            }
        }

        string hash;
        using (var sha = SHA256.Create())
        {
            hash = BitConverter.ToString(sha.ComputeHash(zip)).Replace("-", "").Substring(0, 12).ToLowerInvariant();
        }
        string appDir = Path.Combine(root, "app-" + hash);
        string marker = Path.Combine(appDir, ".extracted");

        if (!File.Exists(marker))
        {
            Console.WriteLine("Dang chuan bi phan mem (chi lan dau cua moi phien ban)...");
            // Giải nén thẳng vào thư mục phiên bản, ghi dấu ".extracted" sau cùng: không đổi tên
            // thư mục, vì phần mềm diệt virus thường giữ khóa cloudflared.exe vừa giải nén
            // (đổi tên khi đó sẽ báo "Access to the path ... is denied").
            Directory.CreateDirectory(appDir);
            using (var ms = new MemoryStream(zip))
            using (var archive = new ZipArchive(ms, ZipArchiveMode.Read))
            {
                string appFull = Path.GetFullPath(appDir) + Path.DirectorySeparatorChar;
                foreach (ZipArchiveEntry entry in archive.Entries)
                {
                    string dest = Path.GetFullPath(Path.Combine(appDir, entry.FullName));
                    if (!dest.StartsWith(appFull, StringComparison.OrdinalIgnoreCase)) continue;
                    if (entry.FullName.EndsWith("/")) { Directory.CreateDirectory(dest); continue; }
                    Directory.CreateDirectory(Path.GetDirectoryName(dest));
                    ExtractWithRetry(entry, dest);
                }
            }
            File.WriteAllText(marker, DateTime.Now.ToString("o"));
        }

        foreach (string old in Directory.GetDirectories(root, "app-*"))
        {
            if (string.Equals(Path.GetFullPath(old), Path.GetFullPath(appDir), StringComparison.OrdinalIgnoreCase)) continue;
            try { Directory.Delete(old, true); } catch { /* phiên bản cũ có thể đang được dùng */ }
        }
        return appDir;
    }

    /// File có thể đang bị khóa (diệt virus đang quét, bản cũ còn chạy): thử lại vài lần.
    /// Nếu file đích giống hệt rồi thì bỏ qua.
    static void ExtractWithRetry(ZipArchiveEntry entry, string dest)
    {
        for (int attempt = 1; ; attempt++)
        {
            try
            {
                if (File.Exists(dest) && new FileInfo(dest).Length == entry.Length && SameContent(entry, dest)) return;
                entry.ExtractToFile(dest, true);
                return;
            }
            catch (IOException) { if (attempt >= 20) throw; }
            catch (UnauthorizedAccessException) { if (attempt >= 20) throw; }
            System.Threading.Thread.Sleep(500);
        }
    }

    static bool SameContent(ZipArchiveEntry entry, string path)
    {
        using (var sha = SHA256.Create())
        {
            byte[] a, b;
            using (Stream s = entry.Open()) a = sha.ComputeHash(s);
            using (Stream f = File.OpenRead(path)) b = sha.ComputeHash(f);
            return Convert.ToBase64String(a) == Convert.ToBase64String(b);
        }
    }

    static void Pause()
    {
        Console.WriteLine("Nhan phim bat ky de dong cua so...");
        try { Console.ReadKey(true); } catch { }
    }

    // ---- Job Object: tắt cả cây tiến trình (PowerShell + cloudflared) khi trình khởi chạy kết thúc ----
    const int JobObjectExtendedLimitInformation = 9;
    const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x2000;

    [StructLayout(LayoutKind.Sequential)]
    struct JOBOBJECT_BASIC_LIMIT_INFORMATION
    {
        public long PerProcessUserTimeLimit;
        public long PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize;
        public UIntPtr MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass;
        public uint SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct IO_COUNTERS
    {
        public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount;
        public ulong ReadTransferCount, WriteTransferCount, OtherTransferCount;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
    {
        public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
        public IO_COUNTERS IoInfo;
        public UIntPtr ProcessMemoryLimit;
        public UIntPtr JobMemoryLimit;
        public UIntPtr PeakProcessMemoryUsed;
        public UIntPtr PeakJobMemoryUsed;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr CreateJobObject(IntPtr attributes, string name);

    [DllImport("kernel32.dll")]
    static extern bool SetInformationJobObject(IntPtr job, int infoClass, ref JOBOBJECT_EXTENDED_LIMIT_INFORMATION info, uint length);

    [DllImport("kernel32.dll")]
    static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);

    static IntPtr CreateKillOnCloseJob()
    {
        IntPtr job = CreateJobObject(IntPtr.Zero, null);
        if (job == IntPtr.Zero) return IntPtr.Zero;
        var info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        if (!SetInformationJobObject(job, JobObjectExtendedLimitInformation, ref info,
                (uint)Marshal.SizeOf(typeof(JOBOBJECT_EXTENDED_LIMIT_INFORMATION))))
        {
            return IntPtr.Zero;
        }
        // Handle của job được giữ tới khi tiến trình này thoát; Windows đóng nó và tắt cả cây tiến trình.
        return job;
    }
}
