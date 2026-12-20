// SPDX-License-Identifier: MIT
'use strict';
const by=id=>document.getElementById(id);
const source='<!doctype html>\n'+document.documentElement.outerHTML;
const seed=by('initial').textContent,initial=JSON.parse(seed);
const presets=[
    [160,320,5,235,1],[0,6000,100,2400,0],[-600,60,5,-125,1],
    [0,100,1,68,0],[-10000,10000,25,125,2]
];
const modes=['TEMP','RPM','GAIN','PERCENT','NUMBER'];
const captions=['目标温度','转速','增益','百分比','数值'],units=['°C','rpm','dB','%',''];
const tints=['#86e5cf','#96caff','#ffc08a','#c5b1ff','#87e8ef'];
const screens=(@@SIZES@@).flatMap((group,i)=>group.map(([w,h])=>[w,h,+(i===3)]));
const decode=data=>Uint8Array.from(atob(data),c=>c.charCodeAt(0));
const binary='__RULER_BYTES__',legal='__RULER_LEGAL__';
const cv=by('screen'),ctx=cv.getContext('2d',{alpha:false});
const inputs=['lo','hi','step','value'];
let api,cfg,addr,pixels,finger=null,dirty=false;
@@PIXELS@@
function caption([w,h,r]){
    return (r?'圆屏':w===h?'方屏':w>h?'横屏':'竖屏')+' · '+w+' × '+h;
}
function fixed(v){return (v/10**cfg.decimals).toFixed(cfg.decimals)}
function fit(){
    if(!cfg)return;
    const pad=2*parseFloat(getComputedStyle(by('device')).paddingLeft);
    const [w,h]=cfg.screen;
    const scale=Math.max(.01,Math.min((by('stage').clientWidth-pad-29)/w,(by('stage').clientHeight-pad-32)/h,4));
    cv.style.width=Math.floor(w*scale)+'px';
    cv.style.height=Math.floor(h*scale)+'px';
    cv.style.imageRendering=scale>=2?'pixelated':'auto';
}
function paint(){
    api.redraw();api.take_regions();
    rgb565Pixels(pixels,new Uint16Array(api.memory.buffer,addr,cv.width*cv.height));
    ctx.putImageData(pixels,0,0);
    cfg.value=api.ruler_info(0);
    const text=fixed(cfg.value)+(units[cfg.mode]?' '+units[cfg.mode]:'');
    if(by('live').textContent!==text)by('live').textContent=text;
    if(!dirty)by('value').value=fixed(cfg.value);
    cv.setAttribute('aria-valuenow',fixed(cfg.value));
    cv.setAttribute('aria-valuetext',text);
}
function cancel(){
    if(finger===null)return;
    const id=finger;finger=null;
    if(cv.hasPointerCapture(id))cv.releasePointerCapture(id);
    api.cancel();paint();
}
function notice(message,warning=false){
    by('notice').classList.toggle('warn',warning);
    by('notice').textContent=message;
}
function edited(flag){
    dirty=flag;
    by('exportDemo').disabled=by('exportC').disabled=dirty;
    if(flag)notice('应用后更新预览和导出内容。');
    else notice('共 '+((cfg.hi-cfg.lo)/cfg.step+1).toLocaleString('zh-CN')+' 个可选值，导出时保留当前读数。');
}
function mount(next,retainDraft=false){
    cancel();
    const [w,h,r]=next.screen;
    const resized=!cfg||String(cfg.screen)!==String(next.screen);
    if(resized){
        addr=api.boot(w,h,r);
        if(!addr)throw Error('屏幕尺寸超出模拟器范围。');
        cv.width=w;cv.height=h;
        pixels=ctx.createImageData(w,h);
    }
    if(!api.ruler_mount(next.theme,next.mode,next.lo,next.hi,next.step,next.value,next.decimals))
        throw Error('当前刻度配置无效。');
    cfg={...next};
    by('caption').textContent=caption(cfg.screen);
    by('device').classList.toggle('round',!!r);
    by('size').value=String(screens.findIndex(s=>String(s)===String(cfg.screen)));
    document.documentElement.style.setProperty('--a',tints[cfg.mode]);
    cv.setAttribute('aria-label',captions[cfg.mode]);
    cv.setAttribute('aria-valuemin',fixed(cfg.lo));
    cv.setAttribute('aria-valuemax',fixed(cfg.hi));
    for(const [id,key] of [['modes','mode'],['themes','theme']]){
        [...by(id).children].forEach((b,i)=>b.setAttribute('aria-pressed',i===cfg[key]));
    }
    if(!retainDraft){
        for(const id of inputs)by(id).value=fixed(cfg[id]);
        by('decimals').value=String(cfg.decimals);
        edited(false);
    }
    fit();paint();
}
function parseField(id,d){
    const raw=by(id).value.trim();
    const match=/^(-?)(\d{1,6})(?:\.(\d{1,2}))?$/.exec(raw);
    if(!match)throw Error('请输入十进制数，最多两位小数。');
    const fraction=match[3]||'';
    if(/[1-9]/.test(fraction.slice(d)))throw Error('数值的小数位超过设置，请调整精度。');
    const n=Number(match[2])*10**d+Number(fraction.slice(0,d).padEnd(d,'0'));
    const limit=id==='step'?199998:99999;
    if(n>limit)throw Error('当前精度下绝对值不能超过 '+(limit/10**d).toFixed(d)+'。');
    return match[1]?-n:n;
}
function apply(ev){
    ev.preventDefault();
    try{
        const decimals=Number(by('decimals').value);
        const [lo,hi,step,value]=inputs.map(id=>parseField(id,decimals));
        if(lo>=hi)throw Error('最大值需要大于最小值。');
        if(step<=0||(hi-lo)%step)throw Error('请用正步长等分整个范围。');
        if(value<lo||value>hi||(value-lo)%step)throw Error('当前值需要落在范围内的有效刻度上。');
        mount({...cfg,lo,hi,step,value,decimals});
    }catch(err){notice(err.message,true)}
}
function key(index){
    cancel();
    api.ruler_key(index);
    paint();
}
function pointer(ev,down){
    const r=cv.getBoundingClientRect();
    api.touch(Math.round((ev.clientX-r.x)*cv.width/r.width),Math.round((ev.clientY-r.y)*cv.height/r.height),down);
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
    '// ShoreUI 0.17.0. Units are fixed point with '+c.decimals+' decimal places.',
    '#pragma once','#include "shore_ruler.h"','',
    'static inline shore_ruler_t *shore_ruler_from_project(lv_obj_t *parent, shore_shape_t shape)',
    '{',
    '    const shore_ruler_config_t c = {',
    '        shape, SHORE_'+['DEEP','SAND','OLED'][c.theme]+', SHORE_RULER_'+modes[c.mode]+',',
    '        '+[c.lo,c.hi,c.step,c.value,c.decimals].join(', '),
    '    };',
    '    return shore_ruler_create(parent, &c);',
    '}',''].join('\n');
}
function init(){
    api=new WebAssembly.Instance(new WebAssembly.Module(decode(binary)),{}).exports;
    api._initialize();
    if(!screens.some(s=>String(s)===String(initial.screen)))screens.push(initial.screen);
    screens.forEach((s,i)=>by('size').add(new Option(caption(s),String(i))));
    mount(initial);
    new ResizeObserver(fit).observe(by('stage'));
    by('size').onchange=ev=>mount({...cfg,screen:screens[Number(ev.target.value)]},dirty);
    [...by('modes').children].forEach((b,i)=>b.onclick=()=>{
        const [lo,hi,step,value,decimals]=presets[i];
        mount({...cfg,mode:i,lo,hi,step,value,decimals});
    });
    [...by('themes').children].forEach((b,i)=>b.onclick=()=>mount({...cfg,theme:i},dirty));
    by('params').oninput=()=>edited(true);
    by('params').onsubmit=apply;
    by('reset').onclick=()=>mount(initial);
    cv.onpointerdown=ev=>{
        if(finger!==null||ev.button!==0)return;
        ev.preventDefault();cv.focus({preventScroll:true});
        finger=ev.pointerId;cv.setPointerCapture(finger);pointer(ev,1);
    };
    cv.onpointermove=ev=>{if(ev.pointerId===finger)pointer(ev,1)};
    cv.onpointerup=ev=>{if(ev.pointerId===finger){finger=null;pointer(ev,0)}};
    cv.onpointercancel=cv.onlostpointercapture=ev=>{if(ev.pointerId===finger)cancel()};
    cv.oncontextmenu=ev=>ev.preventDefault();
    window.addEventListener('blur',cancel);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel()});
    document.addEventListener('keydown',ev=>{
        if(by('legal').open||ev.target.closest('input,select')||ev.altKey||ev.metaKey||ev.ctrlKey)return;
        const index=['ArrowLeft','ArrowRight','ArrowDown','ArrowUp','Home','End'].indexOf(ev.key);
        if(index>=0){ev.preventDefault();key(index)}
    });
    by('exportC').onclick=()=>download('shore_ruler_local.h',header(cfg),'text/plain;charset=utf-8');
    by('exportDemo').onclick=()=>download('ShoreUI-ruler.html',source.replace(seed,JSON.stringify(cfg)),'text/html;charset=utf-8');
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
