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
 await page.screenshot({path:'/tmp/replantio-readable-list.png'});
 await page.type('#sp-search','Cedrela odorata');
 await page.waitForFunction(()=>document.querySelector('#sp-list .sp-sci')?.textContent.includes('Cedrela'));
 await page.click('#sp-list .sp-head');
 await page.waitForSelector('.growth-clear');
 assert.equal(await page.$eval('.model-details',e=>e.open),false);
 assert.equal(await page.$$eval('.sourcing-clear > .source-link',nodes=>nodes.length)<=2,true);
 assert.equal(await page.$eval('.growth-clear svg',e=>e.getAttribute('aria-label').includes('Years after planting')),true);
 assert.equal(await page.$eval('.growth-clear',e=>e.textContent.includes('Actual growth depends')),true);
 const check=await page.evaluate(async()=>{
  const {CLASSES,height}=await import('/growth.js');
  const {growthMarkup}=await import('/species-presentation.js');
  return Object.entries(CLASSES).every(([gclass,c])=>{
   const html=growthMarkup({tree:true,gclass,wood:'broadleaf'},'en');
   return html.includes(`~${new Intl.NumberFormat('en',{maximumFractionDigits:0}).format(height(20,c))} m`) && !html.includes('NaN');
  });
 });assert(check,'chart values remain equal to model across all growth classes');
 await page.$eval('.sp-photo',e=>e.hidden=true);
 await page.$eval('#panel',e=>e.scrollTop=e.querySelector('.sp-body').offsetTop-25);
 await page.screenshot({path:'/tmp/replantio-details-desktop.png'});
 await page.click('.source-more summary');
 assert(await page.$eval('.source-more',e=>e.open));
 await page.click('.model-details summary');
 assert(await page.$eval('.model-details',e=>e.open));
 await page.click('.model-details summary');
 await page.click('.source-more summary');
 await page.setViewport({width:390,height:844});
 await new Promise(resolve=>setTimeout(resolve,400));
 const handle=await page.$eval('.sheet-grab',e=>{const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}});
 await page.mouse.move(handle.x,handle.y);await page.mouse.down();await page.mouse.move(handle.x,90,{steps:15});await page.mouse.up();
 await new Promise(resolve=>setTimeout(resolve,400));
 await page.$eval('#panel',e=>e.scrollTop=e.querySelector('.growth-clear').offsetTop-70);
 await page.screenshot({path:'/tmp/replantio-details-mobile.png'});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);
 console.log('PASS: full detail rendering with controlled climate, model-consistent growth values, collapsed technical information, supplier disclosure, mobile layout, no JS errors.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
