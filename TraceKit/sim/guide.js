// SPDX-License-Identifier: MIT
const guideView=(()=>{
    const dlg=by('guideDialog'),cv=by('guideCanvas'),select=by('guideSize');
    const steps=Array.from({length:12},()=>document.createElement('i'));
    const info=k=>api.guide_info(k);
    let api,ptr,ctx,frame,log='',last=null,touch=null,applied=false,saved=false;
    function resize(){
        if(!dlg.open||!ptr)return;
        const narrow=matchMedia('(max-width:740px)').matches;
        const box=cv.parentElement,room=box.clientWidth-36;
        const scale=Math.min(room/cv.width,(narrow?Math.min(295,innerHeight*.33):278)/cv.height);
        cv.style.width=Math.max(1,Math.floor(cv.width*scale))+'px';
        cv.style.height=Math.max(1,Math.floor(cv.height*scale))+'px';
    }
    function paint(){
        api.redraw();api.take_regions();
        rgb565Pixels(frame,new Uint16Array(api.memory.buffer,ptr,cv.width*cv.height));
        ctx.putImageData(frame,0,0);
    }
    function update(){
        paint();
        const phase=info(0),n=info(1),hold=info(7),end=phase>=3;
        const mode=phase===0?'准备采样':end?'本轮结束':n<8?'标定组 · 01 – 08':'验证组 · 09 – 12';
        setText('guideCount',String(n).padStart(2,'0')+' / 12');
        setText('guideGroup',mode);
        steps.forEach((bar,i)=>bar.className=i<n?'done':i===n&&phase===1?'current':'');
        let prompt='点击圆靶开始',hint='依次完成 12 次轻点或长按。前 8 次用于标定，后 4 次独立验证。';
        if(phase===1){
            prompt=hold?'长按圆靶':'轻点圆靶';
            hint=info(8)?'这一次没有记入。请松开手指，再从圆靶内开始。':
                hold?'在橙色圆靶上自然长按，然后松开。':'在绿色圆靶上快速点一下，然后松开。';
        }else if(end){
            prompt=phase===3?'采样完成':phase===4?'已停止':'写入失败';
            hint=n?'已保留 '+n+' 条记录。'+(applied?'可在批量标定中复核。':'可下载带标注的日志，或直接送入批量标定。'):'没有已完成的记录。可手动开始新一轮。';
        }
        by('guideLive').toggleAttribute('data-long',phase===1&&!!hold);
        setText('guidePrompt',prompt);setText('guideHint',hint);
        setText('guideLast',last?(last.guide.intent==='long'?'长按':'轻点')+' · '+last.end+' ms · '+last.n+' 点':'尚未采集');
        select.disabled=phase!==0;
        by('guideStop').hidden=end;
        by('guideReset').hidden=!end;
        by('guideDownload').disabled=!n||!end;
        by('guideApply').disabled=!n||!end||applied;
    }
    function boot(){
        const [w,h,r]=screens[select.selectedIndex];
        ptr=api.guide_boot(w,h,r);
        if(!ptr)throw Error('无法初始化采样屏幕');
        cv.width=w;cv.height=h;cv.toggleAttribute('data-round',!!r);
        ctx=cv.getContext('2d');frame=ctx.createImageData(w,h);
        log='';last=touch=null;saved=applied=false;
        resize();update();
    }
    function commit(){
        const addr=api.guide_flush(1);
        if(!addr)return;
        const raw=new Uint8Array(api.memory.buffer,addr,16384);
        log+=new TextDecoder().decode(raw.subarray(0,raw.indexOf(0)));
        last=readLog(log).at(-1);
    }
    function cancel(){
        if(!touch)return;
        touch=null;
        api.guide_feed(0,0,0,2);update();
    }
    function stop(){
        cancel();
        if(ptr&&info(0)<2){api.guide_feed(0,0,0,3);update()}
    }
    function point(e){
        const box=cv.getBoundingClientRect();
        return [Math.floor((e.clientX-box.left)*cv.width/box.width),
                Math.floor((e.clientY-box.top)*cv.height/box.height)];
    }
    function valid([x,y]){
        return x>=0&&x<cv.width&&y>=0&&y<cv.height&&(!cv.hasAttribute('data-round')||
            (2*x+1-cv.width)**2+(2*y+1-cv.height)**2<=cv.width**2);
    }
    // Reconstruct held positions only on incoming pointer events. No timer.
    // The 513th sample trips the same overflow guard as the board.
    function advance(e,release){
        if(!touch||touch.id!==e.pointerId)return;
        const pos=point(e);
        if(!valid(pos)){cancel();return}
        const t=Math.max(0,Math.round(performance.now()-touch.start));
        for(;touch.next<t&&touch.next<=10240;touch.next+=20)
            api.guide_feed(touch.next,...touch.pos,1);
        // Start and Stop must be released on the button, even for a fast swipe.
        if(release&&(info(0)===0||!info(9)))api.guide_feed(t,...pos,1);
        touch.pos=pos;
        if(release){
            touch=null;
            if(api.guide_feed(t,0,0,0)&&info(0)===2)commit();
            update();
        }
    }
    function start(module){
        by('guideSteps').replaceChildren(...steps);
        for(const opt of by('size').options)select.add(new Option(opt.text));
        select.selectedIndex=screens.findIndex(s=>String(s)==='320,240,0');
        by('guideOpen').onclick=()=>{
            if(!api){
                api=new WebAssembly.Instance(module,{}).exports;api._initialize();
            }
            dlg.showModal();
            if(!ptr||info(0)===4&&!info(1))boot();
            else{resize();update()}
        };
        select.onchange=()=>{if(!info(0))boot()};
        by('guideStop').onclick=stop;
        by('guideReset').onclick=()=>{
            if(log&&!saved&&!applied&&!confirm('本轮尚未保存。确认放弃这些记录并开始新一轮？'))return;
            boot();
        };
        by('guideDownload').onclick=()=>{download('shore-guided.log',log,'text/plain');saved=true};
        by('guideApply').onclick=()=>{
            tuneView.guided(readLog(log));applied=true;
            dlg.close();
        };
        by('guideClose').onclick=()=>{stop();dlg.close()};
        dlg.oncancel=stop;
        dlg.onpointerdown=e=>{if(touch&&e.pointerId!==touch.id)cancel()};
        cv.oncontextmenu=e=>e.preventDefault();
        cv.onpointerdown=e=>{
            if(touch){cancel();return}
            if(e.button!==0||!e.isPrimary||info(0)>=2)return;
            e.preventDefault();
            cv.setPointerCapture(e.pointerId);
            touch={id:e.pointerId,pos:point(e),start:performance.now(),next:20};
            api.guide_feed(0,...touch.pos,1);paint();
        };
        cv.onpointermove=e=>advance(e,false);
        cv.onpointerup=e=>advance(e,true);
        cv.onlostpointercapture=cv.onpointercancel=e=>{if(touch?.id===e.pointerId)cancel()};
        window.addEventListener('blur',cancel);
        window.addEventListener('resize',()=>{if(touch)cancel();resize()});
    }
    return {start};
})();
