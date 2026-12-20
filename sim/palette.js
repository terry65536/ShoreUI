// SPDX-License-Identifier: MIT
'use strict';
const by=id=>document.getElementById(id);
const source='<!doctype html>\n'+document.documentElement.outerHTML;
const seed=by('initial').textContent,initial=JSON.parse(seed);
const binary='__PALETTE_BYTES__',legal='__PALETTE_LEGAL__';
const decode=data=>Uint8Array.from(atob(data),c=>c.charCodeAt(0));
const sizes=(@@SIZES@@).flatMap((list,i)=>list.map(([w,h])=>[w,h,+(i===3)]));
const roles=['底色','文字','主色','标记'];
const presets=[
 ['暮湾',0x171932,0xf4f3ff,0xa49dff,0xffb882],
 ['松石',0x092d33,0xe7fcf4,0x6be6bb,0xffcd76],
 ['杏仁',0xfff3de,0x302439,0x007667,0xab413b],
 ['霓虹',0x030512,0xf5fbff,0x42ddff,0xff80b9]
];
const names=['触屏桌面','温度曲线','刻度尺','数字键盘','灯光','海岸','三项总览','同刻对照','取色盘','滚轮调时'];
const hex=n=>n.toString(16).padStart(6,'0').toUpperCase();
const css=n=>'#'+hex(n);
const same=(a,b)=>a.every((v,i)=>v===b[i]);
let mod,colors=initial.colors.slice(),screens=initial.screens.map(s=>s.slice());
let picker,editing=-1,history=[],future=[],devices=[],dirty=new Set();
const series=[184,186,192,200,202,197,194,193,190,188,194,206,211,215,209,204,206,219,223,230,231,227,224,222,216,208,216,230,235,237,241,244,249,260,262,258,246,238,231,234,240,249,253,255,249,243,242,246];
@@PIXELS@@
function mountMode(e,mode){
    e.set(1062,60,0,0);e.style(0,0,1);
    function data(k){
        const values=new Int16Array(e.memory.buffer,e.meter_data(),series.length);
        series.forEach((n,i)=>values[i]=k===0?n:k===1?792-n:430-i-Math.round(Math.sin(i*.52)*4));
    }
    if(mode===5)return true;
    if(mode===9)return e.wheel_open();
    if(mode===2||mode===3)return e.ruler_mount(0,0,160,320,5,235,1)&&(mode===2||e.keypad_open());
    if(mode===4)return e.light_set(68,4000,1,0);
    if(mode===8)return e.picker_mount(0,1720,704,918,0xff886b,0xffd07e,0x50e5cf,0xb19dff);
    data(0);
    if(mode===1)return e.meter_slots(0,0,480,5,series.length)&&e.meter_pick(34);
    if(!e.desk_open(0,0,480,5,series.length,series.length-1,0,68,4000,1,0))return false;
    if(mode===0)return true;
    for(const k of [1,2]){
        data(k);
        if(!e.desk_add(k,0,480,5,series.length,series.length-1,0))return false;
    }
    return e.desk_show(mode===6?4:5);
}
function notice(text,warn=false){
    by('notice').textContent=text;
    by('notice').classList.toggle('warn',warn);
}
class Device {
    constructor(canvas,modal=false){
        this.cv=canvas;this.modal=modal;
        this.ctx=canvas.getContext('2d',{alpha:false});
        this.api=new WebAssembly.Instance(mod,{}).exports;
        this.api._initialize();
        this.finger=null;
        canvas.onpointerdown=ev=>{
            if(this.finger!==null||ev.button!==0)return;
            ev.preventDefault();canvas.focus({preventScroll:true});
            this.finger=ev.pointerId;
            this.start=performance.now();
            canvas.setPointerCapture(ev.pointerId);this.send(ev,1);
        };
        canvas.onpointermove=ev=>{if(this.finger===ev.pointerId)this.send(ev,1)};
        canvas.onpointerup=ev=>{if(this.finger===ev.pointerId){this.finger=null;this.send(ev,0)}};
        canvas.onpointercancel=canvas.onlostpointercapture=ev=>{if(this.finger===ev.pointerId)this.cancel()};
        canvas.oncontextmenu=ev=>ev.preventDefault();
        canvas.onkeydown=ev=>{
            if(ev.altKey||ev.ctrlKey||ev.metaKey||this.finger!==null)return;
            const arrows=['ArrowLeft','ArrowRight','ArrowDown','ArrowUp','Home','End'].indexOf(ev.key);
            const e=this.api;
            if(e.wheel_info(0)>=0){
                const i=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter','Escape'].indexOf(ev.key);
                if(i<0)return;
                e.wheel_key(i);
            }else if(this.mode===2||this.mode===3){
                const key=({Enter:10,Escape:27,Delete:127,Backspace:8})[ev.key]||
                     (/^[0-9.+-]$/.test(ev.key)?ev.key.charCodeAt(0):0);
                if(e.keypad_info(0)>=0&&key)e.keypad_press(key);
                else if(key===10)e.keypad_open();
                else if(arrows>=0)e.ruler_key(arrows);
                else return;
            }else if(this.mode===8){
                const i=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','1','2','3','4'].indexOf(ev.key);
                if(i<0)return;
                e.picker_key(i);
            }else if(this.mode===1&&arrows>=0){
                const i=e.meter_info(1),last=e.meter_info(0)-1;
                e.meter_pick(arrows===4?0:arrows===5?last:Math.max(0,Math.min(last,i+(arrows%2?1:-1))));
            }else return;
            ev.preventDefault();this.paint();
        };
    }
    mount([mode,w,h,r]){
        this.cancel();
        const cv=this.cv,e=this.api;
        this.mode=mode;
        this.addr=e.boot(w,h,r);
        if(!this.addr||!mountMode(e,mode))throw Error('预览启动失败');
        cv.width=w;cv.height=h;
        cv.setAttribute('aria-label',names[mode]+' '+w+' × '+h);
        this.pixels=this.ctx.createImageData(w,h);
        if(!this.modal){
            cv.parentElement.classList.toggle('round',!!r);
            cv.classList.toggle('circle',!!r);
            this.fit();this.theme();
        }
    }
    fit(){
        const cv=this.cv,frame=cv.parentElement,box=frame.parentElement;
        const pad=2*parseFloat(getComputedStyle(frame).paddingLeft);
        const k=Math.max(.01,Math.min((box.clientWidth-pad-26)/cv.width,(box.clientHeight-pad-30)/cv.height,3));
        cv.style.width=Math.floor(cv.width*k)+'px';
        cv.style.height=Math.floor(cv.height*k)+'px';
        cv.style.imageRendering=k>=2?'pixelated':'auto';
    }
    send(ev,down){
        const cv=this.cv,e=this.api,r=cv.getBoundingClientRect();
        const x=Math.floor((ev.clientX-r.x)*cv.width/r.width),y=Math.floor((ev.clientY-r.y)*cv.height/r.height);
        if(!down){
            e.touch(x,y,1);
            e.tick(Math.min(10000,Math.floor(performance.now()-this.start)));
        }
        e.touch(x,y,down);this.paint();
    }
    cancel(){
        if(this.finger===null)return;
        const id=this.finger;this.finger=null;
        if(this.cv.hasPointerCapture(id))this.cv.releasePointerCapture(id);
        this.api.cancel();this.paint();
    }
    theme(){
        this.cancel();
        if(!this.api.palette(1,...colors))throw Error('配色未能应用');
        this.paint();
    }
    paint(){
        const e=this.api,cv=this.cv;
        e.redraw();e.take_regions();
        rgb565Pixels(this.pixels,new Uint16Array(e.memory.buffer,this.addr,cv.width*cv.height));
        this.ctx.putImageData(this.pixels,0,0);
        if(this.modal)by('chosen').textContent=css(e.picker_info(3));
    }
}

function luminance(c){
    const channel=v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
    const r=c>>19,g=c>>10&63,b=c>>3&31;
    return .2126*channel(((r<<3)|(r>>2))/255)+.7152*channel(((g<<2)|(g>>4))/255)+
        .0722*channel(((b<<3)|(b>>2))/255);
}
function ratio(a,b){
    const x=luminance(a),y=luminance(b);
    return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
const target=i=>i===1?4.5:3;
function improve(rgb,i){
    if(!i||ratio(rgb,colors[0])>=target(i))return rgb;
    const end=ratio(0,colors[0])>ratio(0xffffff,colors[0])?0:255;
    for(let t=1;t<=255;t++){
        const lerp=n=>Math.round(((n&255)*(255-t)+t*end)/255);
        const c=(lerp(rgb>>16)<<16)|(lerp(rgb>>8)<<8)|lerp(rgb);
        if(ratio(c,colors[0])>=target(i))return c;
    }
    return rgb;
}
function reflect(){
    let count=0;
    colors.forEach((n,i)=>{
        const input=by('hex'+i),out=by('ratio'+i);
        if(!dirty.has(i))input.value=css(n);
        by('sw'+i).style.backgroundColor=css(n);
        by('sw'+i).title='调整'+roles[i]+' '+css(n);
        if(i){
            const q=ratio(colors[0],n),bad=q<target(i);
            if(!bad)count++;
            out.classList.toggle('low',bad);
            out.textContent=q.toFixed(2)+'×';
            out.title=bad?'对比度偏低':'达到建议值';
        }else out.textContent='—';
    });
    [...by('presets').children].forEach((b,i)=>b.setAttribute('aria-pressed',same(colors,presets[i].slice(1))));
    by('score').textContent=count===3?'三项对比度均达到建议值':(3-count)+' 项低于建议值';
    by('score').classList.toggle('warn',count!==3);
    by('fix').disabled=count===3||!!dirty.size;
    by('undo').disabled=!history.length;
    by('redo').disabled=!future.length;
    by('usePalette').disabled=by('exportDemo').disabled=by('exportC').disabled=by('save').disabled=!!dirty.size;
}
function clean(){
    for(const i of dirty)by('hex'+i).removeAttribute('aria-invalid');
    dirty.clear();
}
function commit(next,record=true){
    clean();
    if(!same(next,colors)){
        if(record){
            history.push(colors.slice());
            if(history.length>64)history.shift();
            future=[];
        }
        colors=next.slice();
        devices.forEach(d=>d.theme());
    }
    reflect();notice('可在屏幕上试用，导出时保留当前配色。');
}
function assign(i,rgb){
    const next=colors.slice();next[i]=rgb;
    commit(next);
}
function choose(i){
    editing=i;
    if(!picker)picker=new Device(by('wheel'),true);
    picker.mount([8,480,320,0]);
    picker.api.picker_mount(0,1720,700,900,...colors);
    picker.api.picker_rgb(colors[i]);picker.paint();
    by('colorTitle').textContent='调整'+roles[i];
    by('choose').showModal();by('wheel').focus({preventScroll:true});
}
function controls(){
    presets.forEach(([name,...inks])=>{
        const b=document.createElement('button');
        b.innerHTML='<span class="strip">'+[0,2,3,1].map(i=>'<i style="background:'+css(inks[i])+'"></i>').join('')+'</span>'+name;
        b.onclick=()=>commit(inks);
        by('presets').append(b);
    });
    roles.forEach((name,i)=>{
        const f=document.createElement('div');f.className='field';
        f.innerHTML='<button class="swatch" id="sw'+i+'" aria-label="调整'+name+'"></button>'+
            '<label for="hex'+i+'">'+name+'</label><input id="hex'+i+'" maxlength="16" spellcheck="false" autocomplete="off">'+
            '<output aria-label="'+name+'与底色对比度" id="ratio'+i+'"></output>';
        by('fields').append(f);
        by('sw'+i).onclick=()=>choose(i);
        const el=by('hex'+i);
        el.onfocus=()=>el.select();
        el.oninput=()=>{
            const raw=el.value.trim();
            if(/^#?[0-9a-f]{6}$/i.test(raw)){
                assign(i,parseInt(raw.replace('#',''),16));el.select();
            }else{
                dirty.add(i);el.setAttribute('aria-invalid',true);reflect();
                notice('请输入 6 位 HEX 色值，按 Esc 还原。',true);
            }
        };
        el.onkeydown=ev=>{
            if(ev.key==='Escape'){
                ev.preventDefault();commit(colors);el.select();
            }
            if(ev.key==='Enter'&&!dirty.has(i))el.blur();
        };
    });
    by('apply').onclick=()=>{
        picker.cancel();
        assign(editing,picker.api.picker_info(3));
        by('choose').close();
    };
    by('cancel').onclick=()=>by('choose').close();
    by('choose').onclose=()=>{picker.cancel();editing=-1};
    by('fix').onclick=()=>commit(colors.map(improve));
    by('undo').onclick=()=>{if(history.length){future.push(colors.slice());commit(history.pop(),false)}};
    by('redo').onclick=()=>{if(future.length){history.push(colors.slice());commit(future.pop(),false)}};
}
function caption([w,h,r]){
    return (r?'圆屏':w===h?'方屏':w>h?'横屏':'竖屏')+' · '+w+'×'+h;
}
function sync(i){
    const s=screens[i];
    by('mode'+i).value=String(s[0]);
    by('size'+i).value=String(sizes.findIndex(entry=>same(entry,s.slice(1))));
    devices[i].mount(s);
}
function setupScreen(i){
    const card=document.createElement('div');card.className='device';
    card.innerHTML='<div class="selects"><select id="mode'+i+'" aria-label="预览 '+(i+1)+' 控件"></select>'+
        '<select id="size'+i+'" class="size" aria-label="预览 '+(i+1)+' 尺寸"></select></div>'+
        '<div class="pad"><div class="frame"><canvas id="screen'+i+'" tabindex="0"></canvas></div></div>';
    by('devices').append(card);
    const mode=by('mode'+i),size=by('size'+i);
    names.forEach((n,j)=>mode.add(new Option(n,j)));
    sizes.forEach((s,j)=>size.add(new Option(caption(s),j)));
    mode.onchange=size.onchange=()=>{
        screens[i]=[Number(mode.value),...sizes[Number(size.value)]];sync(i);
    };
    const d=new Device(by('screen'+i));
    devices.push(d);
    sync(i);
    new ResizeObserver(()=>d.fit()).observe(card.querySelector('.pad'));
}

function download(name,body,type){
    const url=URL.createObjectURL(new Blob([body],{type}));
    const a=document.createElement('a');
    a.href=url;a.download=name;
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function header(){
    return ['// SPDX-License-Identifier: MIT','// ShoreUI 0.27.0. RGB888 panel, text, accent, marker.',
      '#pragma once','#include "shore_palette.h"','',
      'static const shore_palette_t shore_project_palette = {',
      '    '+colors.map(c=>'0x'+hex(c)).join(', '),
      '};',''].join('\n');
}
async function loadFile(file){
    if(!file)return;
    try{
        if(file.size>2048)throw Error();
        const data=JSON.parse(await file.text());
        if(!data||data.format!=='shore-palette/1'||Object.keys(data).length!==2||
           !Array.isArray(data.colors)||data.colors.length!==4||
           !data.colors.every(c=>typeof c==='string'&&/^#[0-9A-Fa-f]{6}$/.test(c)))throw Error();
        commit(data.colors.map(c=>parseInt(c.slice(1),16)));
        notice('配色已载入，可撤销。');
    }catch(err){notice('未载入。请选择有效的 ShoreUI 配色 JSON，最多 2 KiB。',true)}
}
function init(){
    mod=new WebAssembly.Module(decode(binary));
    if(initial.embedded&&parent!==window){
        by('usePalette').hidden=false;
        by('exportC').classList.remove('primary');
        by('usePalette').onclick=()=>{
            if(!dirty.size)parent.postMessage({type:'shore-apply-palette',colors},'*');
        };
    }
    for(const s of screens)if(!sizes.some(x=>same(x,s.slice(1))))sizes.push(s.slice(1));
    controls();
    screens.forEach((_,i)=>setupScreen(i));
    reflect();notice('可在屏幕上试用，导出时保留当前配色。');
    by('reset').onclick=()=>{
        commit(initial.colors);
        screens=initial.screens.map(s=>s.slice());
        screens.forEach((_,i)=>sync(i));
    };
    by('save').onclick=()=>download('ShoreUI.palette.json',
        JSON.stringify({format:'shore-palette/1',colors:colors.map(css)},null,2)+'\n','application/json');
    by('import').onclick=()=>by('file').click();
    by('file').onchange=ev=>{const file=ev.target.files[0];ev.target.value='';loadFile(file)};
    by('exportC').onclick=()=>download('shore_palette_local.h',header(),'text/plain;charset=utf-8');
    by('exportDemo').onclick=()=>download('ShoreUI-palette.html',
        source.replace(seed,JSON.stringify({colors,screens})),'text/html;charset=utf-8');
    by('license').onclick=()=>{
        by('licenseText').textContent=new TextDecoder().decode(decode(legal));
        by('legal').showModal();
    };
    by('close').onclick=()=>by('legal').close();
    function cancel(){devices.forEach(d=>d.cancel());if(picker)picker.cancel()}
    window.addEventListener('blur',cancel);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel()});
}
try{init()}catch(err){
    by('error').hidden=false;
    by('error').textContent='启动失败。请使用支持 WebAssembly 的浏览器。'+err.message;
}
