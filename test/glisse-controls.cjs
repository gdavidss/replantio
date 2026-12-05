const p=require('puppeteer-core');
const assert=require('node:assert/strict');
(async()=>{
const browser=await p.launch({executablePath:process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
try {
const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.setViewport({width:1440,height:1000});
await page.setRequestInterception(true);
page.on('request',r=>{
 const json=data=>r.respond({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(data)});
 if(r.url().includes('api.bigdatacloud.net'))return json({countryCode:'BR',latitude:-23.95,longitude:-46.3});
 if(r.url().includes('photon.komoot.io'))return json({features:[{properties:{name:'Santos',city:'Santos',country:'Brazil'},geometry:{coordinates:[-46.3,-23.95]}}]});
 r.continue();
});
await page.goto('http://127.0.0.1:8882',{waitUntil:'networkidle2'});
await page.waitForFunction(()=>!!window.canopy?.map);
assert.equal(await page.$eval('#panel',n=>getComputedStyle(n).display),'none');
assert.equal(await page.$eval('#panel',n=>n.dataset.variant),'clear');
await page.type('#geo-input','Santos');await page.waitForSelector('#geo-results li',{visible:true});await page.click('#geo-results li');
await page.focus('#geo-input');await page.type('#geo-input','!');
assert.equal(await page.$eval('#geo-input',n=>n.value),'Santos!');
await page.keyboard.press('Tab');
await page.click('.brand');
await page.waitForSelector('#about .glisse-surface',{visible:true});
assert.equal(await page.$eval('#about',n=>getComputedStyle(n).backgroundColor),'rgba(0, 0, 0, 0)');
assert.equal(await page.$eval('#about .glisse-surface',n=>n.dataset.variant),'clear');
await page.screenshot({path:'/tmp/glisse-replantio-about.png'});
await page.click('.brand');
await page.click('#draw-btn');assert(await page.$eval('#draw-btn',n=>n.classList.contains('armed')));
await page.keyboard.press('Escape');assert(!(await page.$eval('#draw-btn',n=>n.classList.contains('armed'))));
await page.click('#lang-btn');assert(await page.$eval('#langmenu',n=>!n.hidden));await page.click('#lang-btn');
await page.evaluate(()=>{window.canopy.map.setView([-23.951,-46.301],15);document.activeElement.blur();document.querySelector('#geo-results').hidden=true;});
await new Promise(r=>setTimeout(r,3000));
await page.screenshot({path:'/tmp/glisse-replantio-desktop.png'});
console.log(await page.evaluate(()=>({glass:document.querySelectorAll('.lg-glass').length,button:getComputedStyle(document.querySelector('#draw-btn')).backgroundColor,search:getComputedStyle(document.querySelector('#geo-input')).backgroundColor}))); 
await page.setViewport({width:390,height:844});await new Promise(r=>setTimeout(r,500));
await page.screenshot({path:'/tmp/glisse-replantio-mobile.png'});
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
assert.deepEqual(errors,[]);console.log('PASS: real Glisse components; search selection and edits; draw toggle; languages; hidden panel; responsive layout; no JS errors');
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
