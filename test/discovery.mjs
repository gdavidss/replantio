import assert from 'node:assert/strict';
import { matchesUse, ediblePreset, safeContext } from '../discovery.js';
import handler from '../api/feedback.js';
assert(matchesUse(['food'],'edible'));assert(matchesUse(['fruit'],'edible'));
assert(!matchesUse(['medicinal'],'edible'));
const preset=ediblePreset({habit:'tree',nativeOnly:true,filter:'timber',crownMin:5,matMax:20,prop:'seedling',q:'oak'});
assert.equal(preset.habit,'all');assert.equal(preset.nativeOnly,false);assert.equal(preset.crownMin,null);assert.equal(preset.q,'');assert.equal(preset.prop,'all');
assert.equal(safeContext({secret:'no',site:{ph:NaN}}).secret,undefined);
assert.equal(safeContext({site:{ph:NaN}}).site.ph,null);
const original=globalThis.fetch;const requests=[];
const context={appVersion:'v1',modelVersion:'v2',query:'apricot',site:{irrigated:false,tavg:Array(12).fill(10)},filters:{use:'all'},species:[{id:1,score:0}]};
const res={status(n){this.code=n;return this},json(x){this.body=x;return this},end(){return this}};
try{
 globalThis.fetch=async(_,opts)=>{requests.push(JSON.parse(opts.body));return new Response(null,{status:201})};
 await handler({method:'POST',body:{message:'A crop is missing',context}},res);
 assert.equal(res.code,204);assert.deepEqual(requests[0].context,context);
 requests.length=0;
 globalThis.fetch=async(_,opts)=>{requests.push(JSON.parse(opts.body));return requests.length===1 ? new Response(JSON.stringify({code:'PGRST204',message:'context column missing'}),{status:400}) : new Response(null,{status:201})};
 await handler({method:'POST',body:{message:'Keep my feedback',context}},res);
 assert.equal(res.code,204);assert.equal(requests.length,2);assert.equal(requests[1].message,'Keep my feedback');assert(!('context' in requests[1]));
 requests.length=0;await handler({method:'POST',body:{message:'bot',website:'trap',context}},res);assert.equal(requests.length,0);
}finally{globalThis.fetch=original}
console.log('PASS: edible preset, context bounds, storage and migration fallback');
