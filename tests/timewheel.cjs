// SPDX-License-Identifier: MIT
// Exercise the same pointer driver as the browser, including long presses.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'../sim/ShoreUI.html'),'utf8');
const profiles=JSON.parse(html.match(/const profiles=(.*);/)[1]);
const mod=new WebAssembly.Module(Buffer.from(html.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1],'base64'));
const e=new WebAssembly.Instance(mod,{}).exports;
e._initialize();
const v=e.wheel_info;
function tap(x,y){e.touch(x,y,1);e.touch(x,y,0)}
function key(k){assert(e.wheel_key(k))}
function hold(x,y){e.touch(x,y,1);e.tick(710);e.touch(x,y,0);e.redraw()}
const snap=()=>[0,1,2,3,5,6,7].map(e.get).concat(e.scene_clock(0),e.scene_clock(1));
const sizes=profiles.flatMap((list,i)=>list.map(([w,h])=>[w,h,+(i===3)]));
sizes.push([128,128,1],[128,128,0],[358,128,0],[128,358,0],[331,189,0],[365,365,1]);
let frames=0,peak=0,trials=0;
for(const [w,h,r] of sizes)for(let t=0;t<3;t++){
    e.panel_rows(t!==0);
    const address=e.boot(w,h,r);
    assert(address);
    e.style(t,t===2,0);
    e.set(1439,1,0,1);
    const colors=t===2?[1,0x211536,0xfff3e9,0xffa187,0x7eebd9]:[0,0,0,0,0];
    assert(e.palette(...colors));
    e.redraw();
    const sx=v(12),sy=v(13);
    tap(sx,sy);assert.equal(e.get(1),60,'short press keeps speed control');
    e.set(1439,1,0,1);
    hold(sx,sy);
    assert.equal(v(0),1439,'speed hold '+[w,h,t]);
    assert(!e.wheel_open());
    const initial=snap(),x=v(1),m=v(2),y=v(3),step=v(4),cancel=[v(5),v(6)],ok=[v(7),v(8)];
    assert(step>10);
    for(const [cx,cy] of [cancel,ok,...[x,m].flatMap(col=>[y-step,y,y+step].map(cy=>[col,cy]))]){
        assert(cx>=0&&cx<w&&cy>=0&&cy<h);
        if(r)assert(Math.hypot(cx-w/2,cy-h/2)<w/2);
    }
    function match(){
        e.redraw();
        const ref=Buffer.from(new Uint8Array(e.memory.buffer,address,2*w*h));
        assert(e.palette(...colors));
        e.redraw();
        assert(ref.equals(new Uint8Array(e.memory.buffer,address,2*w*h)),[w,h,t,v(0)]);
        frames++;
    }
    match();
    const seq=e.redraw();
    e.tick(4000);
    assert.deepEqual(snap(),initial);
    assert.equal(e.redraw(),seq,'idle editor must not redraw');
    tap(x,y+step);assert.equal(v(0),59);
    match();
    tap(m,y+step);assert.equal(v(0),0);
    match();
    const before=e.get(9);
    tap(m,y-step);assert.equal(v(0),59);
    e.redraw();
    const ratio=((e.get(9)-before)>>>0)/(w*h*2);
    assert(ratio>0&&ratio<0.55,'single-column refresh '+[w,h,t,ratio]);
    peak=Math.max(peak,ratio);
    match();
    e.touch(m,y,1);e.touch(m,y-2*Math.floor(step/2),1);e.touch(m,y-2*Math.floor(step/2),0);
    assert.equal(v(0),1);
    match();
    key(0);key(3);assert.equal(v(0),1381);
    key(2);key(1);key(2);assert.equal(v(0),2);
    assert(!e.wheel_set(-1)&&!e.wheel_set(1440)&&!e.wheel_key(6));
    assert.equal(v(0),2);
    e.touch(...ok,1);e.cancel();e.touch(...ok,0);
    assert.equal(v(0),2);
    e.touch(...ok,1);e.touch(m,y,1);e.touch(...ok,0);
    assert.equal(v(0),2);
    if(r){tap(0,0);assert.equal(v(0),2)}
    tap(...cancel);
    assert.equal(v(0),-1);
    assert.deepEqual(snap(),initial);
    e.tick(250);assert.notDeepEqual(snap(),initial,'cancel resumes playback');
    assert(e.wheel_open());e.redraw();
    if(!trials)for(let k=0;k<1440;k++){assert(e.wheel_set(k));assert.equal(v(0),k)}
    assert(e.wheel_set(725));
    const same=snap();
    e.set(...same.slice(0,4));
    assert.equal(v(0),725);
    tap(...ok);
    assert.equal(v(0),-1);
    assert.equal(e.get(0),725);assert.equal(e.get(3),0);
    assert.equal(e.scene_clock(1),0);
    assert(e.wheel_open());e.redraw();key(2);key(5);
    assert.equal(e.get(0),725);
    assert(e.wheel_open());e.redraw();key(3);key(4);
    assert.equal(e.get(0),665);
    assert(e.wheel_open());e.set(145,1,1,0);assert.equal(v(0),-1);
    assert(!e.wheel_key(4));
    trials++;
}
console.log(trials+' layouts, '+frames+' matching RGB565 frames, single-column max '+(peak*100).toFixed(2)+'%, 1440 times, idle, hold, cancel, resume and commit passed.');
