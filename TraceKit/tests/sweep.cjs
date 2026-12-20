// SPDX-License-Identifier: MIT
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {sweepModel,readSweep}=require('../sim/sweep-model.js');
const {parseST1}=require('../sim/protocol.js');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f));
const mod=new WebAssembly.Module(read('sim/shore.wasm')),verifier=new WebAssembly.Instance(mod,{}).exports;
verifier._initialize();
const parse=text=>readSweep(text,mod,s=>parseST1(s,verifier));
const {equal:eq}=assert;
let zones=0,pixels=0,screens=0;
for(const [shape,group] of JSON.parse(read('sim/sizes.json')).entries()){
    for(const [w,h] of group){
        const r=+(shape===3),m=sweepModel(mod,[w,h,r]),{api,feed,tap,info}=m;
        eq(info(0),0);eq(info(1),0);assert(info(9)<=96);assert.throws(()=>m.report());
        const seen=new Uint32Array(info(2)),zone=api.sweep_zone;
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
            const visible=!r||(2*x+1-w)**2+(2*y+1-h)**2<=w*w;
            const z=zone(x,y);
            if(visible){
                if(z<0||z>=info(2))assert.fail([w,h,r,x,y,z]);
                seen[z]++;pixels++;
            }else eq(z,-1);
        }
        eq(zone(-1,0),-1);eq(zone(w,0),-1);eq(zone(0,h),-1);
        assert(seen.every(n=>n>0));assert(info(2)<=225);
        eq(m.zones.filter(z=>z.rim).length,info(4));
        tap(w>>1,h>>1);eq(info(0),1);eq(info(1),0);
        api.redraw();api.take_regions();
        // The active test page is only dark blue and cyan. Bright white
        // time digits outside the white centre ring indicate a leaking HUD.
        const pixels565=new Uint16Array(api.memory.buffer,m.ptr,w*h);
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
            if(Math.abs(x-w/2)<26&&Math.abs(y-h/2)<26)continue;
            if((pixels565[y*w+x]>>>11)>24)assert.fail('unexpected overlay at '+[w,h,r,x,y]);
        }
        for(const z of m.zones){
            eq(zone(z.x,z.y),z.id);
            eq(z.state(),0);
            feed(z.id,z.x,z.y,1);
            eq(z.state(),2);zones++;
        }
        eq(info(1),0);eq(info(3),0);
        feed(500,0,0,0);eq(info(0),2);eq(info(1),info(2));eq(info(3),info(4));
        assert(m.zones.every(z=>z.state()===1));
        const line=m.report();
        eq(parse(line).model.report(),line);
        eq(feed(1000,0,0,3),0);eq(m.csv().trim().split('\n').length,info(2)+1);
        screens++;
    }
}
eq(screens,33);eq(zones,2667);
// C state and zone helpers are also exercised at every integer round diameter.
const a=verifier;
for(let d=128;d<=809;d++){
    assert(a.sweep_boot(d,d,1));
    for(let j=0;j<a.sweep_info(2);j++){
        const x=a.sweep_cell(j,0),y=a.sweep_cell(j,1);
        eq(a.sweep_zone(x,y),j);
    }
}
const m=sweepModel(mod,[320,240,0]);
const {tap,feed,info}=m;
tap(1,1);eq(info(0),1);
feed(10,1,1,1);feed(20,319,239,1);feed(30,0,0,0);
eq(info(1),2);eq(info(3),2); // no interpolation between distant readings
tap(1,1);eq(info(1),2);
feed(100,92,44,1);feed(105,0,0,2);eq(info(1),2);
feed(110,100,50,1);feed(111,-1,0,1);feed(112,120,1,1);feed(113,0,0,0);
eq(info(1),2);
feed(0,160,120,1);feed(1199,0,0,0);eq(info(0),1);eq(info(1),3);
feed(1,160,120,1);feed(10,29,100,1);feed(1201,160,120,1);feed(1300,0,0,0);
eq(info(0),1);eq(info(1),4);
feed(0xffffff00,160,120,1);feed(944,0,0,0);eq(info(0),2);eq(info(1),4);
const sample=sweepModel(mod,[240,240,1]);
sample.tap(120,120);
for(const {id,x,y} of sample.zones)if(![4,8,14,23,29,30,31,42,47].includes(id))sample.tap(x,y);
sample.stop();eq(sample.info(1),40);eq(sample.info(3),19);
const log=sample.report(),fixture=path.join(root,'examples/data/sweep.log');
if(process.argv.includes('--fixtures'))fs.writeFileSync(fixture,log,{flag:'wx'});
eq(fs.readFileSync(fixture,'ascii').replace(/\r/g,''),log);
eq(parse('other log\nI (22) UART: \x1b[31m'+log.trim()+'\x1b[0m\r\n').model.csv(),sample.csv());
const guided=read('examples/data/guided.log').toString();
const old=parse(guided).model;eq(old.info(1),1);eq(old.info(0),2);
assert.throws(()=>parse(read('examples/data/sample.log').toString()),/相同屏幕/);
for(const bad of [log+log,log+guided,log.replace('240','241'),log.replace(',1,',',2,'),
    log.replace('240,240','1024,1024'),log.replace(/,[0-9A-F]{8}\n$/,',00000000'),
    log.replace(/,[A-F0-9]+,([A-F0-9]{8})\n$/,',FF,$1'),log.toLowerCase(),log.slice(0,-5),
    ' '.repeat(524289),log+'SC1,',log.replace('SC1','SC1,0')])
    assert.throws(()=>parse(bad));
const big=sweepModel(mod,[1008,360,0]);eq(big.info(2),225);
big.tap(2,2);big.tap(1007,359);big.stop();eq(parse(big.report()).model.csv(),big.csv());
console.log('Sweep passed:',screens,'presets,',pixels,'visible pixels,',zones,'zone centres, 682 round diameters, 12 invalid inputs, state',info(9),'bytes.');
