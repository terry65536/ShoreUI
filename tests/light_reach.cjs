// SPDX-License-Identifier: MIT
// Compare hit map measurements with real LVGL pointer events. No DOM.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const page=fs.readFileSync(process.argv[2]||path.join(__dirname,'../sim/ShoreUI.html'),'utf8');
const profiles=JSON.parse(page.match(/const profiles=(.*);/)[1]);
const moduleBytes=Buffer.from(page.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1],'base64');
const e=new WebAssembly.Instance(new WebAssembly.Module(moduleBytes),{}).exports;
e._initialize();
const {readTargets,zoneKinds}=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../sim/targets.js'),'utf8')+
    '\n;({readTargets,zoneKinds})');
const tags=['wide','tall','square','round'],csv=[];
const sizes=profiles.flatMap((group,i)=>group.map(([w,h])=>({w,h,round:i===3,tag:tags[i]})));
for(const [w,h,r] of [[128,128,1],[129,129,1],[128,167],[128,358],[358,128],[216,128],[216,166],[289,178],[365,365,1]])
    sizes.push({w,h,round:!!r});
let smaller=0,larger=0,oldSmall=0,small=0,taps=0;
const info=i=>e.light_info(i);
const values=()=>[0,1,2,3,4,5,6].map(info);
const presets=[[18,2700],[68,4000],[96,6000]];
for(const d of sizes){
    const {w,h,round,tag}=d;
    const ptr=e.boot(w,h,+round);
    assert(ptr);
    assert.equal(e.light_large_touch(-1),-1);
    assert(e.light_set(68,4000,1,0));
    const shot=()=>{e.redraw();return Buffer.from(new Uint8Array(e.memory.buffer,ptr,w*h*2))};
    const first=shot(),before=values(),standard=readTargets(e,d);
    assert.equal(e.light_large_touch(-1),0);
    assert.equal(e.light_large_touch(2),0);
    assert(e.light_large_touch(1));
    assert(!first.equals(shot()));
    assert.deepEqual(values(),before);
    const large=readTargets(e,d);
    assert.deepEqual(large.zones.map(z=>z.id),standard.zones.map(z=>z.id));
    for(const z of large.zones){
        const {id,size,x,y}=z;
        const prior=standard.zones.find(q=>q.id===id);
        if(tag){
            larger+=+(size>prior.size);smaller+=+(size<prior.size);
            oldSmall+=+(prior.size<32);small+=+(size<32);
            assert(size>=32&&size>=prior.size,[w,h,id,size]);
            csv.push([tag,w,h,id,zoneKinds[id][0],prior.size,size,size-prior.size,prior.x,prior.y,x,y].join(','));
        }
        const mid=(size-1)>>1;
        for(const [u,v] of [[0,0],[size-1,0],[0,size-1],[size-1,size-1],[mid,mid]]){
            // Test two starting values for analog controls so that a
            // no-op tap on the current value cannot be mistaken for a hit.
            const outcomes=[];
            for(const [level,k] of [[31,3200],[74,5400]]){
                assert(e.light_set(level,k,1,0));
                const count=info(5);
                e.touch(x+u,y+v,1);
                assert.equal(e.light_large_touch(0),0);
                e.touch(x+u,y+v,0);taps++;
                const state=values();
                assert.equal(e.light_large_touch(-1),1);
                if(id===8)assert.deepEqual(state.slice(0,3),[level,k,0]);
                if(id===9)assert.deepEqual(state.slice(1,3),[k,1]);
                if(id===10)assert.deepEqual([state[0],state[2]],[level,1]);
                if(id>=11)assert.deepEqual(state.slice(0,3),[...presets[id-11],1]);
                const changed=state[0]!==level||state[1]!==k||!state[2];
                assert.equal(info(5),count+Number(changed));
                outcomes.push(state[id===9?0:1]);
            }
            if(id===9||id===10)assert.equal(outcomes[0],outcomes[1],[w,h,id,x+u,y+v]);
        }
    }
    assert(e.light_set(68,4000,1,0));assert(e.light_large_touch(0));
    assert(first.equals(shot()));
    const again=readTargets(e,d);
    assert(Buffer.from(again.map).equals(Buffer.from(standard.map)));
}
if(process.argv[3]){
    const actual=fs.readFileSync(process.argv[3],'ascii').trim().split(/\r?\n/).slice(1);
    assert.deepEqual(actual.sort(),csv.sort());
}
console.log({sizes:sizes.length,total:csv.length,oldSmall,small,larger,smaller,taps});
