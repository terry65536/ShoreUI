// SPDX-License-Identifier: MIT
// Reuse sim/build.py's compiler arguments. The shipped module stays unchanged.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const cwd=path.resolve(process.argv[2]||'build');
const args=fs.readFileSync(path.join(cwd,'cc.rsp'),'utf8');
assert(args.includes('"shore.wasm"'),'Run sim/build.py first');
const test=path.join(__dirname,'widgets.c').replaceAll('\\','/');
fs.writeFileSync(path.join(cwd,'widgets.rsp'),
    args.replace('"shore.wasm"','"widgets.wasm"')+'\n"'+test+'"\n"-I'+path.dirname(test).replaceAll('\\','/')+'/rtos"\n');
execFileSync('zig',['cc','@widgets.rsp'],{cwd,stdio:'inherit'});
const e=require('./frame.cjs').load(path.join(cwd,'widgets.wasm'));
const addr=e.boot(320,240,0);
e.set(1062,60,0,0);
function check(rc){assert.equal(rc,0,'failed C assertion at widgets.c line '+rc)}
function pixels(first,last){
    e.redraw();
    return new Uint16Array(e.memory.buffer,addr,320*240).slice(first*320,last*320);
}
check(e.countdown_pair(0));e.redraw();
e.touch(235,51,1);check(e.countdown_pair(1));
e.touch(235,51,0);check(e.countdown_pair(2));
e.tick(1500);check(e.countdown_pair(3));e.tick(1500);check(e.countdown_pair(4));
console.log('Offset countdown pair, draft resize, independent timers and deletion on READY passed.');
check(e.check_targets());
console.log('Target rows, offsets, empty meter, large touch, edit guard and resize passed.');
check(e.check_palette());
check(e.clock_pair(0));e.redraw();
function clockAction(index,field,pressedOnly=false){
    const x=e.clock_position(index,field),y=e.clock_position(index,field+1);
    e.touch(x,y,1);
    if(!pressedOnly)e.touch(x,y,0);
    return [x,y];
}
clockAction(0,0);check(e.clock_pair(1));
clockAction(0,4);clockAction(1,0);clockAction(1,2);check(e.clock_pair(2));e.redraw();
const pendingClock=clockAction(0,4,true);
check(e.clock_pair(3));e.touch(...pendingClock,0);e.redraw();
check(e.clock_pair(4));
console.log('Offset 5-minute timewheels, isolation, silent writes, cancel, resize, commit and deletion passed.');
console.log('Palette isolation, child inheritance, atomic rejection and preset restoration passed.');
check(e.check_rgb());
console.log('All 16,777,216 RGB888 colors round-trip through HSV and match RGB565.');
check(e.check_picker(0));e.redraw();
e.touch(76,99,1);e.touch(76,99,0);
e.touch(34,157,1);e.tick(650);e.touch(34,157,0);
e.touch(62,157,1);check(e.check_picker(1));e.touch(62,157,0);
check(e.check_picker(2));
console.log('Two offset pickers, hold-to-save, invalid updates, resize and teardown passed.');
check(e.check_keypad(0));e.redraw();
e.touch(108,80,1);e.touch(108,80,0);
check(e.check_keypad(1));e.redraw();
e.touch(108,80,1);check(e.check_keypad(2));e.touch(108,80,0);
check(e.check_keypad(3));
console.log('Standalone keypad, offset, keyboard, ready/cancel, atomic updates, resize and child reuse passed.');
check(e.check_rulers(0));e.redraw();
e.touch(118,149,1);e.touch(118,149,0);
e.touch(259,144,1);check(e.check_rulers(1));e.touch(259,144,0);
check(e.check_rulers(2));
console.log('Two offset rulers, single event, atomic config, resize during press and teardown passed.');
check(e.check_feed_queue());
console.log('FreeRTOS adapter passed with a host FIFO: budget, overflow, gap repair and teardown.');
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
const ref=require('./frame.cjs').load(path.join(cwd,'widgets.wasm'));
const reference=ref.boot(320,240,0);
ref.set(1062,60,0,0);
check(ref.mount_widgets());
ref.mutate_source();
ref.change_art();
let count=0,smaller=0;
for(const [w,h] of [[293,133],[303,171],[335,251],[37,27],[31,23]]){
    e.place_art(w,h,0);
    ref.place_art(w,h,1);
    for(const minute of [329,330,389,390,1030,1140,1141])
    for(const bay of [0,1,2])
    for(const phase of [0,1,2,4,5,7,11,12,14,15,21,22,23,37,39,0xfffffffe,0xffffffff,0]){
        const a=e.get(9),b=ref.get(9);
        for(const inst of [e,ref]){
            inst.animate_art(minute,bay,phase);
            inst.redraw();
        }
        const part=Buffer.from(e.memory.buffer,addr,320*240*2);
        const full=Buffer.from(ref.memory.buffer,reference,320*240*2);
        assert(part.equals(full),'offset scene mismatch '+[w,h,minute,bay,phase].join('/'));
        if(((e.get(9)-a)>>>0)<((ref.get(9)-b)>>>0))smaller++;
        count++;
    }
}
assert(smaller>count/3);
console.log(count+' offset scene frames match, including clipped edges, jumps and phase wrap.');
check(e.test_lifetimes());
check(e.meter_pair());
e.redraw();
assert.equal(e.meter_callbacks(),0);
e.touch(190,125,1);e.touch(190,125,0);e.redraw();
assert.equal(e.meter_callbacks(),0,'cross-instance event');
e.touch(16,128,1);e.touch(16,128,0);e.redraw();
assert.equal(e.meter_callbacks(),1,'a tap should only select once');
e.touch(76,68,1);e.touch(76,68,0);e.redraw();
assert.equal(e.meter_callbacks(),2,'return to latest');
e.destroy_pair();
check(e.test_cards());e.redraw();
for(const x of [74,74,171]){
    const y=x===171?31:94;
    e.touch(x,y,1);e.touch(x,y,0);e.redraw();
}
check(e.card_check(0));
e.touch(234,94,1);e.touch(234,94,0);e.redraw();
check(e.card_check(1));
e.destroy_pair();
check(e.desk_pair());e.redraw();
e.touch(104,127,1);e.touch(104,127,0);e.redraw();
check(e.check_desks(0));e.redraw();
e.touch(210,122,1);
check(e.check_desks(1));e.redraw();
e.touch(210,122,0);
e.touch(211,133,1);e.touch(211,133,0);e.redraw();
check(e.check_desks(2));
check(e.pair_sensors(0));e.redraw();
const initial=pixels(30,174);
check(e.pair_sensors(1));e.redraw();
const changed=pixels(30,174);
assert.notDeepEqual(initial,changed,'new data should repaint the visible cards');
e.touch(67,116,1);e.touch(67,116,0);e.redraw();
e.touch(237,103,1);e.touch(237,103,0);e.redraw();
check(e.pair_sensors(2));
check(e.pair_focus(0));e.redraw();
e.touch(242,91,1);e.touch(242,91,0);e.tick(1200);
check(e.pair_focus(1));e.redraw();e.take_regions();
e.tick(1000);e.redraw();check(e.pair_focus(2));
assert.equal(e.take_regions(),1);
const [x1,y1,x2,y2]=new Uint16Array(e.memory.buffer,e.regions(),4);
assert(x1>=170&&x2<306&&y1>=30&&y2<166,'shortcut damage escaped second desktop');
e.destroy_pair();
console.log('Two offset desktop countdowns, timer isolation, resize, local damage and parent teardown passed.');
console.log('Two and three sensors on adjacent desktops, empty histories and independent updates passed.');
console.log('Two offset desktops, silent navigation, independent samples, resize and teardown passed.');
check(e.light_pair());e.redraw();
e.touch(74,70,1);e.touch(74,70,0);
check(e.light_pair_check(0));
e.touch(234,76,1);
check(e.light_pair_check(1));
e.touch(234,76,0);e.redraw();
e.touch(236,44,1);e.touch(236,44,0);
check(e.light_pair_check(2));
e.destroy_pair();
console.log('124,800 light mixes, two controllers, independent input, resize during tap and cleanup passed.');
console.log('Two offset test cards, circular corners, unique hit events, resize, reset and teardown passed.');
console.log('Empty meters, nonzero offsets, midnight, isolated callbacks and teardown passed.');
console.log('Independent widgets, data ownership, drag events, resize, instance isolation and deletion passed.');
