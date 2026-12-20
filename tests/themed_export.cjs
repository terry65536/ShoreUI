// SPDX-License-Identifier: MIT
// Compare the six unmodified UI snippets produced by tests/themed.py with
// their standalone players. Use trusted local test outputs only.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const build=path.resolve(process.argv[2]||'build');
const samples=path.resolve(process.argv[3]||path.join(build,'themed-samples'));
const stem=process.argv[4]||'themed';
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(file,'utf8');
const boot=require('node:vm').runInNewContext(read(path.join(root,'sim/device.js'))+'\nbootDevice');
const profiles=JSON.parse(read(path.join(root,'sim/ShoreUI.html')).match(/const profiles=(.*);/)[1]);
const views=process.argv[5]==='light'?['light']:['ui','meter','light'];
const demos=views.map(name=>{
    const html=read(path.join(samples,stem+'-'+name+'.html'));
    const scene=JSON.parse(Buffer.from(html.match(/decode\('([\w+/=]+)'\)/)[1],'base64'));
    assert.equal(scene.view,name==='ui'?'coast':name);
    assert.equal(scene.palette.length,4);
    const bytes=Buffer.from(html.match(/new WebAssembly\.Module\(decode\('([\w+/=]+)'\)/)[1],'base64');
    return {scene,mod:new WebAssembly.Module(bytes)};
});
function compile(round){
    const cwd=fs.mkdtempSync(path.join(build,'snippet-check-'));
    for(const name of views){
        const src=stem+'-'+name+(round?'-round':'')+'.c';
        fs.copyFileSync(path.join(samples,src),path.join(cwd,name+'.c'));
    }
    fs.writeFileSync(path.join(cwd,'mount.c'),[
        ...views.map(name=>'#include "'+name+'.c"'),
        '__attribute__((export_name("mount"))) int mount(int view) {',
        '    lv_obj_t *root = lv_screen_active();',
        '    lv_obj_set_hidden(lv_obj_get_child(root, 0), true);',
        ...views.map((name,i)=>'    if (view == '+i+') { '+(name==='ui'?
            'show_shore(root); return 1;':'return open_'+name+'(root) != NULL;')+' }'),
        '    return 0;',
        '}'
    ].join('\n'));
    fs.writeFileSync(path.join(cwd,'test.rsp'),read(path.join(build,'cc.rsp'))+'\n"mount.c"\n');
    execFileSync('zig',['cc','@test.rsp'],{cwd,stdio:'inherit'});
    return new WebAssembly.Module(fs.readFileSync(path.join(cwd,'shore.wasm')));
}
const modules=[compile(false),compile(true)];
let frames=0;
for(const [group,sizes] of profiles.entries())for(const [w,h] of sizes){
    const round=group===3;
    for(const [index,{scene,mod}] of demos.entries()){
        const api=new WebAssembly.Instance(modules[+round],{}).exports;
        api._initialize();
        const ptr=api.boot(w,h,round);
        assert(ptr&&api.mount(index));
        api.redraw();
        const ref=boot(mod,{...scene,screen:{w,h,round}});
        const pixels=Buffer.from(api.memory.buffer,ptr,w*h*2);
        const expected=Buffer.from(ref.api.memory.buffer,ref.address,w*h*2);
        assert(pixels.equals(expected),scene.view+' '+[w,h,round]);
        frames++;
    }
}
console.log('Themed single-view C snippets and HTML players match on '+frames+' RGB565 frames.');
