# 在 crawler-server 目录运行：.\config\batchTeamPostMatchData.ps1;
$ErrorActionPreference = 'Stop';

# 固定任务清单来自各赛事 teamAgent/workflow.md，按需手动增删。
$tasks = @(
    # 欧冠
    # AEK雅典
    [PSCustomObject]@{ League = '欧冠'; Team = 'AEK雅典'; Config = '../championsLeague/teamAgent/AEK_Athens/config.js' }
    # 阿森纳
    [PSCustomObject]@{ League = '欧冠'; Team = '阿森纳'; Config = '../championsLeague/teamAgent/Arsenal/config.js' }
    # 阿斯顿维拉
    [PSCustomObject]@{ League = '欧冠'; Team = '阿斯顿维拉'; Config = '../championsLeague/teamAgent/Aston_Villa/config.js' }
    # 罗马
    [PSCustomObject]@{ League = '欧冠'; Team = '罗马'; Config = '../championsLeague/teamAgent/AS_Roma/config.js' }
    # 马德里竞技
    [PSCustomObject]@{ League = '欧冠'; Team = '马德里竞技'; Config = '../championsLeague/teamAgent/Atletico_Madrid/config.js' }
    # 拜仁慕尼黑
    [PSCustomObject]@{ League = '欧冠'; Team = '拜仁慕尼黑'; Config = '../championsLeague/teamAgent/Bayern_Munchen/config.js' }
    # 博德闪耀
    [PSCustomObject]@{ League = '欧冠'; Team = '博德闪耀'; Config = '../championsLeague/teamAgent/Bodo_Glimt/config.js' }
    # 多特蒙德
    [PSCustomObject]@{ League = '欧冠'; Team = '多特蒙德'; Config = '../championsLeague/teamAgent/Borussia_Dortmund/config.js' }
    # 布鲁日
    [PSCustomObject]@{ League = '欧冠'; Team = '布鲁日'; Config = '../championsLeague/teamAgent/Club_Brugge/config.js' }
    # 科莫
    [PSCustomObject]@{ League = '欧冠'; Team = '科莫'; Config = '../championsLeague/teamAgent/Como/config.js' }
    # 巴塞罗那
    [PSCustomObject]@{ League = '欧冠'; Team = '巴塞罗那'; Config = '../championsLeague/teamAgent/FC_Barcelona/config.js' }
    # 波尔图
    [PSCustomObject]@{ League = '欧冠'; Team = '波尔图'; Config = '../championsLeague/teamAgent/FC_Porto/config.js' }
    # 顿涅茨克矿工
    [PSCustomObject]@{ League = '欧冠'; Team = '顿涅茨克矿工'; Config = '../championsLeague/teamAgent/FC_Shakhtar_Donetsk/config.js' }
    # 费内巴切
    [PSCustomObject]@{ League = '欧冠'; Team = '费内巴切'; Config = '../championsLeague/teamAgent/Fenerbahce/config.js' }
    # 费耶诺德
    [PSCustomObject]@{ League = '欧冠'; Team = '费耶诺德'; Config = '../championsLeague/teamAgent/Feyenoord/config.js' }
    # 加拉塔萨雷
    [PSCustomObject]@{ League = '欧冠'; Team = '加拉塔萨雷'; Config = '../championsLeague/teamAgent/Galatasaray/config.js' }
    # 国际米兰
    [PSCustomObject]@{ League = '欧冠'; Team = '国际米兰'; Config = '../championsLeague/teamAgent/Inter_Milan/config.js' }
    # LASK林茨
    [PSCustomObject]@{ League = '欧冠'; Team = 'LASK林茨'; Config = '../championsLeague/teamAgent/LASK_Linz/config.js' }
    # 朗斯
    [PSCustomObject]@{ League = '欧冠'; Team = '朗斯'; Config = '../championsLeague/teamAgent/Lens/config.js' }
    # 里尔
    [PSCustomObject]@{ League = '欧冠'; Team = '里尔'; Config = '../championsLeague/teamAgent/Lille/config.js' }
    # 利物浦
    [PSCustomObject]@{ League = '欧冠'; Team = '利物浦'; Config = '../championsLeague/teamAgent/Liverpool/config.js' }
    # 曼彻斯特城
    [PSCustomObject]@{ League = '欧冠'; Team = '曼彻斯特城'; Config = '../championsLeague/teamAgent/Manchester_City/config.js' }
    # 曼彻斯特联
    [PSCustomObject]@{ League = '欧冠'; Team = '曼彻斯特联'; Config = '../championsLeague/teamAgent/Manchester_United/config.js' }
    # 那不勒斯
    [PSCustomObject]@{ League = '欧冠'; Team = '那不勒斯'; Config = '../championsLeague/teamAgent/Napoli/config.js' }
    # 巴黎圣日耳曼
    [PSCustomObject]@{ League = '欧冠'; Team = '巴黎圣日耳曼'; Config = '../championsLeague/teamAgent/Paris_Saint_Germain_(PSG)/config.js' }
    # 埃因霍温
    [PSCustomObject]@{ League = '欧冠'; Team = '埃因霍温'; Config = '../championsLeague/teamAgent/PSV_Eindhoven/config.js' }
    # RB莱比锡
    [PSCustomObject]@{ League = '欧冠'; Team = 'RB莱比锡'; Config = '../championsLeague/teamAgent/RB_Leipzig/config.js' }
    # 皇家贝蒂斯
    [PSCustomObject]@{ League = '欧冠'; Team = '皇家贝蒂斯'; Config = '../championsLeague/teamAgent/Real_Betis/config.js' }
    # 皇家马德里
    [PSCustomObject]@{ League = '欧冠'; Team = '皇家马德里'; Config = '../championsLeague/teamAgent/Real_Madrid/config.js' }
    # 萨巴赫
    [PSCustomObject]@{ League = '欧冠'; Team = '萨巴赫'; Config = '../championsLeague/teamAgent/Sabah_FK_Baku/config.js' }
    # 布拉格斯拉维亚
    [PSCustomObject]@{ League = '欧冠'; Team = '布拉格斯拉维亚'; Config = '../championsLeague/teamAgent/Slavia_Praha/config.js' }
    # 布拉迪斯拉发
    [PSCustomObject]@{ League = '欧冠'; Team = '布拉迪斯拉发'; Config = '../championsLeague/teamAgent/Slovan_Bratislava/config.js' }
    # 葡萄牙体育
    [PSCustomObject]@{ League = '欧冠'; Team = '葡萄牙体育'; Config = '../championsLeague/teamAgent/Sporting_CP/config.js' }
    # 斯图加特
    [PSCustomObject]@{ League = '欧冠'; Team = '斯图加特'; Config = '../championsLeague/teamAgent/VfB_Stuttgart/config.js' }
    # 维京
    [PSCustomObject]@{ League = '欧冠'; Team = '维京'; Config = '../championsLeague/teamAgent/Viking/config.js' }
    # 比利亚雷亚尔
    [PSCustomObject]@{ League = '欧冠'; Team = '比利亚雷亚尔'; Config = '../championsLeague/teamAgent/Villarreal/config.js' }
    # 英超
    # 伯恩茅斯
    [PSCustomObject]@{ League = '英超'; Team = '伯恩茅斯'; Config = '../epl/teamAgent/AFC_Bournemouth/config.js' }
    # 阿森纳
    [PSCustomObject]@{ League = '英超'; Team = '阿森纳'; Config = '../epl/teamAgent/Arsenal/config.js' }
    # 阿斯顿维拉
    [PSCustomObject]@{ League = '英超'; Team = '阿斯顿维拉'; Config = '../epl/teamAgent/Aston_Villa/config.js' }
    # 布伦特福德
    [PSCustomObject]@{ League = '英超'; Team = '布伦特福德'; Config = '../epl/teamAgent/Brentford/config.js' }
    # 布莱顿
    [PSCustomObject]@{ League = '英超'; Team = '布莱顿'; Config = '../epl/teamAgent/Brighton_Hove_Albion/config.js' }
    # 切尔西
    [PSCustomObject]@{ League = '英超'; Team = '切尔西'; Config = '../epl/teamAgent/Chelsea/config.js' }
    # 考文垂
    [PSCustomObject]@{ League = '英超'; Team = '考文垂'; Config = '../epl/teamAgent/Coventry_City/config.js' }
    # 水晶宫
    [PSCustomObject]@{ League = '英超'; Team = '水晶宫'; Config = '../epl/teamAgent/Crystal_Palace/config.js' }
    # 埃弗顿
    [PSCustomObject]@{ League = '英超'; Team = '埃弗顿'; Config = '../epl/teamAgent/Everton/config.js' }
    # 富勒姆
    [PSCustomObject]@{ League = '英超'; Team = '富勒姆'; Config = '../epl/teamAgent/Fulham/config.js' }
    # 赫尔城
    [PSCustomObject]@{ League = '英超'; Team = '赫尔城'; Config = '../epl/teamAgent/Hull_City/config.js' }
    # 伊普斯维奇
    [PSCustomObject]@{ League = '英超'; Team = '伊普斯维奇'; Config = '../epl/teamAgent/Ipswich_Town/config.js' }
    # 利兹联
    [PSCustomObject]@{ League = '英超'; Team = '利兹联'; Config = '../epl/teamAgent/Leeds_United/config.js' }
    # 利物浦
    [PSCustomObject]@{ League = '英超'; Team = '利物浦'; Config = '../epl/teamAgent/Liverpool/config.js' }
    # 曼彻斯特城
    [PSCustomObject]@{ League = '英超'; Team = '曼彻斯特城'; Config = '../epl/teamAgent/Manchester_City/config.js' }
    # 曼彻斯特联
    [PSCustomObject]@{ League = '英超'; Team = '曼彻斯特联'; Config = '../epl/teamAgent/Manchester_United/config.js' }
    # 纽卡斯尔联
    [PSCustomObject]@{ League = '英超'; Team = '纽卡斯尔联'; Config = '../epl/teamAgent/Newcastle_United/config.js' }
    # 诺丁汉森林
    [PSCustomObject]@{ League = '英超'; Team = '诺丁汉森林'; Config = '../epl/teamAgent/Nottingham_Forest/config.js' }
    # 桑德兰
    [PSCustomObject]@{ League = '英超'; Team = '桑德兰'; Config = '../epl/teamAgent/Sunderland_A.F.C/config.js' }
    # 托特纳姆热刺
    [PSCustomObject]@{ League = '英超'; Team = '托特纳姆热刺'; Config = '../epl/teamAgent/Tottenham_Hotspur/config.js' }
    # 德甲
    # 奥格斯堡
    [PSCustomObject]@{ League = '德甲'; Team = '奥格斯堡'; Config = '../bundesliga/teamAgent/Augsburg/config.js' }
    # 拜仁慕尼黑
    [PSCustomObject]@{ League = '德甲'; Team = '拜仁慕尼黑'; Config = '../bundesliga/teamAgent/Bayern_Munchen/config.js' }
    # 勒沃库森
    [PSCustomObject]@{ League = '德甲'; Team = '勒沃库森'; Config = '../bundesliga/teamAgent/Bayer_Leverkusen/config.js' }
    # 多特蒙德
    [PSCustomObject]@{ League = '德甲'; Team = '多特蒙德'; Config = '../bundesliga/teamAgent/Borussia_Dortmund/config.js' }
    # 门兴格拉德巴赫
    [PSCustomObject]@{ League = '德甲'; Team = '门兴格拉德巴赫'; Config = '../bundesliga/teamAgent/Borussia_Monchengladbach/config.js' }
    # 法兰克福
    [PSCustomObject]@{ League = '德甲'; Team = '法兰克福'; Config = '../bundesliga/teamAgent/Eintracht_Frankfurt/config.js' }
    # 科隆
    [PSCustomObject]@{ League = '德甲'; Team = '科隆'; Config = '../bundesliga/teamAgent/FC_Koln/config.js' }
    # 美因茨
    [PSCustomObject]@{ League = '德甲'; Team = '美因茨'; Config = '../bundesliga/teamAgent/FSV_Mainz_05/config.js' }
    # 汉堡
    [PSCustomObject]@{ League = '德甲'; Team = '汉堡'; Config = '../bundesliga/teamAgent/Hamburger_SV/config.js' }
    # RB莱比锡
    [PSCustomObject]@{ League = '德甲'; Team = 'RB莱比锡'; Config = '../bundesliga/teamAgent/RB_Leipzig/config.js' }
    # 沙尔克04
    [PSCustomObject]@{ League = '德甲'; Team = '沙尔克04'; Config = '../bundesliga/teamAgent/Schalke_04/config.js' }
    # 弗赖堡
    [PSCustomObject]@{ League = '德甲'; Team = '弗赖堡'; Config = '../bundesliga/teamAgent/SC_Freiburg/config.js' }
    # 帕德博恩
    [PSCustomObject]@{ League = '德甲'; Team = '帕德博恩'; Config = '../bundesliga/teamAgent/SC_Paderborn_07/config.js' }
    # 埃尔沃斯贝格
    [PSCustomObject]@{ League = '德甲'; Team = '埃尔沃斯贝格'; Config = '../bundesliga/teamAgent/SV_Elversberg/config.js' }
    # 霍芬海姆
    [PSCustomObject]@{ League = '德甲'; Team = '霍芬海姆'; Config = '../bundesliga/teamAgent/TSG_Hoffenheim/config.js' }
    # 柏林联合
    [PSCustomObject]@{ League = '德甲'; Team = '柏林联合'; Config = '../bundesliga/teamAgent/Union_Berlin/config.js' }
    # 斯图加特
    [PSCustomObject]@{ League = '德甲'; Team = '斯图加特'; Config = '../bundesliga/teamAgent/VfB_Stuttgart/config.js' }
    # 云达不莱梅
    [PSCustomObject]@{ League = '德甲'; Team = '云达不莱梅'; Config = '../bundesliga/teamAgent/Werder_Bremen/config.js' }
    # 西甲
    # 阿拉维斯
    [PSCustomObject]@{ League = '西甲'; Team = '阿拉维斯'; Config = '../laLiga/teamAgent/Alaves/config.js' }
    # 毕尔巴鄂竞技
    [PSCustomObject]@{ League = '西甲'; Team = '毕尔巴鄂竞技'; Config = '../laLiga/teamAgent/Athletic_Bilbao/config.js' }
    # 马德里竞技
    [PSCustomObject]@{ League = '西甲'; Team = '马德里竞技'; Config = '../laLiga/teamAgent/Atletico_Madrid/config.js' }
    # 巴塞罗那
    [PSCustomObject]@{ League = '西甲'; Team = '巴塞罗那'; Config = '../laLiga/teamAgent/Barcelona/config.js' }
    # 塞尔塔
    [PSCustomObject]@{ League = '西甲'; Team = '塞尔塔'; Config = '../laLiga/teamAgent/Celta_Vigo/config.js' }
    # 拉科鲁尼亚
    [PSCustomObject]@{ League = '西甲'; Team = '拉科鲁尼亚'; Config = '../laLiga/teamAgent/Deportivo_La_Coruna/config.js' }
    # 埃尔切
    [PSCustomObject]@{ League = '西甲'; Team = '埃尔切'; Config = '../laLiga/teamAgent/Elche/config.js' }
    # 赫塔菲
    [PSCustomObject]@{ League = '西甲'; Team = '赫塔菲'; Config = '../laLiga/teamAgent/Getafe/config.js' }
    # 莱万特
    [PSCustomObject]@{ League = '西甲'; Team = '莱万特'; Config = '../laLiga/teamAgent/Levante/config.js' }
    # 马拉加
    [PSCustomObject]@{ League = '西甲'; Team = '马拉加'; Config = '../laLiga/teamAgent/Malaga/config.js' }
    # 奥萨苏纳
    [PSCustomObject]@{ League = '西甲'; Team = '奥萨苏纳'; Config = '../laLiga/teamAgent/Osasuna/config.js' }
    # 桑坦德竞技
    [PSCustomObject]@{ League = '西甲'; Team = '桑坦德竞技'; Config = '../laLiga/teamAgent/Racing_Santander/config.js' }
    # 巴列卡诺
    [PSCustomObject]@{ League = '西甲'; Team = '巴列卡诺'; Config = '../laLiga/teamAgent/Rayo_Vallecano/config.js' }
    # 西班牙人
    [PSCustomObject]@{ League = '西甲'; Team = '西班牙人'; Config = '../laLiga/teamAgent/RCD_Espanyol/config.js' }
    # 皇家贝蒂斯
    [PSCustomObject]@{ League = '西甲'; Team = '皇家贝蒂斯'; Config = '../laLiga/teamAgent/Real_Betis/config.js' }
    # 皇家马德里
    [PSCustomObject]@{ League = '西甲'; Team = '皇家马德里'; Config = '../laLiga/teamAgent/Real_Madrid/config.js' }
    # 皇家社会
    [PSCustomObject]@{ League = '西甲'; Team = '皇家社会'; Config = '../laLiga/teamAgent/Real_Sociedad/config.js' }
    # 塞维利亚
    [PSCustomObject]@{ League = '西甲'; Team = '塞维利亚'; Config = '../laLiga/teamAgent/Sevilla/config.js' }
    # 巴伦西亚
    [PSCustomObject]@{ League = '西甲'; Team = '巴伦西亚'; Config = '../laLiga/teamAgent/Valencia/config.js' }
    # 比利亚雷亚尔
    [PSCustomObject]@{ League = '西甲'; Team = '比利亚雷亚尔'; Config = '../laLiga/teamAgent/Villarreal/config.js' }
    # 意甲
    # AC米兰
    [PSCustomObject]@{ League = '意甲'; Team = 'AC米兰'; Config = '../serieA/teamAgent/AC_Milan/config.js' }
    # 罗马
    [PSCustomObject]@{ League = '意甲'; Team = '罗马'; Config = '../serieA/teamAgent/AS_Roma/config.js' }
    # 亚特兰大
    [PSCustomObject]@{ League = '意甲'; Team = '亚特兰大'; Config = '../serieA/teamAgent/Atalanta/config.js' }
    # 博洛尼亚
    [PSCustomObject]@{ League = '意甲'; Team = '博洛尼亚'; Config = '../serieA/teamAgent/Bologna/config.js' }
    # 卡利亚里
    [PSCustomObject]@{ League = '意甲'; Team = '卡利亚里'; Config = '../serieA/teamAgent/Cagliari/config.js' }
    # 科莫
    [PSCustomObject]@{ League = '意甲'; Team = '科莫'; Config = '../serieA/teamAgent/Como/config.js' }
    # 佛罗伦萨
    [PSCustomObject]@{ League = '意甲'; Team = '佛罗伦萨'; Config = '../serieA/teamAgent/Fiorentina/config.js' }
    # 弗洛西诺尼
    [PSCustomObject]@{ League = '意甲'; Team = '弗洛西诺尼'; Config = '../serieA/teamAgent/Frosinone/config.js' }
    # 热那亚
    [PSCustomObject]@{ League = '意甲'; Team = '热那亚'; Config = '../serieA/teamAgent/Genoa/config.js' }
    # 国际米兰
    [PSCustomObject]@{ League = '意甲'; Team = '国际米兰'; Config = '../serieA/teamAgent/Inter_Milan/config.js' }
    # 尤文图斯
    [PSCustomObject]@{ League = '意甲'; Team = '尤文图斯'; Config = '../serieA/teamAgent/Juventus/config.js' }
    # 拉齐奥
    [PSCustomObject]@{ League = '意甲'; Team = '拉齐奥'; Config = '../serieA/teamAgent/Lazio/config.js' }
    # 莱切
    [PSCustomObject]@{ League = '意甲'; Team = '莱切'; Config = '../serieA/teamAgent/Lecce/config.js' }
    # 蒙扎
    [PSCustomObject]@{ League = '意甲'; Team = '蒙扎'; Config = '../serieA/teamAgent/Monza/config.js' }
    # 那不勒斯
    [PSCustomObject]@{ League = '意甲'; Team = '那不勒斯'; Config = '../serieA/teamAgent/Napoli/config.js' }
    # 帕尔马
    [PSCustomObject]@{ League = '意甲'; Team = '帕尔马'; Config = '../serieA/teamAgent/Parma/config.js' }
    # 萨索洛
    [PSCustomObject]@{ League = '意甲'; Team = '萨索洛'; Config = '../serieA/teamAgent/Sassuolo/config.js' }
    # 都灵
    [PSCustomObject]@{ League = '意甲'; Team = '都灵'; Config = '../serieA/teamAgent/Torino/config.js' }
    # 乌迪内斯
    [PSCustomObject]@{ League = '意甲'; Team = '乌迪内斯'; Config = '../serieA/teamAgent/Udinese/config.js' }
    # 威尼斯
    [PSCustomObject]@{ League = '意甲'; Team = '威尼斯'; Config = '../serieA/teamAgent/Venezia/config.js' }
);

$failed = [System.Collections.Generic.List[object]]::new();
$successCount = 0;
$crawlerDirectory = Split-Path -Parent $PSScriptRoot;

# 相对配置路径以 crawler-server 为基准；无论执行结果如何都恢复调用者目录。
Push-Location -LiteralPath $crawlerDirectory;
try {
    for ($index = 0; $index -lt $tasks.Count; $index++) {
        $task = $tasks[$index];
        Write-Host ('[{0}/{1}] {2} - {3}' -f ($index + 1), $tasks.Count, $task.League, $task.Team);
        try {
            & node 'processors/teamPostMatchDataProcessor.js' '--config' $task.Config;
            # Node 非零退出码不会自动抛异常，必须逐队检查。
            if ($LASTEXITCODE -ne 0) {
                throw ('采集进程退出码：{0}' -f $LASTEXITCODE);
            }
            $successCount++;
        } catch {
            $failed.Add([PSCustomObject]@{
                League = $task.League;
                Team = $task.Team;
                Config = $task.Config;
                Error = $_.Exception.Message;
            });
            Write-Host ('失败：{0} - {1}；{2}' -f $task.League, $task.Team, $_.Exception.Message);
        }
    }
} finally {
    Pop-Location;
}

Write-Host ('批量采集结束：成功 {0}，失败 {1}，总计 {2}。' -f $successCount, $failed.Count, $tasks.Count);
if ($failed.Count -gt 0) {
    $failed | Format-Table League, Team, Config, Error -AutoSize -Wrap | Out-Host;
    exit 1;
}
exit 0;
