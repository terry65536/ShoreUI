# SPDX-License-Identifier: MIT
"""Run with Python + Playwright + Chromium. The page itself is offline.
python tests/multiscreen.py [sim/ShoreUI.html] [optional directory for exported PNGs]
"""
from pathlib import Path
from base64 import b64encode
import sys
from playwright.sync_api import sync_playwright

html = (Path(sys.argv[1]) if len(sys.argv) > 1 else
        Path(__file__).resolve().parents[1] / 'sim/ShoreUI.html')
save = Path(sys.argv[2]) if len(sys.argv) > 2 else None
if save:
    save.mkdir(exist_ok=True, parents=True)

# Compare raw display memory against an independent, single-screen render.
# No CSS screenshot comparison or scaling is involved.
MATRIX = """() => {
 const ref=new WebAssembly.Instance(engine,{}).exports;
 ref._initialize();
 const list=profiles.flatMap((items,k)=>items.map((_,j)=>[k,j]));
 const s=lab.state, series=lab.series;
 let pixels=0;
 for(let i=0;i<list.length;i+=3){
   const group=[0,1,2].map(j=>list[(i+j)%list.length]);
   labMount(group);
   for(const {api,ptr,canvas:c,spec} of lab.screens){
     const [w,h]=labSize(spec), n=w*h;
     const pos=ref.boot(w,h,spec[0]===3);
     if(!pos||api===ref||c.width!==w||c.height!==h)throw Error('boot '+spec);
     if(series){
       new Int16Array(ref.memory.buffer,ref.meter_data(),series.data.length)
         .set(series.data.map(v=>v===null?-32768:v));
       ref.meter_slots(lab.quantity,s.theme,series.first,series.step,series.data.length);
       ref.meter_pick(s.index);
       ref.meter_detail(s.detail);
     }else{
       ref.set(s.minute,s.speed,s.bay,0);
       ref.style(s.theme,s.panorama,s.still);
     }
     ref.redraw();
     const a=new Uint16Array(api.memory.buffer,ptr,n);
     const b=new Uint16Array(ref.memory.buffer,pos,n);
     const rgba=c.getContext('2d').getImageData(0,0,w,h).data;
     for(let k=0;k<n;k++){
        const rgb565=(rgba[k*4]>>3)<<11 | (rgba[k*4+1]>>2)<<5 | (rgba[k*4+2]>>3);
        if(a[k]!==b[k]||a[k]!==rgb565)throw Error('pixel '+spec+' @ '+k);
     }
     pixels+=n;
   }
 }
 return [list.length,pixels];
}"""

# Decode the real file downloaded via the UI and check every interior pixel.
# A 1px antialias band at the circle edge is deliberately excluded.
PNG = """async data=>{
 const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
 const c=document.createElement('canvas'),k=c.getContext('2d');
 c.width=img.naturalWidth;c.height=img.naturalHeight;k.drawImage(img,0,0);
 const maxH=Math.max(...lab.screens.map(p=>p.canvas.height));
 let left=36, pixels=0;
 for(const p of lab.screens){
    const {width:w,height:h}=p.canvas,round=p.spec[0]===3;
    const a=p.ctx.getImageData(0,0,w,h).data;
    const b=k.getImageData(left+Math.floor((Math.max(160,w)-w)/2),
       96+Math.floor((maxH-h)/2),w,h).data;
    if(round && a[0]===b[0] && a[1]===b[1] && a[2]===b[2])throw Error('mask missing');
    for(let i=0;i<w*h;i++){
       if(round && Math.hypot(i%w+.5-w/2,Math.floor(i/w)+.5-h/2)>w/2-1)continue;
       for(let j=0;j<4;j++)if(a[4*i+j]!==b[4*i+j])throw Error('PNG pixel '+i+' at '+w+'x'+h);
       pixels++;
    }
    left+=Math.max(160,w)+42;
 }
 if(c.width!==left-6||c.height!==maxH+190)throw Error('wrong PNG dimensions');
 return [c.width,c.height,pixels];
}"""

with sync_playwright() as app:
    browser = app.chromium.launch(headless=True, args=[
        '--disable-background-networking', '--disable-extensions', '--disable-gpu'])
    ctx = browser.new_context(viewport={'width': 1360, 'height': 860},
                              offline=True, has_touch=True, accept_downloads=True)
    page = ctx.new_page()
    page.set_default_timeout(6500)
    errors = []
    page.on('pageerror', lambda ex: errors.append(str(ex)))
    page.on('console', lambda msg: errors.append(msg.text[:240]) if msg.type == 'error' else None)
    page.goto(html.resolve().as_uri())
    run = page.evaluate
    def el(name):
        return page.locator('#' + name)
    def click(name):
        el(name).click()
    def entry():
        click('labOpen')
        assert not errors and not el('labError').is_visible(), errors
        assert run('lab.screens.length===3 && new Set([e,...lab.screens.map(p=>p.api)]).size===4')
    def close():
        page.keyboard.press('Escape')
        page.wait_for_function('lab===null')
        assert not run("document.querySelector('#labDeck').childElementCount")
        assert not errors, errors
    def same():
        states = run("""lab.screens.map(({api})=>lab.series?
          [0,1,2,3,8,9].map(j=>api.meter_info(j)):
          [0,1,2,3,5,6,7,10].map(j=>api.get(j)))""")
        assert states[0] == states[1] == states[2], states
        return states[0]
    def point(i, x, y):
        b = page.locator('#labDeck canvas').nth(i).bounding_box()
        return (b['x'] + x * b['width'], b['y'] + y * b['height'])
    def tap(i, x, y):
        page.touchscreen.tap(*point(i, x, y))
    def hold(i, x, y, condition):
        page.mouse.move(*point(i, x, y))
        page.mouse.down()
        page.wait_for_function(condition)
        page.mouse.up()
        same()
    def drag(i, x, y, end):
        page.mouse.move(*point(i, x, y))
        page.mouse.down()
        page.mouse.move(*point(i, end, y), steps=5)
        page.mouse.up()
        return same()
    def seek(n):
        el('labSeek').evaluate("""(e,n)=>{e.value=n;e.dispatchEvent(new Event('input'))}""", n)
        return same()
    def export(filename):
        click('labExport')
        with page.expect_download() as download:
            click('download')
        f = download.value
        assert f.suggested_filename.endswith('-3screens.png')
        data = f.path().read_bytes()
        print(filename, 'width, height, matched pixels', run(PNG, b64encode(data).decode()))
        if save:
            (save / (filename + '.png')).write_bytes(data)
        click('shotClose')
    def matrix(name):
        count, pixels = run(MATRIX)
        assert count == 33
        print(name, count, 'sizes, RGB565 and canvas pixels matched', pixels)
        el('labSets').locator('button').first.click()
    def dimensions(w, h):
        page.set_viewport_size({'width': w, 'height': h})
        # Allow both the underlying simulator and the dialog to finish
        # their own ResizeObserver callbacks before measuring overflow.
        run('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))')
        page.wait_for_function("""()=>lab.screens.every(p=>p.canvas.clientWidth<=p.stage.clientWidth
                 &&p.canvas.clientHeight<=p.stage.clientHeight)""")
        widths = run("""[document.documentElement,$('lab'),$('labDeck'),$('labTrack')].map(
                    n=>[n.scrollWidth,n.clientWidth])""")
        assert all(x<=y+1 for x,y in widths), (w, h, widths)
        assert not errors, errors

    run('set(1062,60,0,0)')
    original = run('canvas.toDataURL()')
    entry()
    assert same()[:4] == [1062, 60, 0, 0]
    if save:
        el('lab').screenshot(path=save / 'multiscreen-window.png')
    export('multiscreen')
    matrix('Coast')
    el('labSets').locator('button').nth(1).click()
    assert run('lab.screens.map(p=>p.canvas.width)') == [160, 128, 128]
    export('small')
    el('labSets').locator('button').nth(2).click()
    assert run("lab.screens.every(p=>p.canvas.classList.contains('round'))")
    tap(0, .5, .27)
    assert same()[3] == 1
    page.wait_for_function('lab.state.minute!==1062')
    click('labPlay')
    assert same()[3] == 0
    el('labTheme').select_option(index=1)
    assert same()[4] == 1
    el('labSets').locator('button').first.click()
    click('labRestore')
    assert same()[:5] == [1062, 60, 0, 0, 0]
    tap(0, .17, .083)
    assert same()[2] == 1
    assert drag(1, .7, .29, .25)[0] != 1062
    assert drag(0, .8, .81, .25)[0] < 500
    hold(2, .49, .3, 'lab.state.panorama===1')
    assert el('labTheme').is_disabled()
    click('labPlay')
    page.wait_for_function('lab.screens.every(p=>!p.api.get(10))')
    tap(1, .52, .42)
    assert same()[3:] == [1, 0, 1, 0, 1]
    click('labView')
    click('labPlay')
    seek(1439)
    click('labNext')
    assert same()[0] == 0
    click('labBack')
    assert same()[0] == 1439
    page.mouse.move(*point(0, .5, .3))
    page.mouse.down()
    # A simultaneous touch on a different layout must not steal this pointer.
    run("""()=>lab.screens[1].canvas.dispatchEvent(new PointerEvent(
            'pointerdown',{pointerId:970,button:0,pointerType:'touch'}))""")
    assert run('lab.finger.slot===lab.screens[0]')
    run("window.dispatchEvent(new Event('blur'))")
    page.mouse.up()
    assert run('lab.finger===null') and same()[3] == 0
    page.mouse.move(*point(2, .51, .33))
    page.mouse.down()
    run("""()=>{let f=lab.finger;f.slot.canvas.dispatchEvent(
         new PointerEvent('pointercancel',{pointerId:f.id}))}""")
    page.mouse.up()
    assert run('lab.finger===null') and same()[3] == 0
    for w, h in [(1280, 670), (851, 720), (768, 800), (720, 650),
                 (400, 700), (375, 667), (320, 620), (1360, 860)]:
        dimensions(w, h)
    close()
    assert run('canvas.toDataURL()') == original and run('e.get(0)') == 1062
    entry()
    page.mouse.move(*point(1, .45, .28))
    page.mouse.down()
    close()
    page.mouse.up()
    assert run('canvas.toDataURL()') == original
    click('save')
    assert '透明' in el('shotNote').inner_text()
    click('shotClose')
    print('Touch, sync, play, wake, cancel, responsive layout, main-screen isolation passed.')

    click('meterTab')
    entry()
    seek(22)
    click('labView')
    assert run('lab.screens.map(p=>p.api.meter_info(11))') == [13, 5, 11]
    export('multiscreen-meter')
    close()
    click('openCsv')
    click('gapExample')
    click('csvApply')
    click('findGap')
    assert el('readTime').inner_text() == '09:00'
    original = run('canvas.toDataURL()')
    entry()
    assert same() == [48, 12, 540, -32768, 44, 0]
    matrix('Gaps')
    hold(0, .45, .56, 'lab.state.detail===1')
    assert same()[5] == 1
    seek(12)
    el('labTheme').select_option(index=2)
    matrix('Detail')
    assert '缺测' in el('labValue').inner_text()
    export('gap')
    before = same()[1]
    assert drag(2, .45, .57, .78)[1] > before
    click('labView')
    assert drag(1, .5, .55, .2)[1] < 15
    seek(0)
    assert el('labBack').is_disabled()
    seek(47)
    assert el('labNext').is_disabled()
    page.locator('#labDeck canvas').last.press('ArrowLeft')
    assert same()[1] == 46
    page.locator('#labDeck select').nth(1).select_option('0-9')
    assert same()[1] == 46
    assert run('lab.screens[1].canvas.width') == 1024
    click('labRestore')
    assert same() == [48, 12, 540, -32768, 44, 0]
    dimensions(320, 650)
    page.locator('#labDeck canvas').last.scroll_into_view_if_needed()
    tap(2, .61, .55)
    assert same()[1] != 12
    if save:
        page.screenshot(path=save / 'narrow.png')
    dimensions(1360, 860)
    close()
    assert run('canvas.toDataURL()') == original and el('reading').inner_text() == '缺测'
    click('openCsv')
    el('csvData').fill('time,value\n23:50,-3.2\n23:55,\n00:00,0.0\n00:05,2.6')
    click('csvApply')
    entry()
    assert seek(1)[2:4] == [1435, -32768]
    click('labNext')
    assert same()[2:4] == [0, 0]
    close()
    for i in [1, 2]:
        el('quantity').locator('button').nth(i).click()
        entry()
        assert same()[3] == run('e.meter_info(3)')
        assert run('lab.quantity') == i
        close()
    click('custom')
    el('circle').check()
    el('pixelsX').fill('257')
    page.locator('#sizeform button[type=submit]').click()
    entry()
    assert run("lab.screens[0].canvas.width===257 && lab.screens[0].canvas.classList.contains('round')")
    export('custom')
    close()
    assert not errors, errors
    print('History, gaps, three quantities, long press, midnight, custom circle and PNG passed.')
    browser.close()
