// SPDX-License-Identifier: MIT
'use strict';
const by=id=>document.getElementById(id);
const source='<!doctype html>\n'+document.documentElement.outerHTML;
const seed=by('initial').textContent,initial=JSON.parse(seed);
const screens=(@@SIZES@@).flatMap((group,i)=>group.map(([w,h])=>[w,h,+(i===3)]));
const decode=data=>Uint8Array.from(atob(data),c=>c.charCodeAt(0));
const binary='__COUNTDOWN_BYTES__',legal='__COUNTDOWN_LEGAL__';
const cv=by('screen'),ctx=cv.getContext('2d',{alpha:false});
let api,cfg,addr,pixels,finger=null,dirty=false;
let wake=0,stamp=0,speed=1,carry=0,previous='';
const info=i=>api.countdown_info(i);
const locked=()=>[1,2].includes(info(2));
const pad=n=>String(n).padStart(2,'0');
const time=n=>pad(Math.floor(n/60))+':'+pad(n%60);
const group=id=>[...by(id).children];
const fields=['mins','secs'];
const rates=[1,10,60];
@@PIXELS@@
function caption([w,h,r]){
    return (r?'圆屏':w===h?'方屏':w>h?'横屏':'竖屏')+' · '+w+' × '+h;
}
function fit(){
    if(!cfg)return;
    const pad=2*parseFloat(getComputedStyle(by('device')).paddingLeft);
    const [w,h]=cfg.screen;
    const scale=Math.max(.01,Math.min((by('stage').clientWidth-pad-29)/w,(by('stage').clientHeight-pad-32)/h,4));
    cv.style.width=Math.floor(w*scale)+'px';
    cv.style.height=Math.floor(h*scale)+'px';
    cv.style.imageRendering=scale>=2?'pixelated':'auto';
}

function setText(id,msg){
    if(by(id).textContent!==msg)by(id).textContent=msg;
}
function notice(text,warn=false){
    setText('notice',text);
    by('notice').classList.toggle('warn',warn);
}
function paint(force=true){
    clearTimeout(wake);
    const phase=info(2),draft=info(3),sec=draft||Math.ceil(info(1)/1000);
    const key=[phase,sec,draft,info(0)].join();
    if(force||previous!==key){
        previous=key;
        api.redraw();api.take_regions();
        rgb565Pixels(pixels,new Uint16Array(api.memory.buffer,addr,cv.width*cv.height));
        ctx.putImageData(pixels,0,0);
        cfg.seconds=info(0);
        setText('live',time(sec));
        setText('toggle',['开始','暂停','继续','再来一次'][phase]);
        const status=['沿外圈拖动设定分钟数，松手确认。','专注中 · 外圈显示剩余比例','已暂停 · 继续计时或复位重新设置','时间到 · 本次专注已结束'];
        setText('tip',draft?'松手确认 '+time(draft)+'，滑到圆心取消。':status[phase]);
        by('tip').classList.toggle('done',phase===3&&!draft);
        if(!dirty){
            by('mins').value=pad(Math.floor(cfg.seconds/60));
            by('secs').value=pad(cfg.seconds%60);
            notice(locked()?'复位后可修改时长和屏幕尺寸。':'可设 1 秒至 60 分钟。');
        }
        for(const id of [...fields,'applyTime','size'])by(id).disabled=locked();
        by('size').disabled=locked()||dirty;
        for(const b of group('modes')){
            b.disabled=locked();
            b.setAttribute('aria-pressed',Number(b.dataset.sec)===cfg.seconds);
        }
        by('add').disabled=cfg.seconds>=3600;
        for(const id of ['exportC','exportDemo'])by(id).disabled=dirty||!!draft;
        group('themes').forEach((b,i)=>b.setAttribute('aria-pressed',(cfg.palette?3:cfg.theme)===i));
        group('rates').forEach((b,i)=>b.setAttribute('aria-pressed',speed===rates[i]));
    }
    if(phase===1&&!document.hidden)
        wake=setTimeout(()=>{sync();paint(false)},Math.min(160,Math.max(16,Math.ceil(((info(1)-1)%1000+1)/speed))));
}
// Only a manually started session advances. Use elapsed time even after a suspended tab.
function sync(){
    const now=performance.now();
    if(info(2)===1){
        const elapsed=Math.min(3600100,(now-stamp)*speed+carry);
        const ms=Math.floor(elapsed);
        carry=elapsed-ms;
        if(ms)api.tick(ms);
    }
    stamp=now;
}
function cancel(){
    if(finger!==null){
        const id=finger;finger=null;
        if(cv.hasPointerCapture(id))cv.releasePointerCapture(id);
        api.cancel();paint();
    }
}
function mount(next){
    cancel();
    clearTimeout(wake);
    cfg={...next};dirty=false;carry=0;
    const [w,h,r]=cfg.screen;
    addr=api.countdown_boot(w,h,r,cfg.theme,cfg.seconds);
    if(!addr)throw Error('屏幕或时长超出范围');
    if(cfg.palette&&!api.palette(1,...cfg.palette))throw Error('方案配色超出范围');
    cv.width=w;cv.height=h;pixels=ctx.createImageData(w,h);
    by('device').classList.toggle('round',!!r);
    setText('caption',caption(cfg.screen));
    by('size').value=String(screens.findIndex(s=>String(s)===String(cfg.screen)));
    fit();paint();
}
function setTime(seconds){
    cancel();dirty=false;carry=0;
    api.countdown_set(seconds);
    paint();
}
function apply(){
    if(!fields.every(id=>/^\d{1,2}$/.test(by(id).value.trim()))){
        notice('请填写整数分钟和秒数。',true);return false;
    }
    const m=Number(by('mins').value),s=Number(by('secs').value);
    if(s>59||m*60+s<1||m*60+s>3600){
        notice('时长应为 00:01 至 60:00，秒数最多 59。',true);return false;
    }
    setTime(m*60+s);return true;
}
function act(index){
    cancel();
    if(index===0)dirty=false;
    if(dirty&&!apply())return;
    const running=info(2)===1;
    sync();
    if(!running||info(2)===1||index===0)api.countdown_key(index);
    if(index===0||info(2)===3)carry=0;
    paint();
}
function pointer(ev,down){
    const box=cv.getBoundingClientRect();
    const x=Math.floor((ev.clientX-box.left)*cv.width/box.width);
    const y=Math.floor((ev.clientY-box.top)*cv.height/box.height);
    sync();
    if(x<0||y<0||x>=cv.width||y>=cv.height){
        if(finger!==null)cancel();else api.cancel();
    }else api.touch(x,y,down);
    paint();
}
function download(name,body,type){
    const url=URL.createObjectURL(new Blob([body],{type}));
    const a=document.createElement('a');
    a.href=url;a.download=name;
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function header(){
    const colors=cfg.palette?.map(n=>'0x'+n.toString(16).padStart(6,'0')).join(', ');
    const make=colors?`const shore_palette_t colors = {${colors}};
    shore_countdown_t *timer = shore_countdown_create(parent, &c);
    if (timer)
        shore_countdown_palette(timer, &colors);
    return timer;`:'return shore_countdown_create(parent, &c);';
    return `// SPDX-License-Identifier: MIT
// ShoreUI 0.31.0. One-shot countdown, initially idle.
#pragma once
#include "shore_countdown.h"

static inline shore_countdown_t *shore_countdown_from_project(lv_obj_t *parent, shore_shape_t shape)
{
    const shore_countdown_config_t c = {shape, ${['SHORE_DEEP','SHORE_SAND','SHORE_OLED'][cfg.theme]}, ${cfg.seconds}};
    ${make}
}
`;
}
function init(){
    api=new WebAssembly.Instance(new WebAssembly.Module(decode(binary)),{}).exports;
    api._initialize();
    if(initial.palette){
        if(!Array.isArray(initial.palette)||initial.palette.length!==4||
            !initial.palette.every(n=>Number.isInteger(n)&&n>=0&&n<=0xffffff))throw Error('配色值无效');
        const b=document.createElement('button');
        b.textContent='方案';by('themes').append(b);
    }
    if(!screens.some(s=>String(s)===String(initial.screen)))screens.push(initial.screen);
    screens.forEach((s,i)=>by('size').add(new Option(caption(s),String(i))));
    mount(initial);
    new ResizeObserver(()=>{cancel();fit()}).observe(by('stage'));
    by('size').onchange=ev=>mount({...cfg,screen:screens[Number(ev.target.value)]});
    by('exactTime').onsubmit=ev=>{ev.preventDefault();apply()};
    for(const id of fields){
        by(id).onfocus=ev=>ev.target.select();
        by(id).oninput=()=>{dirty=true;paint();notice('按设定确认时长。')};
    }
    group('modes').forEach(b=>b.onclick=()=>setTime(Number(b.dataset.sec)));
    group('actions').forEach((b,i)=>b.onclick=()=>act(i));
    group('rates').forEach((b,i)=>b.onclick=()=>{sync();speed=rates[i];paint()});
    group('themes').forEach((b,i)=>b.onclick=()=>{
        cancel();
        if(i===3){
            if(api.palette(1,...initial.palette))cfg.palette=initial.palette;
        }else{
            api.countdown_theme(i);cfg.theme=i;delete cfg.palette;
        }
        paint();
    });
    cv.onpointerdown=ev=>{
        if(finger!==null||ev.button!==0)return;
        if(dirty&&!apply())return;
        ev.preventDefault();cv.focus({preventScroll:true});
        finger=ev.pointerId;cv.setPointerCapture(finger);pointer(ev,1);
    };
    cv.onpointermove=ev=>{if(ev.pointerId===finger)pointer(ev,1)};
    cv.onpointerup=ev=>{if(ev.pointerId===finger){finger=null;pointer(ev,0)}};
    cv.onpointercancel=cv.onlostpointercapture=ev=>{if(ev.pointerId===finger)cancel()};
    cv.oncontextmenu=ev=>ev.preventDefault();
    window.addEventListener('blur',cancel);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();sync();paint()});
    document.addEventListener('keydown',ev=>{
        if(by('legal').open||ev.altKey||ev.ctrlKey||ev.metaKey)return;
        if(ev.key==='Escape'){cancel();dirty=false;paint();return}
        if(ev.target.closest('input,select')||(ev.key===' '&&ev.target.closest('button')))return;
        const key=ev.key.toLowerCase(),idx=['r',' ','+'].indexOf(key);
        if(idx>=0){ev.preventDefault();if(!ev.repeat)act(idx);return}
        if(!locked()&&['arrowleft','arrowright'].includes(key)){
            ev.preventDefault();
            setTime(Math.max(1,Math.min(3600,cfg.seconds+(key==='arrowright'?60:-60))));
        }
    });
    by('exportC').onclick=()=>download('shore_countdown_local.h',header(),'text/plain;charset=utf-8');
    by('exportDemo').onclick=()=>download('ShoreUI-countdown.html',source.replace(seed,JSON.stringify(cfg)),'text/html;charset=utf-8');
    by('license').onclick=()=>{
        by('licenseText').textContent=new TextDecoder().decode(decode(legal));
        by('legal').showModal();
    };
    by('close').onclick=()=>by('legal').close();
}
try{init()}catch(err){
    by('error').hidden=false;
    by('error').textContent='启动失败。请使用支持 WebAssembly 的浏览器。'+err.message;
}
