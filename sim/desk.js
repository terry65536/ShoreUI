// SPDX-License-Identifier: MIT
// Desktop exports deliberately include just the active quantity.
// Keep the title and all other user text out of C source.
function deskScene(p){
 const meter=sceneFor({...p,view:'meter'}).state;
 return {view:'desk',name:p.name,screen:p.screen,state:{coast:p.coast,meter,light:p.light}};
}
function deskCode(scene){
 const {coast:c,meter:m,light:l}=scene.state;
 const theme=['SHORE_DEEP','SHORE_SAND','SHORE_OLED'];
 const kinds=['SHORE_TEMPERATURE','SHORE_HUMIDITY','SHORE_VOLTAGE'];
 const rows=[];
 for(let i=0;i<m.data.length;i+=8)
    rows.push('        '+m.data.slice(i,i+8).map(n=>n===null?'SHORE_METER_MISSING':n).join(', ')+',');
 return [
 '// SPDX-License-Identifier: MIT',
 '// ShoreUI 0.13.0. Selected sensor history is embedded below.',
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
 ...rows,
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
 '    shore_desk_refresh(desk);',
 '    return desk;',
 '}',''].join('\n');
}
function openDesk(p){
 const scene=deskScene(p),m=scene.state.meter,html=playerHtml(p,scene);
 const dialog=$('deskPreview'),frame=$('deskFrame');
 const title=p.name.replace(/[\\/:*?"<>|]/g,'_');
 $('deskStatus').textContent='导出打开桌面时的设置和 '+m.data.length+' 条'+sensors[m.kind].name+'记录。试用操作不会写回方案。';
 $('deskHTML').onclick=()=>downloadProject('ShoreUI-'+title+'-desk.html',html,'text/html;charset=utf-8');
 $('deskHeader').onclick=()=>downloadProject('shore_desk_local.h',deskCode(scene),'text/plain;charset=utf-8');
 $('deskClose').onclick=()=>dialog.close();
 dialog.onclose=()=>{
    frame.removeAttribute('srcdoc');
    $('deskHTML').onclick=$('deskHeader').onclick=null;
 };
 dialog.showModal();
 frame.srcdoc=html;
}
