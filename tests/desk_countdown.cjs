// SPDX-License-Identifier: MIT
// Test the shipped LVGL objects including hit targets, lifetime and strip rendering.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const page=fs.readFileSync(process.argv[2]||path.join(__dirname,'../sim/ShoreUI.html'),'utf8');
const profiles=JSON.parse(page.match(/const profiles=(.*);/)[1]);
const moduleBytes=Buffer.from(page.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1],'base64');
const engine=new WebAssembly.Module(moduleBytes);
function make(panel){
    const api=new WebAssembly.Instance(engine,{}).exports;
    api._initialize();api.panel_rows(panel);return api;
}
const e=make(0),ref=make(1);
const display=()=>e.desk_info(0),events=()=>e.desk_info(7),cd=i=>e.countdown_info(i);
const sizes=profiles.flatMap((p,s)=>p.map(([w,h])=>[w,h,+(s===3)]));
sizes.push([128,128,1],[128,358,0],[358,128,0],[167,128,0],[128,167,0],
           [257,257,1],[272,160,0],[220,286,0],[1024,640,0]);
function regions(api){
    api.redraw();
    const n=api.take_regions();assert(n>=0);
    return Array.from({length:n},(_,i)=>Array.from(new Uint16Array(api.memory.buffer,api.regions()+i*8,4)));
}
function press(pt,down){e.touch(...pt,down)}
function tap(pt){press(pt,1);press(pt,0)}
let runs=0,frames=0,largest=0,partial=0;
for(const [w,h,r] of sizes)for(let t=0;t<3;t++){
    const id=[w,h,r,t].join('/');
    const palette=[0x211536,0xfff3e9,0xffa187,0x7eebd9];
    function mount(api){
        const ptr=api.boot(w,h,r);assert(ptr);
        api.style(t,0,0);api.set(1062,60,0,0);
        new Int16Array(api.memory.buffer,api.meter_data(),5).set([210,198,211,222,218]);
        assert(api.desk_open(0,t,330,5,5,2,0,68,4000,1,t));
        assert.equal(api.desk_show(6),0);
        assert.equal(api.desk_time_area(0),-1);
        for(const n of [-1,0,3601,65537])assert.equal(api.desk_countdown(n),0);
        if(t===1&&api===e)assert(api.palette(1,...palette));
        assert(api.desk_countdown(5));
        if(t===1&&api===ref)assert(api.palette(1,...palette));
        assert.equal(api.desk_countdown(30),0);
        assert.equal(api.desk_show(4),0);
        assert.equal(api.desk_show(5),0);
        assert.equal(api.desk_show(7),0);
        regions(api);
        return ()=>Buffer.from(new Uint8Array(api.memory.buffer,ptr,w*h*2));
    }
    const actual=mount(e),other=mount(ref);
    const compare=tag=>{
        regions(e);regions(ref);
        assert.ok(actual().equals(other()),'frame '+tag+' '+id);frames++;
    };
    compare('idle');
    const box=[0,1,2,3].map(i=>e.desk_time_area(i));
    const [x,y,X,Y]=box,mid=[(x+X)>>1,(y+Y)>>1],back=[w>>1,h-3];
    assert(x>=0&&y>=0&&X<w&&Y<h&&Y-y>=20,id);
    for(const point of [[x,y],[x,Y],[X,y],[X,Y],mid]){
        if(r)assert(Math.hypot(point[0]-w/2,point[1]-h/2)<w/2,id);
        press(point,1);e.cancel();press(point,0);
        assert.equal(display(),0);assert.equal(events(),0);
    }
    press(mid,1);press([mid[0],1],1);press(mid,0);
    assert.equal(display(),0);
    tap([mid[0],y-1]);assert.equal(display(),1);tap(back);assert.equal(display(),0);
    tap(mid);assert.equal(display(),6);assert.equal(events(),3);
    assert.equal(e.desk_time_area(1),-1);
    assert(ref.desk_show(6));compare('page');
    const center=[cd(13),cd(14)];
    tap(center);assert.equal(cd(2),1);assert(ref.countdown_key(1));
    e.tick(126);ref.tick(126);compare('start');
    tap(back);assert(ref.desk_show(0));compare('home');
    assert.equal(display(),0);assert.equal(cd(1),4874);
    e.tick(1000);ref.tick(1000);
    const damage=regions(e);
    assert.deepEqual(damage,[box],'home update '+id+' '+JSON.stringify(damage));
    largest=Math.max(largest,100*(X-x+1)*(Y-y+1)/(w*h));partial++;
    // A full re-entry must exactly reproduce the in-place second change.
    assert(ref.desk_show(3));assert(ref.desk_show(0));compare('1s');
    // Two contacts may arrive before the next display refresh on the board.
    tap(mid);assert.equal(display(),6,'enter again '+id);
    tap(center);assert.equal(cd(2),2,'pause '+id);assert(ref.desk_show(6));assert(ref.countdown_key(1));
    e.tick(5000);ref.tick(5000);
    assert.equal(cd(1),3874);assert.equal(cd(2),2);
    tap(back);assert(ref.desk_show(0));compare('pause');
    for(const a of [e,ref]){
        assert(a.desk_show(3));assert(a.countdown_key(1));regions(a);
        a.tick(1200);assert.deepEqual(regions(a),[],'hidden redraw '+id);
    }
    const old=events();
    e.tick(3010);ref.tick(3010);
    const marks=regions(e);
    assert.equal(marks.length,1,id);
    assert(marks[0][1]>=h-Math.max(8,Math.floor(h/17)),id);
    assert.equal(display(),3);assert.equal(cd(4),1);assert.equal(cd(2),3);
    assert.equal(events(),old);assert.equal(e.desk_info(4),68);
    compare('finish');
    e.tick(60000);assert.equal(cd(4),1);assert.deepEqual(regions(e),[]);
    tap(back);assert(ref.desk_show(0));compare('finished home');
    assert(e.countdown_set(181)&&ref.countdown_set(181));compare('reset');
    for(const a of [e,ref]){
        assert(a.desk_add(1,t,330,5,5,2,0));
        assert(a.desk_show(5));assert(a.compare_step(-1));
        const pin=a.compare_info(1);
        assert(a.countdown_key(1));regions(a);
        a.tick(182000);regions(a);
        assert.equal(a.desk_info(0),5);
        assert.equal(a.compare_info(1),pin);
        assert.equal(a.countdown_info(4),2);
        assert(a.desk_show(6));assert(a.countdown_key(1));
    }
    runs++;
}
assert(e.boot(240,240,1));e.tick(9999999);assert.equal(cd(0),-1);
console.log('Desktop countdown:',runs,'cases,',frames,'RGB565 frame comparisons,',partial,
    'exact shortcut updates, max',largest.toFixed(2)+'%, no intermediate writes on light, completion and pinned selection passed.');
