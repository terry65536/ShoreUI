// SPDX-License-Identifier: MIT
// Compare the final, composited RGB565 frames, not just the artwork.
// Optional second argument: an older self-contained simulator as reference.
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
function load(file) {
    const html = fs.readFileSync(file, 'utf8');
    const b64 = html.match(/atob\('([A-Za-z0-9+/=]+)'\)/)[1];
    const mod = new WebAssembly.Module(Buffer.from(b64, 'base64'));
    const e = new WebAssembly.Instance(mod, {}).exports;
    e._initialize();
    return {e, profiles: JSON.parse(html.match(/const profiles=(.*);/)[1])};
}
const options = process.argv.slice(2), inputs = options.filter(x=>!x.startsWith('--'));
const matrix = options.includes('--matrix');
const file = inputs[0] || path.resolve(__dirname, '../sim/ShoreUI.html');
const {e: a, profiles} = load(file), {e: b} = load(inputs[1] || file);
if (options.includes('--panel')) {
    a.panel_rows(1); b.panel_rows(1);
    if (!matrix) console.log('Testing with a 24-row RGB565 draw buffer on both sides.');
}
if (b.partial) b.partial(0);
let startA, startB, width, height, frames = 0, bytesA = 0, bytesB = 0, callsA = 0;
let lastA, lastB, note, views = 0;
function both(name, ...args) {
    a[name](...args);
    b[name](...args);
}
function boot(w, h, round) {
    width = w; height = h;
    startA = a.boot(w,h,round);
    startB = b.boot(w,h,round);
    assert(startA && startB);
    assert.equal(a.get(8), b.get(8), 'texture allocation mismatch');
    reset();
}
function reset() {
    both('redraw');
    a.take_regions();
    if (b.take_regions) b.take_regions();
    lastA = a.get(9);
    lastB = b.get(9);
}
function compare() {
    both('redraw');
    const count = a.take_regions();
    assert(count >= 0 && count <= 128, 'flush trace overflow');
    const boxes = new Uint16Array(a.memory.buffer, a.regions(), 4 * count);
    let sum = 0;
    for (let n = 0; n < boxes.length; n += 4) {
        const [x,y,r,t] = boxes.subarray(n,n+4);
        assert(x <= r && y <= t && r < width && t < height, 'region outside viewport');
        sum += (r-x+1) * (t-y+1) * 2;
    }
    const deltaA = (a.get(9)-lastA) >>> 0, deltaB = (b.get(9)-lastB) >>> 0;
    lastA = a.get(9); lastB = b.get(9);
    assert.equal(deltaA, sum, 'box area does not match the flush counter');
    assert.equal(a.take_regions(), 0, 'trace was not consumed');
    if (b.take_regions) b.take_regions();
    const p = Buffer.from(a.memory.buffer, startA, width*height*2);
    const q = Buffer.from(b.memory.buffer, startB, width*height*2);
    if (!p.equals(q)) {
        const diff = [];
        for (let j=0; j<p.length && diff.length<6; j+=2) {
            if (p.readUInt16LE(j) !== q.readUInt16LE(j))
                diff.push([j/2%width,Math.floor(j/2/width)]);
        }
        assert.fail(JSON.stringify({note,frames,firstDifferences:diff,boxes:[...boxes]}));
    }
    for (const field of [0,1,2,3,5,6,7,8,10])
        assert.equal(a.get(field), b.get(field), 'state diverged');
    frames++; bytesA += deltaA; bytesB += deltaB; callsA += count;
    return [deltaA,deltaB];
}
function step(ms = 125) {
    both('tick', ms);
    return compare();
}
function run(w,h,round,m,bay,wide,n,speed=1) {
    boot(w,h,round);
    both('set',m,speed,bay,1);
    both('style',bay,wide,0);
    reset();
    note = {w,h,round,m,bay,wide,speed};
    const callsPart=a.redraw(),callsFull=b.redraw();
    const first = bytesA, ref = bytesB;
    for (let i=0; i<n; i++) {
        note.index = i;
        const [p,q] = step();
        assert(p > 0 && p <= q, 'unexpected traffic '+JSON.stringify({note,p,q}));
    }
    views++;
    return [bytesA-first,bytesB-ref,(a.redraw()-callsPart)>>>0,(b.redraw()-callsFull)>>>0];
}
// A single CSV on stdout. Callback counts are the number of LVGL flushes
// before strip merging, not the number of boxes drawn in the report.
if (matrix) {
    const lines = ['width,height,shape,bay,minute,view,speed,buffer_bytes,frames,whole_bytes,partial_bytes,saved_pct,whole_flushes,partial_flushes'];
    for (const [shape,sizes] of profiles.entries()) for (const [w,h] of sizes)
    for (const bay of [0,1,2]) for (const wide of [0,1]) for (const m of [740,1320])
    for (const speed of [1,60,300,900]) {
        const [part,full,cp,cf]=run(w,h,shape===3,m,bay,wide,8,speed);
        const capacity=24*2*(options.includes('--panel')?w:1024);
        lines.push([w,h,['landscape','portrait','square','round'][shape],bay,m,
            wide?'panorama':'dashboard',speed,capacity,8,full,part,
            (100*(1-part/full)).toFixed(2),cf,cp].join(','));
    }
    assert.equal(frames,views*8);
    console.log(lines.join('\n'));
    process.exitCode=0;
    return;
}
// Use a fresh boot for the published one-second measurement.
const [motion,baseline] = run(480,320,0,730,0,0,8);
assert.equal(baseline,480*172*2*8);
assert(motion < baseline*.6, 'daytime partial refresh regression');
console.log('480x320 12:10, one second at 1x', {motion,baseline});
for (const [shape,sizes] of profiles.entries()) {
    for (const [w,h] of sizes) {
        for (const bay of [0,1,2]) for (const wide of [0,1]) for (const m of [740,1320]) {
            const [sent,ref] = run(w,h,shape===3,m,bay,wide,8);
            assert(sent < ref, 'no saving '+JSON.stringify(note));
        }
    }
}
console.log('Preset comparisons:', views-1, 'frames:', frames-8,
            'partial:', bytesA-motion, 'whole scene:', bytesB-baseline);
// Nonstandard aspect ratios, edge-of-budget layouts and longer animation phases.
// 100 ticks cover a full meteor, beam, and windmill cycle.
for (const [w,h,r] of [[128,128,1],[129,129,1],[255,128,0],[256,128,0],
                       [169,473,0],[347,131,0],[467,467,1],[1024,640,0],[809,809,1]]) {
    run(w,h,r,1320,0,1,100);
    run(w,h,r,1320,1,0,100);
    run(w,h,r,365,0,0,26);
    run(w,h,r,1055,2,1,26);
}
boot(480,320,0);
note = 'jumps, reduced motion, idle and pointer';
both('set',1439,60,0,1); both('style',0,0,0); reset();
for (let i=0; i<8; i++) step();
assert.equal(a.get(0),0);
for (const k of [1,2,3,4,5,6,7,8]) {both('action',k);compare();step()}
both('style',2,1,0);both('set',1200,1,0,1);reset();
for(let i=0;i<26;i++) step();
assert.equal(a.get(10),0);
for (const d of [1,0]) {both('touch',220,125,d);step(32)}
assert.equal(a.get(10),1);
both('style',0,0,0);compare();
for(const [x,d] of [[45,1],[221,1],[367,0]]) {both('touch',x,245,d);step(30)}
assert.equal(a.get(3),0);
for(let i=0;i<8;i++) assert.deepEqual(step(),[0,0]);
both('style',0,0,1);both('set',730,1,0,1);reset();
for(let i=0;i<8;i++) assert.deepEqual(step(),[0,0]);
// Toggling comparison mode must not reset the clock, wake controls or dirty pixels.
a.partial(0);assert.deepEqual(compare(),[0,0]);a.partial(1);
assert.deepEqual(compare(),[0,0]);
console.log('Identical RGB565 frames:',frames,'validated regions:',callsA,
            'including midnight, jumps, gestures, idle and still mode.');
