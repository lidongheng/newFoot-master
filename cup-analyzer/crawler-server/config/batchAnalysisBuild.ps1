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
$failed = [System.Collections.Generic.List[object]]::new();
$successCount = 0;
$analysisDirectory = Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'analysis-cli';

# CLI 以 analysis-cli 为工作目录，结束或异常时恢复调用者目录。
Push-Location -LiteralPath $analysisDirectory;
try {
    for ($index = 0; $index -lt $tasks.Count; $index++) {
        $task = $tasks[$index];
        Write-Host ('[{0}/{1}] build {2} {3}' -f ($index + 1), $tasks.Count, $task.Name, $season);
        try {
            # 不指定 metrics 或比赛范围，刷新该赛事全赛季全部指标。
            & node 'bin/cli.js' 'build' '--league' $task.League '--season' $season;
            if ($LASTEXITCODE -ne 0) {
                throw ('build 进程退出码：{0}' -f $LASTEXITCODE);
            }
            $successCount++;
        } catch {
            $failed.Add([PSCustomObject]@{
                Name = $task.Name;
                League = $task.League;
                Season = $season;
                Error = $_.Exception.Message;
            });
            Write-Host ('失败：{0}；{1}' -f $task.Name, $_.Exception.Message);
        }
    }
} finally {
    Pop-Location;
}

Write-Host ('批量 build 结束：成功 {0}，失败 {1}，总计 {2}。' -f $successCount, $failed.Count, $tasks.Count);
if ($failed.Count -gt 0) {
    $failed | Format-Table Name, League, Season, Error -AutoSize -Wrap | Out-Host;
    exit 1;
}
exit 0;
