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
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setViewport({width:1440,height:1000});
 await page.evaluateOnNewDocument(()=>localStorage.setItem('lang','en'));
 await page.setRequestInterception(true);
 page.on('request',r=>{
  const u=r.url();if(u.includes('/_vercel/insights/'))return r.abort();const json=data=>r.respond({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(data)});
  if(u.includes('archive-api.open-meteo.com')) return json({daily,elevation:25});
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

 assert.equal(await page.$('#import-btn'),null);
 const parity=await page.evaluate(async()=>{
   const old=window.canopy.current;
   const data=await window.canopy.inspectViewport(L.latLngBounds(old.pts),new AbortController().signal);
   return data.rows.every(row=>Math.abs(row.score-old.scored.find(s=>s.sp.id===row.id).score)<1e-9);
 });assert(parity,'viewport uses the same suitability scores as drawn areas');

 await page.keyboard.down('Shift');await page.keyboard.press('D');await page.keyboard.up('Shift');
 await page.waitForSelector('#glass-debug');
 assert.equal(await page.$eval('#glass-debug-shine',e=>e.value),'0.36');
 await page.focus('#glass-debug-bend');await page.keyboard.press('ArrowRight');
 assert.equal(await page.$eval('#draw-btn',e=>e.style.getPropertyValue('--lg-glass-bend')),'0.7');
 await page.click('[aria-label="Reset Bend / distortion to default"]');
 assert.equal(await page.$eval('#draw-btn',e=>e.style.getPropertyValue('--lg-glass-bend')),'0.65');
 await page.select('#glass-debug select','panel');
 assert.equal(await page.$eval('#glass-debug-shine',e=>e.value),'0.25');
 await page.select('#glass-debug select','popups');
 assert.equal(await page.$eval('#glass-debug-bend',e=>e.value),'-0.3');
 assert.equal(await page.$eval('#glass-debug-blur',e=>e.value),'4.5');
 await page.screenshot({path:'/tmp/replantio-debug.png'});
 await page.keyboard.press('Escape');assert.equal(await page.$('#glass-debug'),null);
 assert.deepEqual(errors,[]);
 console.log('PASS: debug sliders, individual resets, requested defaults, viewport scoring parity, no JS errors.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
