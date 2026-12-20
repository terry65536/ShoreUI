// SPDX-License-Identifier: MIT
'use strict';
const by=id=>document.getElementById(id);
const source='<!doctype html>\n'+document.documentElement.outerHTML;
const seed=by('initial').textContent,initial=JSON.parse(seed);
const screens=(@@SIZES@@).flatMap((group,i)=>group.map(([w,h])=>[w,h,+(i===3)]));
const decode=data=>Uint8Array.from(atob(data),c=>c.charCodeAt(0));
const binary='__PICKER_BYTES__',legal='__PICKER_LEGAL__';
const cv=by('screen'),ctx=cv.getContext('2d',{alpha:false});
const hex=(n,len=6)=>n.toString(16).toUpperCase().padStart(len,'0');
const css=n=>'#'+hex(n);
const channels=c=>[c>>16,c>>8&255,c&255];
const info=i=>api.picker_info(i);
const slotBtns=[...by('slots').children];
let api,cfg,addr,pixels,finger=null,started=0,storing=false,dirty=false;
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
function notice(message,warning=false){
    by('notice').classList.toggle('warn',warning);
    if(by('notice').textContent!==message)by('notice').textContent=message;
}
function showStore(active){
    storing=active;
    by('save').setAttribute('aria-pressed',active);
    by('save').textContent=active?'取消存入':'存入色板';
    notice(active?'请点左侧色块，替换该位置的颜色。':'色板随演示与 C 头文件一起保存。');
}
function edit(active){
    dirty=active;
    by('exportDemo').disabled=by('exportC').disabled=active;
    if(active)notice('输入 6 位十六进制颜色，按 Enter 应用。');
}
function swatch(id,c){
    const [r,g,b]=channels(c);
    by(id).style.background=css(c);
    by(id).style.color=r*299+g*587+b*114>143000?'#07131f':'#fff';
}
function paint(){
    api.redraw();api.take_regions();
    rgb565Pixels(pixels,new Uint16Array(api.memory.buffer,addr,cv.width*cv.height));
    ctx.putImageData(pixels,0,0);
    cfg.hsv=[info(0),info(1),info(2)];
    cfg.slots=slotBtns.map((_,i)=>info(10+i));
    const c=info(3),packed=info(4),[h,s,v]=cfg.hsv;
    const reduced=(Math.round((packed>>11)*255/31)<<16)|
        (Math.round((packed>>5&63)*255/63)<<8)|Math.round((packed&31)*255/31);
    swatch('sample',c);swatch('panel',reduced);
    by('raw').textContent=css(c);
    by('packed').textContent='0x'+hex(packed,4);
    by('panel').title='RGB565 展开为 '+css(reduced);
    by('live').textContent='RGB '+channels(c).join(' · ');
    if(!dirty)by('hex').value=css(c);
    cv.setAttribute('aria-label','取色盘，当前颜色 '+css(c));
    by('hue').value=h;by('sat').value=s;by('val').value=v;
    by('hVal').textContent=(h/10).toFixed(1)+'°';
    by('sVal').textContent=(s/10).toFixed(1)+'%';
    by('vVal').textContent=(v/10).toFixed(1)+'%';
    const full='hsl('+(h/10)+' 100% 50%)',bright='hsl('+(h/10)+' '+(s?100:0)+'% '+(100-s/20)+'%)';
    by('sat').style.background='linear-gradient(90deg,#fff,'+full+')';
    by('val').style.background='linear-gradient(90deg,#000,'+bright+')';
    slotBtns.forEach((b,i)=>{
        b.style.backgroundColor=css(cfg.slots[i]);
        b.title='常用色 '+(i+1)+' · '+css(cfg.slots[i]);
        b.setAttribute('aria-label',b.title);
    });
}
function cancel(){
    if(finger===null)return;
    const id=finger;finger=null;
    if(cv.hasPointerCapture(id))cv.releasePointerCapture(id);
    api.cancel();paint();
}
function mount(next){
    cancel();
    const [w,h,r]=next.screen;
    if(!cfg||String(next.screen)!==String(cfg.screen)){
        addr=api.boot(w,h,r);
        if(!addr)throw Error('屏幕超出模拟器范围。');
        cv.width=w;cv.height=h;
        pixels=ctx.createImageData(w,h);
    }
    if(!api.picker_mount(next.theme,...next.hsv,...next.slots))throw Error('颜色配置无效。');
    cfg={...next};
    by('caption').textContent=caption(cfg.screen);
    by('device').classList.toggle('round',!!r);
    by('size').value=String(screens.findIndex(s=>String(s)===String(cfg.screen)));
    [...by('themes').children].forEach((b,i)=>b.setAttribute('aria-pressed',i===cfg.theme));
    showStore(false);fit();paint();
}
function pointer(ev,down){
    const r=cv.getBoundingClientRect(),before=info(6);
    const x=Math.floor((ev.clientX-r.x)*cv.width/r.width);
    const y=Math.floor((ev.clientY-r.y)*cv.height/r.height);
    if(!down){
        // Move first so that sliding out cancels a pending swatch hold.
        api.touch(x,y,1);
        api.tick(Math.min(10000,Math.floor(performance.now()-started)));
    }
    api.touch(x,y,down);
    if(info(6)!==before)notice('已将 '+css(info(3))+' 存入色板。');
    paint();
}
function download(name,body,type){
    const url=URL.createObjectURL(new Blob([body],{type}));
    const a=document.createElement('a');
    a.href=url;a.download=name;
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function header(c){
    return ['// SPDX-License-Identifier: MIT',
    '// ShoreUI 0.23.0. Hue in tenths of degrees, saturation and value in tenths of percent.',
    '#pragma once','#include "shore_picker.h"','',
    'static inline shore_picker_t *shore_picker_from_project(lv_obj_t *parent, shore_shape_t shape)',
    '{',
    '    const shore_picker_config_t c = {',
    '        shape, SHORE_'+['DEEP','SAND','OLED'][c.theme]+',',
    '        {'+c.hsv.join(', ')+'},',
    '        {'+c.slots.map(v=>'0x'+hex(v)).join(', ')+'}',
    '    };',
    '    return shore_picker_create(parent, &c);',
    '}',''].join('\n');
}

function init(){
    api=new WebAssembly.Instance(new WebAssembly.Module(decode(binary)),{}).exports;
    api._initialize();
    if(!screens.some(s=>String(s)===String(initial.screen)))screens.push(initial.screen);
    screens.forEach((s,i)=>by('size').add(new Option(caption(s),String(i))));
    mount(initial);
    new ResizeObserver(fit).observe(by('stage'));
    by('size').onchange=ev=>mount({...cfg,screen:screens[Number(ev.target.value)]});
    [...by('themes').children].forEach((b,i)=>b.onclick=()=>mount({...cfg,theme:i}));
    by('hex').oninput=()=>{showStore(false);edit(true)};
    by('hex').onkeydown=ev=>{
        if(ev.key==='Escape'){ev.preventDefault();edit(false);showStore(false);paint()}
        if(ev.key==='Enter'&&!ev.isComposing){ev.preventDefault();by('apply').click()}
    };
    by('apply').onclick=()=>{
        const value=by('hex').value.trim();
        if(!/^#?[a-f0-9]{6}$/i.test(value)){
            notice('需要 6 位十六进制颜色，例如 #45EAD4。',true);return;
        }
        cancel();edit(false);showStore(false);
        api.picker_rgb(parseInt(value.replace('#',''),16));paint();
    };
    by('reset').onclick=()=>{edit(false);mount(initial)};
    const controls=['hue','sat','val'];
    for(const id of controls)by(id).oninput=()=>{
        cancel();edit(false);showStore(false);
        api.picker_set(...controls.map(k=>Number(by(k).value)));paint();
    };
    by('save').onclick=()=>{cancel();edit(false);showStore(!storing);paint()};
    slotBtns.forEach((b,i)=>b.onclick=()=>{
        const write=storing;
        cancel();edit(false);showStore(false);
        api.picker_slot(i,+write);paint();
        if(write)notice('已将 '+css(info(3))+' 存入第 '+(i+1)+' 个色块。');
    });
    cv.onpointerdown=ev=>{
        if(finger!==null||ev.button!==0)return;
        ev.preventDefault();cv.focus({preventScroll:true});edit(false);showStore(false);
        finger=ev.pointerId;started=performance.now();cv.setPointerCapture(finger);pointer(ev,1);
    };
    cv.onpointermove=ev=>{if(ev.pointerId===finger)pointer(ev,1)};
    cv.onpointerup=ev=>{if(ev.pointerId===finger){finger=null;pointer(ev,0)}};
    cv.onpointercancel=cv.onlostpointercapture=ev=>{if(ev.pointerId===finger)cancel()};
    cv.oncontextmenu=ev=>ev.preventDefault();
    window.addEventListener('blur',cancel);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel()});
    document.addEventListener('keydown',ev=>{
        if(by('legal').open||ev.target.closest('input,select')||ev.altKey||ev.metaKey||ev.ctrlKey)return;
        if(storing&&ev.key==='Escape'){ev.preventDefault();showStore(false);return}
        const i=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','1','2','3','4'].indexOf(ev.key);
        if(i>=0){ev.preventDefault();cancel();edit(false);showStore(false);api.picker_key(i);paint()}
    });
    by('exportC').onclick=()=>download('shore_picker_local.h',header(cfg),'text/plain;charset=utf-8');
    by('exportDemo').onclick=()=>download('ShoreUI-picker.html',source.replace(seed,JSON.stringify(cfg)),'text/html;charset=utf-8');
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
