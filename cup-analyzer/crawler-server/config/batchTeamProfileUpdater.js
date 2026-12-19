const squadTarget = require('./squadTarget');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

// 相邻脚本之间的缓冲时间（毫秒），跨球队执行时同样生效。
const commandDelayMs = 500;

// 按数组顺序逐队更新，未填写的其他属性沿用 squadTarget.js。
// 指定复跑：西甲第17轮（20 队，10 场 × 主客，赛程 2026-12-19~22；联赛格式 isNation:false + matchByName:false）。
const targets = [
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '86', // 塞维利亚（主队）vs 桑坦德竞技｜西甲第17轮
    matchTime: '2026-12-19 21:00:00',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '塞维利亚',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '104', // 桑坦德竞技（客队）vs 塞维利亚｜西甲第17轮
    matchTime: '2026-12-19 21:00:00',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '桑坦德竞技',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '91', // 巴伦西亚（主队）vs 西班牙人｜西甲第17轮
    matchTime: '2026-12-19 23:15:00',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '巴伦西亚',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '100', // 西班牙人（客队）vs 巴伦西亚｜西甲第17轮
    matchTime: '2026-12-19 23:15:00',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '西班牙人',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '94', // 奥萨苏纳（主队）vs 比利亚雷亚尔｜西甲第17轮
    matchTime: '2026-12-20 01:30:00',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '奥萨苏纳',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '107', // 比利亚雷亚尔（客队）vs 奥萨苏纳｜西甲第17轮
    matchTime: '2026-12-20 01:30:00',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '比利亚雷亚尔',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '84', // 巴塞罗那（主队）vs 皇家社会｜西甲第17轮
    matchTime: '2026-12-20 04:00:00',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '巴塞罗那',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '106', // 皇家社会（客队）vs 巴塞罗那｜西甲第17轮
    matchTime: '2026-12-20 04:00:00',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '皇家社会',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '994', // 巴列卡诺（主队）vs 马拉加｜西甲第17轮
    matchTime: '2026-12-20 21:00:00',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '巴列卡诺',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '102', // 马拉加（客队）vs 巴列卡诺｜西甲第17轮
    matchTime: '2026-12-20 21:00:00',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '马拉加',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '114', // 塞尔塔（主队）vs 马德里竞技｜西甲第17轮
    matchTime: '2026-12-20 23:15:00',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '塞尔塔',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '109', // 马德里竞技（客队）vs 塞尔塔｜西甲第17轮
    matchTime: '2026-12-20 23:15:00',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '马德里竞技',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '137', // 阿拉维斯（主队）vs 埃尔切｜西甲第17轮
    matchTime: '2026-12-21 01:30:00',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '阿拉维斯',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '126', // 埃尔切（客队）vs 阿拉维斯｜西甲第17轮
    matchTime: '2026-12-21 01:30:00',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '埃尔切',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '98', // 赫塔菲（主队）vs 莱万特｜西甲第17轮
    matchTime: '2026-12-21 01:30:00',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '赫塔菲',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '103', // 莱万特（客队）vs 赫塔菲｜西甲第17轮
    matchTime: '2026-12-21 01:30:00',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '莱万特',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '93', // 拉科鲁尼亚（主队）vs 皇家马德里｜西甲第17轮
    matchTime: '2026-12-21 04:00:00',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '拉科鲁尼亚',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '82', // 皇家马德里（客队）vs 拉科鲁尼亚｜西甲第17轮
    matchTime: '2026-12-21 04:00:00',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '皇家马德里',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '92', // 毕尔巴鄂竞技（主队）vs 皇家贝蒂斯｜西甲第17轮
    matchTime: '2026-12-22 04:00:00',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '毕尔巴鄂竞技',
  },
  {
    leagueSerial: '31',
    leagueSlug: 'laLiga',
    season: '2026-2027',
    teamSerial: '96', // 皇家贝蒂斯（客队）vs 毕尔巴鄂竞技｜西甲第17轮
    matchTime: '2026-12-22 04:00:00',
    roundSerial: '17',
    isNation: false,
    matchByName: false,
    teamChineseName: '皇家贝蒂斯',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '1076',
    matchTime: '2026-12-19 22:30:00',
    roundSerial: '14',
    isNation: false,
    matchByName: false,
    teamChineseName: '埃尔沃斯贝格',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '160',
    matchTime: '2026-12-19 22:30:00',
    roundSerial: '14',
    isNation: false,
    matchByName: false,
    teamChineseName: '汉堡',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '162',
    matchTime: '2026-12-19 22:30:00',
    roundSerial: '14',
    isNation: false,
    matchByName: false,
    teamChineseName: '美因茨',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '490',
    matchTime: '2026-12-19 22:30:00',
    roundSerial: '14',
    isNation: false,
    matchByName: false,
    teamChineseName: '科隆',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '1135',
    matchTime: '2026-12-19 22:30:00',
    roundSerial: '14',
    isNation: false,
    matchByName: false,
    teamChineseName: '奥格斯堡',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '1720',
    matchTime: '2026-12-19 22:30:00',
    roundSerial: '14',
    isNation: false,
    matchByName: false,
    teamChineseName: '帕德博恩',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '165',
    matchTime: '2026-12-19 22:30:00',
    roundSerial: '14',
    isNation: false,
    matchByName: false,
    teamChineseName: '勒沃库森',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '423',
    matchTime: '2026-12-19 22:30:00',
    roundSerial: '14',
    isNation: false,
    matchByName: false,
    teamChineseName: '法兰克福',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '13201',
    matchTime: '2026-12-20 01:30:00',
    roundSerial: '14',
    isNation: false,
    matchByName: false,
    teamChineseName: 'RB莱比锡',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '99',
    matchTime: '2026-12-20 01:30:00',
    roundSerial: '14',
    isNation: false,
    matchByName: false,
    teamChineseName: '多特蒙德',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '172',
    matchTime: '2026-12-20 22:30:00',
    roundSerial: '14',
    isNation: false,
    matchByName: false,
    teamChineseName: '弗赖堡',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '155',
    matchTime: '2026-12-20 22:30:00',
    roundSerial: '14',
    isNation: false,
    matchByName: false,
    teamChineseName: '斯图加特',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '1087',
    matchTime: '2026-12-21 00:30:00',
    roundSerial: '14',
    isNation: false,
    matchByName: false,
    teamChineseName: '柏林联合',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '1078',
    matchTime: '2026-12-21 00:30:00',
    roundSerial: '14',
    isNation: false,
    matchByName: false,
    teamChineseName: '霍芬海姆',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '151',
    matchTime: '2026-12-21 02:30:00',
    roundSerial: '14',
    isNation: false,
    matchByName: false,
    teamChineseName: '沙尔克04',
  },
  {
    leagueSerial: '8',
    leagueSlug: 'bundesliga',
    season: '2026-2027',
    teamSerial: '128',
    matchTime: '2026-12-21 02:30:00',
    roundSerial: '14',
    isNation: false,
    matchByName: false,
    teamChineseName: '门兴格拉德巴赫',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '2960',
    matchTime: '2026-12-19 22:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '萨索洛',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '189',
    matchTime: '2026-12-19 22:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '帕尔马',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '150',
    matchTime: '2026-12-20 01:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: 'AC米兰',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '1397',
    matchTime: '2026-12-20 01:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '科莫',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '174',
    matchTime: '2026-12-20 03:45:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '罗马',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '166',
    matchTime: '2026-12-20 03:45:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '尤文图斯',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '176',
    matchTime: '2026-12-20 19:30:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '佛罗伦萨',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '185',
    matchTime: '2026-12-20 19:30:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '博洛尼亚',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '558',
    matchTime: '2026-12-20 22:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '都灵',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '183',
    matchTime: '2026-12-20 22:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '卡利亚里',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '557',
    matchTime: '2026-12-20 22:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '威尼斯',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '2667',
    matchTime: '2026-12-20 22:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '蒙扎',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '552',
    matchTime: '2026-12-21 01:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '热那亚',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '187',
    matchTime: '2026-12-21 01:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '乌迪内斯',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '154',
    matchTime: '2026-12-21 03:45:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '亚特兰大',
  },
  {
    leagueSerial: '34',
    leagueSlug: 'serieA',
    season: '2026-2027',
    teamSerial: '1419',
    matchTime: '2026-12-21 03:45:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '那不勒斯',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '365',
    matchTime: '2026-12-19 20:30:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '布伦特福德',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '28',
    matchTime: '2026-12-19 20:30:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '纽卡斯尔联',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '26',
    matchTime: '2026-12-19 23:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '曼彻斯特城',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '384',
    matchTime: '2026-12-19 23:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '赫尔城',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '56',
    matchTime: '2026-12-19 23:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '利兹联',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '29',
    matchTime: '2026-12-19 23:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '富勒姆',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '348',
    matchTime: '2026-12-19 23:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '伯恩茅斯',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '57',
    matchTime: '2026-12-19 23:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '考文垂',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '25',
    matchTime: '2026-12-20 01:30:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '利物浦',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '33',
    matchTime: '2026-12-20 01:30:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '托特纳姆热刺',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '49',
    matchTime: '2026-12-20 22:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '诺丁汉森林',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '31',
    matchTime: '2026-12-20 22:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '埃弗顿',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '65',
    matchTime: '2026-12-20 22:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '桑德兰',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '35',
    matchTime: '2026-12-20 22:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '水晶宫',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '60',
    matchTime: '2026-12-20 22:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '布莱顿',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '68',
    matchTime: '2026-12-20 22:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '伊普斯维奇',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '19',
    matchTime: '2026-12-21 00:30:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '阿森纳',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '27',
    matchTime: '2026-12-21 00:30:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '曼彻斯特联',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '24',
    matchTime: '2026-12-22 04:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '切尔西',
  },
  {
    leagueSerial: '36',
    leagueSlug: 'epl',
    season: '2026-2027',
    teamSerial: '20',
    matchTime: '2026-12-22 04:00:00',
    roundSerial: '16',
    isNation: false,
    matchByName: false,
    teamChineseName: '阿斯顿维拉',
  },
];

/** 运行：在 crawler-server 下执行 node config/batchTeamProfileUpdater.js。 */
async function updateSquadBatch(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('请配置非空的球队配置数组');
  }
  const mergedTargets = items.map((item) => ({ ...squadTarget, ...item }));
  for (const target of mergedTargets) {
    for (const key of ['leagueSerial', 'leagueSlug', 'season', 'teamSerial', 'matchTime', 'roundSerial']) {
      if (typeof target[key] !== 'string' || target[key].trim() === '') {
        throw new Error(`球队配置 ${key} 必须为非空字符串`);
      }
    }
    // 这两个字段会进入 shell 命令，仅允许赛事标识符和数字球队序号。
    if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(target.leagueSlug) || !/^[1-9]\d*$/.test(target.teamSerial)) {
      throw new Error('leagueSlug 必须为字母开头的字母数字标识符，teamSerial 必须为正整数');
    }
  }

  const cwd = path.resolve(__dirname, '..');
  const preloadPath = __filename.replace(/\\/g, '/');
  const nodeOptions = [process.env.NODE_OPTIONS, `--require "${preloadPath}"`].filter(Boolean).join(' ');
  const results = [];
  let hasExecutedCommand = false;
  for (const [index, target] of mergedTargets.entries()) {
    const { leagueSlug, teamSerial } = target;
    const env = {
      ...process.env,
      CUP_ANALYZER_CUP: leagueSlug,
      CUP_ANALYZER_BATCH_SQUAD_TARGET: JSON.stringify(target),
      NODE_OPTIONS: nodeOptions,
    };
    const commands = [];
    const playerPath = path.join(cwd, 'output/player_center', `${teamSerial}.json`);
    console.log(`\n[${index + 1}/${mergedTargets.length}] 更新 ${leagueSlug} 球队 ${teamSerial}`);
    if (fs.existsSync(playerPath)) {
      console.log(`[球探] 已存在 ${playerPath}，跳过抓取`);
    } else {
      commands.push('npm run crawl:player-list:club -- -w qiutan');
    }
    commands.push(
      'npm run crawl:player-list:club -- -w dqd',
      'npm run analyze:club-domestic',
      `npx cross-env CUP_ANALYZER_CUP=${leagueSlug} node processors/leagueSquadProcessor.js`,
      `npx cross-env CUP_ANALYZER_CUP=${leagueSlug} node processors/teamScheduleProcessor.js`,
      `npx cross-env CUP_ANALYZER_CUP=${leagueSlug} node processors/squadFinalInitializer.js --team ${teamSerial}`
    );

    let currentCommand;
    try {
      for (const command of commands) {
        currentCommand = command;
        if (hasExecutedCommand) {
          console.log(`[缓冲] 等待 ${commandDelayMs / 1000} 秒后执行下一条命令`);
          await new Promise((resolve) => setTimeout(resolve, commandDelayMs));
        }
        hasExecutedCommand = true;
        console.log(`[执行] ${command}`);
        await new Promise((resolve, reject) => {
          const child = spawn(command, {
            cwd,
            shell: true,
            stdio: 'inherit',
            windowsHide: true,
            env,
          });
          child.on('error', reject);
          child.on('close', (code, signal) => {
            if (code === 0) {
              resolve();
            } else {
              reject(new Error(`命令执行失败，退出码：${code}，信号：${signal}`));
            }
          });
        });
      }
      results.push({ leagueSlug, teamSerial, success: true });
    } catch (error) {
      console.error(`[批量更新] 球队 ${teamSerial} 失败：${error.message}`);
      results.push({ leagueSlug, teamSerial, success: false, command: currentCommand, error: error.message });
    }
  }

  console.log('\n批量更新结果：');
  console.table(results);
  return results;
}

async function updateProfileBatch(items, scheduleRefreshedTargets, profileOnly = false) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('请配置非空的球队配置数组');
  }
  for (const { leagueSlug, teamSerial, matchTime } of items) {
    // 配置会进入 shell 命令，只允许赛事标识符和数字球队序号。
    if (typeof leagueSlug !== 'string' || !/^[a-zA-Z][a-zA-Z0-9]*$/.test(leagueSlug) ||
        typeof teamSerial !== 'string' || !/^[1-9]\d*$/.test(teamSerial) ||
        typeof matchTime !== 'string' || matchTime.trim() === '') {
      throw new Error('leagueSlug 必须为字母开头的字母数字标识符，teamSerial 必须为正整数字符串，matchTime 必须为非空字符串');
    }
  }

  const results = [];
  const preloadPath = __filename.replace(/\\/g, '/');
  const nodeOptions = [process.env.NODE_OPTIONS, `--require "${preloadPath}"`].filter(Boolean).join(' ');
  for (const [index, target] of items.entries()) {
    const { leagueSlug, teamSerial } = target;
    const commands = [];
    // 单独执行画像批次时先刷新本队赛程；完整批次已在前序流程刷新成功的球队会跳过重复请求。
    if (!profileOnly && (!scheduleRefreshedTargets || !scheduleRefreshedTargets.has(`${leagueSlug}:${teamSerial}`))) {
      commands.push(`npx cross-env CUP_ANALYZER_CUP=${leagueSlug} node processors/teamScheduleProcessor.js`);
    }
    if (profileOnly) {
      commands.push(`npx cross-env CUP_ANALYZER_CUP=${leagueSlug} node processors/teamProfileGeneratorUpdate.js --team ${teamSerial}`);
    } else {
      commands.push(`npx cross-env CUP_ANALYZER_CUP=${leagueSlug} node processors/teamProfileGenerator.js --team ${teamSerial}`);
    }
    console.log(`\n[${index + 1}/${items.length}] 更新 ${leagueSlug} 球队 ${teamSerial} 画像`);
    let currentCommand;
    try {
      for (const command of commands) {
        currentCommand = command;
        console.log(`[执行] ${command}`);
        await new Promise((resolve, reject) => {
          const child = spawn(command, {
            cwd: path.resolve(__dirname, '..'),
            shell: true,
            stdio: 'inherit',
            windowsHide: true,
            env: {
              ...process.env,
              CUP_ANALYZER_CUP: leagueSlug,
              // 赛程处理器使用当前球队及比赛时间，不能沿用 squadTarget.js 中的其他目标。
              CUP_ANALYZER_BATCH_SQUAD_TARGET: JSON.stringify(target),
              NODE_OPTIONS: nodeOptions,
            },
          });
          child.on('error', reject);
          child.on('close', (code, signal) => {
            if (code === 0) {
              resolve();
            } else {
              reject(new Error(`命令执行失败，退出码：${code}，信号：${signal}`));
            }
          });
        });
      }
      results.push({ leagueSlug, teamSerial, success: true });
    } catch (error) {
      console.error(`[批量更新画像] 球队 ${teamSerial} 失败：${error.message}`);
      results.push({ leagueSlug, teamSerial, success: false, command: currentCommand, error: error.message });
    }
  }

  console.log('\n批量更新画像结果：');
  console.table(results);
  return results;
}

if (process.env.CUP_ANALYZER_BATCH_SQUAD_TARGET !== undefined) {
  // npm、npx 及其 Node 子进程均会预加载此文件，只替换内存中的配置导出。
  require.cache[require.resolve('./squadTarget')].exports = JSON.parse(process.env.CUP_ANALYZER_BATCH_SQUAD_TARGET);
} else if (require.main === module) {
  // 球队画像依赖前序生成的名单、赛程和大名单数据，等待第一阶段完成后再批量生成。
  updateSquadBatch(targets).then(async (squadResults) => {
    const scheduleRefreshedTargets = new Set(
      squadResults.filter((result) => result.success).map((result) => `${result.leagueSlug}:${result.teamSerial}`)
    );
    const profileResults = await updateProfileBatch(targets, scheduleRefreshedTargets);
    if (squadResults.some((result) => !result.success) || profileResults.some((result) => !result.success)) {
      process.exitCode = 1;
    }
  }).catch((error) => {
    console.error('[批量更新]', error.message);
    process.exitCode = 1;
  });
}

module.exports = { targets, updateSquadBatch, updateProfileBatch };
