// SPDX-License-Identifier: MIT
// ST1 is a line protocol. Only machine fields are retained from the input.
const exampleLog=@@RECORDS@@;
const maxLog=512*1024;
let shots=[],shot=null,examples=true;
function readLog(text){
    if(text.length>maxLog||new TextEncoder().encode(text).length>maxLog)
        throw Error('日志不能超过 512 KiB。');
    const list=[];
    let item=null,crc=0;
    function sum(line){
        for(const ch of line+'\n'){
            crc^=ch.charCodeAt(0);
            for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
        }
    }
    let lineNumber=0;
    const bad=msg=>{throw Error('第 '+lineNumber+' 行，'+msg+'。')};
    for(const raw of text.split(/\r\n?|\n/)){
        lineNumber++;
        const str=raw.replace(/\x1b\[[0-9;]*m/g,'').trimEnd();
        const offset=str.indexOf('ST1,');
        if(offset===-1)continue;
        const line=str.slice(offset);
        if(line.length>80)bad('记录过长');
        const [,tag,...values]=line.split(',');
        const fields=n=>{
            if(values.length!==n||!values.every(s=>/^(0|[1-9][0-9]{0,5})$/.test(s)))
                bad('字段数量或数字格式不符');
            return values.map(Number);
        };
        if(tag==='B'){
            if(item)bad('上一段缺少结束标记');
            if(list.length>=32)bad('单次最多读取 32 段');
            const [w,h,r,d,j,n,end,cancelled]=fields(8);
            if(w<128||h<128||w>1024||h>1024||w*h>655360||w*10>h*28||h*10>w*28||r>1||(r&&w!==h))
                bad('不支持该屏幕尺寸或形状');
            if(d>12||j>4095||(j&&j<=d)||n<1||n>limit||end>600000||cancelled>1)
                bad('采样数、时长、滤波参数或抬手标记越界');
            item={w,h,r,d,j,n,end,cancelled,xy:[],times:[],gaps:[]};
            crc=-1;sum(line);
        }else if(tag==='P'){
            if(!item)bad('采样点缺少起始标记');
            const [k,t,x,y]=fields(4),{w,h,r,n,end,times}=item;
            if(k!==times.length||k>=n)bad('序号丢失或重复');
            if((k===0?t!==0:t<times.at(-1))||t>end)bad('时间顺序错误');
            if(x>=w||y>=h||(r&&(2*x+1-w)**2+(2*y+1-h)**2>w*w))bad('坐标在有效屏幕外');
            if(k)item.gaps.push(t-times.at(-1));
            times.push(t);item.xy.push([x,y]);sum(line);
        }else if(tag==='E'){
            if(!item||item.times.length!==item.n)bad('数据段不完整');
            if(values.length!==1||!/^[A-F0-9]{8}$/.test(values[0])||parseInt(values[0],16)!==((~crc)>>>0))
                bad('CRC32 校验失败');
            item.peak=item.gaps.length?Math.max(...item.gaps):null;
            item.longest=item.gaps.indexOf(item.peak)+2;
            list.push(item);item=null;
        }else bad('无法识别 ST1 记录类型');
    }
    if(item)throw Error('缺少 ST1,E 结束行。');
    if(!list.length)throw Error('未找到完整的 ST1 记录。');
    // Check the original release decision independently of the UI's editable parameters.
    // This uses only the WASM filter. No LVGL event is sent before the entire import passes.
    const verifier=devices[1].api;
    for(const record of list){
        verifier.filter_init(record.d,record.j);
        for(const p of record.xy)verifier.filter_push(...p);
        if(Number(!verifier.filter_end())!==record.cancelled)
            throw Error('末点取消标记与板端滤波参数不一致。');
    }
    return list;
}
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
    const next=readLog(text);
    shots=next;examples=isSample;
    const labels=['调光滑动','轻触','末点突跳'];
    by('shots').replaceChildren(...shots.map(({w,h,r},i)=>
        new Option(String(i+1).padStart(2,'0')+'  '+(examples?labels[i]:(r?'圆屏':'矩形'))+' · '+w+' × '+h)));
    applyShot(0);
    pressView.imported();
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
        const file=ev.target.files[0];ev.target.value='';
        if(!file||finger)return;
        const stamp=++epoch;
        try{
            if(file.size>maxLog)throw Error('日志不能超过 512 KiB。');
            const buf=await file.arrayBuffer();
            if(epoch!==stamp)return;
            loadShots(new TextDecoder('utf-8',{fatal:true}).decode(buf),false);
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
