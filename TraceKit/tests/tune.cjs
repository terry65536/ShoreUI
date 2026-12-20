// SPDX-License-Identifier: MIT
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pressTrial}=require('../sim/trial.js');
const {parseST1}=require('../sim/protocol.js');
const {pressGrid,referenceIndex,recommendPress,replayCandidate,classifyPress,
       restoreLabels,saveLabels,matrixCell,scoreCSV}=require('../sim/score.js');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file));
const bin=new WebAssembly.Module(read('sim/shore.wasm'));
const api=new WebAssembly.Instance(bin,{}).exports;api._initialize();
const parse=text=>parseST1(text,api);
const model=pressTrial(bin),screen=pressTrial(bin);
const src=read('examples/data/calibration.json').toString();
const {records,marks}=restoreLabels(src,parse);
assert.equal(records.length,12);
assert.equal(pressGrid.length,55);assert.equal(pressGrid[referenceIndex],400);
assert.equal(pressGrid[0],150);assert.equal(pressGrid.at(-1),1500);
const matrix=records.map((rec,i)=>pressGrid.map(t=>{
    const cell=replayCandidate(model,rec,t);
    screen.init([rec.w,rec.h,rec.r],t,false,rec.d,rec.j);
    const row=screen.evaluate(rec).at(-1);
    assert.equal(row.long,cell.long);assert.equal(row.target,cell.target);
    assert.equal(row.cancel,cell.cancel);assert.equal(cell.actual,classifyPress(row));
    // Stationary samples here land on a known target, with <=1px jitter.
    const first=rec.times.find(ms=>ms>=t)??-1;
    assert.equal(cell.long,first);assert.equal(cell.actual,first<0?'short':'long');
    assert.equal(cell.target,i%2?3:4);
    return cell;
}));
const answer=recommendPress(matrix,marks);
assert.deepEqual([answer.lo,answer.best,answer.hi].map(j=>pressGrid[j]),[475,525,575]);
assert.deepEqual(answer.fit[referenceIndex],{hit:6,early:2,miss:0,none:0,count:8});
assert.deepEqual(answer.fit[answer.best],{hit:8,early:0,miss:0,none:0,count:8});
assert.deepEqual(answer.check[referenceIndex],{hit:3,early:1,miss:0,none:0,count:4});
assert.deepEqual(answer.check[answer.best],{hit:3,early:0,miss:1,none:0,count:4});
const changed=marks.map(m=>m.check?{intent:'long',check:true}:m);
const holdOut=recommendPress(matrix,changed);
assert.equal(holdOut.best,answer.best);
assert.deepEqual(holdOut.fit,answer.fit);assert.notDeepEqual(holdOut.check,answer.check);
assert.deepEqual(restoreLabels(saveLabels(records,marks),parse),{records,marks});
assert.equal(scoreCSV(matrix,marks,records,answer).trim().split('\n').length,661);
assert.equal(recommendPress(matrix,marks.map(m=>({...m,check:true}))).best,-1);
assert.equal(recommendPress(matrix,marks.map(m=>({...m,intent:'short'}))).best,-1);
assert.equal(matrixCell({actual:'none'},{intent:'long'}),'none');
assert.equal(matrixCell({actual:'short'},{intent:''}),'skip');
assert.equal(classifyPress({target:4,panorama:1,cancel:1}),'long');
assert.equal(classifyPress({target:2,playing:1}),'none');
const pair=[{intent:'short',check:false},{intent:'long',check:false}];
const trial=(good,bad)=>[pressGrid.map((_,i)=>({actual:good(i)?'short':'long'})),
    pressGrid.map((_,i)=>({actual:bad(i)?'short':'long'}))];
const flat=trial(()=>true,()=>false);
assert.equal(recommendPress(flat,pair).best,-1);
const unusable=trial(()=>true,()=>true);
assert.equal(recommendPress(unusable,pair).best,-1);
const islands=trial(i=>[5,6,7,14,15,16,17].includes(i),()=>false);
assert.equal(recommendPress(islands,pair).best,15);
const tied=trial(i=>[5,6,7,13,14,15].includes(i),()=>false);
assert.equal(recommendPress(tied,pair).best,6);
const obj=JSON.parse(src);
for(const o of [null,{}, {...obj,format:'1'}, {...obj,labels:[]},
                 {...obj,labels:marks.map(()=>({intent:'x',check:true}))},
                 {...obj,labels:marks.map(()=>({intent:'short',check:1}))},
                 {...obj,log:obj.log.replace('239,122','238,122')}]){
    assert.throws(()=>restoreLabels(JSON.stringify(o),parse));
}
const prefixed='unrelated serial text\n'+obj.log.split('\n').map(l=>'INFO: '+l).join('\r\n');
assert.equal(saveLabels(parse(prefixed),marks),saveLabels(records,marks));
console.log('660 full LVGL replays matched the batch results. Training 6/8 -> 8/8, held out 3/4 -> 3/4.');
console.log('Hold-out isolation, missing classes, ties, rejected labels and sanitized ST1 round trip passed.');
