// SPDX-License-Identifier: MIT
// The reference uses a sorted union of timestamp maps, independent of LVGL.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'../sim/ShoreUI.html'),'utf8');
const mod=new WebAssembly.Module(Buffer.from(html.match(/atob\('([\w+/=]+)'\)/)[1],'base64'));
const sizes=JSON.parse(html.match(/const profiles=(.*);/)[1])
    .flatMap((list,s)=>list.map(([w,h])=>[w,h,+(s===3)]));
sizes.push([128,128,1],[128,358,0],[358,128,0],[222,128,0],[219,219,1],[1024,640,0]);
function start(panel){
    const e=new WebAssembly.Instance(mod,{}).exports;
    e._initialize();e.panel_rows(panel);return e;
}
const e=start(0),ref=start(1),M=-32768;
const values=[[155,-12,0,151,173,143,156,9999,-9999],[651,642,621,M,651,641,652],[333,330,332,324,335]];
const starts=[1420,1422,1440],steps=[5,6,7];
const maps=values.map((v,k)=>new Map(v.map((n,i)=>[starts[k]+steps[k]*i,n])));
const union=[...new Set(maps.flatMap(m=>[...m.keys()]))].sort((a,b)=>a-b);
let checks=0,frames=0,gestures=0;
function check(time,following=time===union.at(-1)){
    const mask=maps.reduce((m,s,k)=>m|(+s.has(time)<<k),0);
    const expected=[union[0],time,union.at(-1),7,mask,+following,...maps.map(m=>m.get(time)??M)];
    assert.deepEqual(Array.from({length:9},(_,i)=>e.compare_info(i)),expected);
    checks++;
}
function mount(a,w,h,r,theme){
    const addr=a.boot(w,h,r);assert(addr);
    a.style(theme,0,0);a.set(1062,60,0,0);
    for(const [k,data] of values.entries()){
        new Int16Array(a.memory.buffer,a.meter_data(),data.length).set(data);
        const args=[k,theme,starts[k]%1440,steps[k],data.length,1,+(k===1)];
        assert(k?a.desk_add(...args):a.desk_open(...args,75,3400,1,0));
        if(!k){assert.equal(a.desk_show(5),0);assert.equal(a.compare_info(1),-1)}
        if(k===2)assert(a.compare_day(2,1));
    }
    assert(a.desk_show(4));a.redraw();a.take_regions();
    return ()=>{a.redraw();a.take_regions();return Buffer.from(new Uint8Array(a.memory.buffer,addr,w*h*2))};
}
for(const [w,h,r] of sizes)for(let theme=0;theme<3;theme++){
    const actual=mount(e,w,h,r,theme),full=mount(ref,w,h,r,theme);
    const initial=actual(),tag=[w,h,r,theme].join('/');
    const point=(x,y,down)=>{e.touch(Math.round(w*x),Math.round(h*y),down);e.redraw()};
    const tap=(x,y)=>{point(x,y,1);point(x,y,0)};
    const column=w>=222&&w/h>=1.3;
    point(column?.17:.5,column?.45:r?.25:.17,1);
    e.tick(700);e.redraw();
    point(column?.17:.5,column?.45:r?.25:.17,0);
    assert.equal(e.desk_info(0),5,'hold '+tag);
    assert.equal(e.desk_info(7),1);check(1468);
    assert(ref.desk_show(5));
    function match(){
        assert(actual().equals(full()),'pixel mismatch '+tag+' at '+e.compare_info(1));
        frames++;
    }
    match();
    for(const t of [1440,1421,1410,1447,1467]){
        assert(e.compare_seek(t)&&ref.compare_seek(t));
        const near=union.reduce((best,x)=>Math.abs(x-t)<Math.abs(best-t)?x:best);
        check(near);match();
    }
    assert(e.compare_seek(-Number.MAX_SAFE_INTEGER));
    for(const t of union){check(t);assert.equal(e.compare_step(1),+(t!==union.at(-1)))}
    for(const t of union.slice().reverse()){check(t);assert.equal(e.compare_step(-1),+(t!==union[0]))}
    assert.equal(e.compare_step(2),0);
    assert.equal(e.compare_seek(NaN),0);
    assert(e.compare_seek(Number.MAX_SAFE_INTEGER));check(1468);
    point(.64,.5,1);point(.1,.5,1);point(.1,.5,0);check(1420);
    tap(r?.72:.94,r?.13:.08);check(union[1]);
    tap(r?.28:.06,r?.13:.08);check(1420);
    point(r?.72:.94,r?.13:.08,1);e.cancel();point(.5,.5,0);check(1420);
    tap(.5,r?.13:.08);check(1468);
    assert.equal(e.desk_info(7),1);
    assert.equal(e.feed_info(0,1),1);assert.equal(e.feed_info(1,1),1);assert.equal(e.feed_info(2,1),1);
    tap(.50,.983);
    assert.equal(e.desk_info(0),4);
    assert.equal(e.desk_info(7),2);
    assert(initial.equals(actual()),'comparison changed a sensor selection '+tag);
    gestures++;
}
assert(e.desk_show(5));
assert(e.compare_seek(1440));check(1440);
assert.equal(e.compare_info(4),7);
assert.equal(e.compare_info(7),M); // differs from an unscheduled value
assert.equal(e.feed_apply(2,2,335),1);
assert.equal(e.compare_info(1),1440);
assert.equal(e.compare_info(2),1482);
assert(e.compare_seek(1475));assert.equal(e.compare_info(4),4);
assert.equal(e.compare_info(8),M);
assert.equal(e.feed_apply(2,1,336),2);assert.equal(e.compare_info(8),336);
assert(e.compare_step(0));assert.equal(e.compare_info(1),1482);
assert.equal(e.feed_apply(0,0xffffffff,123),1);
const end=1460+0xffffffff*5;
assert.equal(e.compare_info(1),end);
assert.equal(e.compare_info(0),end-95*5);
assert.equal(e.compare_info(4),1);
assert.equal(e.compare_info(6),123);
assert(e.compare_seek(end-475));assert.equal(e.compare_info(1),end-475);
assert.equal(e.feed_apply(0,0xffffffff-95,49),2);
assert.equal(e.compare_info(6),49);
assert.equal(e.compare_info(4),1);
assert(e.compare_day(1,4000000000));
assert(e.compare_step(0));
assert.equal(e.compare_info(1),4000000000*1440+1422+36);
assert.equal(e.compare_info(4),2);
// Three 96-slot grids interleaved on a circle narrower than the time axis.
// Arrows must still reach every timestamp. The humidity series is all gaps.
assert(e.boot(128,128,1));
e.set(1062,60,0,0);
for(let k=0;k<3;k++){
    new Int16Array(e.memory.buffer,e.meter_data(),96).set(
        Array.from({length:96},(_,i)=>k===1?M:i));
    const args=[k,0,1395+k,3,96,0,0];
    assert(k?e.desk_add(...args):e.desk_open(...args,75,3400,1,0));
}
assert(e.desk_show(5));e.redraw();
assert(e.compare_seek(0));
for(let i=0;i<288;i++){
    assert.equal(e.compare_info(1),1395+i);
    assert.equal(e.compare_info(4),1<<(i%3));
    assert.equal(e.compare_info(6+i%3),i%3===1?M:Math.floor(i/3));
    assert.equal(e.compare_step(1),+(i!==287));
    checks++;
}
assert(e.compare_seek(1395));
for(let k=0;k<3;k++)assert.equal(e.feed_apply(k,1,234),1);
assert.equal(e.compare_info(1),1398);
assert.equal(e.compare_info(0),1398);
assert.equal(e.compare_info(5),0);
assert.equal(e.feed_apply(0,2,0),1);
assert.equal(e.compare_info(1),1399);
assert.equal(e.compare_info(4),2);
assert(e.compare_step(0));
assert.equal(e.compare_info(6),0);
console.log(gestures+' layout/theme pairs, '+frames+' identical RGB565 frames, '+checks+
    ' time checks. Long press, seek, per-slot stepping, gaps, midnight, day alignment, pinning and rollover passed.');
