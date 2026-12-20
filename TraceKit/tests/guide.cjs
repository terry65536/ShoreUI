// SPDX-License-Identifier: MIT
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pressTrial}=require('../sim/trial.js'),{parseST1}=require('../sim/protocol.js');
const {replayCandidate,restoreLabels,saveLabels}=require('../sim/score.js');
const root=path.resolve(__dirname,'..'),load=file=>fs.readFileSync(path.join(root,file));
const bin=new WebAssembly.Module(load('sim/shore.wasm'));
function instance(){
    const api=new WebAssembly.Instance(bin,{}).exports;
    api._initialize();return api;
}
const api=instance(),verifier=instance(),model=pressTrial(bin);
const parse=text=>parseST1(text,verifier);
const info=api.guide_info,feed=api.guide_feed;
const {equal:eq}=assert;
let x,y;
const down=(t=0,a=x,b=y)=>feed(t,a,b,1),up=(t=120)=>feed(t,0,0,0);
function flush(){
    const ptr=api.guide_flush(1);assert(ptr);
    const bytes=new Uint8Array(api.memory.buffer,ptr,16384);
    assert(bytes.indexOf(0)>0);
    return new TextDecoder().decode(bytes.subarray(0,bytes.indexOf(0)));
}
function begin(w=320,h=240,r=0){
    assert(api.guide_boot(w,h,r));eq(info(0),0);eq(info(1),0);assert(info(4)>=6);
    x=info(2);y=info(3);
    down();eq(info(9),1);eq(up(),0);eq(info(0),1);eq(info(1),0);
}
const plan='sllslsslslls';
let example='',devices=0;
for(const [shape,group] of JSON.parse(load('sim/sizes.json')).entries()){
    for(const [w,h] of group){
        const r=+(shape===3);
        begin(w,h,r);devices++;
        let log='';
        for(let i=0;i<12;i++){
            const hold=plan[i]==='l',n=hold?32+i:4+i%5;
            eq(info(7),+hold);eq(info(1),i);
            for(let k=0;k<n;k++)down(k*20,x+(k%3)-1,y);
            eq(up(n*20),1);eq(info(0),2);eq(info(1),i);eq(info(10),n);
            log+=flush();eq(info(1),i+1);eq(api.guide_flush(1),0);
        }
        eq(info(0),3);down();eq(up(),0);eq(info(1),12);
        const records=parse(log);eq(records.length,12);
        records.forEach((rec,i)=>{
            const intent=plan[i]==='l'?'long':'short';
            assert.deepEqual(rec.guide,{intent,check:i>=8});
            const result=replayCandidate(model,rec,400);
            eq(result.target,4,w+'x'+h+' target');eq(result.actual,intent);
        });
        if(w===320&&h===240)example=log;
    }
}
eq(devices,33);assert(example);
const dest=path.join(root,'examples/data/guided.log');
if(process.argv.includes('--fixtures'))fs.writeFileSync(dest,example,{flag:'wx'});
eq(fs.readFileSync(dest,'utf8').replace(/\r\n/g,'\n'),example);
const lines=example.match(/SG1,.*\n/g);
assert.equal(lines.length,12);
const marks=parse(example).map(r=>r.guide);
const saved=restoreLabels(saveLabels(parse(example),marks),parse);
assert.deepEqual(saved.marks,marks);
eq(parse(example.replace(/^/gm,'[UART] ').replace(/\n/g,'\r\n')).length,12);
eq(parse(example.replace(/^SG1,.*\n/gm,''))[0].guide,undefined);
for(const bad of [example.replace('short','long'),example.replace(lines[11],''),
    example.replace(lines[0],lines[0]+lines[0]),example.replace(lines[1],lines[0]),
    example.replace(lines[0],lines[0].slice(0,-4)),lines[0]+example,
    example.replace(lines[0],lines[1].replace('SG1,2','SG1,1')),example+example])
    assert.throws(()=>parse(bad),/引导/);
begin();down(0,1,1);down();eq(up(),0);eq(info(8),1);
down();eq(feed(15,0,0,2),0);eq(info(1),0);eq(info(8),1);
down();down(10,-1,y);eq(up(),0);
for(let i=0;i<513;i++)down(i);
eq(up(520),0);eq(info(10),0);
down(0xfffffffc);down(8);eq(up(14),1);
down(15);const wrap=flush();eq(parse(wrap)[0].end,18);
down(16);eq(up(),0);eq(info(1),1);
down();down(20,x+40);eq(up(),1);
const cancelled=flush();eq(parse(wrap+cancelled)[1].cancelled,1);
down(0,info(5),info(6));eq(up(),1);eq(info(0),4);eq(info(1),2);eq(up(),0);
begin(160,160,1);down();down(20,0,0);eq(up(),0);eq(info(8),1);
down();eq(up(),1);eq(feed(0,0,0,3),0);eq(api.guide_flush(0),0);eq(info(0),5);eq(info(1),0);
begin();down();eq(feed(0,0,0,3),1);eq(up(),0);eq(info(0),4);eq(api.guide_flush(1),0);
begin();for(let k=0;k<512;k++)down(k*1000);
eq(up(512000),1);eq(parse(flush())[0].n,512);
assert(info(11)<4352);
console.log('Guide OK: 33 LVGL presets, 396 labeled replays, 8 corrupt logs, stop / fault / wrap / limits. WASM state',info(11),'bytes');
