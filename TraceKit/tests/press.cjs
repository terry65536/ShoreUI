// SPDX-License-Identifier: MIT
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const {pressTrial,firstDifference,pressHeader}=require('../sim/trial.js');
const wasm=new WebAssembly.Module(fs.readFileSync(path.join(__dirname,'../sim/shore.wasm')));
const screens=require('../sim/sizes.json').flatMap((g,i)=>g.map(s=>[...s,+(i===3)]));
const a=pressTrial(wasm),b=pressTrial(wasm);
let count=0;
for(const shape of screens)for(const large of [false,true])for(const scene of ['sea','speed','gap']){
    a.init(shape,400,large,0,0);b.init(shape,650,large,0,0);
    const t=a.simulate(scene),logs=[a.evaluate(t),b.evaluate(t)];
    const ra=logs[0].at(-1),rb=logs[1].at(-1);
    assert.equal(firstDifference(logs),scene==='gap'?-1:20);
    assert.equal(ra.long,scene==='gap'?-1:400);
    assert.equal(rb.long,-1);
    assert.equal(ra.target,scene==='speed'?3:4);
    assert.equal(ra.wheel,+(scene==='speed'));
    assert.equal(ra.panorama,+(scene==='sea'));
    assert.equal(rb.speed,scene==='speed'?300:60);
    assert.equal(rb.playing,+(scene!=='speed'));
    assert.equal(ra.playing,+(scene==='gap'));
    // Restart from each end and compare both the semantic state and RGB565 pixels.
    const final=Buffer.from(a.seek(t.n).slice().buffer);
    for(const k of [0,t.n-1,2,t.n]){
        a.seek(k);
        assert.deepEqual(a.read(),logs[0][k]);
    }
    const restored=a.seek(t.n);
    assert(final.equals(Buffer.from(restored.buffer,restored.byteOffset,final.length)));
    assert.deepEqual(b.read(),rb);
    count++;
}
console.log(count,'paired comparisons across 33 screens and 2 layouts; reverse seeks and final pixels match.');
const base=[320,240,0];
function play(ms,points,end,threshold=400,jump=0){
    a.init(base,threshold,false,0,jump);
    const times=ms,xy=points||ms.map(()=>[150,95]);
    return a.evaluate({times,xy,n:xy.length,end});
}
assert.equal(play([0,399],null,400).at(-1).long,-1);
assert.equal(play([0,399],null,600000).at(-1).long,-1);
assert.equal(play([0,400],null,400).at(-1).long,400);
assert.equal(play([0,0,399,441,441],null,442).at(-1).long,441);
assert.equal(play([0],null,0).at(-1).playing,1);
assert.equal(play([0,150],null,200,150).at(-1).long,150);
assert.equal(play([0,1500],null,1550,1500).at(-1).long,1500);
const cancel=play([0,30],[[150,95],[251,94]],60,400,24).at(-1);
assert.equal(cancel.cancel,1);assert.equal(cancel.playing,0);
const moved=play([0,200,400],[[150,95],[175,96],[176,96]],450).at(-1);
assert.equal(moved.long,400);assert.equal(moved.panorama,0);
const late=play([0,400,435],[[150,95],[150,95],[251,94]],440,400,24).at(-1);
assert.equal(late.cancel,1);assert.equal(late.panorama,1);
const api=new WebAssembly.Instance(wasm,{}).exports;api._initialize();
for(const ms of [149,1501,-1]){
    assert.equal(api.trial_boot(240,240,1,ms,0,0,0),0);
    assert.throws(()=>pressHeader(ms));
}
assert.equal(pressHeader(650).trim(),fs.readFileSync(path.join(__dirname,'../examples/profiles/press.h'),'utf8').replace(/\r/g,'').trim());
assert(api.trial_boot(240,240,1,400,0,0,0));
const send=(...v)=>api.trial_step(...v);
for(const tuple of [[0,0,0,0],[1,120,120,1],[0,0,0,1],[0,120,-1,1],[0,240,120,1],[0,120,120,2]])
    assert.equal(send(...tuple),0);
assert.equal(send(0,120,120,1),1);
assert.equal(send(30,120,120,1),1);
assert.equal(send(29,120,120,1),0);assert.equal(send(600001,0,0,0),0);
for(let n=2;n<512;n++)assert.equal(send(30,120,120,1),1);
assert.equal(send(31,120,120,1),0);
assert.equal(send(31,0,0,0),1);assert.equal(send(31,0,0,0),0);
console.log('LVGL time boundaries, missing input, equal times, 512 points, movement, release cancellation, invalid coordinates and header checks passed.');
