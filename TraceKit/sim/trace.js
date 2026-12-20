// SPDX-License-Identifier: MIT
// ST1 is a line protocol. Only machine fields are retained from the input.
const exampleLog=@@RECORDS@@;
let shots=[],shot=null,examples=true;
function readLog(text){return parseST1(text,devices[1].api)}
function sameShot(){
    return shot&&points===shot.xy&&String(screenSize)===String([shot.w,shot.h,shot.r]);
}
function traceNumber(id,v,unit){
    const el=by(id);
    el.textContent=v===null?'—':v;
    if(v!==null&&unit){
        const suffix=document.createElement('small');suffix.textContent=unit;el.append(suffix);
    }
}
function showTiming(){
    // The strip must keep its height while a pointer is captured on the
    // dial below, particularly when the narrow layout stacks three rows.
    if(!shot||finger)return;
    const use=!!sameShot();
    by('tryTiming').disabled=!use;
    by('timing').hidden=by('numbers').hidden=!use;
    by('untimed').hidden=use;
    if(!use)return;
    const {n,times,gaps,end,peak}=shot;
    const at=cursor-1,sorted=gaps.slice().sort((a,b)=>a-b),middle=sorted.length>>1;
    const med=sorted.length%2?sorted[middle]:(sorted[middle]+sorted[middle-1])/2;
    setText('when','第 '+cursor+' 点 · '+times[at]+' ms'+(at?' · 间隔 '+gaps[at-1]+' ms':' · 按下'));
    setText('intervalInfo',(gaps.length?'中位数 '+med+' ms':'单点按压')+' · 末点至抬手 '+(end-times.at(-1))+' ms');
    by('longest').disabled=!gaps.length||!!finger;
    traceNumber('pointCount',n);traceNumber('duration',end,'ms');traceNumber('peak',peak,'ms');
    plotIntervals();
}
function plotIntervals(){
    if(!sameShot())return;
    const cv=by('intervals'),ctx=cv.getContext('2d');
    const w=cv.clientWidth,h=cv.clientHeight,k=Math.min(devicePixelRatio||1,2);
    if(!w||!h)return;
    cv.width=Math.round(w*k);cv.height=Math.round(h*k);
    ctx.scale(k,k);
    const {gaps,peak}=shot;
    ctx.fillStyle='#94d4e321';
    for(const y of [3,h/2,h-3])ctx.fillRect(0,y,w,1);
    if(!gaps.length){
        ctx.fillStyle='#bad7e1';ctx.font='12px sans-serif';
        ctx.fillText('仅一个采样点，没有相邻间隔',6,h*.6);return;
    }
    const step=w/gaps.length,bar=Math.min(21,Math.max(.6,step*.69));
    for(const [i,delta] of gaps.entries()){
        const cx=step*(i+.5),height=2+(h-10)*delta/Math.max(1,peak);
        ctx.fillStyle=i===cursor-2?'#f3fcff':delta===peak&&peak?'#ffb472':'#64c8bd';
        ctx.fillRect(cx-bar/2,h-3-height,bar,height);
        if(i===cursor-2){ctx.fillStyle='#ffffff3d';ctx.fillRect(cx-bar/2,0,bar,h-3-height)}
    }
}
function clearLogError(){
    by('logStatus').hidden=true;setText('logStatus','');
}
function applyShot(i){
    if(finger)return;
    epoch++;clearLogError();
    shot=shots[i];by('shots').selectedIndex=i;
    const {w,h,r,d,j,cancelled}=shot;
    const requested=[w,h,r];
    let id=screens.findIndex(size=>String(size)===String(requested));
    if(id<0){
        id=screens.push(requested)-1;
        by('size').add(new Option((r?'圆屏':'矩形')+' · '+w+' × '+h));
    }
    by('size').selectedIndex=id;
    mount();
    points=shot.xy;cursor=points.length;kind=-1;active('scenes',kind);
    source=(examples?'合成样例':'日志记录')+' '+(i+1);
    by('jump').max=Math.max(96,j);
    setText('origin',examples?'合成样例':'导入日志 · 校验通过');
    setText('outcome','记录参数 '+d+' / '+j+' px · '+(cancelled?'末点取消':'正常抬手'));
    config(d,j);
}
function loadShots(text,isSample){
    applyRecords(readLog(text),isSample);
}
function applyRecords(next,isSample){
    shots=next;examples=isSample;
    const labels=['调光滑动','轻触','末点突跳'];
    by('shots').replaceChildren(...shots.map(({w,h,r},i)=>
        new Option(String(i+1).padStart(2,'0')+'  '+(examples?labels[i]:(r?'圆屏':'矩形'))+' · '+w+' × '+h)));
    applyShot(0);
    pressView.imported();
    if(!isSample)tuneView.imported(next);
}
function timelineCSV(){
    const {times,xy,end,cancelled}=shot;
    const lines=xy.map(([x,y],i)=>['down',i+1,times[i],i?times[i]-times[i-1]:0,x,y].join(','));
    lines.push([cancelled?'cancel':'up','',end,end-times.at(-1),'',''].join(','));
    return ['event,index,t_ms,delta_ms,x,y',...lines,''].join('\n');
}
function startTrace(){
    by('shots').onchange=ev=>applyShot(ev.target.selectedIndex);
    by('longest').onclick=()=>seek(shot.longest);
    by('intervals').onpointerdown=ev=>{
        if(!sameShot()||!shot.gaps.length)return;
        const box=ev.target.getBoundingClientRect();
        seek(2+Math.floor((ev.clientX-box.left)/box.width*shot.gaps.length));
    };
    by('timedCSV').onclick=()=>{if(sameShot())download('shore-timing.csv',timelineCSV(),'text/csv')};
    by('resume').onclick=by('restoreShot').onclick=()=>applyShot(by('shots').selectedIndex);
    by('examples').onclick=()=>loadShots(exampleLog,true);
    by('logOpen').onclick=()=>by('logFile').click();
    by('logFile').onchange=async ev=>{
        const files=Array.from(ev.target.files);ev.target.value='';
        if(!files.length||finger)return;
        const stamp=++epoch;
        try{
            if(files.length>32||files.reduce((n,f)=>n+f.size,0)>maxLog)
                throw Error('最多 32 个文件，总共不超过 512 KiB。');
            const batch=[];
            for(const [i,file] of files.entries()){
                const buf=await file.arrayBuffer();
                if(epoch!==stamp)return;
                try{
                    batch.push(...readLog(new TextDecoder('utf-8',{fatal:true}).decode(buf)));
                }catch(err){
                    throw Error('文件 '+(i+1)+'，'+(err instanceof TypeError?'请使用 UTF-8 文本。':err.message));
                }
                if(batch.length>32)throw Error('一次最多导入 32 段记录。');
            }
            applyRecords(batch,false);
        }catch(e){
            if(epoch!==stamp)return;
            by('logStatus').hidden=false;
            setText('logStatus',(e instanceof TypeError?'请使用 UTF-8 文本。':e.message)+' 已保留当前轨迹。');
        }
    };
    const dlg=by('pasteDialog');
    by('logPaste').onclick=()=>{
        epoch++;setText('pasteError','');dlg.showModal();by('clipboard').focus();
    };
    dlg.onclose=()=>{by('clipboard').value=''};
    by('closePaste').onclick=()=>dlg.close();
    by('pasteForm').onsubmit=ev=>{
        ev.preventDefault();
        try{loadShots(by('clipboard').value,false);dlg.close()}
        catch(e){setText('pasteError',e.message+' 已保留当前轨迹。')}
    };
    new ResizeObserver(plotIntervals).observe(by('timing'));
    loadShots(exampleLog,true);
}
try{init();startTrace();pressView.start()}catch(err){
    by('failure').hidden=false;
    setText('failure','无法启动触摸采样台。'+err.message);
}
