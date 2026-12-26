using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using System.Windows.Automation;

class WorkRallyUsage {
  delegate bool EnumProc(IntPtr hwnd, IntPtr data);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr data);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);

  static readonly Regex AriaBalance = new Regex(@"^积分余额\s+([0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?)$");

  static bool IsWorkRally(IntPtr window) {
    uint pid;
    GetWindowThreadProcessId(window, out pid);
    try {
      using (var process = Process.GetProcessById((int)pid))
        return process.ProcessName.Equals("WorkRally", StringComparison.OrdinalIgnoreCase);
    } catch { return false; }
  }

  class WindowReading {
    public string ariaBalance;
    public List<string> labels = new List<string>();
  }

  static readonly Regex Amount = new Regex(@"^[0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?$");

  // Restrict the helper's stdout to one balance. Never send UI text to the parent process.
  static string[] BalanceFields(List<string> labels) {
    const string description = "可适用于所有项目消费";
    for (int i = 0; i < labels.Count; i++) {
      if (labels[i] != "企业余额" && labels[i] != "账户余额") continue;
      string amount = null;
      bool found = false;
      for (int j = i + 1; j < labels.Count && j <= i + 4; j++) {
        if (labels[j].Contains(description)) found = true;
        if (amount == null && Amount.IsMatch(labels[j])) amount = labels[j];
      }
      if (found && amount != null) return new[] { labels[i], amount, description };
    }
    for (int i = 0; i + 1 < labels.Count; i++) {
      if (labels[i] == "剩余积分" && Amount.IsMatch(labels[i + 1]) &&
          (i + 2 >= labels.Count || !labels[i + 2].StartsWith("/")))
        return new[] { "剩余积分", labels[i + 1] };
    }
    return null;
  }

  static WindowReading ReadWindow(IntPtr window) {
    var root = AutomationElement.FromHandle(window);
    var result = new WindowReading();

    // 1. Direct match on aria-label="积分余额 <amount>" (from WorkRally's credits module).
    var ariaCondition = new OrCondition(
      new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Group),
      new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Custom),
      new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Pane),
      new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text));
    int scanned = 0;
    foreach (AutomationElement item in root.FindAll(TreeScope.Descendants, ariaCondition)) {
      if (++scanned > 600) break;
      try {
        if (item.Current.IsOffscreen) continue;
        var name = item.Current.Name;
        if (String.IsNullOrWhiteSpace(name)) continue;
        name = name.Trim();
        var m = AriaBalance.Match(name);
        if (m.Success) {
          result.ariaBalance = m.Groups[1].Value;
          return result;
        }
        if (item.Current.ControlType == ControlType.Text && name.Length <= 80 && result.labels.Count < 240) {
          result.labels.Add(name);
        }
      } catch { }
    }
    return result;
  }

  [STAThread] static void Main() {
    Console.OutputEncoding = new UTF8Encoding(false);
    var windows = new List<IntPtr>();
    EnumWindows(delegate(IntPtr hwnd, IntPtr data) {
      if (IsWindowVisible(hwnd) && IsWorkRally(hwnd)) windows.Add(hwnd);
      return true;
    }, IntPtr.Zero);

    if (windows.Count == 0) {
      Console.WriteLine("{\"status\":\"closed\"}");
      return;
    }

    string[] best = null;
    bool failed = false;
    foreach (var window in windows) {
      if (IsIconic(window)) continue;
      try {
        var current = ReadWindow(window);
        if (current == null) continue;
        if (current.ariaBalance != null) {
          Console.WriteLine(new JavaScriptSerializer().Serialize(new {
            status = "ready",
            ariaBalance = current.ariaBalance
          }));
          return;
        }
        if (best == null) best = BalanceFields(current.labels);
      } catch { failed = true; }
    }

    if (best != null) {
      Console.WriteLine(new JavaScriptSerializer().Serialize(new {
        status = "ready",
        labels = best
      }));
      return;
    }

    var status = failed ? "unavailable" : "usage_hidden";
    Console.WriteLine("{\"status\":\"" + status + "\"}");
  }
}
