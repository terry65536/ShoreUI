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
const e=instance(),ref=instance(),info=i=>e.light_info(i);
const state=()=>[0,1,2,3,4,5,6].map(info);
const press=([x,y],down)=>e.touch(Math.round(x),Math.round(y),down);
function tap(pt){press(pt,1);press(pt,0)}
function expected(level,k,on){
    const total=on?Math.round(1023*level/100):0;
    const cool=Math.round(total*(k-2700)/3800);
    return [level,k,on,total-cool,cool];
}
function check(...v){assert.deepEqual(state().slice(0,5),expected(...v))}
const sizes=profiles.flatMap((p,s)=>p.map(([w,h])=>[w,h,+(s===3)]));
sizes.push([128,128,1],[128,358,0],[358,128,0],[167,128,0],[128,167,0],[257,257,1]);
let count=0;
// Test declared positions as fractions of the visible screen, not by
// querying the C widget's own hit-test routine.
for(const large of [0,1])for(const [w,h,round] of sizes)for(let theme=0;theme<3;theme++){
    const wide=w>=216&&w/h>=1.3,tall=h/w>=1.3,compact=!wide&&!tall;
    const x=Math.floor(w*(wide?.28:.5)),y=Math.floor(h*(wide||round?.5:tall?.31:.46));
    const r=Math.floor(wide?Math.min(.41*h,.23*w):tall?Math.min(.41*w,.25*h):Math.min(w,h)*.4);
    const start=compact?154:136;
    const point=t=>{
        const a=(start+(540-2*start)*t)*Math.PI/180;
        return [x+r*Math.cos(a),y+r*Math.sin(a)];
    };
    const power=[x,y-.36*r];
    const a=wide?Math.floor(.60*w):tall?Math.floor(.14*w):Math.floor(w/2)-Math.floor(Math.min(w,h)*(round?.26:.32));
    const b=wide?Math.floor(.92*w):tall?Math.floor(.86*w):w-a;
    const bar=t=>[a+t*(b-a),h*(wide?.57:tall?.73:.81)];
    const ptr=e.boot(w,h,round);
    assert(ptr&&e.light_set(68,4000,1,theme));
    assert.equal(e.light_large_touch(-1),0);
    assert(e.light_large_touch(large));
    check(68,4000,1);
    assert.equal(info(6),theme);
    e.redraw();
    const pixels=()=>Buffer.from(new Uint8Array(e.memory.buffer,ptr,w*h*2));
    const initial=pixels();
    assert(new Set(new Uint16Array(e.memory.buffer,ptr,w*h)).size>32);
    const before=e.get(9);e.tick(500);e.redraw();
    assert.equal(e.get(9),before,'idle redraw');
    assert.equal(info(5),0);
    assert.equal(e.meter_open(0,0,0,5,1),0);
    if(round){
        tap([1,1]);tap([w-2,h-1]);tap([w-2,2]);tap([1,h-2]);
        assert.equal(info(5),0);
    }
    tap(power);check(68,4000,0);
    assert.equal(info(5),1);
    press(power,1);e.cancel();press(power,0);
    press(power,1);press([0,0],1);press(power,0);
    check(68,4000,0);
    assert.equal(info(5),1,'cancelled tap emitted an event');
    tap(power);check(68,4000,1);
    press(point(0),1);
    assert.equal(info(0),1,'left endpoint '+[w,h]);
    assert.equal(e.light_set(80,5000,1,0),0);
    for(let i=0;i<=20;i++){
        press(point(i/20),1);
        assert(Math.abs(info(0)-(1+99*i/20))<=2,'angle '+[w,h,round,i,info(0)]);
    }
    assert.equal(info(0),100);
    press([x,y+r],1);press(point(0),1);press(point(0),0);
    assert.equal(info(0),100,'upper end wrapped');
    press(point(0),1);press(point(1),1);press(point(1),0);
    assert.equal(info(0),1,'lower end wrapped');
    press(bar(0),1);
    for(let i=0;i<=38;i++){
        press(bar(i/38),1);
        assert.equal(info(1),2700+i*100,'white point '+[w,h,i]);
    }
    press(bar(1),0);check(1,6500,1);
    if(!compact){
        const scene=i=>[(a+b)/2+(i-1)*(b-a)*.44,h*(wide?.79:.87)];
        tap(scene(0));check(18,2700,1);
        const n=info(5);
        tap(scene(0));assert.equal(info(5),n,'duplicate event');
        tap(scene(2));check(96,6000,1);
        tap(scene(1));check(68,4000,1);
    }
    const n=info(5);
    assert(e.light_set(68,4000,1,theme));e.redraw();
    assert.equal(info(5),n);
    assert(initial.equals(pixels()),'restored pixels');
    // Compare a differently sized draw buffer, including arc boundaries.
    ref.panel_rows(1);
    const p=ref.boot(w,h,round);
    assert(ref.light_set(68,4000,1,theme));
    assert(ref.light_large_touch(large));ref.redraw();
    assert(initial.equals(Buffer.from(ref.memory.buffer,p,w*h*2)),'DMA rows '+[w,h,theme]);
    e.light_close();assert.equal(info(0),-1);
    count++;
}
console.log(count,'light views across both layouts passed angle sweeps, hard stops, 39 white points, cancel, idle and strip rendering.');
assert(e.boot(240,240,1));
for(const on of [0,1])for(let n=1;n<=100;n++)for(let k=2700;k<=6500;k+=100){
    assert(e.light_set(n,k,on,0));check(n,k,on);
}
const last=state();
for(const v of [[0,2700,1,1],[101,2700,1,1],[1,2701,0,0],[1,2600,0,1],[1,6600,1,0],
                [1,2700,2,0],[1,2700,1,-1],[257,2700,1,0],[68,69536,1,0],[1,2700,1,3]]){
    assert.equal(e.light_set(...v),0);assert.deepEqual(state(),last);
}
assert.equal(info(5),0);
console.log('7,800 brightness / white point / power states and invalid inputs passed.');
