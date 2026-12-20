// SPDX-License-Identifier: MIT
// Test the shipped LVGL objects including hit targets, lifetime and strip rendering.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const page=fs.readFileSync(process.argv[2]||path.join(__dirname,'../sim/ShoreUI.html'),'utf8');
const profiles=JSON.parse(page.match(/const profiles=(.*);/)[1]);
const moduleBytes=Buffer.from(page.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1],'base64');
const engine=new WebAssembly.Module(moduleBytes);
const base=process.argv[3]?fs.readFileSync(process.argv[3],'utf8'):page;
const plain=new WebAssembly.Module(Buffer.from(base.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1],'base64'));
function instance(rows,mod=engine){
    const e=new WebAssembly.Instance(mod,{}).exports;
    e._initialize();e.panel_rows(rows);
    return e;
}
const e=instance(0),ref=instance(1);
const baseline=[instance(0,plain),instance(1,plain)];
const sizes=profiles.flatMap((p,s)=>p.map(([w,h])=>[w,h,+(s===3)]));
sizes.push([128,128,1],[128,358,0],[358,128,0],[167,128,0],[128,167,0],[257,257,1],
    [272,160,0],[220,286,0],[1024,640,0]);
let count=0,frames=0,coasts=0;
for(const [w,h,round] of sizes)for(let theme=0;theme<3;theme++){
    const kind=theme,first=1410,sel=theme===1?6:15;
    const values=[210,211,210,222,225,224,-32768,218,218,230,231,223,231,240,246,237];
    if(kind===0)values[15]=-9999;
    if(kind===2)values[15]=9999;
    const wide=w/h>=1.7,tall=h/w>=1.3;
    const coast=round?[.50,.32]:[.25,.23];
    const meter=wide?[.80,.25]:tall?[.48,.61]:[.30,.73];
    const lamp=wide?[.80,.76]:tall?[.48,.87]:[.70,.73];
    function mount(api){
        const ptr=api.boot(w,h,round);
        assert(ptr);
        api.style(theme,0,0);api.set(1062,60,0,0);
        new Int16Array(api.memory.buffer,api.meter_data(),values.length).set(values);
        assert(api.desk_open(kind,theme,first,5,values.length,sel,theme===1,68,4000,1,theme));
        api.redraw();
        return ()=>Buffer.from(new Uint8Array(api.memory.buffer,ptr,w*h*2));
    }
    let current=mount(e),other=mount(ref);
    function compare(i){
        e.redraw();ref.redraw();
        if(i===1){
            // LVGL's sloped line clipping can depend on strip boundaries.
            // Compare BOTH buffers with their own standalone coast, pixel for
            // pixel, except the handle. Compare the handle between buffers.
            const a=current(),b=other(),hh=Math.min(28,Math.max(8,Math.floor(h/17)));
            const hw=Math.min(140,Math.max(38,Math.floor(Math.min(w,h)/3)));
            const x=Math.floor((w-hw)/2);
            for(const [j,api] of baseline.entries()){
                const ptr=api.boot(w,h,round);
                api.style(theme,0,0);api.set(1062,60,0,0);api.redraw();
                const expected=Buffer.from(new Uint8Array(api.memory.buffer,ptr,w*h*2));
                const actual=j?b:a;
                for(let row=h-hh;row<h;row++){
                    const left=(row*w+x)*2,right=left+hw*2;
                    assert(a.subarray(left,right).equals(b.subarray(left,right)));
                    actual.copy(expected,left,left,right);
                }
                assert(actual.equals(expected),'coast mismatch '+[w,h,round,theme,j]);
                coasts++;
            }
            return;
        }
        frames++;
    }
    function send([x,y],down){e.touch(Math.floor(x*w),Math.floor(y*h),down);e.redraw()}
    function tap(pt){send(pt,1);send(pt,0)}
    const info=i=>e.desk_info(i);
    const home=[.5,.985];
    const check=(i,events)=>{
        assert.equal(info(0),i,'page '+[w,h,round,theme,events]);
        assert.equal(info(7),events);
    };
    compare(0);
    const initial=current();
    assert.equal(info(2),values[sel]);
    assert.equal(info(1),sel);
    assert.equal(info(3),+(theme===1));
    assert(e.get(8)>0&&e.get(8)<=84000);
    const bytes=e.get(9);e.tick(5000);e.redraw();assert.equal(e.get(9),bytes);
    assert(!e.desk_show(-1)&&!e.desk_show(4));
    if(round){tap([0,0]);tap([.97,.97])}
    send(lamp,1);assert(!e.desk_show(1));e.cancel();send(lamp,0);
    send(meter,1);send(lamp,1);send(meter,0);
    check(0,0);
    tap(coast);check(1,1);
    assert(ref.desk_show(1));compare(1);
    send(home,1);e.cancel();send(home,0);check(1,1);
    send(home,1);send([.5,.88],1);send([.5,.70],0);check(0,2);
    assert(initial.equals(current()),'coast return '+[w,h,round,theme]);
    tap(meter);check(2,3);
    assert(ref.desk_show(2));compare(2);
    tap(home);check(0,4);
    tap(lamp);check(3,5);
    assert(ref.desk_show(3));compare(3);
    const wideDial=w>=216&&w/h>=1.3;
    const r=wideDial?Math.min(.41*h,.23*w):tall?Math.min(.41*w,.25*h):Math.min(w,h)*.4;
    const power=[wideDial?.28:.5,(wideDial||round?.5:tall?.31:.46)-.36*r/h];
    tap(power);assert.equal(info(6),0,'power tap '+[w,h,round]);
    tap(home);check(0,6);assert(!current().equals(initial));
    tap(lamp);check(3,7);assert.equal(info(6),0);
    tap(power);assert.equal(info(6),1);
    tap(home);check(0,8);assert(initial.equals(current()));
    e.set(1439,60,0,1);e.tick(1100);e.redraw();assert.equal(e.get(0),0);
    assert(e.desk_show(2));e.redraw();
    const stopped=e.get(9);
    e.tick(4000);e.redraw();assert.equal(e.get(0),0);assert.equal(e.get(9),stopped);
    assert(e.desk_show(0));check(0,8);
    e.tick(1100);e.redraw();assert.equal(e.get(0),1);
    count++;
}
assert(e.boot(480,320,0));e.set(550,1,2,0);
const valid=[0,0,300,5,3,1,0,68,4000,1,0];
for(const [i,bad] of [[0,3],[1,-1],[2,1440],[3,0],[4,97],[5,3],[6,2],[7,0],[8,2701],[9,2],[10,3]]){
    const v=[...valid];v[i]=bad;
    assert(!e.desk_open(...v));
    assert.equal(e.desk_info(0),-1);
    assert.equal(e.get(0),550);
}
assert(e.desk_open(...valid));
assert(!e.desk_open(...valid));
assert(!e.cal_begin());
assert(!e.meter_open(0,0,0,5,3));
assert(!e.light_set(80,5000,1,0));
assert(e.boot(240,240,1)&&e.desk_info(0)===-1);
assert(e.light_set(80,5000,1,0));
console.log(count+' desktops, '+frames+' matching RGB565 frames across buffer sizes, '+coasts+' coast comparisons at equal strip sizes. Touch, cancellation, page events, clock, data, power and teardown passed.');
