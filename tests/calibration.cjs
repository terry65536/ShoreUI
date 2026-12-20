// SPDX-License-Identifier: MIT
// Runs the actual LVGL calibration overlay and C mapper embedded in the offline demo.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(process.argv[2] || path.join(__dirname,'../sim/ShoreUI.html'),'utf8');
const presets = JSON.parse(html.match(/const profiles=(.*);/)[1]);
const bytes = Buffer.from(html.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1],'base64');
const e = new WebAssembly.Instance(new WebAssembly.Module(bytes),{}).exports;
e._initialize();
const info = e.cal_info;
const target = () => [info(2),info(3)];
const status = () => [0,1,2,3,5,6,7].map(i=>e.get(i));
function tap([x,y],fn=e.touch) {fn(x,y,1);fn(x,y,0)}
function expected(w,h,r,i) {
    const a = Math.round(w*(r ? .25 : .16)), b = Math.round(h*(r ? .25 : .16));
    return [[a,b],[w-1-a,b],[w-1-a,h-1-b],[a,h-1-b],[Math.round(w*.65),Math.round(h*.43)]][i];
}
function begin(){
    assert.equal(e.cal_begin(),1);
    assert.equal(info(0),1);
    assert.equal(e.cal_begin(),0);
    assert.equal(e.get(3),0);
}
function accept(fn=e.touch) {
    assert.equal(info(0),3,'expected successful validation');
    assert.equal(info(4),0);
    tap([60,60],fn);
    assert.equal(info(0),4);
}
function checkPixel(ptr,w,h,x,y){
    e.redraw();
    const p=new Uint16Array(e.memory.buffer,ptr,w*h)[x+y*w];
    assert((p>>11)>27 && ((p>>5)&63)>30 && (p&31)<22,'missing amber target');
}
let count=0,orientations=0,projected=0;
for (const [group,profiles] of presets.entries()) for(const [w,h] of profiles) {
    const round=group===3;
    const ptr=e.boot(w,h,round);
    assert(ptr);
    e.set(532,60,0,1);e.style(1,0,0);e.redraw();
    const initial=status();begin();
    for(let i=0;i<5;i++) {
        assert.deepEqual(target(),expected(w,h,round,i));
        const [x,y]=target();
        checkPixel(ptr,w,h,x,y);
        if(round)assert(Math.hypot(x-w/2,y-h/2)<w/2);
        // A held finger must never advance to the next step.
        for(let j=0;j<12;j++)e.touch(x,y,1);
        e.tick(710);assert.equal(info(1),i);
        e.touch(x,y,0);e.touch(x,y,0);
        assert.equal(info(1),i+1);
    }
    accept();
    assert.deepEqual(status(),initial,'calibration leaked a contact or changed playback');
    e.redraw();
    const split=w>=256 && w*10>=h*19;
    const cy=Math.round(h*(round ? .775 : .81));
    const left=Math.round(w*(round ? .21 : split ? .54 : .05));
    const right=Math.round(w*(round ? .79 : split ? .97 : .95));
    e.touch(left,cy,1);assert.equal(e.get(3),0);assert(e.get(0)<100);
    e.touch(Math.round((left+right)/2),cy,1);assert(Math.abs(e.get(0)-720)<42);
    e.touch(right,cy,0);assert(e.get(0)>1340);
    // Simulate eight wiring orientations with unequal pitch, skew and origin offset.
    for(let mask=0;mask<8;mask++) {
        const raw=(x,y)=>{
            const u=(mask&1)?y:x, v=(mask&1)?x:y;
            const a=590+11*u+v, b=295+7*v+2*u;
            return [(mask&2)?65535-a:a,(mask&4)?65535-b:b];
        };
        begin();
        for(let i=0;i<5;i++) {
            const [x,y]=raw(...target());
            e.cal_raw(x-1,y+1,1);e.cal_raw(x+1,y-1,1);e.cal_raw(x,y,0);
        }
        accept(e.cal_raw);
        for(const dx of [0,.11,.32,.46,.79,1])for(const dy of [0,.13,.54,.72,.86,1]){
            const x=Math.round(dx*(w-1)),y=Math.round(dy*(h-1));
            const inside=!round || (2*x-w+1)**2+(2*y-h+1)**2<=w*w;
            const n=e.cal_project(...raw(x,y));
            assert.equal(n,inside?x+(y<<16):-1,'affine recovery '+[w,h,mask,x,y]);
            projected++;
        }
        assert.equal(e.cal_project(-1,1),-1);
        assert.equal(e.cal_project(65536,22),-1);
        orientations++;
    }
    e.cal_clear();assert.equal(info(0),0);
    count++;
}
// Duplicate samples, singular axes, crossed corners, rotated order and fifth-point errors.
assert(e.boot(480,320,0));
const targets=Array.from({length:5},(_,i)=>expected(480,320,false,i));
for(const [input,err] of [
    [targets.map(()=>[42,42]),2],
    [targets.map(([x,y])=>[x+y,2*(x+y)]),2],
    [[0,2,1,3,4].map(i=>targets[i]),2],
    [[1,2,3,0,4].map(i=>targets[i]),4],
    [[...targets.slice(0,4),[28,31]],4],
    [[[1,2],...targets.slice(1)],3],
]) {
    begin();
    input.forEach(p=>tap(p,e.cal_raw));
    assert.equal(info(0),2);assert.equal(info(5),err);
    assert.equal(e.cal_project(1,1),-1);
    tap([100,50]);assert.equal(info(1),0);assert.equal(info(0),1);
    e.cal_clear();
}
e.set(714,300,2,1);e.style(2,1,1);
const previous=status();
begin();e.touch(...target(),1);e.cancel();e.touch(1,1,0);
assert.equal(info(1),0,'canceled contact advanced');
tap(target());e.cal_clear();assert.deepEqual(status(),previous);
begin();tap(target());assert(e.boot(128,128,1));assert.equal(info(0),0);
assert.deepEqual(status(),previous,'resize did not restore pre-calibration state');
begin();for(let i=0;i<5;i++)tap(target());accept();
assert(e.boot(320,240,0));assert.equal(info(0),0,'stale mapping after resize');
console.log(count+' layouts, '+orientations+' sensor orientations, '+projected+
    ' projections, retry/cancel/resize, hold and drag checks passed.');
