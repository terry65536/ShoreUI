// SPDX-License-Identifier: MIT
'use strict';
const by=id=>document.getElementById(id);
const initial=JSON.parse(by('initial').textContent);
const screens=(@@SIZES@@).flatMap((list,i)=>list.map(([w,h])=>[w,h,+(i===3)]));
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const binary='__FILTER_BYTES__',legal='__FILTER_LEGAL__';
const modes=[[0,0],[1,40],[2,24],[4,18]];
const codes=['first','move','hold','wait','confirmed','spike'];
const descriptions=['首次按下','移动','保持原位','待确认','确认移动','排除跳点'];
const comparison='x,y,filtered_x,filtered_y,decision,raw_brightness,filtered_brightness,raw_kelvin,filtered_kelvin,raw_on,filtered_on,raw_changes,filtered_changes,release';
const colors=['#ffb472','#86ead3'];
const limit=512;
let devices,screenSize,points=[],records=[],cursor=0,kind=1,source='',finger=null,epoch=0;
let dead=2,jump=24,finished=false,blocked=false;
@@PIXELS@@
function setText(id,text){
    if(by(id).textContent!==String(text))by(id).textContent=text;
}
function active(id,n){
    [...by(id).children].forEach((b,i)=>b.setAttribute('aria-pressed',i===n));
}
function message(text,warn=false){
    setText('notice',text);by('notice').classList.toggle('warn',warn);
}
function inside(x,y){
    const [w,h,round]=screenSize;
    return x>=0&&y>=0&&x<w&&y<h&&(!round||(2*x-w+1)**2+(2*y-h+1)**2<=w*w);
}
function makeDevice(module,name){
    const api=new WebAssembly.Instance(module,{}).exports;
    api._initialize();
    const cv=by(name),path=by(name+'Path');
    return {api,cv,path,ctx:cv.getContext('2d',{alpha:false}),overlay:path.getContext('2d')};
}
function fit(){
    if(!devices||!screenSize)return;
    const [w,h]=screenSize;
    for(const d of devices){
        const box=d.cv.closest('.stage'),rim=2*parseFloat(getComputedStyle(d.cv.parentNode).paddingLeft);
        const scale=Math.max(.01,Math.min((box.clientWidth-rim-12)/w,(box.clientHeight-rim-19)/h,3));
        for(const cv of [d.cv,d.path]){
            cv.style.width=Math.floor(w*scale)+'px';
            cv.style.height=Math.floor(h*scale)+'px';
        }
    }
    if(records.length)plot();
}
function mount(){
    screenSize=screens[by('size').selectedIndex];
    const [w,h,r]=screenSize;
    document.querySelector('.pair').classList.toggle('round',!!r);
    for(const d of devices){
        d.address=d.api.boot(w,h,r);
        if(!d.address)throw Error('屏幕尺寸超出范围');
        d.cv.width=d.path.width=w;d.cv.height=d.path.height=h;
        d.image=d.ctx.createImageData(w,h);
        if(!d.api.light_set(50,4000,1,0))throw Error('调光面板启动失败');
        d.api.redraw();
    }
    fit();
}
// Derive synthetic trajectories from the exact dial geometry of the C widget.
function sample(n){
    const api=devices[0].api;
    const [cx,cy,r,start,span]=[0,1,2,3,4].map(i=>api.filter_dial(i));
    const at=(p,jx=0,jy=0)=>{
        const a=(start+span*p)*Math.PI/180;
        return [Math.round(cx+r*Math.cos(a))+jx,Math.round(cy+r*Math.sin(a))+jy];
    };
    if(n===0)return Array.from({length:53},(_,i)=>at(.62,i?((i*7)%5)-2:0,i?((i*13)%5)-2:0));
    if(n===3)return [.18,.26,.41,.62,.81,.87,.87].map(x=>at(x));
    if(n===2)return Array.from({length:76},(_,i)=>at(.12+.76*(.5-.5*Math.cos(Math.PI*i/75))));
    return Array.from({length:81},(_,i)=>{
        const p=.26+.43*(.5-.5*Math.cos(Math.PI*i/80));
        if(i===29||i===57)return at(p+(i===29?.32:-.31));
        return at(p,i%8?((i*7)%5)-2:0,i%8?((i*11)%5)-2:0);
    });
}
function setup(){
    const theme=by('theme').selectedIndex;
    for(const d of devices){
        d.api.cancel();
        d.api.light_set(50,4000,1,Math.min(theme,2));
        if(theme===3)d.api.palette(1,...initial.palette);
        else d.api.palette(0,0,0,0,0);
        d.base=d.api.light_info(5);
        d.api.redraw();d.api.take_regions();
    }
    if(!devices[1].api.filter_init(dead,jump))throw Error('滤波参数不合法');
    finished=blocked=false;
}
function read(d,xy){
    return [...xy,d.api.light_info(0),d.api.light_info(1),d.api.light_info(2),d.api.light_info(5)-d.base];
}
function push(p){
    const [raw,stable]=devices,e=stable.api;
    const status=e.filter_push(...p);
    if(status<0)throw Error('不支持的坐标');
    const q=[e.filter_value(0),e.filter_value(1)];
    raw.api.touch(...p,1);e.touch(...q,1);
    return {a:read(raw,p),b:read(stable,q),status};
}
function release(row){
    const [raw,stable]=devices;
    const p=row.a.slice(0,2),q=row.b.slice(0,2);
    raw.api.touch(...p,0);
    blocked=!stable.api.filter_end();
    if(blocked)stable.api.cancel();
    else stable.api.touch(...q,0);
    row.a=read(raw,p);row.b=read(stable,q);
    row.release=blocked?'cancel':'up';
    finished=true;
}
function run(){
    setup();
    records=points.map(push);
    release(records.at(-1));
    cursor=points.length;
    render();
}
function seek(n){
    if(finger||!records.length)return;
    cursor=Math.max(1,Math.min(records.length,n));
    setup();
    let row;
    for(let i=0;i<cursor;i++)row=push(points[i]);
    if(cursor===records.length)release(row);
    render();
}
function scene(n){
    epoch++;kind=n;source=by('scenes').children[n].textContent;
    points=sample(n);by('axis').selectedIndex=0;
    active('scenes',n);run();
}
function draw(d,i){
    const [w,h]=screenSize,ctx=d.overlay;
    d.api.redraw();d.api.take_regions();
    rgb565Pixels(d.image,new Uint16Array(d.api.memory.buffer,d.address,w*h));
    d.ctx.putImageData(d.image,0,0);
    ctx.clearRect(0,0,w,h);
    if(!by('paths').checked)return;
    const key=i?'b':'a',scale=Math.max(1,Math.min(w,h)/180);
    ctx.save();ctx.lineCap=ctx.lineJoin='round';ctx.beginPath();
    for(let j=0;j<cursor;j++){
        const [x,y]=records[j][key];ctx.lineTo(x+.5,y+.5);
    }
    ctx.strokeStyle='#05192788';ctx.lineWidth=3.6*scale;ctx.stroke();
    ctx.strokeStyle=colors[i];ctx.lineWidth=1.7*scale;ctx.stroke();
    const [x,y]=records[cursor-1][key];
    ctx.beginPath();ctx.arc(x+.5,y+.5,4*scale,0,2*Math.PI);
    ctx.strokeStyle='#071627';ctx.lineWidth=1.6*scale;ctx.stroke();
    ctx.fillStyle=colors[i];ctx.fill();ctx.restore();
}
function plot(){
    const cv=by('plot'),ctx=cv.getContext('2d');
    const w=cv.clientWidth,h=cv.clientHeight,scale=Math.min(devicePixelRatio||1,2);
    if(!w||!h)return;
    cv.width=Math.round(w*scale);cv.height=Math.round(h*scale);
    ctx.scale(scale,scale);
    const field=by('axis').selectedIndex;
    const values=records.flatMap(row=>[row.a[field],row.b[field]]);
    const lo=Math.min(...values),hi=Math.max(...values),margin=Math.max(1,Math.round((hi-lo)*.12));
    const bottom=Math.max(0,lo-margin),top=hi+margin;
    const x=i=>records.length===1?w/2:39+(w-51)*i/(records.length-1);
    const y=v=>h-14-(h-29)*(v-bottom)/(top-bottom);
    ctx.textAlign='right';ctx.textBaseline='middle';ctx.font='11px Consolas,monospace';
    for(const t of [bottom,Math.round((top+bottom)/2),top]){
        ctx.fillStyle='#98b4c3';ctx.fillText(t,31,y(t));
        ctx.strokeStyle='#89b0bf38';ctx.lineWidth=1;ctx.beginPath();
        ctx.moveTo(39,y(t));ctx.lineTo(w-8,y(t));ctx.stroke();
    }
    const cx=x(cursor-1);
    ctx.strokeStyle='#b8d7e488';ctx.beginPath();ctx.moveTo(cx,4);ctx.lineTo(cx,h-4);ctx.stroke();
    for(const [i,key] of ['a','b'].entries()){
        ctx.beginPath();
        records.forEach((row,k)=>ctx.lineTo(x(k),y(row[key][field])));
        ctx.strokeStyle=colors[i];ctx.lineWidth=i?2.2:1.6;ctx.lineJoin='round';ctx.stroke();
        ctx.fillStyle=colors[i];ctx.beginPath();ctx.arc(cx,y(records[cursor-1][key][field]),4,0,Math.PI*2);ctx.fill();
    }
}
function render(){
    const row=records[cursor-1];
    if(!row)return;
    devices.forEach(draw);plot();
    setText('sample',source+' · '+records.length+' 点');
    setText('rawEvents',row.a[5]);setText('stableEvents',row.b[5]);
    setText('atRaw',row.a[0]+', '+row.a[1]);setText('atStable',row.b[0]+', '+row.b[1]);
    setText('result',blocked?'取消末次手势':descriptions[row.status]);
    const count=k=>records.slice(0,cursor).filter(v=>v.status===k).length;
    setText('held',count(2));setText('waits',count(3));setText('spikes',count(5));
    by('step').max=records.length;by('step').value=cursor;
    by('back').disabled=cursor===1||!!finger;by('next').disabled=cursor===records.length||!!finger;
    setText('counter',cursor+' / '+records.length);
    message(blocked?'末点突跳未获确认，抬手时取消了手势。先前生效的调节仍然保留。':
        finger?'正在录入。抬手完成，移出屏幕取消。':
        !finished?'查看截至此点的效果。图表保留整条轨迹，滑到末尾查看抬手结果。':
        !jump&&!dead?'当前直通，两块面板使用完全相同的坐标。':
        kind===3?'快速移动超过阈值时会暂缓一个采样点，可降低容差或调高阈值。':
        '可拖动图表下的滑块逐点查看。调节参数会重算同一条轨迹。',blocked);
}

function config(d,j){
    dead=d;jump=j&&j<=dead?dead+1:j;
    by('dead').value=dead;by('jump').value=jump;
    setText('deadText',dead?dead+' px':'关闭');setText('jumpText',jump?jump+' px':'关闭');
    active('modes',modes.findIndex(([a,b])=>a===dead&&b===jump));
    if(points.length){
        const n=cursor;
        run();
        if(n!==points.length)seek(n);
    }
}
function position(cv,ev){
    const b=cv.getBoundingClientRect();
    return [Math.floor((ev.clientX-b.left)*cv.width/b.width),Math.floor((ev.clientY-b.top)*cv.height/b.height)];
}
function busy(value){
    for(const el of document.querySelectorAll('button,select,input'))el.disabled=value;
}
function cancel(){
    if(!finger)return;
    const {cv,id,prior}=finger;
    finger=null;
    if(cv.hasPointerCapture(id))cv.releasePointerCapture(id);
    devices.forEach(d=>d.api.cancel());
    ({source,kind,points}=prior);active('scenes',kind);
    busy(false);run();seek(prior.cursor);
    message('本次触摸已取消，保留原轨迹。');
}
function listen(d){
    const cv=d.cv;
    cv.oncontextmenu=e=>e.preventDefault();
    cv.onpointerdown=ev=>{
        if(finger){if(finger.id!==ev.pointerId)cancel();return}
        if(ev.button!==0||!ev.isPrimary)return;
        const p=position(cv,ev);
        if(!inside(...p))return;
        ev.preventDefault();epoch++;
        cv.setPointerCapture(ev.pointerId);
        finger={cv,id:ev.pointerId,prior:{kind,source,points,cursor}};
        busy(true);setup();points=[p];records=[push(p)];cursor=1;
        kind=-1;source='手绘轨迹';active('scenes',-1);render();
    };
    function track(ev,up){
        if(finger?.id!==ev.pointerId)return;
        const p=position(cv,ev);
        if(!inside(...p)){cancel();return}
        if(!up||String(p)!==String(points.at(-1))){
            if(points.length===limit){
                cancel();message('单次触摸最多 512 点，本次未保存。',true);return;
            }
            points.push(p);records.push(push(p));cursor++;
        }
        if(up){finger=null;release(records.at(-1));busy(false)}
        render();
    }
    cv.onpointermove=ev=>track(ev,false);
    cv.onpointerup=ev=>track(ev,true);
    cv.onpointercancel=cv.onlostpointercapture=ev=>{if(finger?.id===ev.pointerId)cancel()};
}
function parseCSV(text){
    const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
    const head=lines.shift().trim(),extended=head===comparison;
    if(!extended&&head!=='x,y')throw Error('首行应为 x,y 或本工具生成的对照表头。');
    if(!lines.length||lines.length>limit)throw Error('请输入 1 至 512 个点。');
    return lines.map((line,i)=>{
        const cells=line.split(',').map(s=>s.trim());
        const fail=()=>{throw Error('第 '+(i+2)+' 行格式不符或坐标超出当前屏幕。')};
        if(cells.length!==(extended?14:2)||!cells.slice(0,2).every(s=>/^\d{1,4}$/.test(s)))fail();
        const point=cells.slice(0,2).map(Number);
        if(!inside(...point))fail();
        if(extended&&(!codes.includes(cells[4])||
           !cells.slice(2,13).every((s,j)=>j===2||/^\d{1,5}$/.test(s))||
           (i===lines.length-1?!['cancel','up'].includes(cells[13]):cells[13]!=='')))fail();
        return point;
    });
}
async function upload(file){
    if(!file||finger)return;
    const stamp=++epoch;
    try{
        if(file.size>65536)throw Error('文件不能超过 64 KiB。');
        const data=await file.arrayBuffer();
        if(stamp!==epoch)return;
        const rows=parseCSV(new TextDecoder('utf-8',{fatal:true}).decode(data));
        points=rows;kind=-1;source='导入轨迹';active('scenes',-1);run();
    }catch(err){
        if(stamp===epoch)message((err instanceof TypeError?'请使用 UTF-8 CSV。':err.message)+' 已保留原轨迹。',true);
    }
}
function download(name,body,type){
    const url=URL.createObjectURL(new Blob([body],{type:type+';charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download=name;
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function csv(){
    const lines=records.map(({a,b,status,release})=>[a[0],a[1],b[0],b[1],codes[status],a[2],b[2],
        a[3],b[3],a[4],b[4],a[5],b[5],release||''].join(','));
    return [comparison,...lines,''].join('\n');
}
function header(){
    return ['// SPDX-License-Identifier: MIT',
        '// ShoreUI 0.31.0. Logical pixels after coordinate mapping.',
        '#pragma once','#include "shore_touch_filter.h"',
        '#define SHORE_FILTER_PROJECT {'+dead+', '+jump+'}',''].join('\n');
}
function init(){
    const module=new WebAssembly.Module(decode(binary));
    devices=[makeDevice(module,'raw'),makeDevice(module,'stable')];
    if(!screens.some(s=>String(s)===String(initial.screen)))screens.push(initial.screen);
    screens.forEach(([w,h,r])=>by('size').add(new Option((r?'圆屏':w===h?'方屏':w>h?'横屏':'竖屏')+' · '+w+' × '+h)));
    by('size').selectedIndex=screens.findIndex(s=>String(s)===String(initial.screen));
    if(initial.palette)by('theme').add(new Option('方案配色'));
    by('theme').selectedIndex=initial.palette?3:initial.theme;
    mount();config(dead,jump);scene(1);devices.forEach(listen);
    new ResizeObserver(fit).observe(document.querySelector('.work'));
    window.addEventListener('resize',fit);
    window.addEventListener('blur',cancel);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel()});
    document.addEventListener('keydown',ev=>{if(ev.key==='Escape')cancel()});
    by('size').onchange=()=>{
        const next=by('size').selectedIndex;
        if(kind<0){
            const prior=screenSize;
            screenSize=screens[next];
            if(!points.every(p=>inside(...p))){
                screenSize=prior;by('size').selectedIndex=screens.indexOf(prior);
                message('原轨迹在目标屏幕上越界。已保留当前尺寸和轨迹，选择内置样例可重新生成。',true);
                return;
            }
            epoch++;mount();run();
            message('已保留原始像素坐标。换屏后，相同坐标可能落在其他控件上。');
        }else{mount();scene(kind)}
    };
    by('theme').onchange=()=>{const n=cursor;run();if(n!==points.length)seek(n)};
    by('axis').onchange=plot;
    by('paths').onchange=()=>devices.forEach(draw);
    by('step').oninput=ev=>seek(+ev.target.value);
    by('back').onclick=()=>seek(cursor-1);
    by('next').onclick=()=>seek(cursor+1);
    by('plot').onpointerdown=ev=>{
        const box=by('plot').getBoundingClientRect();
        seek(1+Math.round((ev.clientX-box.left-39)/Math.max(1,box.width-51)*(records.length-1)));
    };
    by('reset').onclick=()=>config(2,24);
    by('dead').oninput=ev=>config(+ev.target.value,jump);
    by('jump').oninput=ev=>{
        const n=+ev.target.value;
        config(dead,n<=dead&&n<jump?0:n);
    };
    [...by('modes').children].forEach((b,i)=>b.onclick=()=>config(...modes[i]));
    [...by('scenes').children].forEach((b,i)=>b.onclick=()=>scene(i));
    by('openCSV').onclick=()=>by('file').click();
    by('file').onchange=ev=>{const f=ev.target.files[0];ev.target.value='';upload(f)};
    by('saveCSV').onclick=()=>download('shore-touch-comparison.csv',csv(),'text/csv');
    by('saveRaw').onclick=()=>download('shore-touch.csv','x,y\n'+points.map(p=>p.join(',')).join('\n')+'\n','text/csv');
    by('saveConfig').onclick=()=>download('shore_filter_local.h',header(),'text/plain');
    by('legal').onclick=()=>{
        setText('licenses',new TextDecoder().decode(decode(legal)));
        by('license').showModal();
    };
    by('close').onclick=()=>by('license').close();
}
try{init()}catch(err){
    by('failure').hidden=false;
    setText('failure','无法启动触摸实验室。'+err.message);
}
