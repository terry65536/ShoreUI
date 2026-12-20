// SPDX-License-Identifier: MIT
// Reuse sim/build.py's compiler arguments. The shipped module stays unchanged.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const cwd=path.resolve(process.argv[2]||'build');
const args=fs.readFileSync(path.join(cwd,'cc.rsp'),'utf8');
assert(args.includes('"shore.wasm"'),'Run sim/build.py first');
const test=path.join(__dirname,'widgets.c').replaceAll('\\','/');
fs.writeFileSync(path.join(cwd,'widgets.rsp'),
    args.replace('"shore.wasm"','"widgets.wasm"')+'\n"'+test+'"\n');
execFileSync('zig',['cc','@widgets.rsp'],{cwd,stdio:'inherit'});
const e=require('./frame.cjs').load(path.join(cwd,'widgets.wasm'));
const addr=e.boot(320,240,0);
e.set(1062,60,0,0);
function check(rc){assert.equal(rc,0,'failed C assertion at widgets.c line '+rc)}
function pixels(first,last){
    e.redraw();
    return new Uint16Array(e.memory.buffer,addr,320*240).slice(first*320,last*320);
}
check(e.check_touch_core());
console.log('16-bit sensor range, fit tolerance, clipping and unchanged outputs on failure passed.');
check(e.mount_widgets());
const original=pixels(144,234);
assert(new Set(original).size>20);
e.mutate_source();
assert.deepEqual(pixels(144,234),original,'samples must be copied');
assert.equal(e.widget_events(),0);
e.touch(24,180,1);assert(e.widget_cursor()<25);
e.touch(159,180,1);assert(Math.abs(e.widget_cursor()-500)<10);
e.touch(295,180,0);assert(e.widget_cursor()>975);
assert(e.widget_events()>=3);assert.equal(e.get(0),1062,'event leaked to sibling');
const day=pixels(0,140),chart=pixels(144,234);
e.change_art();
assert.notDeepEqual(pixels(0,140),day,'standalone scene was not updated');
assert.deepEqual(pixels(144,234),chart,'scene update affected the chart');
check(e.test_lifetimes());
console.log('Independent widgets, data ownership, drag events, resize, instance isolation and deletion passed.');
