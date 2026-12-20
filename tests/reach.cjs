// SPDX-License-Identifier: MIT
// Compare both real LVGL layouts and drive the same input path as the simulator.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const page=fs.readFileSync(process.argv[2]||path.join(root,'sim/ShoreUI.html'),'utf8');
const engine=new WebAssembly.Module(Buffer.from(page.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1],'base64'));
const e=new WebAssembly.Instance(engine,{}).exports;
e._initialize();
const {readTargets,zoneKinds}=vm.runInNewContext(fs.readFileSync(path.join(root,'sim/targets.js'),'utf8')+
    '\n;({readTargets,zoneKinds})');
const profiles=JSON.parse(page.match(/const profiles=(.*);/)[1]);
const tags=['wide','tall','square','round'];
const sizes=profiles.flatMap((l,i)=>l.map(([w,h])=>({w,h,round:i===3,tag:tags[i]})));
const extra=[[128,128,1],[135,135,1],[150,150,1],[159,159,1],[161,161,1],[229,229,1],
    [230,230,1],[365,365,1],[128,358,0],[358,128,0],[256,134,0],[257,135,0],[301,158,0],[1024,640,0]];
for(const [w,h,r] of extra)sizes.push({w,h,round:!!r});
let oldSmall=0,newSmall=0,total=0,changed=0,smaller=0,taps=0,restored=0;
const csv=[];
const snapshot=()=>[0,1,2,3,5,6,7,10].map(e.get).concat([0,1,2].map(e.scene_clock));
const tap=(x,y,hold=false)=>{
    e.touch(x,y,1);
    if(hold){e.tick(640);e.touch(x,y,1)}
    e.touch(x,y,0);taps++;
};
for(const d of sizes){
    const {w,h,round,tag}=d;
    const addr=e.boot(w,h,+round);
    assert(addr);assert.equal(e.large_touch(-1),0);
    const shot=()=>{e.redraw();return Buffer.from(new Uint8Array(e.memory.buffer,addr,2*w*h))};
    const reset=()=>{e.style(0,0,0);e.set(237,1,0,0);assert(e.scene_restore(42,0,0,0));e.redraw()};
    reset();
    const saved=shot(),state=snapshot(),standard=readTargets(e,d);
    assert(!e.large_touch(2));
    assert(e.large_touch(1));assert.equal(e.large_touch(-1),1);
    e.redraw();assert.deepEqual(snapshot(),state);
    const large=readTargets(e,d);
    assert.equal(large.zones.length,6);
    for(const z of large.zones){
        const {id,x,y,size}=z;
        const was=standard.zones.find(k=>k.id===id);
        if(tag){
            oldSmall+=+(was.size<32);newSmall+=+(size<32);total++;
            changed+=+(size>was.size);smaller+=+(size<was.size);
            assert(size>=32,[tag,w,h,id,size]);
            csv.push([tag,w,h,id,zoneKinds[id][0],was.size,size,size-was.size,was.x,was.y,x,y].join(','));
        }
        // The middle plus every corner, even where the chart child competes
        // with the parent or a round aperture clips the bounding rectangle.
        const m=(size-1)>>1;
        for(const [u,v] of [[m,m],[0,0],[0,size-1],[size-1,0],[size-1,size-1]]){
            const xx=x+u,yy=y+v;
            assert.equal(large.map[yy*w+xx],id);
            reset();
            if(id===7)e.set(237,1,0,1);
            tap(xx,yy);
            const actual=[null,e.get(2),e.get(3),e.get(1),e.get(3),+(e.get(0)!==237),0,1-e.get(3)];
            assert.equal(actual[id],id===3?60:1,'pointer '+[w,h,round,id,xx,yy]);
        }
    }
    reset();
    const sx=e.wheel_info(12),sy=e.wheel_info(13);
    e.touch(sx,sy,1);
    assert(!e.large_touch(0));e.cancel();e.touch(sx,sy,0);
    assert.equal(e.get(1),1);
    tap(sx,sy,true);
    assert.equal(e.wheel_info(0),237);assert(!e.large_touch(0));
    assert(e.wheel_key(5));assert.equal(e.wheel_info(0),-1);
    for(const theme of [0,1,2]){
        e.style(theme,1,0);e.redraw();
        assert.equal(e.large_touch(-1),1);assert.equal(readTargets(e,d).zones.length,4);
        e.style(theme,0,0);e.redraw();
        assert.equal(e.large_touch(-1),1);
        assert.deepEqual(readTargets(e,d).map,large.map);
    }
    reset();
    assert(e.large_touch(0));assert.deepEqual(shot(),saved);restored++;
    assert.deepEqual(readTargets(e,d).map,standard.map);
}
assert.equal(total,198);assert.equal(oldSmall,60);assert.equal(newSmall,0);
if(process.argv[3]){
    const rows=fs.readFileSync(process.argv[3],'utf8').trim().split(/\r?\n/).slice(1);
    assert.deepEqual(csv.sort(),rows.sort());
}
assert(e.boot(160,160,1));
new Int16Array(e.memory.buffer,e.meter_data(),8).fill(210);
assert(e.desk_open(0,0,0,5,8,2,0,68,4000,1,0));
assert(e.large_touch(1));
assert(e.desk_show(1));e.redraw();
assert.equal(e.large_touch(-1),1);
assert(e.desk_show(2));assert(e.desk_show(1));e.redraw();
assert.equal(e.large_touch(-1),1);
console.log({total,oldSmall,newSmall,changed,smaller,taps,restored});
console.log('All five points, keyboard cancellation, theme, panorama, exact restore and desk navigation passed.');
