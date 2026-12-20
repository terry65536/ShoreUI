// SPDX-License-Identifier: MIT
const sweepView=(()=>{
    const example=@@SWEEP_DEMO@@,dlg=by('sweepDialog'),select=by('swSize'),cv=by('swCanvas');
    let mod,m,ctx,frame,pointer=null,located=-1,saved=false,token=0;
    function paint(){
        m.api.redraw();m.api.take_regions();
        rgb565Pixels(frame,new Uint16Array(m.api.memory.buffer,m.ptr,m.w*m.h));
        ctx.putImageData(frame,0,0);
    }
    function resize(){
        if(!dlg.open||!m)return;
        const stage=cv.parentElement.parentElement;
        const factor=Math.min((stage.clientWidth-34)/m.w,(stage.clientHeight-30)/m.h);
        cv.style.width=Math.floor(m.w*factor)+'px';
        cv.style.height=Math.floor(m.h*factor)+'px';
    }
    function clearError(){by('swError').hidden=true}
    function locate(next){
        const pin=by('swPin'),missing=m.zones.filter(z=>z.state()===0);
        const current=m.zones[located];
        if(next||(current&&current.state()===1))
            located=(missing.find(z=>z.id>located)||missing[0])?.id??-1;
        const z=m.zones[located];
        pin.hidden=!z;
        if(z){
            pin.style.left=(z.x+.5)*100/m.w+'%';
            pin.style.top=(z.y+.5)*100/m.h+'%';
        }
        const where=z?(z.rim?'边缘':'内部')+' · ('+z.x+', '+z.y+')':
            m.info(0)===0?'轻点任意位置开始':missing.length?'按区域中心定位':'所有区域已测';
        setText('swWhere',where);
        by('swLocate').disabled=m.info(0)===0||!missing.length;
    }
    function update(){
        paint();
        const phase=m.info(0),idle=phase===0,done=phase===2;
        const count=m.info(1),total=m.info(2),missing=total-count;
        // Avoid rounding the last missing zone up to 100%.
        const percent=Math.round(count*1000/total)/10;
        setText('swHeading',idle?'准备巡检':done?(missing?'本轮已结束':'全部触达'):'巡检中');
        setText('swGridInfo',m.round?m.info(7)+' 环 + 中心':m.info(5)+' × '+m.info(6)+' 网格');
        setText('swPercent',percent+'%');by('swBar').style.width=count*100/total+'%';
        setText('swAll',count+' / '+total);setText('swEdge',m.info(3)+' / '+m.info(4));
        setText('swMiss',missing);
        by('swMoving').hidden=done;by('swMoving').parentElement.toggleAttribute('data-end',done);
        setText('swHint',idle?'在屏幕上轻点一次，再沿边缘和内部滑动。第一下只用于开始。':
            !done?'滑过的区域暂时变为橙色，松手后确认。长按中心 1.2 秒再松手可提前结束。':
            missing?'橙色叉号表示未记录到触点。可逐处定位，下一轮重点复测。':
            '本轮每个区域都有触点。可保存报告，并换一个方向再次检查。');
        select.disabled=!idle;
        by('swDemo').disabled=by('swLoad').disabled=phase===1;
        by('swNew').hidden=!done;
        by('swStop').hidden=done;setText('swStop',idle?'开始巡检':'结束巡检');
        by('swCSV').disabled=by('swExport').disabled=!done;
        cv.style.cursor=done?'default':'crosshair';
        locate(false);
    }
    function install(model,source){
        token++;m=model;pointer=null;located=-1;saved=!!source;
        clearError();setText('swSource',source||'本地模拟');
        if(select.options.length>screens.length)select.remove(screens.length);
        let idx=screens.findIndex(([w,h,r])=>w===m.w&&h===m.h&&r===m.round);
        if(idx<0){
            idx=screens.length;
            select.add(new Option((m.round?'圆屏':'自定义')+' · '+m.w+' × '+m.h));
        }
        select.selectedIndex=idx;
        cv.width=m.w;cv.height=m.h;
        by('swFrame').toggleAttribute('data-round',!!m.round);
        ctx=cv.getContext('2d');frame=ctx.createImageData(m.w,m.h);
        resize();update();
    }
    function mayReplace(){
        return saved||!m.info(1)||confirm('本轮还未保存。确认放弃当前巡检结果？');
    }
    function load(text,demo=false){
        const result=readSweep(text,mod,readLog);
        if(mayReplace())install(result.model,demo?'合成样例':result.source);
    }
    function cancel(){
        if(pointer===null)return;
        pointer=null;m.feed(0,0,0,2);update();
    }
    function finish(){
        token++;
        cancel();
        if(m&&m.info(0)===1){m.stop();update()}
    }
    function point(e){
        const box=cv.getBoundingClientRect();
        return [Math.floor((e.clientX-box.left)*m.w/box.width),Math.floor((e.clientY-box.top)*m.h/box.height)];
    }
    function move(e){
        if(pointer!==e.pointerId)return;
        const samples=e.getCoalescedEvents?.()||[];
        let dirty=0;
        for(const ev of [...samples,e]){
            const [x,y]=point(ev);
            if(m.api.sweep_zone(x,y)<0){cancel();return}
            dirty|=m.feed(Math.floor(performance.now()),x,y,1);
        }
        if(dirty)paint();
    }
    function start(module){
        mod=module;
        for(const opt of by('size').options)select.add(new Option(opt.text));
        select.selectedIndex=screens.findIndex(s=>String(s)==='240,240,1');
        by('sweepOpen').onclick=()=>{
            dlg.showModal();
            if(!m)install(sweepModel(mod,screens[select.selectedIndex]));
            else{resize();update()}
        };
        by('swClose').onclick=()=>{finish();dlg.close()};
        dlg.oncancel=finish;
        select.onchange=()=>{
            if(m.info(0)===0)install(sweepModel(mod,screens[select.selectedIndex]));
        };
        by('swNew').onclick=()=>{
            if(mayReplace())install(sweepModel(mod,[m.w,m.h,m.round]));
        };
        by('swStop').onclick=()=>{
            if(m.info(0)===0){token++;clearError();m.tap(m.w>>1,m.h>>1);update()}
            else finish();
        };
        by('swDemo').onclick=()=>load(example,true);
        by('swLocate').onclick=()=>locate(true);
        by('swExport').onclick=()=>{download('shore-sweep.log',m.report(),'text/plain');saved=true};
        by('swCSV').onclick=()=>download('shore-sweep.csv',m.csv(),'text/csv');
        by('swLoad').onclick=()=>by('swFile').click();
        by('swFile').onchange=async e=>{
            const file=e.target.files[0];e.target.value='';
            if(!file||m.info(0)===1||pointer!==null)return;
            const stamp=++token;
            try{
                if(file.size>524288)throw Error('文件不能超过 512 KiB。');
                const raw=await file.arrayBuffer();
                if(stamp!==token||!dlg.open)return;
                load(new TextDecoder('utf-8',{fatal:true}).decode(raw));
            }catch(err){
                if(stamp!==token)return;
                setText('swError',(err instanceof TypeError?'请选择 UTF-8 文件。':err.message)+' 已保留当前结果。');
                by('swError').hidden=false;
            }
        };
        dlg.onpointerdown=e=>{if(pointer!==null&&pointer!==e.pointerId)cancel()};
        cv.oncontextmenu=e=>e.preventDefault();
        cv.onpointerdown=e=>{
            if(pointer!==null){cancel();return}
            if(m.info(0)===2||e.button!==0||!e.isPrimary)return;
            e.preventDefault();token++;clearError();
            pointer=e.pointerId;cv.setPointerCapture(pointer);move(e);
        };
        cv.onpointermove=move;
        cv.onpointerup=e=>{
            if(pointer!==e.pointerId)return;
            if(m.api.sweep_zone(...point(e))<0){cancel();return}
            pointer=null;m.feed(Math.floor(performance.now()),0,0,0);update();
        };
        cv.onlostpointercapture=cv.onpointercancel=e=>{if(pointer===e.pointerId)cancel()};
        window.addEventListener('blur',cancel);
        window.addEventListener('resize',()=>{if(dlg.open){cancel();resize()}});
    }
    return {start};
})();
