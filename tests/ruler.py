# SPDX-License-Identifier: MIT
"""Offline interactive check. Optional arguments: simulator HTML and output directory."""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
sim=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root/'sim/ShoreUI.html'
demo=sim.parent/'ruler.html'
# The source tree contains an unexpanded template beside sim/ShoreUI.html.
# Only separate build directories have a ready-to-open sibling.
if demo==root/'sim/ruler.html' or not demo.exists():
    demo=root/'examples/demos/ruler.html'
with TemporaryDirectory() as temp, sync_playwright() as app:
    out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else Path(temp)
    out.mkdir(exist_ok=True,parents=True)
    b=app.chromium.launch(headless=True,args=['--disable-background-networking','--disable-extensions','--disable-gpu'])
    ctx=b.new_context(offline=True,has_touch=True,accept_downloads=True,viewport={'width':1230,'height':830})
    errors=[]
    ctx.on('request',lambda r:errors.append(r.url[:90]) if not r.url.startswith('file:') else None)
    def page(path):
        q=ctx.new_page()
        q.set_default_timeout(5000)
        q.on('pageerror',lambda e:errors.append(str(e)[:150]))
        q.on('console',lambda m:errors.append(m.text[:150]) if m.type=='error' else None)
        q.goto(path.as_uri())
        return q
    def fit(q,w,h):
        q.set_viewport_size({'width':w,'height':h})
        q.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        for f in q.frames:
            assert f.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(f.url[:28],w,h)
    def download(q,el,name):
        with q.expect_download() as d:
            el.click()
        d.value.save_as(out/name)
    p=page(demo)
    el=lambda key:p.locator('#'+key)
    val=lambda: p.evaluate('api.ruler_info(0)')
    pic=lambda: el('screen').evaluate('c=>c.toDataURL()')
    def tap(x,y):
        r=el('screen').bounding_box()
        p.touchscreen.tap(r['x']+x*r['width'],r['y']+y*r['height'])
    assert not errors,errors
    expect(el('live')).to_have_text('23.5 °C')
    before=pic()
    p.screenshot(path=out/'ruler.png')
    download(p,el('exportC'),'ruler.h')
    for size in [(320,650),(375,812),(812,375),(925,624),(1230,830)]:
        fit(p,*size)
    tap(.866,.84)
    assert val()==240
    tap(.134,.84)
    assert val()==235
    tap(.5,.84)
    assert val()==240
    tap(.575,.56)
    assert val()==250
    el('screen').focus()
    for key,v in [('Home',160),('ArrowRight',165),('ArrowUp',170),('End',320),('ArrowLeft',315),('ArrowDown',310)]:
        p.keyboard.press(key)
        assert val()==v,key
    el('reset').click()
    assert pic()==before
    for index in range(33):
        el('size').select_option(str(index))
        assert val()==235 and el('screen').bounding_box()['width']>30
    el('size').select_option(label='圆屏 · 360 × 360')
    p.locator('#modes button').nth(2).tap()
    p.locator('#themes button').nth(2).tap()
    expect(el('live')).to_have_text('-12.5 dB')
    tap(.71,.8)
    assert val()==-120
    p.screenshot(path=out/'ruler-round.png')
    fit(p,320,690)
    p.screenshot(path=out/'ruler-mobile.png',full_page=True)
    fit(p,1230,830)
    state=pic()
    for key,bad in [('lo','8'),('hi','-80'),('step','0'),('step','0.7'),('step','0.05'),
                    ('value','-2.2'),('value','1e0'),('value',''),('value','99999')]:
        saved=el(key).input_value()
        el(key).fill(bad)
        el('apply').click()
        expect(p.locator('#notice.warn')).to_be_visible()
        assert el('exportDemo').is_disabled() and el('exportC').is_disabled()
        assert state==pic()
        el(key).fill(saved)
    el('decimals').select_option('2')
    for k,v in dict(lo='-48',hi='6',step='0.05',value='-12.35').items():
        el(k).fill(v)
    el('apply').tap()
    expect(el('live')).to_have_text('-12.35 dB')
    tap(.71,.8)
    assert val()==-1230
    state=pic()
    download(p,el('exportDemo'),'ruler-gain.html')
    download(p,el('exportC'),'ruler-gain.h')
    assert '-4800, 600, 5, -1230, 2' in (out/'ruler-gain.h').read_text(encoding='utf8')
    q=page(out/'ruler-gain.html')
    expect(q.locator('#live')).to_have_text('-12.30 dB')
    assert q.evaluate('cv.toDataURL()')==state
    q.locator('#license').click()
    assert 'MIT' in q.locator('#licenseText').inner_text()
    q.close()
    p.close()
    print('33 presets, touch, keys, reset, 9 rejected edits, signed hundredths, HTML round trip and C export passed.')
    p=page(sim)
    el('projectOpen').click()
    original=p.evaluate('readProject()')
    el('projectRuler').click()
    fr=p.frame_locator('#rulerFrame')
    expect(fr.locator('#live')).to_have_text('23.5 °C')
    assert fr.locator('#screen').evaluate('c=>[c.width,c.height]')==[original['screen'][k] for k in ('w','h')]
    fr.locator('#modes button').nth(1).tap()
    expect(fr.locator('#live')).to_have_text('2400 rpm')
    download(p,fr.locator('#exportC'),'ruler-rpm.h')
    download(p,fr.locator('#exportDemo'),'ruler-rpm.html')
    for size in [(320,640),(800,375),(1230,830)]:
        fit(p,*size)
    el('closeRuler').click()
    assert p.evaluate('readProject()')==original
    q=page(out/'ruler-rpm.html')
    expect(q.locator('#live')).to_have_text('2400 rpm')
    assert not errors,errors
    print('Isolated editor, original project, responsive layout and embedded downloads passed.')
    b.close()
