const assert = require('node:assert/strict');
const puppeteer = require('puppeteer-core');
(async()=>{
 const {DICTS,LANGS,MONTHS_ALL} = await import('../i18n.js');
 const browser = await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
 try {
 for (const lang of LANGS) {
  const t = key => DICTS[lang]?.[key] ?? key;
  const page=await browser.newPage(); const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewport({width:390,height:844});
  await page.evaluateOnNewDocument(lang=>localStorage.setItem('lang',lang),lang);
  await page.goto(process.env.REPLANTIO_TEST_URL || 'http://127.0.0.1:8883');
  await page.waitForFunction(()=>window.canopy?.inspectViewport);
  // Exercise the translated UI with deterministic states; real scoring and search
  // isolation are covered separately by search-isolation.cjs.
  await page.evaluate(async()=>{
   window.canopy.map.setView([-23.95,-46.3],15);
   window.testLang=await import('./i18n.js');
   const {DICTS,currentLanguage}=window.testLang; const t=k=>DICTS[currentLanguage()]?.[k]??k;
   window.testMode='pending';
   window.canopy.plantPhoto=async()=>null;
   window.canopy.viewportCatalogue=async()=>[{id:'test',name:'Cedrela odorata',sci:'Cedrela odorata',aliases:[]}];
   window.canopy.inspectViewport=async()=>{
    if(window.testMode==='pending') await new Promise(r=>window.resolveConditions=r);
    if(window.testMode==='error') throw Error('fixture');
    return {water:window.testMode==='water',rows:window.testMode==='empty'?[]:[{id:'test',name:'Cedrela odorata',sci:'Cedrela odorata',score:.9,grade:t('Excellent'),invasive:window.testMode==='invasive',
      sp:{id:'test',sci:'Cedrela odorata',tree:true,gclass:'tropical_fast'},
      planting:{labelKey:'Direct seeding',sowingWindow:{start:2,length:window.testMode==='season'?3:12}}}]};
   };
  });
  const open = async()=>{await page.click('#grow-btn');await page.waitForSelector('#grow-search');await page.type('#grow-search','Cedrela');};
  const close = async()=>{await page.click('.grow-close');};
  await page.click('#grow-btn');
  assert.equal(await page.$eval('#grow-search',e=>e.placeholder),t('Can I grow…?'),lang);
  assert.equal(await page.$eval('#grow-btn',e=>e.getAttribute('aria-label')),t('Can I grow…?'),lang);
  assert.equal(await page.$eval('.grow-close',e=>e.getAttribute('aria-label')),t('Close plant search'),lang);
  assert.equal(await page.$('.grow-results'),null);
  await page.type('#grow-search','Cedrela');
  assert.equal(await page.$eval('.grow-gathering',e=>e.textContent),t('Gathering data…'),lang);
  await page.evaluate(()=>{window.testMode='ready';window.resolveConditions();});
  await page.waitForSelector('.grow-result');await page.click('.grow-result');
  assert.equal(await page.$eval('.grow-soil-prompt',e=>e.textContent.trim()),t('Select area to see soil profile'),lang);
  assert.deepEqual(await page.$$eval('.grow-facts dt',es=>es.map(e=>e.textContent)),[t('Planting material'),t('Planting season')],lang);
  assert.deepEqual(await page.$$eval('.grow-facts dd',es=>es.map(e=>e.textContent)),[t('Direct seeding'),t('Year-round')],lang);
  assert.equal(await page.$eval('.grow-grade',e=>e.textContent),t('Excellent'),lang);
  // Use a real growth group to cover SVG labels and accompanying text.
  await close();
  await page.evaluate(async()=>{
    const {CLASSES}=await import('./growth.js');
    const inspect=window.canopy.inspectViewport;
    window.canopy.inspectViewport=async()=>{const r=await inspect();r.rows.forEach(row=>row.sp.gclass=Object.keys(CLASSES)[0]);return r;};
    window.testMode='season';
  });
  await open();await page.click('.grow-result');await page.waitForSelector('.growth-clear');
  assert.equal(await page.$eval('.growth-clear h3',e=>e.textContent),t('Estimated growth'),lang);
  assert.equal(await page.$eval('.growth-note',e=>e.textContent),t('Illustrative estimate for this growth group. Actual growth depends on the site and care.'),lang);
  assert.equal(await page.$eval('.grow-facts > div:last-child dd',e=>e.textContent),`${MONTHS_ALL[lang][2]}–${MONTHS_ALL[lang][4]}`,lang);
  const overflow=await page.$eval('#grow-spotlight',e=>e.scrollWidth>e.clientWidth+1);assert.equal(overflow,false,`${lang}: horizontal overflow`);
  await close();
  for(const [mode,key] of [['empty','No matching plants in our database. Try a common or scientific name.'],['water','The center of this view may be water. Move the map onto land and search again.'],['error','Couldn’t load growing conditions for this view.']]){
   await page.evaluate(mode=>window.testMode=mode,mode);await open();await page.waitForSelector('.grow-message');
   assert((await page.$eval('.grow-message',e=>e.textContent)).startsWith(t(key)),`${lang}: ${mode}`);await close();
  }
  await page.evaluate(()=>{window.testMode='invasive';});await open();await page.click('.grow-result');
  assert.equal(await page.$eval('.grow-detail p',e=>e.textContent),t('recorded as invasive here; not recommended'),lang);await close();
  await page.evaluate(()=>window.canopy.map.setZoom(8));await open();await page.waitForSelector('.grow-message');
  assert.equal(await page.$eval('.grow-message button',e=>e.textContent),t('Zoom in here'),lang);
  assert.deepEqual(errors,[],lang); console.log(`PASS ${lang}: labels, loading, details, dates, growth, errors, water, empty, invasive, zoom, mobile width`);
  await page.close();
 }
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
