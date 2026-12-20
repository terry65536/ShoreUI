// SPDX-License-Identifier: MIT
// The same C callbacks drive the offline page and the headless test suite.
'use strict';
function pressHeader(ms){
    if(!Number.isInteger(ms)||ms<150||ms>1500)throw Error('长按阈值超出范围');
    return '// SPDX-License-Identifier: MIT\n// ShoreUI TraceKit 1.4 · LVGL pointer only\n#pragma once\n#define SHORE_PRESS_MS '+ms+'\n';
}
function pressTrial(module){
    const api=new WebAssembly.Instance(module,{}).exports;
    api._initialize();
    let args,base,track,pos;
    function reset(){
        base=api.trial_boot(...args);
        if(!base)throw Error('当前面板或参数无法启动。');
        pos=-1;
    }
    function init(screen,threshold,large,dead,jump){
        args=[...screen,threshold,Number(large),dead,jump];reset();
    }
    // Locate a real hit region, including on compact and large-touch layouts.
    function target(speed){
        const [w,h]=args;
        const row=y=>new Uint8Array(api.memory.buffer,api.target_row(y),w);
        if(speed){
            const x=api.wheel_info(12),y=api.wheel_info(13);
            if(x>=0&&y>=0&&row(y)[x]===3)return [x,y];
        }
        let best=-1,point=null;
        for(let y=0;y<h;y++){
            const ids=row(y);
            let a=-1;
            for(let x=0;x<=w;x++){
                if(ids[x]===(speed?3:4)){
                    if(a<0)a=x;
                }else if(a>=0){
                    const score=(x-a)-Math.abs(y-h*.38)*.8;
                    if(score>best){best=score;point=[(x+a-1)>>1,y]}
                    a=-1;
                }
            }
        }
        if(!point)throw Error('当前屏幕找不到示例触区。');
        return point;
    }
    function simulate(kind){
        const [x,y]=target(kind==='speed');
        const times=Array.from({length:kind==='gap'?20:27},(_,i)=>i*20);
        const xy=times.map(()=>[x,y]);
        return {times,xy,end:kind==='gap'?750:550,n:times.length};
    }
    function step(i){
        const up=i===track.n;
        const t=up?track.end:track.times[i],p=up?[0,0]:track.xy[i];
        if(!api.trial_step(t,...p,+!up))throw Error('第 '+(i+1)+' 次输入未通过检查。');
        pos=i;
    }
    function read(){
        return {ms:api.trial_info(6),long:api.trial_info(0),target:api.trial_info(1),
                x:api.trial_info(2),y:api.trial_info(3),cancel:api.trial_info(4),
                wheel:+(api.wheel_info(0)>=0),panorama:api.get(6),playing:api.get(3),
                minute:api.get(0),speed:api.get(1),bay:api.get(2)};
    }
    function evaluate(input){
        track=input;
        if(pos>=0)reset();
        const rows=[];
        for(let i=0;i<=track.n;i++){step(i);rows.push(read())}
        return rows;
    }
    function finish(input){
        track=input;
        if(pos>=0)reset();
        for(let i=0;i<=track.n;i++)step(i);
        return read();
    }
    function seek(i){
        if(i<0||i>track.n||!Number.isInteger(i))throw Error('无效的回放位置');
        if(i<pos)reset();
        while(pos<i)step(pos+1);
        api.redraw();api.take_regions();
        return new Uint16Array(api.memory.buffer,base,args[0]*args[1]);
    }
    return {init,simulate,evaluate,finish,seek,read};
}
function firstDifference(logs){
    const keys=['long','wheel','panorama','playing','minute','speed','bay','cancel'];
    return logs[0].findIndex((a,i)=>keys.some(key=>a[key]!==logs[1][i][key]));
}
if(typeof module!=='undefined')module.exports={pressTrial,firstDifference,pressHeader};
