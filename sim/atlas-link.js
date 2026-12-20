// SPDX-License-Identifier: MIT
// Send only the scene being inspected, without other sensor histories,
// file names, controller settings or the undo buffer.
function atlasScene(source){
 const scene=sceneFor(readProject());
 delete scene.name;
 const s=scene.state;
 if(source==='lab'){
    const api=lab.screens[0].api;
    if(lab.lamp)scene.state=readLight(api);
    else if(lab.series)Object.assign(s,{selected:api.meter_info(1),detail:!!api.meter_info(9),theme:lab.state.theme});
    else Object.assign(s,{minute:api.get(0),speed:api.get(1),bay:api.get(2),playing:!!api.get(3),
      theme:api.get(5),panorama:!!api.get(6),still:!!api.get(7),
      phase:api.scene_clock(0)>>>0,fraction:api.scene_clock(1),idle:api.scene_clock(2),hidden:!api.get(10)});
    if(api.wheel_info(0)>=0){
       scene.editTime=true;
       scene.field=api.wheel_info(9);
       s.minute=api.wheel_info(0);
    }
    scene.screen=projectScreen(lab.screens[0].spec);
 }
 scene.title=scene.editTime?'滚轮调时':sceneName(scene);
 return scene;
}
function initAtlas(){
 const dialog=$('atlas'),frame=$('atlasFrame');
 let source=null;
 function open(from,reach=false){
    if(dialog.open)return;
    if(from==='lab')labCancel();
    if(active!==null){active=null;e.cancel();render()}
    source=from;
    const payload={scenes:[atlasScene(from)],sizes:profiles,defaults:originalSizes.map(group=>group.length),
      source,reach,calibrated:from==='main'&&e.cal_info(0)===4};
    const encode=t=>bytes64(new TextEncoder().encode(t));
    frame.srcdoc=atlasSource.replace('__ATLAS_SEED__',encode(JSON.stringify(payload)))
       .replace('__ATLAS_WASM__',bytes64(projectBytes)).replace('__ATLAS_LEGAL__',encode($('legal').textContent));
    dialog.showModal();
 }
 $('atlasOpen').onclick=()=>open('main');
 $('touchCompare').onclick=()=>open('main',true);
 $('lampCompare').onclick=()=>open('main',true);
 $('labAtlas').onclick=()=>open('lab');
 dialog.onclose=()=>{
    if(dialog.open)return;
    frame.removeAttribute('srcdoc');
    source=null;last=0;
 };
 window.addEventListener('message',ev=>{
    if(!dialog.open||ev.source!==frame.contentWindow)return;
    if(ev.data?.type==='atlas-close'){dialog.close();return}
    if(ev.data?.type==='atlas-layout'){
       const change=ev.data.view==='light'?changeLampLayout:ev.data.view==='coast'?changeCoastLayout:null;
       if(source==='main'&&change&&typeof ev.data.large==='boolean'&&change(ev.data.large))dialog.close();
       return;
    }
    if(ev.data?.type!=='atlas-select')return;
    const {group,index}=ev.data;
    if(!Number.isInteger(group)||!Number.isInteger(index)||!profiles[group]?.[index])return;
    if(source==='lab'&&lab){
       const screens=lab.screens.map(s=>s.spec);
       if(group!==screens[0][0]||index!==screens[0][1])labMount([[group,index],...screens.slice(1)]);
    }else if(source==='main'&&(group!==shape||index!==$('resolution').selectedIndex)){
       choose(group,index);
    }
    dialog.close();
 });
}
