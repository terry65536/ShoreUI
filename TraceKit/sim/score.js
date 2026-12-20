// SPDX-License-Identifier: MIT
'use strict';
const pressGrid=Array.from({length:55},(_,i)=>150+25*i);
const referenceIndex=pressGrid.indexOf(400);
// A cancelled release does not undo a long-press action which already fired.
function classifyPress(row){
    if(row.target===4){
        if(row.panorama)return 'long';
        if(row.playing)return 'short';
    }else if(row.target===3){
        if(row.wheel)return 'long';
        if(row.speed!==60)return 'short';
    }
    return 'none';
}
function replayCandidate(model,input,threshold){
    model.init([input.w,input.h,input.r],threshold,false,input.d,input.j);
    const row=model.finish(input);
    return {actual:classifyPress(row),long:row.long,cancel:row.cancel,target:row.target};
}
function matrixCell(row,mark){
    if(!mark.intent)return 'skip';
    if(row.actual==='none')return 'none';
    if(row.actual===mark.intent)return 'hit';
    return row.actual==='long'?'early':'miss';
}
function recommendPress(matrix,marks){
    const fit=[],check=[];
    let short=0,long=0,canShort=false,canLong=false;
    for(const [i,m] of marks.entries()){
        if(m.check||!m.intent)continue;
        const possible=matrix[i].some(c=>c.actual===m.intent);
        if(m.intent==='short'){short++;if(possible)canShort=true}
        if(m.intent==='long'){long++;if(possible)canLong=true}
    }
    const empty=()=>({hit:0,early:0,miss:0,none:0,count:0});
    for(let j=0;j<pressGrid.length;j++){
        fit.push(empty());check.push(empty());
        for(const [i,m] of marks.entries()){
            if(!m.intent)continue;
            const bucket=m.check?check[j]:fit[j];
            bucket[matrixCell(matrix[i][j],m)]++;bucket.count++;
        }
    }
    let reason='';
    if(!short||!long)reason='标定组需要至少一条短按和一条长按。';
    else if(!canShort||!canLong)reason='有一类动作在所有阈值下都没能触发，请检查触区、移动和采样间隔。';
    const result={fit,check,reason,best:-1,lo:-1,hi:-1};
    if(reason)return result;
    const max=Math.max(...fit.map(v=>v.hit));
    if(fit.every(v=>v.hit===max)){
        result.reason='所有候选命中数相同，当前样本无法区分阈值。';
        return result;
    }
    // Only consecutive tested values form a plateau. Prefer its midpoint;
    // ties favour proximity to the 400 ms reference and then the lower value.
    const runs=[];
    for(let j=0;j<fit.length;j++){
        if(fit[j].hit!==max)continue;
        const lo=j;
        while(j+1<fit.length&&fit[j+1].hit===max)j++;
        const mid=(lo+j)/2,best=mid<referenceIndex?Math.ceil(mid):Math.floor(mid);
        runs.push({lo,hi:j,best});
    }
    runs.sort((a,b)=>(b.hi-b.lo)-(a.hi-a.lo)||
        Math.abs(a.best-referenceIndex)-Math.abs(b.best-referenceIndex)||a.best-b.best);
    return Object.assign(result,runs[0]);
}
function scoreCSV(matrix,marks,records,report){
    const lines=['threshold_ms,selected,record,group,expected,width,height,round,dead_px,jump_px,points,last_ms,up_ms,target,first_long_ms,cancel,actual,result'];
    for(const [i,trial] of matrix.entries()){
        const r=records[i],m=marks[i];
        trial.forEach((cell,j)=>{
            lines.push([pressGrid[j],+(report.best===j),i+1,m.check?'check':'fit',
                m.intent||'skip',r.w,r.h,r.r,r.d,r.j,r.n,r.times.at(-1),r.end,cell.target,
                cell.long,cell.cancel,cell.actual,matrixCell(cell,m)].join(','));
        });
    }
    return lines.join('\n')+'\n';
}
function saveLabels(records,marks){
    return JSON.stringify({format:'shore-press-marks/1',log:records.map(r=>r.block).join(''),
        labels:marks.map(m=>({intent:m.intent,check:m.check}))},null,2)+'\n';
}
function restoreLabels(text,parseLog){
    let file;
    try{file=JSON.parse(text)}catch{throw Error('无法解析标注文件。')}
    if(file?.format!=='shore-press-marks/1'||typeof file.log!=='string'||!Array.isArray(file.labels))
        throw Error('标注文件版本或结构不符。');
    const records=parseLog(file.log);
    if(records.length!==file.labels.length||!file.labels.every(m=>m&&
        ['short','long',''].includes(m.intent)&&typeof m.check==='boolean'))
        throw Error('标注数量或选项与记录不符。');
    return {records,marks:file.labels.map(m=>({intent:m.intent,check:m.check}))};
}
if(typeof module!=='undefined')module.exports={pressGrid,referenceIndex,classifyPress,
    replayCandidate,matrixCell,recommendPress,scoreCSV,saveLabels,restoreLabels};
