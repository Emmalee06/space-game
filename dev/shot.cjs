// node dev/shot.cjs <mode> <out.png> [t]
const { chromium } = require('playwright');
(async () => {
  const [mode = 'chars', out = 'shot.png', t = '', extra = ''] = process.argv.slice(2);
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1880, height: 1200 } });
  p.on('console', (m) => { if (m.type() === 'error') console.log('ERR', m.text()); });
  p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await p.goto(`http://localhost:5173/dev/preview.html?m=${mode}${t ? '&t=' + t : ''}${extra}`);
  await p.waitForTimeout(1500);
  await p.screenshot({ path: out });
  await b.close();
})();
