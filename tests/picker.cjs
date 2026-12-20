// SPDX-License-Identifier: MIT
// Drive LVGL's real input device and compare incremental updates to full redraws.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'../sim/ShoreUI.html'),'utf8');
const wasm=new WebAssembly.Module(Buffer.from(html.match(/atob\('([\w+/=]+)'\)/)[1],'base64'));
const sizes=JSON.parse(html.match(/const profiles=(.*);/)[1])
    .flatMap((list,s)=>list.map(([w,h])=>[w,h,+(s===3)]));
sizes.push([128,128,1],[128,358,0],[358,128,0],[129,129,0],[223,223,1],[1024,640,0]);
function start(rows){
    const e=new WebAssembly.Instance(wasm,{}).exports;
    e._initialize();e.panel_rows(rows);return e;
}
const e=start(0),ref=start(1),info=i=>e.picker_info(i);
const channels=()=>[info(0),info(1),info(2)],slots=()=>[10,11,12,13].map(info);
const initial=[1720,704,918,0xff886b,0xffd07e,0x50e5cf,0xb19dff];
let count=0,frames=0,partials=0,largest=0;
const flush=m=>{m.redraw();return m.take_regions()};
const touch=(x,y,d)=>{e.touch(x,y,d);flush(e)};
const tap=(x,y)=>{touch(x,y,1);touch(x,y,0)};
for(const [w,h,r] of sizes){
    const a=e.boot(w,h,r),b=ref.boot(w,h,r);
    assert(a&&b);
    for(let theme=0;theme<3;theme++){
        const tag=[w,h,r,theme].join('/');
        assert(e.picker_mount(theme,...initial));flush(e);
        const [x,y,radius,left,right,base,rs]=[20,21,22,23,24,25,26].map(info);
        const compare=stage=>{
            assert(ref.picker_mount(theme,...channels(),...slots()));
            flush(ref);flush(e);
            const live=Buffer.from(e.memory.buffer,a,w*h*2),full=Buffer.from(ref.memory.buffer,b,w*h*2);
            if(!live.equals(full)){
                let i=0;while(live[i]===full[i])i++;
                const px=Math.floor(i/2);
                assert.fail([tag,stage,px%w,Math.floor(px/w),live[i],full[i]].join(' '));
            }
            frames++;
        };
        const old=info(5),saved=info(6);
        compare('initial');
        const inside=(x,y,d=0)=>r?Math.hypot(x-w/2,y-h/2)+d<=w/2:
            x>=d&&x<w-d&&y>=d&&y<h-d;
        assert(inside(x,y,radius)&&inside(left,base)&&inside(right,base),tag);
        for(let i=0;i<4;i++){
            const cx=info(30+2*i),cy=info(31+2*i);
            assert(inside(cx,cy,rs),tag);
            if(i)assert(cx-info(28+2*i)>2*rs);
            assert(cy-base>rs,tag);
        }
        tap(x,y);assert.deepEqual(channels(),[1720,0,918]);compare('gray');
        assert.equal(info(5),old+1);
        tap(right,base);assert.equal(info(3),0xffffff);compare('white');
        touch(x+radius,y,1);
        assert.deepEqual(channels(),[0,1000,1000]);assert.equal(info(4),0xf800);compare('red');
        e.touch(x,y+radius,1);
        const regions=flush(e);
        assert(regions>0);
        const areas=new Uint16Array(e.memory.buffer,e.regions(),regions*4);
        let area=0;
        for(let j=0;j<areas.length;j+=4)area+=(areas[j+2]-areas[j]+1)*(areas[j+3]-areas[j+1]+1);
        assert(area<w*h,'full flush '+tag);partials++;largest=Math.max(largest,area/(w*h));
        assert.equal(info(0),900);compare('quarter');
        touch(x-radius,y,1);assert.equal(info(3),0x00ffff);compare('cyan');
        touch(x,y-radius,0);assert.equal(info(0),2700);compare('purple');
        tap(left,base);assert.equal(info(3),0);compare('black');
        const u=info(30),v=info(31),n=info(5);
        touch(u,v,1);e.tick(900);touch(info(32),v,1);touch(u,v,0);
        assert.equal(info(6),saved);assert.equal(info(5),n);
        touch(u,v,1);e.tick(720);e.cancel();touch(u,v,0);
        assert.equal(info(6),saved);assert.equal(info(5),n);compare('cancel');
        touch(u,v,1);e.tick(650);touch(u,v,0);
        assert.equal(info(6),saved+1);assert.equal(info(5),n);assert.equal(info(10),0);compare('saved');
        touch(info(32),v,1);e.tick(649);touch(info(32),v,0);
        assert.equal(info(3),initial[4]);assert.equal(info(6),saved+1);compare('recall');
        for(let i=0;i<4;i++){
            tap(info(30+2*i),info(31+2*i));assert.equal(info(3),info(i+10));
        }
        assert(e.picker_set(3590,990,1000));flush(e);
        e.picker_key(1);assert.equal(info(0),0);e.picker_key(0);assert.equal(info(0),3590);
        e.picker_key(4);assert.equal(info(1),1000);e.picker_key(3);assert.equal(info(2),990);
        compare('key');
        const changed=info(5);
        assert(e.picker_rgb(0x123456));assert(e.picker_slot(2,1));
        assert(e.picker_rgb(0x777777));assert(e.picker_slot(2,0));assert.equal(info(3),0x123456);
        assert.equal(info(5),changed);assert.equal(info(6),saved+1);compare('programmatic');
        e.tick(1200);assert.equal(flush(e),0);
        count++;
    }
}
const state=()=>[...channels(),...slots(),info(5),info(6),info(7)];
const before=state();
for(const [i,v] of [[0,-1],[0,3],[1,-1],[1,3600],[2,1001],[3,65536],[4,0x1000000],[7,-1]]){
    const c=[0,...initial];c[i]=v;
    assert(!e.picker_mount(...c));assert.deepEqual(before,state());
}
assert(!e.picker_set(65536,10,1000));assert(!e.picker_rgb(-1));assert(!e.picker_slot(4,1));
assert(!e.ruler_mount(0,0,0,10,1,5,0));assert(!e.light_set(50,3000,1,0));assert(!e.cal_begin());
assert.deepEqual(before,state());
console.log(count+' picker layouts, '+frames+' matching partial vs full frames, '+partials+
    ' drags (max '+(largest*100).toFixed(2)+'% area), keys, slots, cancel, invalid inputs and idle passed.');
