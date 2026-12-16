const fs = require('fs');

const teams = [
  ['11672', '伊斯卡尔德斯', 'Inter Club Escaldes'],
  ['627', '索非亚中央陆军', 'CSKA Sofia'],
  ['430', '图恩', 'Thun'],
  ['566', '帕纳辛纳科斯', 'Panathinaikos'],
  ['459', '布拉加', 'Sporting Braga'],
  ['4038', '埃格纳蒂亚', 'Egnatia'],
  ['23131', '林肯红魔', 'Lincoln Red Imps'],
  ['20675', '考诺萨基列斯', 'Kauno Zalgiris'],
  ['14945', '克拉约瓦大学', 'CS Universitatea Craiova'],
  ['227', '哥本哈根', 'FC Copenhagen'],
  ['238', '中日德兰', 'Midtjylland'],
  ['657', '斯普利特海杜克', 'Hajduk Split'],
  ['612', '贝尔格莱德红星', 'Crvena Zvezda'],
  ['530', '特拉布宗体育', 'Trabzonspor'],
  ['140', '根特', 'KAA Gent'],
  ['498', '布兰', 'Brann'],
  ['1603', '帕福斯', 'Pafos'],
  ['76', '哈茨', 'Heart of Midlothian'],
  ['4614', '巴尼亚卢卡战士', 'Borac Banja Luka'],
  ['23055', '里加FC', 'Riga FC'],
  ['231', '北西兰', 'Nordsjaelland'],
  ['1986', '古比斯', 'KuPs'],
  ['2556', '阿拉木图凯拉特', 'FC Kairat Almaty'],
  ['1229', '卢加诺', 'Lugano'],
  ['156', '圣图尔登', 'Sint-Truidense'],
  ['1052', '亚布洛内茨', 'Baumit Jablonec'],
  ['22112', '伊比利亚1999', 'FC Iberia 1999 Tbilisi'],
];

const clean = (s) => String(s || '').replace(/<[^>]+>/g, '').trim();

async function search(keyword) {
  const url = `https://api.dongqiudi.com/search?keywords=${encodeURIComponent(keyword)}&type=team`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  const json = await res.json();
  return (json.teams || []).map((t) => ({
    id: t.team_id,
    name: clean(t.team_name),
    en: t.team_en_name,
    country: t.country,
  }));
}

(async () => {
  const out = {};
  for (const [serial, cn, en] of teams) {
    const a = await search(cn);
    await new Promise((r) => setTimeout(r, 200));
    const b = await search(en);
    await new Promise((r) => setTimeout(r, 200));
    const merged = [];
    const seen = new Set();
    for (const x of [...a, ...b]) {
      if (seen.has(x.id)) continue;
      seen.add(x.id);
      merged.push(x);
    }
    out[serial] = { cn, en, candidates: merged.slice(0, 8) };
    console.log(`\n== ${serial} ${cn} / ${en}`);
    for (const c of merged.slice(0, 8)) {
      console.log(`   ${c.id} | ${c.name} | ${c.en} | ${c.country}`);
    }
  }
  fs.writeFileSync(__dirname + '/dqd-search-results.json', JSON.stringify(out, null, 2));
})();
