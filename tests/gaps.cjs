// SPDX-License-Identifier: MIT
// Test the real LVGL module and the importer from the distributable page.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'../sim/ShoreUI.html'),'utf8');
const js=html.split('<script>')[1].split('</script>')[0];
const profiles=JSON.parse(js.match(/const profiles=(.*);/)[1]);
const mod=new WebAssembly.Module(Buffer.from(js.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1],'base64'));
const e=new WebAssembly.Instance(mod,{}).exports;
e._initialize();
const gap=-32768;
const state=()=>Array.from({length:9},(_,i)=>e.meter_info(i));
const write=a=>new Int16Array(e.memory.buffer,e.meter_data(),96).set(a);
function open(a,t=1435,step=5){
    write(a);assert(e.meter_slots(0,0,t,step,a.length));e.redraw();
}
let total=0;
for(const [shape,group] of profiles.entries())for(const [w,h] of group){
    const round=shape===3,split=!round&&w>=256&&w*10>=h*19;
    const ptr=e.boot(w,h,round);
    assert(ptr);
    const pixels=()=>Buffer.from(e.memory.buffer,ptr,w*h*2);
    for(let kind=0;kind<3;kind++)for(let theme=0;theme<3;theme++){
        const a=[350,380,410,420,gap,396,400,412,400];
        write(a);assert(e.meter_slots(kind,theme,1420,5,a.length));e.redraw();
        const x=Math.floor((w+(split?Math.floor(w*.39):0))/2),y=Math.round(h*(split?.4:.55));
        for(const d of [1,0]){e.touch(x,y,d);e.tick(24);e.redraw()}
        assert.deepEqual(state(),[9,4,0,gap,350,396,420,0,8],w+'x'+h);
        const before=Buffer.from(pixels());
        assert(e.meter_fill(0,450));e.redraw();
        assert.deepEqual(state(),[9,4,0,450,350,402,450,0,9]);
        const repaired=Buffer.from(pixels());
        assert(!before.equals(repaired),'selection unchanged on screen');
        a[4]=450;write(a);assert(e.meter_open(kind,theme,1420,5,a.length));
        assert(e.meter_pick(4));e.redraw();
        assert(repaired.equals(pixels()),'stale gap after repair on '+w+'x'+h);
        total++;
    }
}
assert.equal(total,297);
console.log(total+' gap touch + repair tests passed. Repaired pixels match direct loads.');
e.boot(128,128,1);
open([gap]);
assert.deepEqual(state(),[1,0,1435,gap,gap,gap,gap,1,0]);
assert(e.meter_fill(1435,0));e.redraw();
assert.deepEqual(state(),[1,0,1435,0,0,0,0,1,1]);
open([gap,gap,gap]);
assert.deepEqual(state(),[3,2,5,gap,gap,gap,gap,1,0]);
assert(e.meter_fill(1435,-1));assert(e.meter_fill(5,0));
assert.deepEqual(state(),[3,2,5,0,-1,-1,0,1,2]);
assert(e.meter_pick(1));assert(e.meter_gap());assert(e.meter_at(25,-2));
assert.deepEqual(state(),[7,1,0,gap,-2,-1,0,0,3]);
const saved=state();
for(const t of [1435,5,-1,1440,26,2,30])assert(!e.meter_fill(t,1));
for(const t of [-1,1440,25,24,26,20,505])assert(!e.meter_at(t,1));
for(const v of [gap,-10000,10000,65535]){
    assert(!e.meter_push(v));assert(!e.meter_at(30,v));assert(!e.meter_fill(0,v));
}
write([gap,123]);assert(!e.meter_open(0,0,0,5,2));
write([gap,1001]);assert(!e.meter_slots(1,0,0,5,2));
assert.deepEqual(state(),saved);
assert(e.meter_fill(0,-3));assert(!e.meter_fill(0,0));
assert.deepEqual(state(),[7,1,0,-3,-3,-2,0,0,4]);
open([1],0,15);
assert(!e.meter_at(720,9));assert(!e.meter_at(1425,9));assert(e.meter_at(705,9));
open([1],1435,5);
assert(e.meter_at(470,5));assert.deepEqual(state(),[96,95,470,5,1,3,5,1,2]);
for(let i=1;i<95;i++){
    e.touch(16+i,72,1);e.tick(24);
    assert.deepEqual(state().slice(1,4),[i,(i-1)*5,gap]);
}
e.touch(110,72,0);e.redraw();
assert(e.meter_at(485,7));assert(!e.meter_fill(0,0));
assert(e.meter_fill(465,9));
assert.deepEqual(state(),[96,91,465,9,5,7,9,0,3]);
assert(e.meter_fill(480,0));assert(!e.meter_fill(480,1));
assert.deepEqual(state(),[96,91,465,9,0,5,9,0,4]);
console.log('Empty statistics, real zero, midnight, invalid writes, 96-slot wrap, history pin and eviction passed.');
const csv=vm.runInNewContext("const two=n=>String(n).padStart(2,'0');\n"+
    js.slice(js.indexOf('const sensors='),js.indexOf('function loadSeries('))+'\n({parseSeries,asCSV})');
const file=fs.readFileSync(path.join(__dirname,'../examples/data/temperature-gaps.csv'),'utf8');
assert.throws(()=>csv.parseSeries(file,0));
const s=csv.parseSeries(file,0,5);
assert.deepEqual(Array.from(s.data),[-32,-18,null,null,0,null,43]);
assert.equal(s.first,1420);assert.equal(s.step,5);
const exported=csv.asCSV(0,s);
assert.equal(exported,'time,value\n23:40,-3.2\n23:45,-1.8\n23:50,\n23:55,\n00:00,0.0\n00:05,\n00:10,4.3\n');
assert.deepEqual(csv.parseSeries(exported,0),s);
for(let i=0;i<3;i++){
    const lost=csv.parseSeries('23:59, \n00:00,',i);
    assert.deepEqual(Array.from(lost.data),[null,null]);
    assert.deepEqual(csv.parseSeries(csv.asCSV(i,lost),i),lost);
}
assert.equal(csv.parseSeries('00:00,\n01:35,0',1,1).data.length,96);
for(const [a,step] of [['00:00,\n00:00,0',5],['10:00,\n09:45,',15],['00:00,\n12:00,',15],
    ['00:00,\n00:03,',5],['00:00,\n01:36,1',1],['12:00,NaN\n12:05,',5],
    ['00:00,\n00:05,1',-1],['00:00,\n00:05,1',16],['00:00,\n00:05,1',2.5]])
    assert.throws(()=>csv.parseSeries(a,0,step));
console.log('Gap CSV, strict import, bounds and blank vs zero round trips passed.');
