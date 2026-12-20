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
let meterMode=false,meterTheme=0,kind=0,csvTicket=0;
const currentSeries=()=>histories[kind];
const meterTime=m=>two(Math.floor(m/60)%24)+':'+two(m%60);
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
function parseSeries(text,i){
 if(text.length>16384)throw Error('文本超过 16 KiB');
 const rows=text.replace(/^\uFEFF/,'').trim().split(/\r\n?|\n/);
 const header=/^time\s*,\s*value$/i.test(rows[0]);
 if(header)rows.shift();
 if(rows.length<2||rows.length>96)throw Error('需要 2 至 96 行读数');
 const data=[];
 let first=0,step=0,prev=0;
 rows.forEach((row,index)=>{
   const prefix='第 '+(index+(header?2:1))+' 行，';
   const match=/^\s*([01]\d|2[0-3]):([0-5]\d)\s*,\s*([^,]+)\s*$/.exec(row);
   if(!match)throw Error(prefix+'格式应为 HH:MM,数值');
   const t=Number(match[1])*60+Number(match[2]);
   if(index===0)first=t;
   else {
     const dt=(t-prev+1440)%1440;
     if(index===1)step=dt;
     if(dt<1||dt>15||dt!==step)throw Error(prefix+'采样时间必须等间隔递增，每次 1 至 15 分钟');
   }
   try{data.push(parseValue(match[3],i))}catch(err){throw Error(prefix+err.message)}
   prev=t;
 });
 return {first,step,data,selected:data.length-1,source:'本地导入'};
}
function asCSV(i,s){
 return ['time,value',...s.data.map((v,j)=>meterTime(s.first+j*s.step)+','+valueText(v,i))].join('\n')+'\n';
}
function loadSeries(i,s){
 new Int16Array(e.memory.buffer,e.meter_data(),s.data.length).set(s.data);
 if(!e.meter_open(i,meterTheme,s.first,s.step,s.data.length))throw Error('未能载入读数，请松开触点后再试');
 e.meter_pick(s.selected);
}
function useMeter(i,s=histories[i]){
 if(active!==null){e.cancel();active=null}
 if(meterMode)currentSeries().selected=e.meter_info(1);
 else meterTheme=e.get(5);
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
 $('meterTab').setAttribute('aria-pressed',false);
 document.body.classList.toggle('meter',false);
 $('sourceLabel').textContent='虚构潮汐 · 仅供演示';
 previous='';seq=-1;resize();
}
function meterPanel(){
 const series=currentSeries(),sensor=sensors[kind],index=e.meter_info(1);
 series.selected=index;
 $('reading').textContent=valueText(e.meter_info(3),kind)+' '+sensor.unit;
 $('readTime').textContent=meterTime(e.meter_info(2));
 $('record').textContent=(e.meter_info(7)?'最新':'回看')+'  ·  第 '+(index+1)+' / '+series.data.length+' 条  ·  每 '+series.step+' 分钟';
 $('sourceLabel').textContent=series.source+' · 仅保留在本页';
 $('memory').textContent='RGB565  /  '+series.data.length+' 条读数';
 $('appendLabel').textContent='追加 '+meterTime(series.first+series.step*series.data.length)+' 读数（'+sensor.unit+'）';
 $('readingInput').placeholder='例如 '+valueText(series.data.at(-1),kind);
 $('touchHint').textContent='拖动曲线回看，轻触读数区回到最新';
 [...$('mode').children].forEach(b=>b.setAttribute('aria-pressed',false));
 [...$('themes').children].forEach((b,i)=>{
   b.disabled=false;b.title='仪表配色';b.setAttribute('aria-pressed',i===meterTheme);
 });
 [...$('quantity').children].forEach((b,i)=>b.setAttribute('aria-pressed',i===kind));
 calibrationPanel();
 if(!document.body.classList.contains('calibrating'))
   canvas.setAttribute('aria-label',sensor.name+'记录。左右方向键回看，End 回到最新');
}
function meterKey(ev){
 const max=currentSeries().data.length-1,index=e.meter_info(1);
 const target={ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:max}[ev.key];
 if(typeof target==='number'){
   ev.preventDefault();e.meter_pick(Math.max(0,Math.min(max,target)));render();
 }else if(ev.key==='t'){
   meterTheme=(meterTheme+1)%3;e.meter_style(meterTheme);render();
 }
}
function meterCode(){
 const s=currentSeries(),v=sensors[kind],lines=[];
 for(let i=0;i<s.data.length;i+=12)lines.push('        '+s.data.slice(i,i+12).join(', '));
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
  '    if (!shore_meter_load(m, '+s.first+', data, sizeof data / sizeof data[0])) {',
  '        lv_obj_delete(shore_meter_object(m));','        return NULL;','    }',
  '    shore_meter_select(m, '+s.selected+');','    return m;','}'].join('\n');
}
function initMeter(){
 $('meterTab').onclick=()=>{if(!meterMode)useMeter(kind)};
 [...$('quantity').children].forEach((b,i)=>b.onclick=()=>useMeter(i));
 $('latest').onclick=()=>{e.meter_pick(currentSeries().data.length-1);render()};
 $('appendForm').onsubmit=ev=>{
   ev.preventDefault();
   try{
     const value=parseValue($('readingInput').value,kind);
     if(!e.meter_push(value))throw Error('追加失败');
     const s=currentSeries();
     if(s.data.length===96){s.data.shift();s.first=(s.first+s.step)%1440}
     s.data.push(value);s.source='本页编辑';
     $('readingInput').value='';$('meterError').textContent='';render();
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
 function edit(){csvTicket++;error.textContent='';$('csvApply').disabled=false}
 $('openCsv').onclick=()=>{
   const s=sensors[kind];
   edit();file.value='';area.value=asCSV(kind,currentSeries());
   $('csvTitle').textContent='导入'+s.name+'记录';
   $('csvSpec').textContent='单位 '+s.unit+'，有效范围 '+valueText(s.low,kind)+' 至 '+valueText(s.high,kind)+'，最多 '+s.decimals+' 位小数。文件只在本机读取。';
   dialog.showModal();
 };
 $('closeCsv').onclick=$('csvCancel').onclick=()=>dialog.close();
 dialog.onclose=edit;
 $('csvExample').onclick=()=>{edit();file.value='';area.value=asCSV(kind,demoSeries(kind))};
 area.oninput=()=>{edit();file.value=''};
 file.onchange=async()=>{
   const f=file.files[0];if(!f)return;
   const ticket=++csvTicket;
   $('csvApply').disabled=true;
   try{
     if(f.size>16384)throw Error('文件超过 16 KiB');
     const text=await f.text();
     if(ticket!==csvTicket||!dialog.open)return;
     area.value=text;error.textContent='';$('csvApply').disabled=false;
   }catch(err){if(ticket===csvTicket)error.textContent=err.message}
 };
 $('csvForm').onsubmit=ev=>{
   ev.preventDefault();
   if($('csvApply').disabled)return;
   try{const s=parseSeries(area.value,kind);useMeter(kind,s);dialog.close()}
   catch(err){error.textContent=err.message}
 };
}
