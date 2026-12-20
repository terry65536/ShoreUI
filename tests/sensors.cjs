// SPDX-License-Identifier: MIT
// Exercise the C component via the offline simulator's actual LVGL driver.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'../sim/ShoreUI.html'),'utf8');
const mod=new WebAssembly.Module(Buffer.from(html.match(/atob\('([\w+/=]+)'\)/)[1],'base64'));
const profiles=JSON.parse(html.match(/const profiles=(.*);/)[1]);
const sizes=profiles.flatMap((list,s)=>list.map(([w,h])=>[w,h,+(s===3)]));
sizes.push([128,128,1],[128,358,0],[358,128,0],[128,167,0],[167,128,0],
           [222,128,0],[221,128,0],[307,307,1],[1024,640,0]);
function start(rows){
    const api=new WebAssembly.Instance(mod,{}).exports;
    api._initialize();api.panel_rows(rows);
    return api;
}
const e=start(0),ref=start(1);
const readings=[[-9999,-3,0,19,20,203,227,9999],[1000,888,784,0,-32768,643,661,618],
                [0,373,367,367,367,369,367,9999]];
function add(a,k,theme,base=false){
    const values=readings[k];
    new Int16Array(a.memory.buffer,a.meter_data(),values.length).set(values);
    const args=[k,theme,1430,5,values.length,k===1?4:7,+(k===1)];
    return base?a.desk_open(...args,72,3400,1,0):a.desk_add(...args);
}
const info=i=>e.desk_info(i);
const number=()=>info(0);
let n=0,updates=0,maxFraction=0;
for(const [w,h,r] of sizes)for(let theme=0;theme<3;theme++){
    const name=[w,h,r,theme].join('/');
    const column=w>=222&&w/h>=1.3;
    function mount(a){
        const addr=a.boot(w,h,r);assert(addr);
        a.set(1062,60,0,0);a.style(theme,0,0);
        assert(add(a,theme,theme,true));
        assert(!a.desk_show(4));
        assert(!add(a,theme,theme),'duplicate');
        assert(!a.desk_sensor((theme+1)%3));
        assert(add(a,(theme+1)%3,theme));
        assert(a.desk_show(4));
        a.redraw();
        assert(add(a,(theme+2)%3,theme));
        a.redraw();a.take_regions();
        return ()=>Buffer.from(new Uint8Array(a.memory.buffer,addr,w*h*2));
    }
    const current=mount(e),other=mount(ref);
    const before=current();
    assert(before.equals(other()),'draw buffers '+name);
    const point=k=>column?[(k+.5)/3,.45]:[.5,(r?[.25,.5,.75]:[.17,.47,.77])[k]];
    const home=[.5,.983];
    function touch([x,y],down){e.touch(Math.floor(w*x),Math.floor(h*y),down);e.redraw()}
    function tap(pos){touch(pos,1);touch(pos,0)}
    touch(point(2),1);assert(!e.desk_sensor(0));e.cancel();touch(point(2),0);
    touch(point(0),1);touch(point(2),1);touch(point(0),0);
    if(r){tap([.02,.05]);tap([.95,.95])}
    assert.equal(info(7),0);
    assert.equal(number(),4);
    for(const k of [2,0,1]){
        tap(point(k));
        assert.equal(number(),2,name+' enter '+k);
        assert.equal(info(8),k);
        assert.equal(info(3),+(k===1));
        assert.equal(info(2),readings[k][k===1?4:7]);
        assert.equal(info(9),k===1?10:25);
        tap(home);
        assert.equal(number(),4,name+' return');
        assert(before.equals(current()),'state changed '+name);
    }
    assert.equal(info(7),6);
    e.take_regions();e.tick(2000);e.redraw();
    assert.equal(e.take_regions(),0,'idle');
    for(let k=0;k<3;k++){
        const value=[-18,789,0][k];
        assert(e.desk_push(k,value));e.redraw();
        const count=e.take_regions();
        assert(count>0&&count<128);
        let area=0;
        const boxes=new Uint16Array(e.memory.buffer,e.regions(),4*count);
        for(let i=0;i<boxes.length;i+=4){
            const [x1,y1,x2,y2]=boxes.slice(i,i+4);
            area+=(x2-x1+1)*(y2-y1+1);
            for(const j of [0,1,2].filter(v=>v!==k)){
                const [x,y]=point(j);
                assert(x*w<x1||x*w>x2||y*h<y1||y*h>y2,'another card invalidated');
            }
        }
        assert(area<=w*h*.34,name+' invalidated '+area);
        maxFraction=Math.max(maxFraction,area/(w*h));
        assert(ref.desk_push(k,value));
        ref.desk_show(0);ref.desk_show(4);ref.redraw();
        assert(current().equals(other()),'partial redraw differs '+name+' kind '+k);
        updates++;
    }
    tap(home);assert.equal(number(),0);
    const tile=w/h>=1.7?[.8,.25]:h/w>=1.3?[.48,.61]:[.30,.73];
    tap(tile);assert.equal(number(),4);
    assert(e.desk_sensor(1));
    assert.equal(info(1),4);assert.equal(info(2),-32768);assert.equal(info(3),1);
    assert(e.desk_sensor(2));assert.equal(info(2),0);assert.equal(info(10),9);
    assert(e.desk_sensor(0));assert.equal(info(2),-18);assert.equal(info(7),8);
    assert(e.desk_show(3));e.redraw();e.take_regions();
    assert(e.desk_push(2,307));e.redraw();
    assert.equal(e.take_regions(),0,'hidden sample caused a redraw');
    n++;
}
assert(e.boot(480,320,0));assert(add(e,2,0,true));
assert(!e.desk_add(1,0,0,0,1,0,0));
new Int16Array(e.memory.buffer,e.meter_data(),1)[0]=1001;
assert(!e.desk_add(1,0,0,1,1,0,0));
assert(!e.desk_sensor(1));assert(!e.desk_push(1,100));
assert(add(e,0,0));assert(e.desk_show(4));e.redraw();
for(const [x,k] of [[120,0],[360,2]]){
    e.touch(x,140,1);e.touch(x,140,0);e.redraw();
    assert.equal(info(8),k);assert.equal(info(0),2);
    assert(e.desk_show(4));e.redraw();
}
assert(add(e,1,0));
assert(!e.desk_push(1,-1));assert(!e.desk_push(4,1));
for(let i=0;i<128;i++)assert(e.desk_push(0,i-120));
assert(e.desk_sensor(0));assert.equal(info(10),96);assert.equal(info(2),7);
assert(e.desk_sensor(1));assert.equal(info(10),8);assert.equal(info(2),-32768);
assert(e.desk_sensor(2));assert.equal(info(10),8);assert.equal(info(2),9999);
console.log(n+' multi-sensor layouts. '+updates+' partial redraws matched full frames. Max area '+
            (maxFraction*100).toFixed(2)+'%. Two sensors, three sensors, cancellation, gap, midnight, pins and eviction passed.');
