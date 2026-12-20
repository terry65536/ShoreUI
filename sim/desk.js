// SPDX-License-Identifier: MIT
// Include other histories only after an explicit choice in the preview.
// Keep the title and all other user text out of C source.
function deskScene(p,all=false){
 const meter=sceneFor({...p,view:'meter'}).state;
 const state={coast:p.coast,meter,light:p.light};
 if(all)state.extra=projectKinds.filter(kind=>kind!==p.meter.kind).map(kind=>
    sceneFor({...p,view:'meter',meter:{...p.meter,kind}}).state);
 return {view:'desk',name:p.name,screen:p.screen,state};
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
 if(extra.length)extra.push('    shore_desk_show(desk, SHORE_DESK_SENSORS);');
 return [
 '// SPDX-License-Identifier: MIT',
 '// ShoreUI 0.15.0. This header embeds '+(extra.length?'all three sensor histories.':'one selected sensor history.'),
 '#pragma once',
 '#include "shore_desk.h"',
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
 '    shore_meter_t *meter = shore_desk_meter(desk);',
 '    if (!shore_meter_load_slots(meter, '+m.first+', data, sizeof data / sizeof data[0]) ||',
 '        !shore_meter_select(meter, '+m.selected+')) {',
 '        lv_obj_delete(shore_desk_object(desk));',
 '        return NULL;',
 '    }',
 '    shore_meter_set_detail(meter, '+m.detail+');',
 ...extra,
 '    shore_desk_refresh(desk);',
 '    return desk;',
 '}',''].join('\n');
}
function openDesk(p){
 const dialog=$('deskPreview'),frame=$('deskFrame');
 const title=p.name.replace(/[\\/:*?"<>|]/g,'_');
 function preview(all){
    const scene=deskScene(p,all),m=scene.state.meter,html=playerHtml(p,scene);
    const total=m.data.length+(scene.state.extra||[]).reduce((n,s)=>n+s.data.length,0);
    $('deskOne').textContent='仅'+sensors[m.kind].name;
    $('deskOne').setAttribute('aria-pressed',!all);
    $('deskAll').setAttribute('aria-pressed',all);
    $('deskStatus').textContent=(all?'导出包含温度、湿度和电压共 '+total+' 条记录。':
       '导出仅含 '+total+' 条'+sensors[m.kind].name+'记录。')+'试用操作不会写回方案。';
    $('deskHTML').onclick=()=>downloadProject('ShoreUI-'+title+(all?'-sensors':'-desk')+'.html',html,'text/html;charset=utf-8');
    $('deskHeader').onclick=()=>downloadProject('shore_desk_local.h',deskCode(scene),'text/plain;charset=utf-8');
    frame.srcdoc=html;
 }
 $('deskOne').onclick=()=>preview(false);
 $('deskAll').onclick=()=>preview(true);
 $('deskClose').onclick=()=>dialog.close();
 dialog.onclose=()=>{
    frame.removeAttribute('srcdoc');
    $('deskHTML').onclick=$('deskHeader').onclick=$('deskOne').onclick=$('deskAll').onclick=null;
 };
 dialog.showModal();
 preview(false);
}
