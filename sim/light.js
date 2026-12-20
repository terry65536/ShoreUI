// SPDX-License-Identifier: MIT
const lightDefault=()=>({level:68,kelvin:4000,on:1,theme:0});
const lightScenes=[[18,2700],[68,4000],[96,6000]];
let lightMode=false,light=lightDefault();
function readLight(api){
 return {level:api.light_info(0),kelvin:api.light_info(1),on:api.light_info(2),theme:api.light_info(6),
   ...(api.light_large_touch(-1)===1?{largeTouch:true}:{})};
}
function writeLight(api,v){
 if(!api.light_set(v.level,v.kelvin,v.on,v.theme))throw Error('无法设置灯光，请先松开触点');
 if(api.light_large_touch(+!!v.largeTouch)!==1)throw Error('无法设置灯光触区');
}
function changeLampLayout(large){
 if(!lightMode||![0,4].includes(e.cal_info(0)))return false;
 if(active!==null){active=null;e.cancel()}
 if(e.light_large_touch(+large)!==1)return false;
 previous='';seq=-1;render();
 return true;
}
function editLight(changes){
 if(!lightMode||e.cal_info(0)>0&&e.cal_info(0)<4)return;
 if(active!==null){e.cancel();active=null}
 writeLight(e,{...light,...changes});render();
}
function openLight(){
 if(lightMode)return;
 if(active!==null){e.cancel();active=null}
 if(meterMode)closeMeter();
 writeLight(e,light);
 if(projectPalette)setDevicePalette(e,projectPalette);
 lightMode=true;
 $('lightTab').setAttribute('aria-pressed',true);
 document.body.classList.toggle('lamp',true);
 previous='';seq=-1;render();resize();
}
function closeLight(){
 if(active!==null){e.cancel();active=null}
 e.light_close();lightMode=false;
 setDevicePalette(e,projectPalette);
 $('lightTab').setAttribute('aria-pressed',false);
 document.body.classList.toggle('lamp',false);
 $('sourceLabel').textContent='虚构潮汐 · 仅供演示';
 previous='';seq=-1;resize();
}
function lightPanel(){
 light=readLight(e);
 $('lampStandard').setAttribute('aria-pressed',!light.largeTouch);
 $('lampLarge').setAttribute('aria-pressed',!!light.largeTouch);
 const {level,kelvin,on,theme}=light,warm=e.light_info(3),cool=e.light_info(4);
 $('lightPower').setAttribute('aria-checked',!!on);
 $('lightPower').textContent=on?'已开':'已关';
 $('lightLevel').value=level;$('lightPercent').textContent=level+'%';
 $('lightColor').value=kelvin;$('lightKelvin').textContent=kelvin+' K';
 $('lightWarm').textContent=warm;$('lightCool').textContent=cool;
 $('warmBar').style.width=warm*100/1023+'%';
 $('coolBar').style.width=cool*100/1023+'%';
 $('memory').textContent='RGB565  /  '+(warm+cool)+' ÷ 1023';
 $('sourceLabel').textContent='灯光模拟 · 未连接设备';
 [...$('lightScenes').children].forEach((b,i)=>{
   const [a,k]=lightScenes[i];
   b.setAttribute('aria-pressed',!!on&&level===a&&kelvin===k);
   b.title=a+'% · '+k+' K';
 });
 [...$('mode').children].forEach(b=>b.setAttribute('aria-pressed',false));
 [...$('themes').children].forEach((b,i)=>{
    b.disabled=false;b.title='灯光面板配色';b.setAttribute('aria-pressed',i===theme);
 });
 calibrationPanel();
 if(!document.body.classList.contains('calibrating')){
    canvas.setAttribute('aria-label','灯光调节器。空格开关，左右调亮度，上下调色温');
    $('touchHint').textContent=e.cal_info(0)===4?'校准已生效 · 拖动亮度环或色温条试试':'拖动亮度环或色温条，点击电源键开关';
 }
}
function lightKey(ev){
 const {level,kelvin,on}=light;
 const changes={ArrowLeft:{level:Math.max(1,level-1)},ArrowRight:{level:Math.min(100,level+1)},
   ArrowDown:{kelvin:Math.max(2700,kelvin-100)},ArrowUp:{kelvin:Math.min(6500,kelvin+100)},' ':{on:on^1}};
 if(changes[ev.key]){ev.preventDefault();editLight(changes[ev.key])}
}
function lightCode(){
 return [
  '#include "shore_light.h"','',
  'static void output(shore_light_t *lamp)',
  '{','    shore_light_state_t state;','    shore_light_mix_t mix;',
  '    if (shore_light_read(lamp, &state) && shore_light_mix(state, 1023, &mix)) {',
  '        /* Pass mix.warm and mix.cool to your driver here. */','    }','}','',
  'static void changed(lv_event_t *event)','{','    output(lv_event_get_user_data(event));','}','',
  'shore_light_t *open_light(lv_obj_t *parent)','{',
  '    shore_light_config_t cfg = SHORE_LIGHT_DEFAULT;',
  '    cfg.shape = '+(shape===3?'SHORE_ROUND':'SHORE_RECT')+';',
  '    cfg.theme = '+['SHORE_DEEP','SHORE_SAND','SHORE_OLED'][light.theme]+';',
  '    cfg.state = (shore_light_state_t){'+light.level+', '+light.kelvin+', '+(light.on?'true':'false')+'};',
  '    shore_light_t *lamp = shore_light_create(parent, &cfg);',
  '    if (lamp) {',
  ...(light.largeTouch?['        shore_light_set_large_touch(lamp, true);']:[]),
  ...paletteCode(projectPalette,'light','lamp','        '),
  '        lv_obj_add_event_cb(shore_light_object(lamp), changed, LV_EVENT_VALUE_CHANGED, lamp);',
  '        output(lamp);','    }','    return lamp;','}'
 ].join('\n');
}
function initLight(){
 $('lampStandard').onclick=()=>changeLampLayout(false);
 $('lampLarge').onclick=()=>changeLampLayout(true);
 $('lightTab').onclick=openLight;
 $('lightPower').onclick=()=>editLight({on:light.on^1});
 $('lightLevel').oninput=ev=>editLight({level:+ev.target.value});
 $('lightColor').oninput=ev=>editLight({kelvin:+ev.target.value});
 [...$('lightScenes').children].forEach((b,i)=>b.onclick=()=>editLight({level:lightScenes[i][0],kelvin:lightScenes[i][1],on:1}));
}
