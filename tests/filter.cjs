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
const e=instance(),b=instance();
const push=(x,y)=>[e.filter_push(x,y),e.filter_value(0),e.filter_value(1),e.filter_value(2)];
const step=(x,y,...expected)=>assert.deepEqual(push(x,y),expected);
assert(e.filter_init(2,24));
step(100,100,0,100,100,0);
step(102,98,2,100,100,0);
step(103,98,1,103,98,0);
step(127,74,1,127,74,0);
step(152,74,3,127,74,1);
for(const [d,j] of [[-1,20],[13,15],[3,3],[4,2],[0,-1],[0,4096],[65536,0]]){
    assert.equal(e.filter_init(d,j),0);
    assert.equal(e.filter_value(2),1);
}
step(-1,4,-1,127,74,1);
step(1,65536,-1,127,74,1);
step(129,73,5,127,74,0);
step(177,74,3,127,74,1);
step(207,154,4,207,154,0); // exactly 45 degrees
step(207,60,3,207,154,1);
step(207,254,3,207,154,1); // reversed direction
assert.equal(e.filter_end(),0);
assert.equal(e.filter_value(0),-1);
assert.equal(e.filter_end(),1);
step(65535,65535,0,65535,65535,0);
step(0,0,3,65535,65535,1);
step(0,1,4,0,1,0); // dot product beyond 32 bits
assert(e.filter_end());
let exact=0;
for(let d=0;d<=12;d++)for(const j of [0,d+1,24,4095]){
    assert(e.filter_init(d,j));
    for(let x=-14;x<=14;x++)for(let y=-14;y<=14;y++){
        assert.equal(e.filter_push(70,80),0);
        const n=Math.max(Math.abs(x),Math.abs(y));
        const wait=j!==0&&n>j,move=n>d&&!wait;
        step(70+x,80+y,wait?3:move?1:2,move?70+x:70,move?80+y:80,+wait);
        assert.equal(e.filter_end(),+!wait);exact++;
    }
}
assert(e.filter_init(2,24));assert(b.filter_init(0,0));
step(1,0,0,1,0,0);
for(let i=0;i<65536;i++){
    assert(b.filter_push(i,65535-i)>=0);
    assert.equal(b.filter_value(0),i);assert.equal(b.filter_value(1),65535-i);
}
step(3,1,2,1,0,0);
function filtered(point){
    assert(e.filter_push(...point)>=0);
    const pt=[e.filter_value(0),e.filter_value(1)];
    e.touch(...pt,1);return pt;
}
function finish(){
    const pt=[e.filter_value(0),e.filter_value(1)];
    if(e.filter_end())e.touch(...pt,0);else e.cancel();
}
const sizes=profiles.flatMap((p,s)=>p.map(([w,h])=>[w,h,+(s===3)]));
sizes.push([128,128,1],[128,358,0],[358,128,0],[257,257,1]);
let cases=0;
for(const [w,h,round] of sizes)for(let theme=0;theme<3;theme++){
    assert(e.boot(w,h,round)&&e.light_set(50,4000,1,theme));e.redraw();
    const [x,y,r,start,span,py,left,right,bar]=Array.from({length:9},(_,i)=>e.filter_dial(i));
    const power=[x,py],far=[x,y+r/2|0];
    assert(e.filter_init(2,24));
    // Cancel the logical gesture before release if the last point is unresolved.
    filtered(power);filtered(far);finish();assert.equal(e.light_info(2),1);
    filtered(power);filtered([x+1,py-2]);filtered(far);filtered(power);finish();
    assert.equal(e.light_info(2),0);
    filtered(power);filtered(far);filtered(far);finish();assert.equal(e.light_info(2),0);
    filtered(power);finish();assert.equal(e.light_info(2),1);
    const events=e.light_info(5);
    filtered([left,bar]);filtered([right,bar]);filtered([right,bar]);finish();
    assert.equal(e.light_info(1),6500);assert(e.light_info(5)>events);
    const a=(start+span*.6)*Math.PI/180;
    const origin=[x+Math.round(r*Math.cos(a)),y+Math.round(r*Math.sin(a))];
    filtered(origin);
    const level=e.light_info(0),before=e.light_info(5);
    for(let i=0;i<24;i++)filtered([origin[0]+i%5-2,origin[1]+(i*3)%5-2]);
    finish();assert.equal(e.light_info(0),level);assert.equal(e.light_info(5),before);
    cases++;
}
console.log('Touch filter:',exact,'threshold cases, 65536 pass-through pairs,',cases,'LVGL layouts, final spike, real fast drag, instance isolation and release passed.');
