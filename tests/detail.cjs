// SPDX-License-Identifier: MIT
// Run with Node. No compositor, DOM, npm dependencies or physical input.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'../sim/ShoreUI.html'),'utf8');
const js=html.split('<script>')[1].split('</script>')[0];
const profiles=JSON.parse(js.match(/const profiles=(.*);/)[1]);
const moduleFrom=page=>{
    const binary=Buffer.from(page.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1],'base64');
    const e=new WebAssembly.Instance(new WebAssembly.Module(binary),{}).exports;
    e._initialize();return e;
};
const e=moduleFrom(js);
const prev=process.argv[3]&&moduleFrom(fs.readFileSync(process.argv[3],'utf8'));
const gap=-32768,info=n=>e.meter_info(n),index=()=>info(1),detail=()=>info(9);
const window=()=>[info(10),info(11)];
const stats=()=>[info(0),info(4),info(5),info(6),info(8)];
function open(a,kind=0,theme=0,target=e){
    new Int16Array(target.memory.buffer,target.meter_data(),96).set(a);
    assert(target.meter_slots(kind,theme,1430,5,a.length));target.redraw();
}
function touch(x,y,down,ms=24){
    e.touch(Math.round(x),Math.round(y),down);e.tick(ms);e.redraw();
}
function tap(x,y){touch(x,y,1);touch(x,y,0)}
function hold(x,y){
    touch(x,y,1,650);
    const picked=index(),mode=detail();
    e.tick(950);e.redraw();touch(x,y,0);
    assert.equal(index(),picked,'hold release remapped the finger');
    assert.equal(detail(),mode,'repeat toggled twice');
}
function pixels(ptr,w,h,target=e){return Buffer.from(target.memory.buffer,ptr,w*h*2)}
const records=Array.from({length:96},(_,i)=>[5,47,48,49,86].includes(i)?gap:100+i);
let total=0;
if(!profiles[3].some(([w])=>w===128))profiles[3].push([128,128]);
for(const [shape,group] of profiles.entries())for(const [w,h] of group){
    const round=shape===3,split=!round&&w>=256&&w*10>=h*19;
    const ptr=e.boot(w,h,round),old=prev&&prev.boot(w,h,round);
    assert(ptr);
    const edge=round?Math.min(Math.floor(w*.14),Math.floor((w-96)/2)):Math.max(9,w>>4);
    const left=edge+(split?Math.floor(w*.39):0),right=w-1-edge;
    const cx=(left+right)/2,cy=h*(split?.4:.54);
    const navY=h*(round?.79:.85),distance=round?w*.23:(right-left)/3;
    const step=d=>tap(cx+d*distance,navY);
    for(let kind=0;kind<3;kind++)for(let theme=0;theme<3;theme++){
        const label=[w,h,round,kind,theme].join('/');
        open(records,kind,theme);
        const saved=stats();
        assert.deepEqual(window(),[0,96]);assert.equal(detail(),0);
        hold(cx,cy);
        assert.equal(detail(),1,label);
        const pos=index(),span=window();
        assert(pos===47||pos===48,label);
        assert.equal(info(3),gap);
        assert(span[1]>=3&&span[1]<=13&&span[1]%2===1);
        assert.equal(span[0]+(span[1]>>1),pos);
        assert.deepEqual(stats(),saved,'local scale affected statistics');
        const before=Buffer.from(pixels(ptr,w,h));
        step(-1);assert.equal(index(),pos-1,label);
        step(1);assert.equal(index(),pos,label);
        assert(before.equals(pixels(ptr,w,h)),label+' step did not reverse cleanly');
        touch(left,cy,1);assert.equal(index(),span[0]);assert.deepEqual(window(),span);
        touch(right,cy,1,730);assert.equal(index(),span[0]+span[1]-1);
        assert.equal(detail(),1,'drag became hold');assert.deepEqual(window(),span);
        touch(right,cy,0);assert.notDeepEqual(window(),span);
        assert(e.meter_pick(pos));e.redraw();step(0);
        assert.equal(detail(),0);assert.equal(index(),pos);
        assert(!before.equals(pixels(ptr,w,h)));
        if(prev){
            open(records,kind,theme,prev);assert(prev.meter_pick(pos));prev.redraw();
            assert(pixels(ptr,w,h).equals(pixels(old,w,h,prev)),'overview changed '+label);
        }
        assert(e.meter_detail(1));assert(e.meter_pick(0));e.redraw();
        step(-1);assert.equal(index(),0);
        assert(e.meter_pick(95));e.redraw();step(1);assert.equal(index(),95);
        step(-1);assert.equal(index(),94);assert(e.meter_push(240));
        assert.equal(index(),93);assert.equal(info(3),194);
        tap(w*(split?.2:.5),h*(split?.5:.28));assert.equal(index(),95);
        assert.equal(info(3),240);
        hold(cx,cy);assert.equal(detail(),0);
        total++;
    }
}
assert.equal(total,306);
console.log(total+' detail tests passed across 33 presets plus a 128 px circle, 3 sensors and 3 themes.');
if(prev)console.log('All restored overview frames match the supplied previous version.');
e.boot(128,128,1);
open(records);e.meter_detail(1);e.meter_pick(48);e.redraw();
assert.deepEqual(window(),[47,3]);
for(let i=0;i<96;i++){
    tap(34,101);
    assert.equal(index(),Math.max(0,47-i));
}
for(let i=0;i<96;i++){
    assert.equal(index(),i);assert.equal(info(3),records[i]);
    assert.equal(info(2),(1430+i*5)%1440);
    tap(94,101);
}
tap(0,0);assert.equal(index(),95,'outside circle');
touch(34,101,1);e.cancel();e.redraw();touch(34,101,0);assert.equal(index(),95);
touch(34,101,1);touch(80,101,1);touch(34,101,0);assert.equal(index(),95);
touch(64,68,1);e.cancel();e.tick(750);e.redraw();assert.equal(detail(),1);
e.meter_pick(48);e.redraw();
assert(e.meter_fill(info(2),0));e.redraw();
assert.equal(info(3),0);assert.equal(info(8),92);assert.equal(info(4),0);
touch(64,68,1);
assert(e.meter_at((1430+98*5)%1440,198));e.redraw();
assert.equal(info(3),0);assert.deepEqual(window(),[44,3]);
touch(64,68,0);assert.equal(index(),45);
e.meter_pick(8);e.redraw();touch(64,68,1);
assert(e.meter_pick(95));e.redraw();touch(64,68,0);
assert.equal(index(),95,'stale touch undid external selection');
assert(e.cal_begin());assert(!e.meter_detail(0));e.cal_clear();assert.equal(detail(),1);
for(const a of [[gap],[gap,gap],[0],[-9999,9999],[gap,0,gap],[1,1,1,1]]){
    open(a);assert(e.meter_detail(1));e.redraw();
    assert.deepEqual(window(),[Math.max(0,a.length-3),Math.min(3,a.length)]);
    tap(34,101);tap(94,101);assert.equal(index(),a.length-1);
    const idle=e.get(9);e.tick(5000);e.redraw();assert.equal(e.get(9),idle);
}
e.meter_close();assert(!e.meter_detail(1));
console.log('96 accessible positions, midnight, cancellation, replacement, pinned drag, gap repair, short histories and idle passed.');
