const map = [
  ['11672', '50000021'],
  ['627', '50000274'],
  ['430', '50001911'],
  ['566', '50000870'],
  ['459', '50001450'],
  ['4038', '50052656'],
  ['23131', '50005568'],
  ['20675', '50005848'],
  ['14945', '50014112'],
  ['227', '50000456'],
  ['238', '50000459'],
  ['657', '50000369'],
  ['612', '50001685'],
  ['530', '50001943'],
  ['140', '50000138'],
  ['498', '50001366'],
  ['1603', '50016040'],
  ['76', '50001643'],
  ['4614', '50002343'],
  ['23055', '50015743'],
  ['231', '50000462'],
  ['1986', '50000667'],
  ['2556', '50001154'],
  ['1229', '50002513'],
  ['156', '50000153'],
  ['1052', '50000421'],
  ['22112', '50013925'],
];

const ua = { 'User-Agent': 'Mozilla/5.0' };
async function getJson(url) {
  const r = await fetch(url, { headers: ua });
  return r.json();
}

(async () => {
  for (const [serial, id] of map) {
    let rosterInfo = '';
    let cupMatches = [];
    try {
      const roster = await getJson(`https://sport-data.dongqiudi.com/soccer/biz/dqd/v1/team/member_v2/${id}?app=dqd`);
      const seasons = roster.seasons || [];
      const cur = seasons.find((s) => s.current) || seasons[0];
      rosterInfo = `code=${roster.code} season=${cur ? cur.name : '?'} groups=${roster.data && roster.data.list ? roster.data.list.map((g) => g.type + ':' + (g.data ? g.data.length : 0)).join(',') : 'none'}`;
    } catch (e) {
      rosterInfo = 'roster error ' + e.message;
    }
    try {
      const sch = await getJson(`https://sport-data.dongqiudi.com/soccer/biz/dqd/team/schedule/${id}?app=dqd&version=444&lang=zh-cn&season=2026-2027`);
      const arr = sch.data || [];
      cupMatches = arr.filter((m) => String(m.competition_id) === '3904');
      const names = [...new Set(cupMatches.flatMap((m) => [m.team_A_name, m.team_B_name]))];
      const d6 = cupMatches.filter((m) => m.gameweek === '6' || /2026-12-1[78]/.test(m.start_play));
      console.log(`${serial} -> ${id} | ${rosterInfo} | 欧协联场次=${cupMatches.length} | 队名=${names.join('/')} | 第6轮=${d6.map((m) => `${m.team_A_name} vs ${m.team_B_name} ${m.start_play}`).join(' ; ')}`);
    } catch (e) {
      console.log(`${serial} -> ${id} | ${rosterInfo} | schedule error ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, 150));
  }
})();
