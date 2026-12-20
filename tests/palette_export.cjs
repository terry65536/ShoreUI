// SPDX-License-Identifier: MIT
// Compile trusted local palette headers and compare the rendered pixels with
// each standalone HTML sample. The extra entry point exists only in this test.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {mount,capture,sizes}=require('./palette.cjs');
const root=path.resolve(__dirname,'..'),build=path.resolve(process.argv[2]||'build');
const cwd=fs.mkdtempSync(path.join(build,'palette-'));
const samples=['palette','palette-sand'];
const cc=fs.readFileSync(path.join(build,'cc.rsp'),'utf8');
const host=path.join(root,'sim/host.c').replaceAll('\\','/');
assert(cc.includes('"'+host+'"'),'Run sim/build.py for this source tree first');
const code=['#include "'+host+'"'];
samples.forEach((tag,i)=>{
    const name=tag+'.h';
    fs.copyFileSync(path.join(root,'examples/profiles',name),path.join(cwd,name));
    code.push('#define shore_project_palette theme'+i,'#include "'+name+'"','#undef shore_project_palette');
});
code.push('EXPORT(apply_local) int apply_local(int i){',
    'const shore_palette_t *p=i?&theme1:&theme0;',
    'if(desk)return shore_desk_palette(desk,p);',
    'if(light)return shore_light_palette(light,p);',
    'if(meter)return shore_meter_palette(meter,p);',
    'if(picker)return shore_picker_palette(picker,p);',
    'if(ruler)return shore_ruler_palette(ruler,p);',
    'return shore_ui_palette(ui,p);}');
fs.writeFileSync(path.join(cwd,'wrappers.c'),code.join('\n'));
fs.writeFileSync(path.join(cwd,'test.rsp'),cc.replace('"'+host+'"','"wrappers.c"'));
execFileSync('zig',['cc','@test.rsp'],{cwd,stdio:'inherit'});
const native=require('./frame.cjs').load(path.join(cwd,'shore.wasm'));
const profiles=sizes(fs.readFileSync(path.join(root,'sim/ShoreUI.html'),'utf8'));
let frames=0;
for(const [id,name] of samples.entries()){
    const html=fs.readFileSync(path.join(root,'examples/demos',name+'.html'),'utf8');
    const {colors,screens}=JSON.parse(html.match(/id="initial">([^<]+)</)[1]);
    const json=JSON.parse(fs.readFileSync(path.join(root,'examples/profiles',name+'.json'),'utf8'));
    assert.deepEqual(json.colors.map(s=>parseInt(s.slice(1),16)),colors);
    const bytes=Buffer.from(html.match(/const binary='([\w+/=]+)'/)[1],'base64');
    assert(bytes.equals(fs.readFileSync(path.join(build,'shore.wasm'))));
    const web=new WebAssembly.Instance(new WebAssembly.Module(bytes),{}).exports;
    web._initialize();
    assert.equal(screens.length,3);
    for(const [w,h,r] of profiles)for(let mode=0;mode<9;mode++){
        const a=native.boot(w,h,r),b=web.boot(w,h,r);
        assert(a&&b);
        mount(web,mode);mount(native,mode);
        assert(native.apply_local(id)&&web.palette(1,...colors));
        assert(capture(native,a,w,h).equals(capture(web,b,w,h)),[name,w,h,r,mode].join('/'));
        frames++;
    }
}
console.log(frames+' matching palette frames from exported headers and HTML. Both JSON files match.');
