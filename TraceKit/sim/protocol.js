// SPDX-License-Identifier: MIT
'use strict';
const maxLog=512*1024;
function parseST1(text,verifier){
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
        const marker=str.indexOf('SG1,');
        if(marker>=0){
            const line=str.slice(marker),prev=list.at(-1);
            const m=/^SG1,([1-9]|[12]\d|3[0-2]),(short|long),(fit|check),([A-F0-9]{8}),([A-F0-9]{8})$/.exec(line);
            if(!m||item||!prev||prev.guide||+m[1]!==list.length||str.includes('ST1,'))
                bad('引导标记缺失、重复或顺序不符');
            if(!prev.block.endsWith('ST1,E,'+m[4]+'\n'))bad('引导标记与轨迹不匹配');
            crc=-1;sum(line.slice(0,-9));
            if(parseInt(m[5],16)!==((~crc)>>>0))bad('引导标记校验失败');
            prev.guide={intent:m[2],check:m[3]==='check'};
            continue;
        }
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
            if(d>12||j>4095||(j&&j<=d)||n<1||n>512||end>600000||cancelled>1)
                bad('采样数、时长、滤波参数或抬手标记越界');
            item={w,h,r,d,j,n,end,cancelled,xy:[],times:[],gaps:[],block:line+'\n'};
            crc=-1;sum(line);
        }else if(tag==='P'){
            if(!item)bad('采样点缺少起始标记');
            const [k,t,x,y]=fields(4),{w,h,r,n,end,times}=item;
            if(k!==times.length||k>=n)bad('序号丢失或重复');
            if((k===0?t!==0:t<times.at(-1))||t>end)bad('时间顺序错误');
            if(x>=w||y>=h||(r&&(2*x+1-w)**2+(2*y+1-h)**2>w*w))bad('坐标在有效屏幕外');
            if(k)item.gaps.push(t-times.at(-1));
            times.push(t);item.xy.push([x,y]);item.block+=line+'\n';sum(line);
        }else if(tag==='E'){
            if(!item||item.times.length!==item.n)bad('数据段不完整');
            if(values.length!==1||!/^[A-F0-9]{8}$/.test(values[0])||parseInt(values[0],16)!==((~crc)>>>0))
                bad('CRC32 校验失败');
            item.peak=item.gaps.length?Math.max(...item.gaps):null;
            item.longest=item.gaps.indexOf(item.peak)+2;
            item.block+=line+'\n';list.push(item);item=null;
        }else bad('无法识别 ST1 记录类型');
    }
    if(item)throw Error('缺少 ST1,E 结束行。');
    if(!list.length)throw Error('未找到完整的 ST1 记录。');
    if(list.some(r=>r.guide)&&list.some(r=>!r.guide))throw Error('引导日志缺少标记，请每轮单独保存一个文件。');
    // Check the original release decision independently of the UI's editable parameters.
    // This uses only the WASM filter. No LVGL event is sent before the entire import passes.
    for(const record of list){
        verifier.filter_init(record.d,record.j);
        for(const p of record.xy)verifier.filter_push(...p);
        if(Number(!verifier.filter_end())!==record.cancelled)
            throw Error('末点取消标记与板端滤波参数不一致。');
    }
    return list;
}
if(typeof module!=='undefined')module.exports={parseST1};
