// SPDX-License-Identifier: MIT
'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'../sim/ShoreUI.html'),'utf8');
const profiles=JSON.parse(html.match(/const profiles=(.*);/)[1]);
const engine=new WebAssembly.Module(Buffer.from(html.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1],'base64'));
const e=new WebAssembly.Instance(engine,{}).exports;
e._initialize();
const {measureTargets,readTargets}=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../sim/targets.js'),'utf8')+
    '\n;({measureTargets,readTargets})');
// Exhaustively check a small board. Empty space and disjoint regions
// must not be combined into a larger square of a different action.
for(let mask=0;mask<19683;mask++){
    let n=mask;
    const m=Uint8Array.from({length:9},()=>{const v=n%3;n=Math.floor(n/3);return v});
    const actual=measureTargets(m,3,3);
    for(const id of [1,2]){
        let max=0;
        for(let k=1;k<=3;k++)for(let y=0;y<=3-k;y++)for(let x=0;x<=3-k;x++){
            if(m.every((v,i)=>i%3<x||i%3>=x+k||(i/3|0)<y||(i/3|0)>=y+k||v===id))max=k;
        }
        const z=actual.find(z=>z.id===id);
        assert.equal(z?.size||0,max);
        assert.equal(z?.area||0,m.filter(v=>v===id).length);
    }
}
const sizes=profiles.flatMap((l,i)=>l.map(([w,h])=>({w,h,round:i===3})));
for(const [w,h,round] of [[128,128,1],[365,365,1],[128,358,0],[358,128,0],[331,189,0],[1024,640,0]])
    sizes.push({w,h,round:!!round});
let scans=0,taps=0,pixels=0,checks=0;
const seen=new Set();
assert.equal(e.target_row(0),0);
for(const d of sizes){
    const {w,h,round}=d;
    const addr=e.boot(w,h,+round);
    assert(addr);
    const frame=()=>Buffer.from(new Uint8Array(e.memory.buffer,addr,w*h*2));
    const scan=()=>{
        e.redraw();e.take_regions();
        const saved=frame();
        assert.equal(e.target_row(-1),0);assert.equal(e.target_row(h),0);
        const {map,zones}=readTargets(e,d);
        e.redraw();assert.equal(e.take_regions(),0);assert.deepEqual(frame(),saved);
        scans++;pixels+=map.length;
        const ids=new Map();
        for(const z of zones){
            const {id,x,y,size}=z;
            assert(id>0&&id<=22);
            seen.add(id);
            assert(x>=0&&y>=0&&x+size<=w&&y+size<=h&&size>0);
            for(let yy=y;yy<y+size;yy++)for(let xx=x;xx<x+size;xx++)
                assert.equal(map[yy*w+xx],id);
            if(round)for(const u of [x,x+size-1])for(const v of [y,y+size-1])
                assert((2*u+1-w)**2+(2*v+1-h)**2<=w*w);
            ids.set(id,[x+((size-1)>>1),y+((size-1)>>1)]);checks++;
        }
        return ids;
    };
    const tap=(zones,id,hold=false)=>{
        assert(zones.has(id),'missing '+[w,h,id]);
        const [x,y]=zones.get(id);
        e.touch(x,y,1);
        if(hold){e.tick(650);e.touch(x,y,1)}
        e.touch(x,y,0);taps++;
    };
    e.set(237,1,0,0);
    const coast=scan();
    tap(coast,1);assert.equal(e.get(2),1);
    tap(coast,2);assert.equal(e.get(3),1);
    tap(coast,4);assert.equal(e.get(3),0);
    tap(coast,3);assert.equal(e.get(1),60);
    tap(coast,5);assert.notEqual(e.get(0),237);
    e.set(237,1,0,0);tap(coast,7);assert.notEqual(e.get(0),237);
    e.set(237,1,0,0);tap(coast,3,true);
    const wheel=scan();
    tap(wheel,20);assert.equal(e.wheel_info(9),1);
    tap(wheel,19);assert.equal(e.wheel_info(9),0);
    tap(wheel,21);assert.equal(e.wheel_info(0),-1);assert.equal(e.get(0),237);
    assert(e.wheel_open());e.redraw();assert(e.wheel_set(605));
    tap(wheel,22);assert.equal(e.get(0),605);
    e.style(0,1,0);e.set(200,1,0,1);
    assert(e.scene_restore(0,0,3000,1));
    const hidden=scan();
    assert.equal(hidden.size,1);
    tap(hidden,6);assert(e.get(10));assert.equal(e.get(3),1);
    e.style(0,0,0);
    assert(e.light_set(55,3700,1,0));
    const light=scan();
    tap(light,8);assert.equal(e.light_info(2),0);
    for(const [id,level,k] of [[11,18,2700],[12,68,4000],[13,96,6000]]){
        if(!light.has(id))continue;
        tap(light,id);assert.equal(e.light_info(0),level);assert.equal(e.light_info(1),k);
    }
    assert(e.light_set(1,2700,1,0));tap(light,9);assert(e.light_info(0)>1);
    tap(light,10);assert(e.light_info(1)>2700);
    e.light_close();
    new Int16Array(e.memory.buffer,e.meter_data(),16).fill(220);
    assert(e.meter_slots(0,0,0,5,16));assert(e.meter_pick(3));assert(e.meter_detail(1));
    const detail=scan();
    tap(detail,14);assert.equal(e.meter_info(1),2);
    tap(detail,16);assert.equal(e.meter_info(1),3);
    tap(detail,15);assert.equal(e.meter_info(9),0);
    const meter=scan();
    tap(meter,18);assert.equal(e.meter_info(1),15);
    tap(meter,17);assert(e.meter_info(1)<15);
}
assert.equal(seen.size,22);
console.log('All 19,683 ternary maps match brute force.');
console.log({sizes:sizes.length,scans,taps,pixels,checks,actions:seen.size});
