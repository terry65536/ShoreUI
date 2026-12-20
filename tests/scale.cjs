// SPDX-License-Identifier: MIT
// Independent length and pixel thresholds, including display-rounding edges.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const {panelNumber,panelScale,scaleFactor,minimumText,scaleStats}=vm.runInNewContext(
    read('sim/scale.js')+'\n;({panelNumber,panelScale,scaleFactor,minimumText,scaleStats})');
for(const bad of ['',' ','-6','2x','1e-2','0x20','NaN','Infinity','2,5.4','<svg>'])
    assert(Number.isNaN(panelNumber(bad)));
assert.equal(panelNumber(' 1,28 '),1.28);
assert.equal(panelNumber('.8'),0.8);
const close=(a,b)=>assert(Math.abs(a-b)<1e-8,[a,b]);
let checks=0,geometries=0;
const groups=new Map();
for(const row of read('examples/data/touch-layouts.csv').trim().split(/\r?\n/).slice(1)){
    const [shape,w,h,id,,standard,large]=row.split(',');
    for(const mode of ['standard','large']){
        const key=[shape,w,h,mode].join('/');
        if(!groups.has(key))groups.set(key,{w:+w,h:+h,round:shape==='round',zones:[]});
        groups.get(key).zones.push({id:+id,size:mode==='standard'?+standard:+large});
    }
}
assert.equal(groups.size,66);
for(const d of groups.values()){
    const diagonal=d.round?d.w:Math.sqrt(d.w*d.w+d.h*d.h);
    close(scaleFactor(d,'mm'),1);
    for(const inches of [1.28,2.4,4.3,7]){
        const s=panelScale(d,inches*scaleFactor(d,'in'),6);
        close(s.ppi,diagonal/inches);
        close(s.inches,inches);
        close(d.round?s.width:Math.hypot(s.width,s.height),inches*25.4);
        geometries++;
    }
    const shortest=Math.min(...d.zones.map(z=>z.size));
    for(const {size} of d.zones){
        for(const goal of [1,4.5,6,7.1,9,30]){
            const exact=goal*d.w/size;
            for(const margin of [-0.001,0,0.001]){
                const s=panelScale(d,exact+margin,goal);
                assert.equal(size>=s.required,margin>=0);
                const stats=scaleStats(d,s);
                const count=d.zones.filter(z=>z.size*(exact+margin)+1e-8>=goal*d.w).length;
                assert.equal(stats.matched,count);
                close(stats.minimum,d.w*goal/shortest);
                const rounded=parseFloat(minimumText(d,s));
                assert(rounded>=stats.minimum-1e-9&&rounded<stats.minimum+.01);
                checks++;
            }
        }
    }
}
console.log(geometries+' physical conversions, '+checks+' threshold cases across 33 sizes and both layouts passed.');
