# SPDX-License-Identifier: MIT
"""Offline color picker editor test. Optional arguments: simulator HTML and output directory."""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
sim = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root/'sim/ShoreUI.html'
demo = sim.parent/'picker.html'
if demo==root/'sim/picker.html' or not demo.exists():
    demo = root/'examples/demos/picker.html'
with TemporaryDirectory() as tmp, sync_playwright() as app:
    out = Path(sys.argv[2]).resolve() if len(sys.argv)>2 else Path(tmp)
    out.mkdir(exist_ok=True,parents=True)
    b=app.chromium.launch(headless=True,args=['--disable-background-networking','--disable-extensions','--disable-gpu'])
    ctx=b.new_context(offline=True,has_touch=True,accept_downloads=True,viewport={'width':1230,'height':830})
    errors=[]
    ctx.on('request',lambda r:errors.append(r.url[:80]) if not r.url.startswith('file:') else None)
    p=ctx.new_page()
    p.set_default_timeout(5000)
    p.on('pageerror',lambda e:errors.append(str(e)[:150]))
    p.on('console',lambda m:errors.append(m.text[:150]) if m.type=='error' else None)
    p.goto(demo.as_uri())
    el=lambda k:p.locator('#'+k)
    pic=lambda:p.evaluate('cv.toDataURL()')
    val=lambda i:p.evaluate('i=>info(i)',i)
    key=p.keyboard.press
    def at(js):
        return p.evaluate('''()=>{
          const r=cv.getBoundingClientRect(),[x,y]='''+js+''';
          return [r.x+x*r.width/cv.width,r.y+y*r.height/cv.height];
        }''')
    def layout(w,h):
        p.set_viewport_size({'width':w,'height':h})
        p.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        for f in p.frames:
            assert f.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(w,h)
    def save(id,name):
        with p.expect_download() as d:
            el(id).click()
        d.value.save_as(out/name)
    assert not errors,errors
    assert val(3)==0x45ead4 and val(4)==0x475a
    start=pic()
    p.screenshot(path=out/'picker.png')
    save('exportC','picker.h')
    for wh in [(320,640),(375,812),(812,375),(900,580),(1230,830)]:
        layout(*wh)
    for i in range(33):
        el('size').select_option(str(i))
        assert val(3)==0x45ead4 and el('screen').bounding_box()['width']>30
    el('reset').click()
    assert pic()==start
    p.touchscreen.tap(*at('[info(24),info(25)]'))
    p.touchscreen.tap(*at('[info(20)+info(22)+1,info(21)]'))
    assert val(0)<10 or val(0)>3590
    assert val(2)==1000 and val(1)>=990
    p.mouse.move(*at('[info(20),info(21)]'))
    p.mouse.down()
    p.mouse.move(*at('[info(20)-info(22),info(21)]'),steps=4)
    p.mouse.up()
    assert 1780<=val(0)<=1820
    orig=val(0)
    key('ArrowRight')
    assert val(0)==(orig+10)%3600
    key('ArrowDown')
    assert val(2)==990
    before=pic()
    for bad in ('#FFF','1zz000','12345','0x0000','-00100','#FFFFFF8',''):
        el('hex').fill(bad)
        el('apply').click()
        assert pic()==before and el('exportC').is_disabled() and el('exportDemo').is_disabled()
        expect(p.locator('#notice.warn')).to_be_visible()
    el('hex').fill('#0A46f3')
    key('Enter')
    assert val(3)==0x0a46f3
    el('save').click()
    p.locator('#slots button').nth(2).click()
    assert val(12)==0x0a46f3
    el('hue').focus()
    key('Home')
    el('sat').focus()
    key('End')
    el('val').focus()
    key('End')
    assert val(3)==0xff0000 and val(4)==0xf800
    p.mouse.move(*at('[info(30),info(31)]'))
    p.mouse.down()
    p.wait_for_timeout(720)
    p.mouse.up()
    assert val(10)==0xff0000 and val(6)==1
    key('3')
    assert val(3)==0x0a46f3
    p.locator('#themes button').nth(2).tap()
    el('size').select_option(label='圆屏 · 360 × 360')
    assert val(7)==2 and val(10)==0xff0000 and val(12)==0x0a46f3
    p.touchscreen.tap(*at('[info(36),info(37)]'))
    assert val(3)==0xb19dff
    layout(375,812)
    p.screenshot(path=out/'picker-mobile.png',full_page=True)
    layout(1230,830)
    current=pic()
    save('exportDemo','picker-round.html')
    save('exportC','picker-round.h')
    assert '0xFF0000, 0xFFD07E, 0x0A46F3, 0xB19DFF' in (out/'picker-round.h').read_text(encoding='utf8')
    p.goto((out/'picker-round.html').as_uri())
    assert pic()==current and val(10)==0xff0000
    key('3')
    assert val(3)==0x0a46f3
    el('reset').tap()
    assert pic()==current
    el('license').click()
    assert 'MIT' in el('licenseText').inner_text()
    p.goto(sim.as_uri())
    el('projectOpen').click()
    orig=p.evaluate('readProject()')
    el('projectPicker').click()
    fr=p.frame_locator('#rulerFrame')
    expect(fr.locator('#raw')).to_have_text('#45EAD4')
    fr.locator('#hex').fill('ff0000')
    fr.locator('#apply').click()
    expect(fr.locator('#packed')).to_have_text('0xF800')
    fr.locator('#hex').fill('#00FF00')
    key('Enter')
    expect(fr.locator('#packed')).to_have_text('0x07E0')
    for wh in [(320,640),(812,375),(1230,830)]:
        layout(*wh)
    el('closeRuler').click()
    assert p.evaluate('readProject()')==orig
    el('projectRuler').click()
    expect(fr.locator('#live')).to_have_text('23.5 °C')
    fr.locator('#value').fill('25.5')
    fr.locator('#apply').click()
    expect(fr.locator('#live')).to_have_text('25.5 °C')
    fr.locator('#value').fill('26.0')
    key('Enter')
    expect(fr.locator('#live')).to_have_text('26.0 °C')
    el('closeRuler').click()
    assert p.evaluate('readProject()')==orig
    assert not errors,errors
    print('33 presets, touch, keyboard, long press, HEX validation, palette, RGB565, C and HTML exports, mobile and isolation passed.')
    b.close()
