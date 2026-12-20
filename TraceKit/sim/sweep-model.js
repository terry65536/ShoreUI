// SPDX-License-Identifier: MIT
'use strict';
// Each import is built in a separate instance. Only a fully validated map
// is returned to the visible view. No samples are interpolated.
function sweepModel(module,screen){
    const [w,h,round]=screen;
    if(![w,h,round].every(Number.isInteger)||w<128||h<128||w>1024||h>1024||
       w*h>655360||w*10>28*h||h*10>28*w||![0,1].includes(round)||(round&&w!==h))
        throw Error('不支持该屏幕尺寸或形状。');
    const api=new WebAssembly.Instance(module,{}).exports;
    api._initialize();
    const ptr=api.sweep_boot(w,h,round);
    if(!ptr)throw Error('巡检页面初始化失败。');
    const info=api.sweep_info,feed=api.sweep_feed,cell=api.sweep_cell;
    const zones=Array.from({length:info(2)},(_,id)=>({
        id,x:cell(id,0),y:cell(id,1),rim:!!cell(id,2),state:()=>cell(id,3)
    }));
    function tap(x,y){feed(0,x,y,1);feed(1,0,0,0)}
    function stop(){feed(0,0,0,3)}
    function report(){
        const start=api.sweep_report();
        if(!start)throw Error('先结束本轮巡检。');
        const bytes=new Uint8Array(api.memory.buffer,start,96);
        return new TextDecoder().decode(bytes.subarray(0,bytes.indexOf(0)))+'\n';
    }
    function csv(){
        const lines=['zone,width,height,round,center_x,center_y,rim,covered'];
        for(const z of zones)
            lines.push([z.id+1,w,h,round,z.x,z.y,+z.rim,+(z.state()===1)].join(','));
        return lines.join('\n')+'\n';
    }
    return {api,ptr,w,h,round,info,feed,tap,stop,zones,report,csv};
}
function readSweep(text,module,parse){
    if(text.length>524288||new TextEncoder().encode(text).length>524288)
        throw Error('文件不能超过 512 KiB。');
    const clean=text.replace(/\x1b\[[0-9;]*m/g,'');
    const head=clean.indexOf('SC1,');
    if(head<0){
        const records=parse(text),{w,h,r}=records[0];
        if(records.some(a=>a.w!==w||a.h!==h||a.r!==r))
            throw Error('本次导入的轨迹必须使用相同屏幕尺寸和形状。');
        const model=sweepModel(module,[w,h,r]);
        model.tap(w>>1,h>>1);
        // ST1 contains mapped, pre-filter coordinates. Each point is a single
        // observation. A long press in the middle is not a recorder command.
        for(const rec of records)for(const [x,y] of rec.xy)model.tap(x,y);
        model.stop();
        return {model,source:'ST1 轨迹 · '+records.length+' 条'};
    }
    if(clean.includes('ST1,')||clean.indexOf('SC1,',head+4)!==-1)
        throw Error('请单独打开一份 SC1 报告。');
    const line=clean.slice(head).split(/[\r\n]/,1)[0].trimEnd();
    const m=/^SC1,([1-9]\d{2,3}),([1-9]\d{2,3}),([01]),([0-9A-F]{2,58}),([0-9A-F]{8})$/.exec(line);
    if(!m)throw Error('SC1 报告格式有误。');
    const model=sweepModel(module,[+m[1],+m[2],+m[3]]),mask=m[4];
    if(mask.length!==2*Math.ceil(model.zones.length/8))throw Error('报告长度与屏幕不符。');
    model.tap(model.w>>1,model.h>>1);
    for(const {id,x,y} of model.zones){
        const off=(id>>3)*2;
        if(parseInt(mask.slice(off,off+2),16)&(1<<(id&7)))model.tap(x,y);
    }
    model.stop();
    // The C writer regenerates canonical fields, unused bits and CRC32.
    if(model.report()!==line+'\n')throw Error('SC1 校验失败，请检查日志完整性。');
    return {model,source:'SC1 报告'};
}
if(typeof module!=='undefined')module.exports={sweepModel,readSweep};
