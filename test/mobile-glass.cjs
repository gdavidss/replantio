const assert=require('node:assert/strict');
const {webkit,devices}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async()=>{
 const browser=await webkit.launch({headless:true,...(process.env.WEBKIT_PATH ? {executablePath:process.env.WEBKIT_PATH}:{})});
 try{
 const page=await browser.newPage({...devices['iPhone 13']});
 await page.goto(process.env.REPLANTIO_TEST_URL || 'http://127.0.0.1:8883');
 await page.waitForFunction(()=>window.canopy?.inspectViewport);
 await page.waitForSelector('.locate-btn .glisse-surface',{state:'attached'});
 await page.click('#grow-btn');
 await page.waitForSelector('#grow-spotlight');
 const read=()=>page.locator('.bar .lg-input, #grow-spotlight, .locate-btn .glisse-surface').evaluateAll(es=>es.map(e=>({bg:getComputedStyle(e).backgroundColor,image:getComputedStyle(e).backgroundImage,filter:getComputedStyle(e).backdropFilter})));
 const normal=await read();assert.equal(normal.length,3);normal.forEach(s=>assert(s.bg.startsWith('rgba(5, 18, 12,')));
 await page.emulateMedia({contrast:'more'});
 assert(await page.evaluate(()=>matchMedia('(prefers-contrast: more)').matches));
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('.bar .lg-input')).backgroundColor==='rgb(11, 28, 18)');
 (await read()).forEach(s=>{assert.equal(s.bg,'rgb(11, 28, 18)');assert.equal(s.image,'none');assert.equal(s.filter,'none');});
 await page.screenshot({path:'/tmp/replantio-webkit-accessible.png'});
 await page.emulateMedia({contrast:'no-preference'});
 await page.waitForFunction(()=>getComputedStyle(document.querySelector('.bar .lg-input')).backgroundColor==='rgba(5, 18, 12, 0.62)');
 (await read()).forEach(s=>assert(s.bg.startsWith('rgba(5, 18, 12,')));
 console.log('PASS mobile WebKit: transparent normal glass; solid dark accessible controls, search, and map buttons.');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
