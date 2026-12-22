# 在本目录运行：.\batchAnalysisBuild.cmd
$ErrorActionPreference = 'Stop';
$season = '2026-2027';
$tasks = @(
    [PSCustomObject]@{ Name = '欧冠'; League = 'championsLeague' }
    [PSCustomObject]@{ Name = '英超'; League = 'epl' }
    [PSCustomObject]@{ Name = '意甲'; League = 'serieA' }
    [PSCustomObject]@{ Name = '德甲'; League = 'bundesliga' }
    [PSCustomObject]@{ Name = '西甲'; League = 'laLiga' }
);
$steps = @(
    'build'
    'xgStory'
    'teamStrength'
    'keyPlayerStarts'
    'scheduleDifficulty'
    'sameOpeningHandicap'
    'monthlySchedule'
    'teamOverview'
    'teamBroadStrength'
);
$total = $tasks.Count * $steps.Count;
$failed = [System.Collections.Generic.List[object]]::new();
$successCount = 0;
$analysisDirectory = Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'analysis-cli';

# CLI 以 analysis-cli 为工作目录，结束或异常时恢复调用者目录。
Push-Location -LiteralPath $analysisDirectory;
try {
    foreach ($task in $tasks) {
        # 每个赛事先刷新全赛季指标，再依次生成八份专题分析，单项失败不阻断后续命令。
        foreach ($step in $steps) {
            $number = $successCount + $failed.Count + 1;
            Write-Host ('[{0}/{1}] {2} {3} {4}' -f $number, $total, $step, $task.Name, $season);
            $nodeArgs = @("bin/$step.js");
            if ($step -eq 'build') {
                $nodeArgs = @('bin/cli.js', 'build');
            }
            try {
                & node @nodeArgs '--league' $task.League '--season' $season;
                if ($LASTEXITCODE -ne 0) {
                    throw ('{0} 进程退出码：{1}' -f $step, $LASTEXITCODE);
                }
                $successCount++;
            } catch {
                $failed.Add([PSCustomObject]@{
                    Name = $task.Name;
                    League = $task.League;
                    Season = $season;
                    Command = $step;
                    Error = $_.Exception.Message;
                });
                Write-Host ('失败：{0}；{1}；{2}' -f $task.Name, $step, $_.Exception.Message);
            }
        }
    }
} finally {
    Pop-Location;
}

Write-Host ('批量分析 结束：成功 {0}，失败 {1}，总计 {2}。' -f $successCount, $failed.Count, $total);
if ($failed.Count -gt 0) {
    $failed | Format-Table Name, League, Season, Command, Error -AutoSize -Wrap | Out-Host;
    exit 1;
}
exit 0;
