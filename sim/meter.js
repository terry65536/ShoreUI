// SPDX-License-Identifier: MIT
// Instantiated only when the user opens the sensor view. Values are integers
// all the way to LVGL. The file parser accepts a narrow, explicit CSV dialect.
const sensors=[
 {id:'temperature',name:'温度',unit:'°C',decimals:1,low:-9999,high:9999},
 {id:'humidity',name:'湿度',unit:'%',decimals:1,low:0,high:1000},
 {id:'voltage',name:'电压',unit:'V',decimals:2,low:0,high:9999}
];
const temps=[183,185,188,191,190,189,191,195,201,206,208,205,201,199,198,199,
 202,207,210,214,215,219,225,233,242,246,247,245,241,240,239,241,
 243,242,238,234,232,234,237,240,241,239,236,232,231,233,236,238];
function demoSeries(i){
 const data=temps.map((v,j)=>i===0?v:i===1?Math.round(645-(v-202)*2.6):
   Math.round(421-j*1.4+Math.sin(j/5)*4+(j>34?35:0)));
 return {first:480,step:5,data,selected:data.length-1,source:'示例数据'};
}
const histories=sensors.map((_,i)=>demoSeries(i));
let meterMode=false,meterTheme=0,kind=0,csvTicket=0,meterVisited=false;
const currentSeries=()=>histories[kind];
const meterTime=m=>two(Math.floor(m/60)%24)+':'+two(m%60);
const MISSING=-32768; // SHORE_METER_MISSING at the C boundary, null in JS
const timeAt=(s,index)=>(s.first+s.step*index)%1440;
function valueText(v,i){
 const s=sensors[i];
 return (v/10**s.decimals).toFixed(s.decimals);
}
function parseValue(text,i){
 const s=sensors[i];
 const match=/^([+-]?)([0-9]{1,4})(?:\.([0-9]+))?$/.exec(text.trim());
 if(!match||(match[3]||'').length>s.decimals)throw Error('请输入普通数字，最多 '+s.decimals+' 位小数');
 const v=Number(match[2]+(match[3]||'').padEnd(s.decimals,'0'))*(match[1]==='-'?-1:1);
 if(v<s.low||v>s.high)throw Error('有效范围为 '+valueText(s.low,i)+' 至 '+valueText(s.high,i)+' '+s.unit);
 return v===0?0:v;
}
function parseSeries(text,i,interval=0){
 if(!Number.isInteger(interval)||interval<0||interval>15)throw Error('采样间隔须为 1 至 15 分钟');
 if(text.length>16384)throw Error('文本超过 16 KiB');
 const rows=text.replace(/^\uFEFF/,'').trim().split(/\r\n?|\n/);
 const header=/^time\s*,\s*value$/i.test(rows[0]);
 if(header)rows.shift();
 if(rows.length<2||rows.length>96)throw Error('需要 2 至 96 行读数');
 const data=[];
 let first=0,step=interval,prev=0;
 rows.forEach((row,index)=>{
   const prefix='第 '+(index+(header?2:1))+' 行，';
   const match=/^\s*([01]\d|2[0-3]):([0-5]\d)\s*,\s*([^,]*)\s*$/.exec(row);
   if(!match)throw Error(prefix+'格式应为 HH:MM,数值');
   const t=Number(match[1])*60+Number(match[2]);
   if(index===0)first=t;
   else {
     const dt=(t-prev+1440)%1440;
     if(!interval){
       if(index===1)step=dt;
       if(dt<1||dt>15||dt!==step)throw Error(prefix+'应按 1 至 15 分钟等间隔递增。漏行时请指定采样间隔');
     }else{
       if(!dt||dt%step)throw Error(prefix+'时间重复或没有对齐 '+step+' 分钟间隔');
       if(dt>=720)throw Error(prefix+'相邻行跨度应小于 12 小时，请核对顺序或明确写出空值行');
       const slots=dt/step;
       if(data.length+slots>96)throw Error(prefix+'补齐后超过 96 条，请核对时间顺序或缩短范围');
       for(let j=1;j<slots;j++)data.push(null);
     }
   }
   try{data.push(match[3].trim()===''?null:parseValue(match[3],i))}catch(err){throw Error(prefix+err.message)}
   prev=t;
 });
 return {first,step,data,selected:data.length-1,source:'本地导入'};
}
function asCSV(i,s){
 return ['time,value',...s.data.map((v,j)=>meterTime(timeAt(s,j))+','+(v===null?'':valueText(v,i)))].join('\n')+'\n';
}
function loadSeries(i,s){
 new Int16Array(e.memory.buffer,e.meter_data(),s.data.length).set(s.data.map(v=>v===null?MISSING:v));
 if(!e.meter_slots(i,meterTheme,s.first,s.step,s.data.length))throw Error('未能载入读数，请松开触点后再试');
 e.meter_pick(s.selected);
 if(s.detail)e.meter_detail(1);
 if(projectPalette)setDevicePalette(e,projectPalette);
}
function useMeter(i,s=histories[i]){
 if(lightMode)closeLight();
 if(active!==null){e.cancel();active=null}
 if(meterMode)currentSeries().selected=e.meter_info(1);
 else if(!meterVisited)meterTheme=e.get(5);
 meterVisited=true;
 loadSeries(i,s);
 histories[i]=s;kind=i;meterMode=true;
 $('meterTab').setAttribute('aria-pressed',true);
 document.body.classList.toggle('meter',true);
 $('readingInput').value='';$('meterError').textContent='';
 previous='';seq=-1;render();resize();
}
function closeMeter(){
 if(active!==null){e.cancel();active=null}
 currentSeries().selected=e.meter_info(1);
 e.meter_close();meterMode=false;
 setDevicePalette(e,projectPalette);
 $('meterTab').setAttribute('aria-pressed',false);
 document.body.classList.toggle('meter',false);
 $('sourceLabel').textContent='虚构潮汐 · 仅供演示';
 previous='';seq=-1;resize();
}
function gapPanel(series,index){
 const valid=e.meter_info(8),gaps=series.data.length-valid,missing=series.data[index]===null;
 $('gapReport').hidden=!gaps;
 $('readingCard').classList.toggle('gap',missing);
 $('repair').hidden=!missing;
 if(!gaps)return;
 $('gapCount').textContent='缺测 '+gaps+' · 有效 '+valid;
 $('findGap').textContent=missing?'下一处':'定位缺测';
 $('findGap').hidden=missing&&gaps===1;
 $('gapMap').replaceChildren(...series.data.map((v,j)=>{
   const block=document.createElement('i');
   block.className=j===index?'picked':v===null?'lost':'';
   return block;
 }));
}
function detailPanel(series,index){
 const detail=series.detail=!!e.meter_info(9);
 const button=$('detailToggle'),seek=$('seekSample');
 button.setAttribute('aria-pressed',detail);
 button.querySelector('span').textContent=detail?'总览':'精读';
 $('zoomPlus').style.display=detail?'none':'';
 $('prevSample').disabled=index===0;
 $('nextSample').disabled=index===series.data.length-1;
 $('positionBox').hidden=!detail;
 if(detail){
   const start=e.meter_info(10),length=e.meter_info(11);
   $('detailSpan').textContent=meterTime(timeAt(series,start))+' – '+meterTime(timeAt(series,start+length-1))+' · '+length+' 条';
   seek.max=series.data.length-1;
   seek.value=index;
   seek.setAttribute('aria-valuetext','第 '+(index+1)+' 条，'+meterTime(timeAt(series,index))+'，'+$('reading').textContent);
 }
 $('touchHint').textContent=detail?'点箭头逐条查看，点总览保留当前位置':'拖动曲线回看，长按进入精读';
 $('meterGuide').textContent=detail?
   '滑块可跳到任意记录。精读曲线按局部数值缩放，点读数区回到最新。斜纹处可补录。':
   '长按曲线进入精读，点读数区回到最新。斜纹表示缺测，选中后可补录。仅保留最近 96 个时刻。';
}
function meterPanel(){
 const series=currentSeries(),sensor=sensors[kind],index=e.meter_info(1);
 series.selected=index;
 const value=e.meter_info(3);
 gapPanel(series,index);
 $('reading').textContent=value===MISSING?'缺测':valueText(value,kind)+' '+sensor.unit;
 $('readTime').textContent=meterTime(e.meter_info(2));
 $('record').textContent=(e.meter_info(7)?'最新':'回看')+'  ·  第 '+(index+1)+' / '+series.data.length+' 条  ·  每 '+series.step+' 分钟';
 $('sourceLabel').textContent=series.source+' · 仅保留在本页';
 $('memory').textContent='RGB565  /  '+series.data.length+' 条读数';
 $('appendLabel').textContent='追加 '+meterTime(series.first+series.step*series.data.length)+' 读数（'+sensor.unit+'）';
 const example=series.data.slice().reverse().find(x=>x!==null);
 $('readingInput').placeholder=example===undefined?'输入实际读数':'例如 '+valueText(example,kind);
 $('markGap').title='追加 '+meterTime(timeAt(series,series.data.length))+' 缺测记录';
 detailPanel(series,index);
 [...$('mode').children].forEach(b=>b.setAttribute('aria-pressed',false));
 [...$('themes').children].forEach((b,i)=>{
   b.disabled=false;b.title='仪表配色';b.setAttribute('aria-pressed',i===meterTheme);
 });
 [...$('quantity').children].forEach((b,i)=>b.setAttribute('aria-pressed',i===kind));
 calibrationPanel();
 if(!document.body.classList.contains('calibrating'))
   canvas.setAttribute('aria-label',sensor.name+(series.detail?'精读':'总览')+'。左右方向键回看，End 回到最新，Z 键切换精读');
}
function meterKey(ev){
 const max=currentSeries().data.length-1,index=e.meter_info(1);
 const step=e.meter_info(9)?e.meter_info(11):1;
 const target={ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:max,PageUp:index-step,PageDown:index+step}[ev.key];
 if(typeof target==='number'){
   ev.preventDefault();e.meter_pick(Math.max(0,Math.min(max,target)));render();
 }else if((ev.key==='z'||ev.key==='Z')&&!ev.ctrlKey&&!ev.metaKey&&!ev.altKey){
   ev.preventDefault();if(!ev.repeat)$('detailToggle').click();
 }else if(ev.key==='t'&&!projectPalette){
   meterTheme=(meterTheme+1)%3;e.meter_style(meterTheme);render();
 }
}
function meterCode(){
 const s=currentSeries(),v=sensors[kind],lines=[];
 const gaps=s.data.includes(null),batch=gaps?4:12;
 for(let i=0;i<s.data.length;i+=batch)lines.push('        '+s.data.slice(i,i+batch).map(x=>x===null?'SHORE_METER_MISSING':x).join(', '));
 return ['#include "shore_meter.h"','',
  'shore_meter_t *open_meter(lv_obj_t *parent)','{',
  '    shore_meter_config_t cfg = SHORE_METER_DEFAULT;',
  '    cfg.quantity = SHORE_'+v.id.toUpperCase()+';',
  '    cfg.shape = '+(shape===3?'SHORE_ROUND':'SHORE_RECT')+';',
  '    cfg.theme = '+['SHORE_DEEP','SHORE_SAND','SHORE_OLED'][meterTheme]+';',
  '    cfg.interval = '+s.step+';',
  '    // 1 count = '+valueText(1,kind)+' '+v.unit,
  '    static const int16_t data[] = {',lines.join(',\n'),'    };',
  '    shore_meter_t *m = shore_meter_create(parent, &cfg);',
  '    if (!m) return NULL;',
  ...paletteCode(projectPalette,'meter','m'),
  '    if (!'+(gaps?'shore_meter_load_slots':'shore_meter_load')+'(m, '+s.first+', data, sizeof data / sizeof data[0])) {',
  '        lv_obj_delete(shore_meter_object(m));','        return NULL;','    }',
  '    shore_meter_select(m, '+s.selected+');',
  ...(s.detail?['    shore_meter_set_detail(m, true);']:[]),
  '    return m;','}'].join('\n');
}
function appendSlot(value){
 const s=currentSeries();
 if(!(value===null?e.meter_gap():e.meter_push(value)))throw Error('追加失败');
 if(s.data.length===96){s.data.shift();s.first=(s.first+s.step)%1440}
 s.data.push(value);s.source='本页编辑';
 $('meterError').textContent='';render();
}
function initGaps(){
 $('markGap').onclick=()=>{
   try{appendSlot(null)}catch(err){$('meterError').textContent=err.message}
 };
 $('findGap').onclick=()=>{
   const s=currentSeries();
   for(let j=1;j<=s.data.length;j++){
     const k=(s.selected+j)%s.data.length;
     if(s.data[k]===null){e.meter_pick(k);render();break}
   }
 };
 const dialog=$('repairDialog'),input=$('repairValue');
 let target=null;
 $('repair').onclick=()=>{
   const s=currentSeries(),index=s.selected;
   if(s.data[index]!==null)return;
   target={s,index,minute:timeAt(s,index),kind};
   $('repairTitle').textContent='补录 '+meterTime(target.minute)+' 的'+sensors[kind].name;
   $('repairLabel').textContent='读数（'+sensors[kind].unit+'）';
   input.value='';$('repairError').textContent='';
   $('repairPeers').replaceChildren(...[-1,1].map(dir=>{
     let k=index+dir;
     while(s.data[k]===null)k+=dir;
     const el=document.createElement('div'),text=document.createElement('b');
     const label=dir===-1?'前一条':'后一条';
     if(k<0||k>=s.data.length){el.textContent=label;text.textContent='暂无'}
     else {
       el.textContent=label+' · '+meterTime(timeAt(s,k));
       text.textContent=valueText(s.data[k],kind)+' '+sensors[kind].unit;
     }
     el.append(text);return el;
   }));
   dialog.showModal();input.focus();
 };
 $('repairClose').onclick=$('repairCancel').onclick=()=>dialog.close();
 $('repairForm').onsubmit=ev=>{
   ev.preventDefault();
   try{
     const v=parseValue(input.value,kind);
     if(!target||target.s!==currentSeries()||target.kind!==kind||
        target.s.data[target.index]!==null||timeAt(target.s,target.index)!==target.minute||
        !e.meter_fill(target.minute,v))throw Error('记录已变化，请重新选择缺测时刻');
     target.s.data[target.index]=v;target.s.source='本页补录';
     target=null;dialog.close();render();
   }catch(err){$('repairError').textContent=err.message}
 };
}
function initMeter(){
 initGaps();
 $('detailToggle').onclick=()=>{if(e.meter_detail(!e.meter_info(9)))render()};
 $('prevSample').onclick=()=>{e.meter_pick(e.meter_info(1)-1);render()};
 $('nextSample').onclick=()=>{e.meter_pick(e.meter_info(1)+1);render()};
 $('seekSample').oninput=()=>{e.meter_pick(Number($('seekSample').value));render()};
 $('meterTab').onclick=()=>{if(!meterMode)useMeter(kind)};
 [...$('quantity').children].forEach((b,i)=>b.onclick=()=>useMeter(i));
 $('latest').onclick=()=>{e.meter_pick(currentSeries().data.length-1);render()};
 $('appendForm').onsubmit=ev=>{
   ev.preventDefault();
   try{
     const value=parseValue($('readingInput').value,kind);
     appendSlot(value);$('readingInput').value='';
   }catch(err){$('meterError').textContent=err.message}
 };
 $('exportCsv').onclick=()=>{
   const blob=new Blob([asCSV(kind,currentSeries())],{type:'text/csv;charset=utf-8'});
   const link=document.createElement('a');
   link.href=URL.createObjectURL(blob);
   link.download='ShoreUI-'+sensors[kind].id+'.csv';
   link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
 };
 const dialog=$('csvDialog'),area=$('csvData'),error=$('csvError'),file=$('csvFile');
 const step=$('csvStep'),summary=$('csvSummary');
 for(let i=1;i<=15;i++)step.append(new Option(i+' 分钟，补齐漏行',String(i)));
 function preview(){
   try{
     const s=parseSeries(area.value,kind,Number(step.value));
     const gaps=s.data.filter(v=>v===null).length;
     summary.textContent='每 '+s.step+' 分钟 · 共 '+s.data.length+' 条 · 缺测 '+gaps+' 条';
     error.textContent='';
   }catch(err){summary.textContent='';error.textContent=err.message}
 }
 function edit(){csvTicket++;error.textContent='';$('csvApply').disabled=false;preview()}
 step.onchange=()=>{if(!$('csvApply').disabled)preview()};
 $('openCsv').onclick=()=>{
   const s=sensors[kind];
   file.value='';step.value='0';area.value=asCSV(kind,currentSeries());edit();
   $('csvTitle').textContent='导入'+s.name+'记录';
   $('csvSpec').textContent='单位 '+s.unit+'，有效范围 '+valueText(s.low,kind)+' 至 '+valueText(s.high,kind)+'，最多 '+s.decimals+' 位小数。文件只在本机读取。';
   dialog.showModal();
 };
 $('closeCsv').onclick=$('csvCancel').onclick=()=>dialog.close();
 dialog.onclose=()=>{csvTicket++};
 $('csvExample').onclick=()=>{step.value='0';file.value='';area.value=asCSV(kind,demoSeries(kind));edit()};
 $('gapExample').onclick=()=>{
   const s=demoSeries(kind);
   s.data[32]=null;
   const rows=asCSV(kind,s).trimEnd().split('\n');
   rows.splice(13,3);
   file.value='';step.value=String(s.step);area.value=rows.join('\n')+'\n';edit();
 };
 area.oninput=()=>{edit();file.value=''};
 file.onchange=async()=>{
   const f=file.files[0];if(!f)return;
   const ticket=++csvTicket;
   $('csvApply').disabled=true;summary.textContent='';
   try{
     if(f.size>16384)throw Error('文件超过 16 KiB');
     const text=await f.text();
     if(ticket!==csvTicket||!dialog.open)return;
     area.value=text;error.textContent='';$('csvApply').disabled=false;preview();
   }catch(err){if(ticket===csvTicket)error.textContent=err.message}
 };
 $('csvForm').onsubmit=ev=>{
   ev.preventDefault();
   if($('csvApply').disabled)return;
   try{const s=parseSeries(area.value,kind,Number(step.value));useMeter(kind,s);dialog.close()}
   catch(err){error.textContent=err.message}
 };
}
