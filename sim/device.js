// SPDX-License-Identifier: MIT
// Shared between the editor's isolated import preview and standalone demos.
// A scene contains only one view. No references to editor globals here.
const wheelKeys=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter','Escape'];
function wheelTime(minute){
 return String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
}
function wheelLabel(api){
 return '滚轮调时 '+wheelTime(api.wheel_info(0))+'，已选'+(api.wheel_info(9)?'分钟':'小时')+'，左右换列，上下调值，回车确认，Esc 取消';
}
function setDevicePalette(api,colors){
 if(!(colors?api.palette(1,...colors):api.palette(0,0,0,0,0)))throw Error('未能切换配色，请松开触点后再试。');
}
function enableLampTouch(api){
 if(api.light_large_touch(1)!==1)throw Error('未能启用灯光大触区。');
}
function enableLargeTouch(api){
 if(api.large_touch(1)!==1)throw Error('未能启用海岸大触区。');
}
function bootDevice(module,scene,coast=null){
 const api=new WebAssembly.Instance(module,{}).exports;
 api._initialize();
 return mountDevice(api,scene,coast);
}
// The atlas owns one private module instance. Each size must create a new
// LVGL layout. Copy pixels before the next mount reuses its framebuffer.
function mountDevice(api,scene,coast=null){
 const {screen:{w,h,round},view,state:s}=scene;
 const address=api.boot(w,h,round);
 if(!address)throw Error('无法创建指定尺寸的屏幕。');
 const c=view==='desk'?s.coast:view==='coast'?s:coast;
 if(c){
   api.style(c.theme,+c.panorama,+c.still);
   api.set(c.minute,c.speed,c.bay,+c.playing);
   if(!api.scene_restore(c.phase,c.fraction,c.idle,+c.hidden))throw Error('海岸动画进度无效。');
   if(c.largeTouch&&view!=='desk')enableLargeTouch(api);
 }
 if(view==='desk'){
   const m=s.meter,l=s.light;
   const data=new Int16Array(api.memory.buffer,api.meter_data(),m.data.length);
   data.set(m.data.map(v=>v===null?-32768:v));
   if(!api.desk_open(m.kind,m.theme,m.first,m.step,m.data.length,m.selected,+m.detail,
      l.level,l.kelvin,+l.on,l.theme))throw Error('无法创建触屏桌面。');
   if(c.largeTouch)enableLargeTouch(api);
   if(l.largeTouch)enableLampTouch(api);
   if(s.countdown!==undefined&&(!Number.isInteger(s.countdown)||s.countdown<1||s.countdown>3600||
      !api.desk_countdown(s.countdown)))throw Error('桌面倒计时时长无效。');
   if(s.extra){
      for(const q of s.extra){
         new Int16Array(api.memory.buffer,api.meter_data(),q.data.length)
            .set(q.data.map(v=>v===null?-32768:v));
         if(!api.desk_add(q.kind,q.theme,q.first,q.step,q.data.length,q.selected,+q.detail))
            throw Error('无法加入其他传感器记录。');
      }
      if(s.days)s.days.forEach((day,k)=>api.compare_day(k,day));
      if(!api.desk_show(s.compare?5:4))throw Error('无法打开传感器页面。');
   }
 }else if(view==='light'){
   if(!api.light_set(s.level,s.kelvin,+s.on,s.theme))throw Error('灯光设置无法载入。');
   if(s.largeTouch)enableLampTouch(api);
 }else if(view==='meter'){
   const data=new Int16Array(api.memory.buffer,api.meter_data(),s.data.length);
   data.set(s.data.map(v=>v===null?-32768:v));
   if(!api.meter_slots(s.kind,s.theme,s.first,s.step,s.data.length)||
      !api.meter_pick(s.selected)||!api.meter_detail(+s.detail))
       throw Error('传感器记录无法载入。');
 }
 if(scene.palette)setDevicePalette(api,scene.palette);
 if(view==='coast'&&scene.editTime&&!api.wheel_open())throw Error('无法打开时分滚轮。');
 api.redraw();api.take_regions();
 return {api,address};
}
function rgb565Pixels(data,view){
 const out=data.data;
 for(let i=0,j=0;i<view.length;i++){
   const v=view[i],r=v>>11,g=v>>5&63,b=v&31;
   out[j++]=(r<<3)|(r>>2);out[j++]=(g<<2)|(g>>4);out[j++]=(b<<3)|(b>>2);out[j++]=255;
 }
}
function blitDevice(target,device){
 const {width:w,height:h}=target;
 const ctx=target.getContext('2d',{alpha:false});
 const img=ctx.createImageData(w,h);
 rgb565Pixels(img,new Uint16Array(device.api.memory.buffer,device.address,w*h));
 ctx.putImageData(img,0,0);
}
function sceneName(scene){
 if(scene.view==='desk')return scene.state.countdown?'专注桌面':'三页桌面';
 if(scene.view==='light')return '灯光调节';
 if(scene.view==='meter')return ['温度','湿度','电压'][scene.state.kind]+(scene.state.detail?'精读':'记录');
 return scene.state.panorama?'全景时钟':'潮汐仪表';
}
function screenCaption(screen){
 const {w,h,round}=screen;
 return (round?'圆屏':w===h?'方屏':w>h?'横屏':'竖屏')+' · '+w+' × '+h;
}
function sceneValue(scene,api){
 const stamp=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
 if(scene.view==='light'){
   return (api.light_info(2)?'':'关灯 · ')+api.light_info(0)+'% · '+api.light_info(1)+' K';
 }
 if(scene.view==='meter'){
    const n=api.meter_info(3),kind=scene.state.kind,dp=kind===2?2:1;
    return stamp(api.meter_info(2))+' · '+(n===-32768?'缺测':(n/10**dp).toFixed(dp)+[' °C','%',' V'][kind]);
 }
 return ['白屿湾','松岬港','月牙岛'][api.get(2)]+' · '+stamp(api.get(0));
}
