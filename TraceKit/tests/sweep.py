# SPDX-License-Identifier: MIT
"""Exercise the offline LVGL coverage page with virtual mouse and touch."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import csv,io,sys,zlib

root=Path(__file__).resolve().parents[1]
out=Path(sys.argv[1]) if len(sys.argv)>1 else None
if out:out.mkdir(exist_ok=True,parents=True)
with sync_playwright() as sp:
    b=sp.chromium.launch(headless=True,args=['--disable-gpu','--disable-background-networking'])
    p=b.new_page(offline=True,has_touch=True,accept_downloads=True,viewport={'width':1100,'height':760})
    p.set_default_timeout(8000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)[:130]))
    p.on('request',lambda r:errors.append(r.url[:100]) if not r.url.startswith(('file:','data:','blob:')) else None)
    p.goto((root/'TraceKit.html').as_uri())
    def el(k):return p.locator('#'+k)
    def check(k,t):expect(el(k)).to_have_text(t)
    def layout():p.evaluate('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))')
    def snap(name):
        if out:p.screenshot(path=str(out/(name+'.png')))
    def upload(data):
        el('swFile').set_input_files(dict(name='screen.log',mimeType='text/plain',buffer=data))
    def save(k,name):
        with p.expect_download() as event:el(k).click()
        assert event.value.suggested_filename==name
        return event.value.path().read_text(encoding='utf8')
    def pos(rx=.5,ry=.5):
        box=el('swCanvas').bounding_box()
        return box['x']+box['width']*rx,box['y']+box['height']*ry
    expect(el('tuneReady')).to_be_visible()
    el('sweepOpen').click()
    assert el('swSize').locator('option').count()==33
    check('swAll','0 / 49')
    for width in (320,360,375,390,690,776,820,940,1100):
        p.set_viewport_size({'width':width,'height':760});layout()
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
        assert el('sweepDialog').evaluate('e=>e.scrollWidth<=e.clientWidth+1'),width
        for key in ('swCanvas','swSize','swCSV','swLoad','sweepOpen'):
            box=el(key).bounding_box()
            assert box and box['x']>=0 and box['x']+box['width']<=width+1,(width,key,box)
    el('swDemo').click()
    check('swAll','40 / 49');check('swEdge','19 / 24');check('swPercent','81.6%')
    misses=set()
    for i in range(9):
        el('swLocate').click()
        expect(el('swPin')).to_be_visible()
        misses.add(el('swWhere').text_content())
        if i==3:snap('sweep')
    assert len(misses)==9
    data=save('swExport','shore-sweep.log')
    assert data==(root/'examples/data/sweep.log').read_text()
    prefix,crc=data.strip().rsplit(',',1)
    assert crc==f'{zlib.crc32((prefix+chr(10)).encode()):08X}'
    rows=list(csv.DictReader(io.StringIO(save('swCSV','shore-sweep.csv'))))
    assert len(rows)==49 and sum(int(r['covered']) for r in rows)==40
    assert {('边缘' if r['rim']=='1' else '内部')+' · ('+r['center_x']+', '+r['center_y']+')'
            for r in rows if r['covered']=='0'}==misses
    for bad in [b'\xff',b'*'*524289,data.replace('EF','FF').encode(),data.encode()*2,
                (root/'examples/data/sample.log').read_bytes()]:
        upload(bad);expect(el('swError')).to_contain_text('已保留当前结果')
        check('swAll','40 / 49');assert save('swExport','shore-sweep.log')==data
    upload((root/'examples/data/guided.log').read_bytes())
    check('swSource','ST1 轨迹 · 12 条');check('swAll','1 / 63')
    upload(data.encode());check('swSource','SC1 报告');check('swMiss','9')
    el('swNew').click();el('swSize').select_option(index=5)
    p.mouse.click(*pos());check('swAll','0 / 63')
    expect(el('swSize')).to_be_disabled()
    p.mouse.move(*pos(.04,.06));p.mouse.down()
    p.mouse.move(*pos(.96,.94));check('swAll','0 / 63')
    p.mouse.up();check('swAll','2 / 63');check('swEdge','2 / 28')
    p.mouse.move(*pos(.5,.5));p.mouse.down();p.mouse.move(0,0);p.mouse.up()
    check('swAll','2 / 63')
    for j in (1,2,3,4):
        p.mouse.move(*pos(.05,(j+.5)/7));p.mouse.down()
        p.mouse.move(*pos(.67,(j+.5)/7),steps=20);p.mouse.up()
    check('swAll','30 / 63')
    el('swLocate').click();snap('sweep-grid')
    el('swStop').click()
    rect=save('swExport','shore-sweep.log')
    assert rect.startswith('SC1,320,240,0,')
    el('swNew').click();el('swSize').select_option(index=29)
    p.set_viewport_size({'width':390,'height':860});layout()
    p.touchscreen.tap(*pos());p.touchscreen.tap(*pos(.5,.08))
    check('swEdge','1 / 24');check('swAll','1 / 49')
    p.keyboard.press('Escape');expect(el('sweepDialog')).to_be_hidden()
    el('sweepOpen').tap();check('swHeading','本轮已结束');check('swMiss','48')
    save('swExport','shore-sweep.log')
    el('swDemo').tap();el('swLocate').tap();snap('sweep-mobile')
    el('swNew').tap();el('swSize').select_option(index=22)
    el('swStop').tap();check('swAll','0 / 25')
    for y in range(5):
        for x in range(5):p.touchscreen.tap(*pos((x+.5)/5,(y+.5)/5))
    check('swPercent','100%');check('swHeading','全部触达');expect(el('swLocate')).to_be_disabled()
    save('swExport','shore-sweep.log')
    el('swNew').tap();el('swStop').tap()
    p.clock.install();p.clock.pause_at(p.evaluate('Date.now()')/1000+1)
    p.mouse.move(*pos());p.mouse.down();p.clock.run_for(1250);p.mouse.up();p.clock.resume()
    check('swHeading','本轮已结束');check('swAll','0 / 25')
    el('swClose').tap();check('recommended','525ms')
    assert not errors,errors
    b.close()
    print('Coverage UI passed: 9 widths, SC1 round-trip, 9 missing positions, ST1 import, 5 rejected files, drag / cancel / touch / Esc / centre hold / full coverage.')
