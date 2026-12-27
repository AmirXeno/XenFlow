# Read-only Windows process-tree sample. Run editions separately on the same workload.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('notchflow','notchflow-personal')][string]$Edition,
    [ValidateRange(1,3600)][int]$Seconds = 300,
    [ValidateRange(1,20)][int]$Runs = 3,
    [ValidateRange(0,600)][int]$Warmup = 60,
    [ValidateSet('grip','compact','expanded','studio','minimized','fullscreen','two-viewers')][string]$State = 'grip'
)
$ErrorActionPreference = 'Stop'
$root = @(Get-Process -Name $Edition)
if ($root.Count -ne 1) { throw 'Start exactly one instance of the selected edition.' }
$rootId = $root[0].Id
$startTicks = $root[0].StartTime.Ticks
$logical = [Environment]::ProcessorCount
function Get-NotchFlowTreeSample {
    $rootProcess = Get-Process -Id $rootId
    if ($rootProcess.StartTime.Ticks -ne $startTicks) { throw 'Root process changed.' }
    $rows = Get-CimInstance -ClassName Win32_Process -Property ProcessId,ParentProcessId,CreationDate,UserModeTime,KernelModeTime,PrivatePageCount
    $ids = [Collections.Generic.HashSet[uint32]]::new()
    [void]$ids.Add($rootId)
    do {
        $size = $ids.Count
        foreach ($row in $rows) {
            if ($ids.Contains($row.ParentProcessId) -and $row.CreationDate.Ticks -ge ($startTicks - 10000)) {
                [void]$ids.Add($row.ProcessId)
            }
        }
    } while ($size -ne $ids.Count)
    $times = @{}
    $memory = 0.0
    foreach ($row in $rows) {
        if (-not $ids.Contains($row.ProcessId)) { continue }
        $key = "$($row.ProcessId)-$($row.CreationDate.Ticks)"
        $times[$key] = ([double]$row.UserModeTime + [double]$row.KernelModeTime) / 10000000
        $memory += [double]$row.PrivatePageCount
    }
    if ($times.Count -eq 0) { throw 'No readable process counters.' }
    [pscustomobject]@{ Times = $times; MiB = $memory / 1MB }
}
function Get-NotchFlowMedian([double[]]$Values) {
    $ordered = @($Values | Sort-Object)
    $middle = [int][Math]::Floor($ordered.Count / 2)
    if ($ordered.Count % 2 -eq 1) { return $ordered[$middle] }
    return ($ordered[$middle-1] + $ordered[$middle]) / 2
}
Start-Sleep -Seconds $Warmup
for ($run = 1; $run -le $Runs; $run++) {
    $prev = Get-NotchFlowTreeSample
    $t = [Diagnostics.Stopwatch]::StartNew()
    $cpu = 0.0
    $mem = [Collections.Generic.List[double]]::new()
    $changes = 0
    do {
        Start-Sleep -Seconds 1
        $now = Get-NotchFlowTreeSample
        $mem.Add($now.MiB)
        foreach ($key in $now.Times.Keys) {
            if ($prev.Times.ContainsKey($key)) { $cpu += [Math]::Max(0, $now.Times[$key]-$prev.Times[$key]) }
            else { $changes++ }
        }
        foreach ($key in $prev.Times.Keys) {
            if (-not $now.Times.ContainsKey($key)) { $changes++ }
        }
        $prev = $now
    } while ($t.Elapsed.TotalSeconds -lt $Seconds)
    $t.Stop()
    [pscustomobject]@{
        Edition = $Edition
        State = $State
        Run = $run
        ElapsedSeconds = [Math]::Round($t.Elapsed.TotalSeconds,2)
        Samples = $mem.Count
        CpuPercent = [Math]::Round(100 * $cpu / ($t.Elapsed.TotalSeconds * $logical),4)
        MedianPrivateMiB = [Math]::Round((Get-NotchFlowMedian $mem.ToArray()),2)
        ProcessChanges = $changes
    }
}
