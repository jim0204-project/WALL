// 重做 GitHub 首頁的介紹圖：docs/intro.png（中文）與 docs/intro.en.png（英文）
//   npm run intro        只重做圖。npm run release 每次發布都會自動做一次
// 會自己開 App、擺好範例房屋、截手機畫面再排版。新功能要放進圖裡時，改下面的範例與 TEXT。
// 需要 Edge 或 Chrome；裝在別的位置時用環境變數 BROWSER 指定。
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { encode } from 'uqr';

const REPO = 'https://github.com/jim0204-project/WALL', PORT = 5577;
const { version } = JSON.parse(readFileSync('public/version.json', 'utf8'));
const HAN = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/;
const TEXT = {
  zh: {
    out: 'docs/intro.png', html: 'zh-Hant', lang: 'zh-TW', link: REPO, area: 'ping', fit: '顯示全圖',
    sample: '範例平面圖', rooms: { study: '書房', bath: '衛浴', living: '客餐廳' },
    size: { h1: '76px;top:86px;line-height:1.16', sub: '30px;top:276px', b: 29, span: 22, p: 25 },
    title: '免費畫平面圖，<br>資料存在自己手上', sub: '手機畫圖，一鍵看 3D，回到電腦接著畫。',
    features: [['拖一下就是一面牆', '也能直接輸入長度和角度'], ['尺寸、坪數自動算', '公分、公尺、台尺都能用'], ['加樓層、放樓梯', '3D 一次看到整棟'], ['170 種傢俱可以擺', '平面和 3D 都看得到'], ['看陽光照進哪裡', '可選地點、季節和時間'], ['讀 CAD、SketchUp', '原檔留在你的裝置，不上傳']],
    free: ['免費', '沒有付費版<br>沒有廣告<br>用免費的雲端帳號<br>就能架設'],
    own: ['資料自己存', '存在你的裝置和你自己的<br>Cloudflare 帳號，作者看不到<br>可備份到 iCloud、<br>Google 雲端硬碟或電腦'],
    mit: 'MIT 授權，開放原始碼', note: '介面有繁體中文與英文', version: `${version} 版`, cost: '0 元', scan: '掃描看架設步驟',
  },
  en: {
    out: 'docs/intro.en.png', html: 'en', lang: 'en-US', link: `${REPO}/blob/main/README.en.md`, area: 'm2', fit: 'Fit to screen',
    sample: 'Sample plan', rooms: { study: 'Study', bath: 'Bath', living: 'Living' },
    size: { h1: '68px;top:88px;line-height:1.24', sub: '28px;top:280px', b: 26, span: 21, p: 24 },
    title: 'Free floor plans.<br>Your data stays yours.', sub: 'Draw on your phone, see it in 3D, carry on at your computer.',
    features: [['Drag to draw walls', 'Or type length and angle'], ['Automatic dimensions', 'Lengths and room areas'], ['Floors and stairs', 'See the whole house in 3D'], ['170 pieces of furniture', 'Shown in the plan and in 3D'], ['See where the sun falls', 'By place, season and time'], ['Reads CAD &amp; SketchUp', 'Originals stay on your device']],
    free: ['Free', 'No paid version<br>No ads<br>Runs on free<br>cloud accounts'],
    own: ['Your own storage', 'On your devices and in your own<br>Cloudflare account. The author<br>cannot see it. Back up to iCloud,<br>Google Drive or your computer.'],
    mit: 'Open source, MIT License', note: 'In English and Traditional Chinese', version: `Version ${version}`, cost: '$0', scan: 'Scan to set it up',
  },
};

// 範例房屋（公釐）：牆用兩端節點的代號表示
const N = { A: [0, 0], B: [3600, 0], C: [7200, 0], D: [7200, 4000], E: [7200, 6400], F: [7200, 9600], G: [0, 9600], H: [0, 4000], I: [3600, 4000], J: [4800, 4000], K: [4800, 6400], M: [3600, 6400], N: [3600, 9600] };
const op = (wall, t, kind, width, flip = 0, height = kind === 'door' ? 2100 : 1400, sill = kind === 'door' ? 0 : 900) => ({ id: wall + t, wall, t, kind, width, height, sill, flip });
const level = (walls, openings, furniture, labels = []) => ({
  nodes: Object.entries(N).filter(([id]) => walls.some(w => w.includes(id))).map(([id, [x, y]]) => ({ id, x, y })),
  walls: walls.map(k => ({ id: k, a: k[0], b: k[1], thickness: 150, height: 2800, ...(k === 'KE' ? { dim: 420 } : {}) })),
  openings, furniture, labels: labels.map(([name, x, y], i) => ({ id: 'l' + i, name, x, y, pin: true })), columns: [], beams: [], dims: [],
});
// 傢俱：[種類, 中心 x, 中心 y, 角度, 其他要改的尺寸]
const BATH = [['toilet', 6750, 5900, 90], ['basin', 6000, 4330, 0, { w: 800, d: 500 }], ['shower', 5330, 4530, 0]];
const house = r => ({
  ...level(['AB', 'BC', 'CD', 'DE', 'EF', 'FG', 'GH', 'HA', 'HI', 'JD', 'BI', 'JK', 'KE'],
    [op('AB', .5, 'window', 1800), op('BC', .25, 'window', 1000), op('DE', .5, 'window', 600, 0, 600, 1500), op('EF', .5, 'window', 1200), op('GH', .5, 'window', 2400, 0, 1800, 400),
      op('HI', .8, 'door', 900, 3), op('JK', .7, 'door', 800, 2), op('FG', .42, 'door', 1000, 2)],
    [['pcDesk', 1500, 390, 0], ['chair', 1500, 950, 180], ['piano', 390, 2600, 270], ['stool', 960, 2600, 0], ['bookLow', 3370, 1500, 90],
      ['stairU', 6175, 1565, 0, { h: 2800 }], ...BATH,
      ['sofa3', 1300, 7650, 180], ['rug', 1300, 6500, 0], ['coffee', 1300, 6500, 0], ['tv', 1200, 4280, 0], ['round4', 3750, 7750, 0],
      ['counter', 6820, 7300, 90, { w: 1500 }], ['stove', 6820, 8400, 90], ['fridge', 6780, 9150, 90], ['plant', 420, 9180, 0]],
    [[r.study, 2100, 1750], [r.bath, 6250, 5000], [r.living, 3050, 5350]]),
  north: 0,
  floors: [{ level: 1, plan: level(['AB', 'BC', 'CD', 'DE', 'EF', 'FN', 'NG', 'GH', 'HA', 'HI', 'JD', 'BI', 'IM', 'MN', 'MK', 'JK', 'KE'],
    [op('AB', .5, 'window', 1800), op('DE', .5, 'window', 600, 0, 600, 1500), op('EF', .5, 'window', 1200), op('NG', .5, 'window', 1600), op('FN', .5, 'window', 1600), op('GH', .5, 'window', 2400), op('HA', .25, 'window', 900),
      op('BI', .85, 'door', 800), op('IM', .5, 'door', 800, 1), op('MK', .5, 'door', 800), op('JK', .7, 'door', 800, 2)],
    [['bed3', 1800, 1060, 0], ['night', 620, 280, 0], ['night', 2980, 280, 0], ['drawers', 310, 2900, 270], ...BATH,
      ['kidBed', 620, 5000, 0], ['kidDesk', 1750, 4360, 0], ['toys', 290, 7000, 270], ['playMat', 1900, 7300, 90], ['kidTable', 1800, 8600, 0],
      ['bed2', 6150, 8000, 90], ['night', 6900, 6900, 90], ['wardrobe', 4400, 9220, 180, { w: 1400 }], ['plant', 3960, 380, 0]]) }],
});

const BROWSER = process.env.BROWSER ?? ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** 開一個獨立的瀏覽器畫面，用完連同暫存資料一起清掉 */
async function open(w, h, scale, lang, port) {
  const dir = mkdtempSync(join(tmpdir(), 'wall-intro-'));
  const proc = spawn(BROWSER, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--no-first-run', '--enable-unsafe-swiftshader', '--hide-scrollbars', `--window-size=${w},${h}`, `--lang=${lang}`, `--accept-lang=${lang}`, 'about:blank'], { stdio: 'ignore' });
  const clean = () => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 }); } catch { /* 瀏覽器還沒放開檔案，留給系統清 */ } };
  let tab;
  for (let i = 0; i < 60 && !tab; i++) { await sleep(250); tab = await fetch(`http://127.0.0.1:${port}/json`).then(r => r.json()).then(l => l.find(x => x.type === 'page')).catch(() => null); }
  if (!tab) { proc.kill(); clean(); throw new Error('瀏覽器沒有啟動'); }
  const ws = new WebSocket(tab.webSocketDebuggerUrl), wait = new Map();
  await new Promise(r => { ws.onopen = r; });
  let n = 0;
  ws.onmessage = e => { const m = JSON.parse(e.data); wait.get(m.id)?.(m); wait.delete(m.id); };
  const send = (method, params = {}) => new Promise((ok, no) => { wait.set(++n, m => m.error ? no(new Error(m.error.message)) : ok(m.result)); ws.send(JSON.stringify({ id: n, method, params })); });
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: scale, mobile: w < 800 });
  const js = async expression => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  return {
    js, go: async url => { await send('Page.navigate', { url }); await sleep(2500); },
    // 連續兩張一樣才算畫好，瀏覽器偶爾會截到拼貼錯亂的畫面
    shot: async () => {
      for (let i = 0, last; i < 10; i++) {
        const { data } = await send('Page.captureScreenshot', { format: 'png' });
        if (data === last) return data;
        last = data;
        await sleep(400);
      }
      throw new Error('畫面一直在變，截不到穩定的圖');
    },
    close: async () => { await send('Browser.close').catch(() => {}); ws.close(); await sleep(800); clean(); },
  };
}

/** 英文畫面不能出現中文 */
async function same(p, t) {
  const left = t.html === 'en' ? (await p.js('document.body.innerText')).split('\n').filter(s => HAN.test(s)) : [];
  if (left.length) throw new Error(`英文畫面還有中文：${left.join('、')}`);
}

async function screens(t, port) {
  const p = await open(430, 932, 3, t.lang, port);
  try {
    await p.go(`http://localhost:${PORT}/`);
    await p.js(`(async () => {
      const [S, F] = await Promise.all([import('/src/store.ts'), import('/src/core/furniture.ts')]);
      const plan = ${JSON.stringify(house(t.rooms))};
      const fill = l => { l.furniture = l.furniture.map(([kind, x, y, rot, more]) => ({ ...F.newFurniture(kind, { x, y }), rot, ...more })); };
      fill(plan); plan.floors.forEach(f => fill(f.plan));
      S.importProject(JSON.stringify({ format: 'wall', name: ${JSON.stringify(t.sample)}, plan }));
      S.updateSettings({ areaUnit: ${JSON.stringify(t.area)}, sun: { on: true, date: '2026-12-21', minutes: 840, place: 'taipei', roof: false } });
    })()`);
    await sleep(500);
    await p.js(`document.querySelector('[aria-label="${t.fit}"]').click()`);
    await sleep(1500);
    const flat = await p.shot();
    await same(p, t);
    await p.js(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === '3D').click()`);
    await sleep(3000);
    await p.js(`{ const i = [...document.querySelectorAll('.sheet input[type=range]')].at(-1); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 69); i.dispatchEvent(new Event('input', { bubbles: true })); }`);
    await sleep(3000);
    await same(p, t);
    return [flat, await p.shot()];
  } finally { await p.close(); }
}

function page(t, [flat, solid]) {
  const q = encode(t.link, { border: 0, ecc: 'M' }), s = t.size;
  const qr = q.data.map((row, y) => row.map((on, x) => on ? `M${x} ${y}h1v1h-1z` : '').join('')).join('');
  const img = (data, rest) => `<img src="data:image/png;base64,${data}"${rest}>`;
  return `<!doctype html><html lang="${t.html}"><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
body{width:1080px;height:1440px;position:relative;overflow:hidden;color:#fff;font-family:"Noto Sans TC","Microsoft JhengHei",sans-serif;
 background:#0640a7;background-image:linear-gradient(#1b55ba 1.5px,transparent 1.5px),linear-gradient(90deg,#1b55ba 1.5px,transparent 1.5px);background-size:40px 40px;background-position:20px 0}
.a{position:absolute}
h1{left:60px;font-weight:900;letter-spacing:.01em;font-size:${s.h1}}
.brand{left:60px;top:42px;font-size:27px;font-weight:700;color:#ffc83d}
.sub{left:60px;font-weight:500;color:#dbe7ff;font-size:${s.sub}}
svg.plan{left:0;top:0}
.phone{top:376px;width:304px;border-radius:30px;border:7px solid #04194a;overflow:hidden;background:#04194a}
.phone img{display:block;width:100%}
h2{font-size:42px;font-weight:900;line-height:1.2}
.feat{left:716px;top:384px;width:304px;height:642px;display:grid;align-content:space-between}
.feat b{display:block;font-size:${s.b}px;font-weight:800;line-height:1.3}
.feat span{display:block;font-size:${s.span}px;color:#dbe7ff;line-height:1.4}
.room{top:1082px}
.room p{font-size:${s.p}px;line-height:1.5;font-weight:500;margin-top:12px}
</style><body>
<p class="a brand">W.A.L.L.　Walls, Areas, Lengths &amp; Layouts</p>
<h1 class="a">${t.title}</h1>
<p class="a sub">${t.sub}</p>
${img(readFileSync('public/icon-512.png').toString('base64'), ' class="a" style="right:52px;top:52px;width:200px;border-radius:44px;border:3px solid #fff"')}
<p class="a" style="right:60px;top:283px;font-size:23px;font-weight:700;color:#ffc83d">${t.version}</p>
<svg class="a plan" width="1080" height="1440" fill="none">
 <path d="M52 352H1028V1348H52z" fill="#1c56bd" fill-opacity=".55"/>
 <path d="M52 352H1028V1348H560M480 1348H52V352M52 1052H130M210 1052H700M780 1052H1028M332 1052V1348M770 1052V1348" stroke="#fff" stroke-width="16" stroke-linecap="square"/>
 <path d="M489 1356V1419A63 63 0 0 0 552 1356" stroke="#fff" stroke-width="3"/>
 <path d="M60 1364V1410M324 1364V1410M62 1390H142M242 1390H322" stroke="#ffe08a" stroke-width="2.5"/>
 <path d="M61 1390l17-6v12zM323 1390l-17-6v12z" fill="#ffe08a"/>
 <text x="192" y="1400" text-anchor="middle" fill="#ffe08a" font-size="29" font-weight="800">${t.cost}</text>
</svg>
<div class="a phone" style="left:80px">${img(flat, '')}</div>
<div class="a phone" style="left:396px">${img(solid, '')}</div>
<div class="a feat">${t.features.map(([b, span]) => `<div><b>${b}</b><span>${span}</span></div>`).join('')}</div>
<div class="a room" style="left:78px;width:240px"><h2>${t.free[0]}</h2><p>${t.free[1]}</p></div>
<div class="a room" style="left:362px;width:390px"><h2>${t.own[0]}</h2><p>${t.own[1]}</p></div>
<p class="a" style="left:78px;top:1301px;font-size:20px;color:#dbe7ff;white-space:nowrap">${t.mit}</p>
<p class="a" style="left:362px;top:1301px;font-size:20px;color:#dbe7ff">${t.note}</p>
<div class="a" style="left:816px;top:1080px;width:164px;height:164px;background:#fff;padding:12px"><svg viewBox="0 0 ${q.size} ${q.size}" width="140" height="140" shape-rendering="crispEdges"><path d="${qr}" fill="#072a6b"/></svg></div>
<p class="a" style="left:780px;top:1256px;width:236px;text-align:center;font-size:26px;font-weight:800">${t.scan}</p>
<p class="a" style="right:52px;top:1376px;font-size:25px;font-weight:600">${REPO.replace('https://', '')}</p>
</body></html>`;
}

/** 兩種語言的房子應該一模一樣，只有字不同；回傳平面、3D 各有多少比例不同，以及各自有多少比例不是底色 */
const compare = async all => {
  const p = await open(800, 600, 1, 'en-US', 9462);
  return p.js(`(async () => {
  const read = async data => {
    const i = new Image(); i.src = 'data:image/png;base64,' + data; await i.decode();
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 86; c.height = 186; g.drawImage(i, 0, 0, 86, 186);
    return g.getImageData(0, 30, 86, 85).data;
  };
  const gap = (a, k, b, m) => Math.abs(a[k] - b[m]) + Math.abs(a[k + 1] - b[m + 1]) + Math.abs(a[k + 2] - b[m + 2]) > 60;
  const share = (d, test) => { let n = 0; for (let k = 0; k < d.length; k += 4) if (test(k)) n++; return n / (d.length / 4); };
  const [a, b] = await Promise.all(${JSON.stringify(all)}.map(l => Promise.all(l.map(read))));
  return a.map((x, i) => ({ differ: share(x, k => gap(x, k, b[i], k)), drawn: Math.min(share(x, k => gap(x, k, x, 0)), share(b[i], k => gap(b[i], k, b[i], 0))) }));
})()`).finally(p.close);
};

async function poster(t, shots, port) {
  const p = await open(1080, 1440, 2, t.lang, port);
  try {
    await p.js(`document.open(); document.write(${JSON.stringify(page(t, shots))}); document.close()`);
    await sleep(500);
    await p.js('Promise.all([document.fonts.ready, ...[...document.images].map(i => i.decode())]).then(() => 1)');
    // 字太長會蓋到旁邊，先擋下來
    const over = await p.js(`[...document.querySelectorAll('.feat b, .feat span, .room h2, .room p')].filter(e => { const r = document.createRange(); r.selectNodeContents(e); const box = e.parentElement.getBoundingClientRect(), k = r.getBoundingClientRect(); return k.right > box.right + 1 || e.matches('.feat *') && k.height > 50; }).map(e => e.textContent)`);
    if (over.length) throw new Error(`這些字放不下：${over.join('、')}`);
    return await p.shot();
  } finally { await p.close(); }
}

if (!BROWSER) throw new Error('找不到 Edge 或 Chrome，請用環境變數 BROWSER 指定。');
// 範例只留在暫存的瀏覽器裡，所以不接同步 API
const server = await createServer({ logLevel: 'silent', server: { port: PORT, proxy: { '/api': 'http://127.0.0.1:9' } } });
await server.listen();
try {
  const texts = Object.values(TEXT);
  let shots;
  for (let n = 1; !shots; n++) {
    const got = await Promise.all(texts.map((t, i) => screens(t, 9460 + i))), check = await compare(got);
    if (check.every(c => c.differ < .1 && c.drawn > .1)) shots = got;
    else if (n === 3) throw new Error('手機畫面截了三次都不對，介紹圖沒有更新');
  }
  const done = await Promise.all(texts.map((t, i) => poster(t, shots[i], 9463 + i)));
  const [whole] = await compare(done.map(d => [d]));
  if (whole.differ > .25) throw new Error('排好的兩張圖差太多，介紹圖沒有更新');
  texts.forEach((t, i) => { writeFileSync(t.out, Buffer.from(done[i], 'base64')); console.log(t.out); });
} finally { await server.close(); }
