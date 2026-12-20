# SPDX-License-Identifier: MIT
"""Exercise the standalone and embedded layout comparison, fully offline."""
import csv, sys
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
sim=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root/'sim/ShoreUI.html'
demo=root/'examples/demos/reach.html' if sim.parent==root/'sim' else sim.parent/'reach.html'
with TemporaryDirectory() as temp,sync_playwright() as sp:
    out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else Path(temp)
    out.mkdir(exist_ok=True,parents=True)
    b=sp.chromium.launch(headless=True,args=['--disable-gpu','--disable-background-networking'])
    p=b.new_page(offline=True,has_touch=True,viewport={'width':1360,'height':950})
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)[:150]))
    p.on('request',lambda r:errors.append(r.url[:130]) if not r.url.startswith(('file:','blob:')) else None)
    p.goto(demo.as_uri())
    def el(id):return p.locator('#'+id)
    def hit(id):el(id).click()
    def pic(name):p.screenshot(path=out/(name+'.png'))
    def frame():return p.evaluate("['largeScreen','standardScreen'].map(x=>$(x).toDataURL())")
    def choose(name):
        el('reachSize').select_option(label=name)
        expect(el('reachSize').locator('option:checked')).to_have_text(name)
    def fit(w,h):
        p.set_viewport_size({'width':w,'height':h})
        p.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        assert p.evaluate("document.body.scrollWidth<=innerWidth&&document.querySelectorAll('#reachRows button').length===6")
        for id in ['standardScreen','largeScreen']:
            box=el(id).bounding_box()
            assert box['x']>=0 and box['x']+box['width']<=w
            assert el(id).evaluate('c=>Math.abs(c.clientWidth-c.clientHeight*c.width/c.height)<3')
    expect(el('reach')).to_be_visible()
    expect(el('largeCount')).to_have_text('6 / 6 ≥ 32 px')
    expect(el('standardCount')).to_have_text('1 / 6 ≥ 32 px')
    assert el('reachSize').locator('option').count()==33
    original=frame()
    assert original[0]!=original[1]
    pic('reach')
    for w,h in [(320,668),(390,844),(844,390),(1360,950)]:
        fit(w,h)
        if w==390:pic('reach-mobile')
    box=el('largeScreen').bounding_box()
    def screen(x,y):return dict(x=x*box['width']/160,y=y*box['height']/160)
    def move(x,y):
        delta=screen(x,y)
        p.mouse.move(box['x']+delta['x'],box['y']+delta['y'])
    el('largeScreen').tap(position=screen(40,37))
    expect(el('largeTime')).to_contain_text('松岬港')
    expect(el('standardTime')).to_contain_text('白屿湾')
    assert frame()[1]==original[1]
    hit('reachReset')
    assert frame()==original
    move(119,37);p.mouse.down()
    expect(el('largeTime')).to_contain_text('调时',timeout=5000)
    p.mouse.up()
    el('largeScreen').press('ArrowRight')
    expect(el('largeState')).to_contain_text('分钟列')
    el('largeScreen').press('Escape')
    expect(el('reach')).to_be_visible()
    expect(el('largeTime')).to_have_text('白屿湾 · 17:42')
    move(56,130);p.mouse.down()
    start=el('largeTime').text_content()
    move(102,130);p.mouse.up()
    assert el('largeTime').text_content()!=start
    assert frame()[1]==original[1]
    hit('reachReset')
    move(82,36);p.mouse.down();move(-8,35);p.mouse.up()
    expect(el('largeState')).to_contain_text('暂停')
    el('largeScreen').tap(position=screen(82,36))
    expect(el('largeState')).to_contain_text('播放')
    expect(el('standardState')).to_contain_text('暂停')
    hit('reachReset')
    el('reachRows').locator('[data-id="7"]').click()
    expect(el('largeState')).to_have_text('32 × 32 px')
    expect(el('standardState')).to_have_text('21 × 21 px')
    pic('reach-map')
    el('largeScreen').tap(position=screen(40,37))
    expect(el('reachTip')).to_contain_text('切换海湾')
    hit('reachTry')
    assert frame()==original
    received=[]
    p.on('download',lambda d:received.append(d.suggested_filename))
    p.evaluate("()=>{$('reachExport').click();$('reachExport').click()}")
    with p.expect_download(timeout=45000) as dl:hit('reachExport')
    dl.value.save_as(out/'touch-layouts.csv')
    assert received==['ShoreUI-touch-33.csv']
    with (out/'touch-layouts.csv').open(encoding='ascii') as file:
        rows=list(csv.DictReader(file))
    assert len(rows)==198 and sum(int(row['standard_px'])<32 for row in rows)==60
    assert all(int(row['large_px'])>=32 and int(row['delta_px'])==int(row['large_px'])-int(row['standard_px']) for row in rows)
    assert frame()==original
    choose('方屏 · 128 × 128')
    pic('reach-square')
    hit('reachNext');hit('reachPrev')
    for i in range(33):
        el('reachSize').select_option(str(i))
        expect(el('largeCount')).to_have_text('6 / 6 ≥ 32 px')
    hit('reachBack')
    expect(el('reach')).to_be_hidden()
    el('view').select_option('1')
    expect(el('reachOpen')).to_be_hidden()
    el('view').select_option('3')
    hit('reachOpen')
    assert el('reachRows').locator('button').count()==4
    p.keyboard.press('Escape')
    expect(el('reach')).to_be_hidden()
    print('33 layouts, live touch, independent states, cancel, wheel, chart drag, layers, CSV, mobile and panorama passed.')
    p.goto(sim.as_uri())
    hit('atlasOpen')
    f=p.frame_locator('#atlasFrame')
    before=p.evaluate('readProject()')
    f.locator('#reachOpen').click()
    expect(f.locator('#reach')).to_be_visible()
    assert f.locator('#reachSize').evaluate('s=>s.selectedIndex')==0
    f.locator('#largeScreen').press('Enter')
    f.locator('#reachBack').click()
    f.locator('#close').click()
    expect(el('atlas')).to_be_hidden()
    assert p.evaluate('readProject()')==before
    assert not errors,errors
    print('Embedded screen selection and project isolation passed offline.')
    b.close()
