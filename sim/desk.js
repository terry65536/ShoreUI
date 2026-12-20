// SPDX-License-Identifier: MIT
// Include other histories only after an explicit choice in the preview.
// Keep the title and all other user text out of C source.
function deskScene(p,all=false,compare=false){
 const meter=sceneFor({...p,view:'meter'}).state;
 const state={coast:p.coast,meter,light:p.light};
 if(all&&compare)state.compare=true;
 if(all)state.extra=projectKinds.filter(kind=>kind!==p.meter.kind).map(kind=>
    sceneFor({...p,view:'meter',meter:{...p.meter,kind}}).state);
 return {view:'desk',name:p.name,screen:p.screen,state,...paletteFields(p.palette)};
}
function deskCode(scene){
 const {coast:c,meter:m,light:l}=scene.state;
 const theme=['SHORE_DEEP','SHORE_SAND','SHORE_OLED'];
 const kinds=['SHORE_TEMPERATURE','SHORE_HUMIDITY','SHORE_VOLTAGE'];
 function rows(series){
    const lines=[];
    for(let i=0;i<series.data.length;i+=8)
       lines.push('        '+series.data.slice(i,i+8).map(n=>n===null?'SHORE_METER_MISSING':n).join(', ')+',');
    return lines;
 }
 const extra=[];
 for(const s of scene.state.extra||[]){
   const name='samples_'+s.kind;
   extra.push(
     '    static const int16_t '+name+'[] = {',
     ...rows(s),
     '    };',
     '    cfg.meter.quantity = '+kinds[s.kind]+';',
     '    cfg.meter.theme = '+theme[s.theme]+';',
     '    cfg.meter.interval = '+s.step+';',
     '    meter = shore_desk_add_sensor(desk, &cfg.meter);',
     '    if (!meter || !shore_meter_load_slots(meter, '+s.first+', '+name+', sizeof '+name+' / sizeof '+name+'[0]) ||',
     '        !shore_meter_select(meter, '+s.selected+')) {',
     '        lv_obj_delete(shore_desk_object(desk));',
     '        return NULL;',
     '    }',
     '    shore_meter_set_detail(meter, '+s.detail+');'
   );
 }
 if(scene.state.days)scene.state.days.forEach((day,k)=>{
    if(day)extra.push('    shore_meter_set_day(shore_desk_sensor(desk, '+kinds[k]+'), 1);');
 });
 if(extra.length)extra.push('    shore_desk_show(desk, '+(scene.state.compare?'SHORE_DESK_COMPARE':'SHORE_DESK_SENSORS')+');');
 const seconds=scene.state.countdown;
 if(seconds!==undefined&&(!Number.isInteger(seconds)||seconds<1||seconds>3600))
    throw Error('桌面倒计时时长无效。');
 return [
 '// SPDX-License-Identifier: MIT',
 '// ShoreUI 0.30.0. This header embeds '+(extra.length?'all three sensor histories.':'one selected sensor history.'),
 '#pragma once',
 '#include "shore_desk.h"',
 ...(scene.palette?['#include "shore_palette.h"']:[]),
 '',
 'static inline shore_desk_t *shore_desk_from_project(lv_obj_t *parent, shore_shape_t shape)',
 '{',
 '    shore_desk_config_t cfg = SHORE_DESK_DEFAULT;',
 '    cfg.coast.shape = shape;',
 '    cfg.coast.theme = '+theme[c.theme]+';',
 '    cfg.coast.minute = '+c.minute+';',
 '    cfg.coast.speed = '+c.speed+';',
 '    cfg.coast.bay = '+c.bay+';',
 '    cfg.coast.playing = '+c.playing+';',
 '    cfg.coast.panorama = '+c.panorama+';',
 '    cfg.coast.still = '+c.still+';',
 '    cfg.meter.quantity = '+kinds[m.kind]+';',
 '    cfg.meter.theme = '+theme[m.theme]+';',
 '    cfg.meter.interval = '+m.step+';',
 '    cfg.light.theme = '+theme[l.theme]+';',
 '    cfg.light.state.brightness = '+l.level+';',
 '    cfg.light.state.kelvin = '+l.kelvin+';',
 '    cfg.light.state.on = '+l.on+';',
 '    static const int16_t data[] = {',
 ...rows(m),
 '    };',
 '    shore_desk_t *desk = shore_desk_create(parent, &cfg);',
 '    if (!desk) return NULL;',
 ...(c.largeTouch?[
 '    if (!shore_set_large_touch(shore_desk_coast(desk), true)) {',
 '        lv_obj_delete(shore_desk_object(desk));',
 '        return NULL;',
 '    }']:[]),
 ...(l.largeTouch?[
 '    if (!shore_light_set_large_touch(shore_desk_light(desk), true)) {',
 '        lv_obj_delete(shore_desk_object(desk));',
 '        return NULL;',
 '    }']:[]),
 '    shore_meter_t *meter = shore_desk_meter(desk);',
 '    if (!shore_meter_load_slots(meter, '+m.first+', data, sizeof data / sizeof data[0]) ||',
 '        !shore_meter_select(meter, '+m.selected+')) {',
 '        lv_obj_delete(shore_desk_object(desk));',
 '        return NULL;',
 '    }',
 '    shore_meter_set_detail(meter, '+m.detail+');',
 ...extra,
 ...(seconds?[
 '    if (!shore_desk_add_countdown(desk, '+seconds+')) {',
 '        lv_obj_delete(shore_desk_object(desk));',
 '        return NULL;',
 '    }']:[]),
 ...paletteCode(scene.palette,'desk','desk'),
 '    shore_desk_refresh(desk);',
 '    return desk;',
 '}',''].join('\n');
}
function openDesk(p){
 const dialog=$('deskPreview'),frame=$('deskFrame');
 const title=p.name.replace(/[\\/:*?"<>|]/g,'_');
 const days=[$('nextTemp'),$('nextHumidity'),$('nextVoltage')];
 const duration=$('deskDuration');
 duration.value='0';
 let currentAll=false,currentCompare=false;
 duration.onchange=()=>preview(currentAll,currentCompare);
 for(const input of days){
    input.checked=false;
    input.onchange=()=>preview(true,true);
 }
 function preview(all,compare=false){
    currentAll=all;currentCompare=compare;
    const scene=deskScene(p,all,compare),m=scene.state.meter;
    if(Number(duration.value))scene.state.countdown=Number(duration.value);
    $('deskDays').hidden=!compare;
    if(compare&&days.some(d=>d.checked))scene.state.days=days.map(d=>Number(d.checked));
    const html=playerHtml(p,scene);
    const total=m.data.length+(scene.state.extra||[]).reduce((n,s)=>n+s.data.length,0);
    $('deskOne').textContent='仅'+sensors[m.kind].name;
    $('deskOne').setAttribute('aria-pressed',!all);
    $('deskAll').setAttribute('aria-pressed',all&&!compare);
    $('deskCompare').setAttribute('aria-pressed',compare);
    $('deskStatus').textContent=(p.coast.largeTouch?'海岸页使用大触区。':'')+(p.light.largeTouch?'灯光页使用大触区。':'')+(all?'导出包含温度、湿度和电压共 '+total+' 条记录。':
       '导出仅含 '+total+' 条'+sensors[m.kind].name+'记录。')+'试用操作不会写回方案。';
    $('deskHTML').onclick=()=>downloadProject('ShoreUI-'+title+(compare?'-compare':all?'-sensors':'-desk')+(scene.state.countdown?'-focus':'')+'.html',html,'text/html;charset=utf-8');
    $('deskHeader').onclick=()=>downloadProject('shore_desk_local.h',deskCode(scene),'text/plain;charset=utf-8');
    frame.srcdoc=html;
 }
 $('deskOne').onclick=()=>preview(false);
 $('deskAll').onclick=()=>preview(true);
 $('deskCompare').onclick=()=>preview(true,true);
 $('deskClose').onclick=()=>dialog.close();
 dialog.onclose=()=>{
    frame.removeAttribute('srcdoc');
    duration.onchange=null;
    for(const input of days)input.onchange=null;
    $('deskHTML').onclick=$('deskHeader').onclick=$('deskOne').onclick=$('deskAll').onclick=$('deskCompare').onclick=null;
 };
 dialog.showModal();
 preview(false);
}
