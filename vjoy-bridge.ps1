# Touch Stream vJoy bridge
# Right-stick drift compensation. Positive values push the right stick right.
param(
  [ValidateRange(-1.0, 1.0)]
  [double]$RightStickBias = 0.12
)
# Run in an elevated PowerShell window:
#   powershell -ExecutionPolicy Bypass -File .\vjoy-bridge.ps1
$ErrorActionPreference = 'Stop'
$VJoyDll = 'C:\Program Files\vJoy\x64\vJoyInterface.dll'
if (!(Test-Path $VJoyDll)) { throw "找不到 vJoyInterface.dll，请确认 vJoy 已安装。" }

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class VJoyNative {
  [DllImport("vJoyInterface.dll", CallingConvention=CallingConvention.Cdecl)] public static extern bool vJoyEnabled();
  [DllImport("vJoyInterface.dll", CallingConvention=CallingConvention.Cdecl)] public static extern bool AcquireVJD(uint rID);
  [DllImport("vJoyInterface.dll", CallingConvention=CallingConvention.Cdecl)] public static extern bool RelinquishVJD(uint rID);
  [DllImport("vJoyInterface.dll", CallingConvention=CallingConvention.Cdecl)] public static extern bool ResetVJD(uint rID);
  [DllImport("vJoyInterface.dll", CallingConvention=CallingConvention.Cdecl)] public static extern bool SetBtn(bool value, uint rID, byte button);
  [DllImport("vJoyInterface.dll", CallingConvention=CallingConvention.Cdecl)] public static extern bool SetAxis(int value, uint rID, uint axis);
  [DllImport("vJoyInterface.dll", CallingConvention=CallingConvention.Cdecl)] public static extern bool SetDiscPov(int value, uint rID, byte pov);
}
'@

$env:PATH = "C:\Program Files\vJoy\x64;$env:PATH"
$device = 1
if (![VJoyNative]::vJoyEnabled()) { throw "vJoy 驱动未启用。" }
if (![VJoyNative]::AcquireVJD($device)) { throw "无法占用 vJoy Device 1。请关闭其他 vJoy feeder。" }
[VJoyNative]::ResetVJD($device) | Out-Null

$buttonMap = @{
  A=1; B=2; X=3; Y=4; LB=5; RB=6; START=7; SELECT=8
}
$axisMap = @{ leftX=0x30; leftY=0x31; rightX=0x33; rightY=0x34 }
$listener = [Net.HttpListener]::new()
$listener.Prefixes.Add('http://127.0.0.1:8765/')
$listener.Start()
Write-Host 'vJoy bridge listening on http://127.0.0.1:8765'
Write-Host (('右摇杆漂移补偿：{0:+0.000;-0.000;0.000}（正值向右）' -f $RightStickBias))
Write-Host '按 Ctrl+C 停止。'

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $ctx.Response.Headers.Add('Access-Control-Allow-Origin','*')
    $ctx.Response.Headers.Add('Access-Control-Allow-Headers','content-type')
    $ctx.Response.Headers.Add('Access-Control-Allow-Methods','GET, POST, OPTIONS')
    if ($ctx.Request.HttpMethod -eq 'OPTIONS') { $ctx.Response.StatusCode=204; $ctx.Response.Close(); continue }
    if ($ctx.Request.HttpMethod -eq 'GET' -and $ctx.Request.Url.AbsolutePath -eq '/health') {
      $out=[Text.Encoding]::UTF8.GetBytes('{"ok":true}')
      $ctx.Response.ContentType='application/json'; $ctx.Response.StatusCode=200
      $ctx.Response.OutputStream.Write($out,0,$out.Length); $ctx.Response.Close(); continue
    }
    if ($ctx.Request.HttpMethod -ne 'POST' -or $ctx.Request.Url.AbsolutePath -ne '/input') { $ctx.Response.StatusCode=404; $ctx.Response.Close(); continue }
    $reader = [IO.StreamReader]::new($ctx.Request.InputStream)
    $body = $reader.ReadToEnd(); $reader.Close()
    $msg = $body | ConvertFrom-Json
    if ($msg.type -eq 'button' -and $buttonMap.ContainsKey($msg.button)) {
      [VJoyNative]::SetBtn([bool]$msg.pressed,$device,[byte]$buttonMap[$msg.button]) | Out-Null
    } elseif ($msg.type -eq 'axis') {
      $x=[double]$msg.x; $y=[double]$msg.y
      $xv=[int](($x+1)*16383.5); $yv=[int]((1-$y)*16383.5)
      if ($msg.axis -eq 'left') {
        [VJoyNative]::SetAxis($xv,$device,$axisMap.leftX) | Out-Null
        [VJoyNative]::SetAxis($yv,$device,$axisMap.leftY) | Out-Null
      } elseif ($msg.axis -eq 'right') {
        $x = [Math]::Max(-1.0, [Math]::Min(1.0, $x + $RightStickBias))
        $xv=[int](($x+1)*16383.5)
        [VJoyNative]::SetAxis($xv,$device,$axisMap.rightX) | Out-Null
        [VJoyNative]::SetAxis($yv,$device,$axisMap.rightY) | Out-Null
      }
    }
    $out=[Text.Encoding]::UTF8.GetBytes('{"ok":true}')
    $ctx.Response.ContentType='application/json'; $ctx.Response.StatusCode=200
    $ctx.Response.OutputStream.Write($out,0,$out.Length); $ctx.Response.Close()
  }
} finally {
  [VJoyNative]::ResetVJD($device) | Out-Null
  [VJoyNative]::RelinquishVJD($device) | Out-Null
  $listener.Stop()
}
