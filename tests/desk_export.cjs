// SPDX-License-Identifier: MIT
// Compile an exported header and compare each of its pages against the
// corresponding offline demo, using matching LVGL and the same panel shape.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const build=path.resolve(process.argv[2]||'build');
const root=path.resolve(__dirname,'..');
const header=path.resolve(process.argv[3]||path.join(root,'examples/profiles/desk-sunset.h'));
const html=fs.readFileSync(process.argv[4]||path.join(root,'examples/demos/desk.html'),'utf8');
const scene=JSON.parse(Buffer.from(html.match(/decode\('([\w+/=]+)'\)/)[1],'base64'));
assert.equal(scene.view,'desk');
const {coast:c,light:l,meter:m}=scene.state;
const mod=new WebAssembly.Module(Buffer.from(html.match(/new WebAssembly\.Module\(decode\('([\w+/=]+)'\)/)[1],'base64'));
const sim=fs.readFileSync(path.join(root,'sim/ShoreUI.html'),'utf8');
const profiles=JSON.parse(sim.match(/const profiles=(.*);/)[1]);
const cwd=fs.mkdtempSync(path.join(build,'desk-check-'));
fs.copyFileSync(header,path.join(cwd,'desk_sample.h'));
fs.writeFileSync(path.join(cwd,'mount.c'),[
  '#include "desk_sample.h"',
  'static shore_desk_t *d;',
  '__attribute__((export_name("mount"))) int mount(int round) {',
  '    d = shore_desk_from_project(lv_screen_active(), round ? SHORE_ROUND : SHORE_RECT);',
  '    return d != NULL;',
  '}',
  '__attribute__((export_name("show"))) int show(int page) { return shore_desk_show(d, page); }',
  '__attribute__((export_name("pick"))) int pick(int k) { return shore_desk_open_sensor(d, k); }'
].join('\n'));
const args=fs.readFileSync(path.join(build,'cc.rsp'),'utf8');
fs.writeFileSync(path.join(cwd,'test.rsp'),args+'\n"mount.c"\n');
execFileSync('zig',['cc','@test.rsp'],{cwd,stdio:'inherit'});
const compiled=new WebAssembly.Module(fs.readFileSync(path.join(cwd,'shore.wasm')));
function boot(module,w,h,r){
    const api=new WebAssembly.Instance(module,{}).exports;
    api._initialize();
    const ptr=api.boot(w,h,r);
    assert(ptr);
    return {api,pixels:()=>{api.redraw();return Buffer.from(new Uint8Array(api.memory.buffer,ptr,w*h*2))}};
}
let checks=0;
for(const [i,presets] of profiles.entries())for(const [w,h] of presets){
    const round=+(i===3);
    const native=boot(compiled,w,h,round),demo=boot(mod,w,h,round),e=demo.api;
    assert(native.api.mount(round));
    e.style(c.theme,+c.panorama,+c.still);
    e.set(c.minute,c.speed,c.bay,+c.playing);
    // Normalize animation phase. The board always starts on frame zero.
    new Int16Array(e.memory.buffer,e.meter_data(),m.data.length).set(m.data.map(v=>v===null?-32768:v));
    assert(e.desk_open(m.kind,m.theme,m.first,m.step,m.data.length,m.selected,+m.detail,
                       l.level,l.kelvin,+l.on,l.theme));
    if(c.largeTouch)assert.equal(e.large_touch(1),1);
    if(l.largeTouch)assert.equal(e.light_large_touch(1),1);
    if(scene.state.countdown)assert(e.desk_countdown(scene.state.countdown));
    const extra=scene.state.extra||[];
    for(const s of extra){
        new Int16Array(e.memory.buffer,e.meter_data(),s.data.length).set(s.data.map(v=>v===null?-32768:v));
        assert(e.desk_add(s.kind,s.theme,s.first,s.step,s.data.length,s.selected,+s.detail));
    }
    if(scene.palette)assert(e.palette(1,...scene.palette));
    if(extra.length){
        if(scene.state.days)scene.state.days.forEach((day,k)=>assert(e.compare_day(k,day)));
        assert(e.desk_show(scene.state.compare?5:4));
        assert(native.pixels().equals(demo.pixels()),'overview at startup '+[w,h,round]);
        checks++;
    }
    for(const page of scene.state.countdown?[0,1,2,3,6]:[0,1,2,3]){
        assert(native.api.show(page)&&e.desk_show(page));
        assert(native.pixels().equals(demo.pixels()),'export mismatch '+[w,h,round,page]);
        checks++;
    }
    for(const s of extra){
        assert(native.api.pick(s.kind)&&e.desk_sensor(s.kind));
        assert(native.pixels().equals(demo.pixels()),'sensor mismatch '+[w,h,round,s.kind]);
        checks++;
    }
}
console.log(path.basename(header)+': '+checks+' exported C and HTML startup frames match.');
