// SPDX-License-Identifier: MIT
// Exercise the real LVGL input pipeline, including invalidation and draw-buffer splits.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'../sim/ShoreUI.html'),'utf8');
const mod=new WebAssembly.Module(Buffer.from(html.match(/atob\('([\w+/=]+)'\)/)[1],'base64'));
const sizes=JSON.parse(html.match(/const profiles=(.*);/)[1])
    .flatMap((list,s)=>list.map(([w,h])=>[w,h,+(s===3)]));
sizes.push([128,128,1],[128,358,0],[358,128,0],[129,129,0],[223,223,1],[1024,640,0]);
function start(rows){
    const api=new WebAssembly.Instance(mod,{}).exports;
    api._initialize();api.panel_rows(rows);return api;
}
const e=start(0),ref=start(1);
const code=k=>typeof k==='number'?k:k.charCodeAt(0);
const status=()=>e.keypad_info(0),value=()=>e.ruler_info(0),events=()=>e.ruler_info(1);
const draft=()=>String.fromCharCode(...Array.from({length:10},(_,i)=>e.keypad_info(i+10))).split('\0')[0];
const press=k=>e.keypad_press(code(k));
const type=s=>{for(const k of s)assert(press(k),s)};
const area=k=>Array.from({length:4},(_,i)=>e.keypad_area(code(k),i));
const mid=k=>{const [a,b,c,d]=area(k);assert(a>=0);return [(a+c)>>1,(b+d)>>1]};
const flush=a=>{a.redraw();a.take_regions()};
const touch=(xy,down)=>{e.touch(...xy,down);flush(e)};
const tap=xy=>{touch(xy,1);touch(xy,0)};
const keys=[...'123',8,...'456',127,...'789',27,...'-0.',10];
let layouts=0,frames=0,rects=0,parsed=0;
for(const [w,h,r] of sizes){
    const a=e.boot(w,h,r),b=ref.boot(w,h,r);
    assert(a&&b);
    const readout=[w>>1,Math.floor(h*.32)];
    const same=tag=>{
        flush(e);flush(ref);
        assert(Buffer.from(e.memory.buffer,a,w*h*2).equals(Buffer.from(ref.memory.buffer,b,w*h*2)),
            [tag,w,h,r,draft()].join('/'));frames++;
    };
    for(let theme=0;theme<3;theme++){
        const args=[theme,2,-4800,600,5,-1230,2];
        assert(e.ruler_mount(...args)&&ref.ruler_mount(...args));
        const old=events();
        same('initial');
        tap(readout);assert(ref.keypad_open());same('open');
        assert.equal(status(),0);assert.equal(draft(),'-12.30');
        const boxes=[];
        for(const key of keys){
            const [l,t,x,y]=area(key);
            assert(l>=0&&t>=0&&x<w&&y<h&&x>l&&y>t);
            if(r)for(const i of [l,x])for(const j of [t,y])
                assert((i-w/2)**2+(j-h/2)**2<=w*w/4,'corner '+[w,h,key,i,j]);
            for(const [a,b,c,d] of boxes)assert(a>x||b>y||c<l||d<t);
            boxes.push([l,t,x,y]);rects++;
        }
        const one=mid('1'),two=mid('2');
        touch(one,1);touch(two,1);touch(one,0);
        touch(one,1);e.cancel();touch(one,0);
        assert.equal(draft(),'-12.30');same('cancel touch');
        for(const k of ['-','4','.', '2','3',8,'5']){
            tap(mid(k));assert(ref.keypad_press(code(k)));same('draft '+k);
            assert.equal(value(),-1230);assert.equal(events(),old);
            if(k==='3'){assert.equal(status(),3);assert.equal(area(10)[0],-1);assert(!press(10))}
        }
        assert.equal(draft(),'-4.25');assert.equal(e.keypad_info(1),-425);
        tap(mid(10));assert(ref.keypad_press(10));same('confirmed');
        assert.equal(status(),-1);assert.equal(value(),-425);assert.equal(events(),old+1);
        tap(readout);tap(mid(10));assert.equal(events(),old+1);
        tap(readout);tap(mid(127));tap(mid('7'));assert.equal(status(),2);
        tap(mid(27));same('cancelled');
        assert.equal(value(),-425);assert.equal(events(),old+1);
        tap(readout);e.tick(1200);e.redraw();assert.equal(e.take_regions(),0);
        assert(press(27));layouts++;
    }
}
const open=(...cfg)=>{assert(e.ruler_mount(...cfg));assert(e.keypad_open());flush(e)};
open(0,1,0,6000,100,2400,0);
assert.equal(area('.')[0],-1);assert.equal(area('-')[0],-1);
type('2.5');assert.equal(status(),4);assert(!press(10));assert.equal(value(),2400);
assert(press(127));type('-200');assert.equal(status(),4);assert(!press(10));
assert(press(127));type('00400');assert.equal(draft(),'400');assert(press(10));assert.equal(value(),400);
open(0,4,-99999,99999,1,-99999,2);
type('-');assert.equal(status(),1);type('.');assert.equal(draft(),'-0.');assert(!press(10));
type('50');assert.equal(e.keypad_info(1),-50);type('-');assert.equal(e.keypad_info(1),50);
type('3');assert.equal(status(),4);assert(!press(10));assert(press(8));assert.equal(status(),0);
type('.');assert.equal(status(),4);assert(press(127));type('1000');assert.equal(status(),4);
assert(!press(10));assert(!press(42000));assert.equal(value(),-99999);
assert(!e.ruler_set(100000));assert.equal(status(),4);
assert(e.ruler_set(0));assert.equal(status(),-1);
open(0,4,-99999,99999,199998,99999,2);
type('-999.99');assert(press(10));assert.equal(value(),-99999);
open(2,4,-17,19,3,-2,1);
type('0');assert.equal(status(),3);type('.1');assert.equal(status(),0);
assert(e.ruler_nudge(1));assert.equal(status(),-1);
for(let d=0;d<=2;d++){
    open(1,4,-99999,99999,1,0,d);
    const step=d===2?1:97;
    for(let v=-99999;v<=99999;v+=step){
        assert(press(127));
        const str=(v/(10**d)).toFixed(d);
        type(str);
        assert.equal(status(),0,str);assert.equal(e.keypad_info(1),v,str);parsed++;
    }
    assert(press(27));assert.equal(value(),0);
}
console.log(layouts+' keypad layouts, '+rects+' key rectangles, '+frames+' matching RGB565 frames, '+parsed+
    ' exact entries, step origins, blocked inputs, cancel and single commit passed.');
