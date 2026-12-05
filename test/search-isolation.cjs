const assert = require('node:assert/strict');
const puppeteer = require('puppeteer-core');
// Synthetic climate is used only by this browser test, never by the app.
const daily = {time:[],temperature_2m_mean:[],temperature_2m_min:[],precipitation_sum:[],et0_fao_evapotranspiration:[],shortwave_radiation_sum:[],relative_humidity_2m_mean:[],cloud_cover_mean:[]};
for(let d=new Date('2015-01-01');d<new Date('2025-01-01');d.setUTCDate(d.getUTCDate()+1)){
 daily.time.push(d.toISOString().slice(0,10));
 daily.temperature_2m_mean.push(24+3*Math.cos(d.getUTCMonth()/12*Math.PI*2));
 daily.temperature_2m_min.push(16);
 daily.precipitation_sum.push(4.5);
 daily.et0_fao_evapotranspiration.push(3);
 daily.shortwave_radiation_sum.push(18);
 daily.relative_humidity_2m_mean.push(75);
 daily.cloud_cover_mean.push(40);
}
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
 try{
 const page=await browser.newPage();let climateRequests=0;const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setViewport({width:1440,height:1000});
 await page.evaluateOnNewDocument(()=>localStorage.setItem('lang','en'));
 await page.setRequestInterception(true);
 page.on('request',r=>{
  const u=r.url();if(u.includes('/_vercel/insights/'))return r.abort();const json=data=>r.respond({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(data)});
  if(u.includes('archive-api.open-meteo.com')) {climateRequests++;return setTimeout(()=>json({daily,elevation:25}),1500);}
  if(u.includes('api.bigdatacloud.net'))return json({countryCode:'BR',countryName:'Brazil',city:'Santos',principalSubdivision:'São Paulo',principalSubdivisionCode:'BR-SP',latitude:-23.95,longitude:-46.3});
  if(u.includes('rest.isric.org'))return json({properties:{layers:[]}});
  if(u.includes('/v1/elevation'))return json({elevation:Array(9).fill(25)});
  if(u.includes('climate-api.open-meteo.com'))return r.abort();
  if(u.includes('api.inaturalist.org'))return json({results:[]});
  if(u.includes('api.gbif.org'))return json({results:[],count:0});
  r.continue();
 });
 await page.goto((process.env.REPLANTIO_TEST_URL || 'http://127.0.0.1:8882')+'/#a=-23.951,-46.301,-23.95,-46.3',{waitUntil:'networkidle2'});
 await page.waitForSelector('.sp-head',{timeout:20000});

 const snapshot=()=>page.evaluate(()=>({areas:localStorage.getItem('areas'),hash:location.hash,center:window.canopy.map.getCenter(),zoom:window.canopy.map.getZoom(),geometry:Object.values(window.canopy.map._layers).filter(l=>l instanceof L.Polygon).length,sim:!!document.querySelector('#sim'),current:window.canopy.current?.center}));
 const before=await snapshot();
 await page.click('#grow-btn');await page.waitForSelector('#grow-search');
 assert.equal(await page.$('.grow-results'),null);
 await page.type('#grow-search','potato');await page.waitForSelector('.grow-gathering');
 assert.equal(await page.$eval('.grow-gathering',e=>e.textContent),'Gathering data…');
 await page.waitForSelector('.grow-result',{timeout:25000});
 assert.equal(await page.$eval('.grow-name span',e=>e.textContent),'Solanum tuberosum');
 const requests=climateRequests;
 await page.click('.grow-result');await page.waitForSelector('.grow-facts');
 assert.equal(await page.$eval('.grow-soil-prompt',e=>e.textContent.replace('↗','').trim()),'Select area to see soil profile');
 assert.equal(await page.$eval('.grow-detail',e=>e.textContent.includes('The available climate')),false);
 assert(await page.$('.grow-photo')); 
 assert.equal(climateRequests,requests);
 assert.deepEqual(await snapshot(),before);
 await page.$eval('#grow-search',e=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'Cedrela odorata');e.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.click('.grow-result');await page.waitForSelector('#grow-spotlight .growth-clear');
 assert.equal(climateRequests,requests);assert.deepEqual(await snapshot(),before);
 await page.screenshot({path:'/tmp/replantio-search-direct-detail.png'});
 await page.$eval('#grow-search',e=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'');e.dispatchEvent(new Event('input',{bubbles:true}));});
 assert.equal(await page.$('.grow-results'),null);
 await page.screenshot({path:'/tmp/replantio-search-minimal.png'});
 await page.keyboard.press('Escape');
 assert.deepEqual(await snapshot(),before);
 await page.click('#grow-btn');await page.waitForSelector('#grow-search');await page.type('#grow-search','potato');await page.waitForSelector('.grow-result');await page.click('.grow-result');
 await page.click('.grow-soil-prompt');assert.equal(await page.$('#grow-spotlight'),null);
 assert(await page.$eval('#draw-btn',e=>e.classList.contains('armed')));
 assert.deepEqual(await snapshot(),before);await page.keyboard.press('Escape');
 assert.deepEqual(errors,[]);
 console.log('PASS: compact empty search, typing-only loader, potato first, direct cached details, no extra climate requests, no area/storage/hash/map/simulator changes.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
