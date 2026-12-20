// SPDX-License-Identifier: MIT
// Validate actual LVGL touch dispatch and the shipped WebAssembly module.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const page=fs.readFileSync(process.argv[2]||path.join(__dirname,'../sim/ShoreUI.html'),'utf8');
const profiles=JSON.parse(page.match(/const profiles=(.*);/)[1]);
const engine=new WebAssembly.Module(Buffer.from(page.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1],'base64'));
function instance(){
    const e=new WebAssembly.Instance(engine,{}).exports;
    e._initialize();return e;
}
const e=instance(),panel=instance(),info=i=>e.countdown_info(i);
panel.panel_rows(1);
const state=()=>[0,1,2,3,4,5].map(info);
const sizes=profiles.flatMap((p,s)=>p.map(([w,h])=>[w,h,+(s===3)]));
sizes.push([128,128,1],[128,358,0],[358,128,0],[191,128,0],[192,128,0],[128,179,0],[128,180,0],[257,257,1]);
const at=i=>[info(11+i*2),info(12+i*2)];
function ring(t){
    const a=(info(9)+t*info(10))*Math.PI/180;
    return [Math.round(info(6)+info(8)*Math.cos(a)),Math.round(info(7)+info(8)*Math.sin(a))];
}
function touch(p,down){e.touch(...p,down)}
function tap(p){touch(p,1);touch(p,0)}
function check(...v){assert.deepEqual(state(),v)}
assert.equal(e.countdown_info(0),-1);
for(const bad of [0,-1,3601,65537])assert.equal(e.countdown_boot(240,240,1,0,bad),0);
let runs=0;
for(const [w,h,r] of sizes)for(let theme=0;theme<3;theme++){
    const id=[w,h,r,theme].join('/');
    const a=e.countdown_boot(w,h,r,theme,1500),b=panel.countdown_boot(w,h,r,theme,1500);
    assert.ok(a&&b,id);
    const match=()=>{
        e.redraw();panel.redraw();
        const raw=(engine,ptr)=>Buffer.from(engine.memory.buffer,ptr,w*h*2);
        assert.ok(raw(e,a).equals(raw(panel,b)),'24-row buffer differs '+id);
    };
    match();
    e.tick(4000);check(1500,1500000,0,0,0,0);
    const [reset,play,add]=[0,1,2].map(at);
    for(const p of [reset,play,add,ring(0),ring(.5),ring(1)]){
        const [x,y]=p;assert(x>=0&&y>=0&&x<w&&y<h,id);
        if(r)assert(Math.hypot(x-w/2,y-h/2)<w/2,id);
        touch(p,1);e.cancel();touch(p,0);
        check(1500,1500000,0,0,0,0);
    }
    touch(play,1);touch(reset,1);touch(play,0);check(1500,1500000,0,0,0,0);
    touch(ring(.5),1);check(1500,1500000,0,1800,0,0);
    touch([info(6),info(7)],1);touch(ring(1),0);check(1500,1500000,0,0,0,0);
    tap(ring(0));check(60,60000,0,0,0,1);
    touch(ring(.5),1);touch(ring(1),1);check(60,60000,0,3600,0,1);
    touch(ring(1),0);check(3600,3600000,0,0,0,2);
    tap(add);check(3600,3600000,0,0,0,2);
    tap(ring(.5));check(1800,1800000,0,0,0,3);
    tap(play);tap(ring(0));e.tick(1279);
    check(1800,1798721,1,0,0,4);
    panel.countdown_set(1800);panel.countdown_key(1);panel.tick(1279);
    match();
    tap(play);e.tick(4000000);tap(ring(1));check(1800,1798721,2,0,0,5);
    tap(add);check(1860,1858721,2,0,0,6);
    tap(play);e.tick(1858571);check(1860,150,1,0,0,7);
    touch(play,1);e.tick(280);touch(play,0);check(1860,0,3,0,1,7);
    e.tick(100000);check(1860,0,3,0,1,7);
    panel.tick(2000000);match();
    tap(play);check(1860,1860000,1,0,1,8);
    tap(reset);check(1860,1860000,0,0,1,9);
    assert(e.countdown_set(5));tap(play);e.tick(5025);check(5,0,3,0,2,10);
    assert(e.countdown_set(3599));tap(play);e.tick(112);tap(add);
    check(3600,3599888,1,0,2,12);
    assert.equal(e.countdown_key(3),0);
    assert.equal(e.countdown_set(0),0);assert.equal(e.countdown_set(3601),0);
    check(3600,3599888,1,0,2,12);
    ++runs; // Remount while running to exercise timer ownership.
}
const wrap=instance();
wrap.countdown_boot(240,240,1,0,1);
wrap.tick(-500);wrap.countdown_key(1);wrap.tick(725);
assert.equal(wrap.countdown_info(1),275);
wrap.tick(275);wrap.tick(60000);assert.equal(wrap.countdown_info(4),1);
wrap.countdown_key(1);wrap.tick(23);wrap.countdown_key(1);
assert.equal(wrap.countdown_info(1),977);
wrap.boot(320,240,0);wrap.tick(120000);
assert.equal(wrap.countdown_info(0),-1);
console.log('Countdown:',runs,'screen/theme cases,',runs*3,'strip comparisons, touch, expiry, teardown and tick wrap passed.');
