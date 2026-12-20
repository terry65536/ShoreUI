// SPDX-License-Identifier: MIT
// Actual LVGL pointer/key input; compare whole frames under two draw buffers.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'../sim/ShoreUI.html'),'utf8');
const mod=new WebAssembly.Module(Buffer.from(html.match(/atob\('([\w+/=]+)'\)/)[1],'base64'));
const sizes=JSON.parse(html.match(/const profiles=(.*);/)[1])
    .flatMap((list,s)=>list.map(([w,h])=>[w,h,+(s===3)]));
sizes.push([128,128,1],[128,358,0],[358,128,0],[129,129,0],[223,223,1],[1024,640,0]);
function start(panel){
    const e=new WebAssembly.Instance(mod,{}).exports;
    e._initialize();e.panel_rows(panel);return e;
}
const e=start(0),ref=start(1);
const configs=[[160,320,5,235,1],[0,6000,100,2400,0],[-600,60,5,-125,1],[0,100,1,68,0],
               [-99999,99999,1,-238,2]];
const info=i=>e.ruler_info(i);
let cases=0,frames=0,actions=0;
for(const [w,h,r] of sizes){
    function boot(a){
        const addr=a.boot(w,h,r);assert(addr);
        return ()=>{a.redraw();a.take_regions();return Buffer.from(new Uint8Array(a.memory.buffer,addr,w*h*2))};
    }
    const pixels=boot(e),other=boot(ref);
    function touch(x,y,down){e.touch(x,y,down);e.redraw()}
    function tap(x,y){touch(x,y,1);touch(x,y,0)}
    const pad=r?Math.floor(w*.1):Math.max(6,Math.floor(w/15));
    const pitch=Math.max(6,Math.min(32,Math.floor((w-2*pad)/22)));
    const x=Math.floor(w/2),y=Math.floor(h*.56),base=Math.floor(h*(r?.8:.84));
    const b=r?Math.max(19,Math.min(78,Math.floor(w*.15))):Math.max(21,Math.min(86,Math.floor(Math.min(w,h)/5)));
    const minus=r?Math.floor(w*.29):pad+Math.floor(b/2),plus=w-minus;
    for(let theme=0;theme<3;theme++)for(let mode=0;mode<5;mode++){
        const cfg=configs[mode],[lo,hi,step,v]=cfg;
        const tag=[w,h,r,theme,mode].join('/');
        assert(e.ruler_mount(theme,mode,...cfg)&&ref.ruler_mount(theme,mode,...cfg));
        const before=info(1);
        const initial=pixels();
        assert(initial.equals(other()),'initial pixels '+tag);frames++;
        function value(want,events){
            assert.equal(info(0),want,'value '+tag);
            assert.equal(info(1)-before,events,'event '+tag);
            actions++;
        }
        value(v,0);
        tap(plus,base);value(v+step,1);
        tap(minus,base);value(v,2);
        touch(plus,base,1);e.cancel();touch(plus,base,0);value(v,2);
        touch(plus,base,1);touch(x,base,1);touch(plus,base,0);value(v,2);
        tap(x+2*pitch,y);value(v+2*step,3);
        touch(x,y,1);touch(x+2*pitch,y,1);touch(x+2*pitch,y,0);value(v,4);
        assert(initial.equals(pixels()),'drag back '+tag);
        touch(x,y,1);touch(x,y+18,1);touch(x-2*pitch,y+18,0);value(v,4);
        if(r){tap(0,0);tap(w-1,base);value(v,4)}
        touch(x,base,1);touch(0,base,1);touch(0,base,0);
        assert.equal(info(0),lo);
        const atMin=info(1);
        tap(minus,base);
        assert.equal(info(1),atMin,'extra event at lower limit');
        assert(ref.ruler_set(lo));
        assert(pixels().equals(other()),'lower endpoint '+tag);frames++;
        e.ruler_key(5);assert.equal(info(0),hi);
        const atMax=info(1);
        tap(plus,base);assert.equal(info(1),atMax);
        assert(ref.ruler_set(hi));
        assert(pixels().equals(other()),'upper endpoint '+tag);frames++;
        assert(e.ruler_nudge(-2147483648));assert.equal(info(0),lo);
        assert(!e.ruler_nudge(-1));assert(e.ruler_nudge(2147483647));assert.equal(info(0),hi);
        assert(e.ruler_set(v));assert.equal(info(1),atMax,'programmatic event');
        assert(initial.equals(pixels()),'restore '+tag);
        e.tick(1200);e.redraw();assert.equal(e.take_regions(),0,'idle '+tag);
        cases++;
    }
}
const good=[2,2,-25,75,5,-15,2];
assert(e.ruler_mount(...good));
const snapshot=()=>Array.from({length:8},(_,i)=>info(i));
const fixed=snapshot();
let rejected=0;
for(const [k,bad] of [[0,3],[0,-1],[1,5],[1,-1],[2,-100000],[2,75],[3,-26],[3,100000],
   [3,71],[4,0],[4,-1],[4,13],[5,76],[5,-26],[5,-14],[6,3],[6,-1],[6,256]]){
    const args=good.slice();args[k]=bad;
    assert(!e.ruler_mount(...args));
    assert.deepEqual(snapshot(),fixed);rejected++;
}
for(const v of [-2147483648,-26,-11,76,2147483647]){
    assert(!e.ruler_set(v));assert.deepEqual(snapshot(),fixed);rejected++;
}
assert(!e.light_set(70,3200,1,0));assert(!e.cal_begin());
assert(e.ruler_mount(0,4,-99999,99999,199998,99999,2));
assert(e.ruler_nudge(-1));assert.equal(info(0),-99999);
for(let v=-99999;v<=99999;v++){
    if(v===-99999)assert(e.ruler_mount(2,4,-99999,99999,1,v,2));
    assert(e.ruler_set(v));assert.equal(info(0),v);
}
assert.deepEqual(snapshot().slice(1,2),fixed.slice(1,2));
console.log(cases+' layouts, '+frames+' matching RGB565 frames, '+actions+
    ' input/event checks, '+rejected+' invalid updates, all 199999 raw values and idle passed.');
