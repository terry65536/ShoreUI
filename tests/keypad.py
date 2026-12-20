# SPDX-License-Identifier: MIT
"""Headless, offline, real pointer and hardware-key events in the LVGL editor."""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
sim = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root/'sim/ShoreUI.html'
demo = sim.parent/'keypad.html'
if not demo.exists():
    demo = root/'examples/demos/keypad.html'
with TemporaryDirectory() as tmp, sync_playwright() as app:
    out = Path(sys.argv[2]).resolve() if len(sys.argv)>2 else Path(tmp)
    out.mkdir(exist_ok=True, parents=True)
    b=app.chromium.launch(headless=True,args=['--disable-background-networking','--disable-extensions','--disable-gpu'])
    ctx=b.new_context(offline=True,has_touch=True,accept_downloads=True,viewport={'width':1230,'height':830})
    errors=[]
    ctx.on('request',lambda r:errors.append(r.url[:100]) if not r.url.startswith('file:') else None)
    p=ctx.new_page()
    p.set_default_timeout(5000)
    p.on('pageerror',lambda e:errors.append(str(e)[:150]))
    p.on('console',lambda m:errors.append(m.text[:150]) if m.type=='error' else None)
    p.goto(demo.as_uri())
    el=lambda k:p.locator('#'+k)
    press=p.keyboard.press
    state=lambda:p.evaluate('[api.keypad_info(0),api.ruler_info(0),api.ruler_info(1)]')
    def tap(k):
        x,y=p.evaluate('''k=>{
            const r=cv.getBoundingClientRect(),v=i=>api.keypad_area(k,i);
            if(v(0)<0)throw Error("Disabled key "+k);
            return [r.x+(v(0)+v(2))*r.width/2/cv.width,r.y+(v(1)+v(3))*r.height/2/cv.height]
        }''',k if isinstance(k,int) else ord(k))
        p.touchscreen.tap(x,y)
    def layout(w,h):
        p.set_viewport_size({'width':w,'height':h})
        p.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    def save(id,name):
        with p.expect_download() as d:
            el(id).click()
        d.value.save_as(out/name)
    assert not errors,errors
    assert state()==[0,-1230,0]
    p.screenshot(path=out/'keypad.png')
    for w,h in [(320,660),(375,812),(812,375),(925,624),(1230,830)]:
        layout(w,h)
    for k in '-7.43':
        tap(k)
    assert state()==[3,-1230,0]
    press('Enter')
    assert state()==[3,-1230,0]
    expect(el('live')).to_have_text('-12.30 dB')
    for control in ('exportC','exportDemo','apply','value','size','reset'):
        assert el(control).is_disabled()
    tap(8)
    tap('5')
    tap(10)
    assert state()==[-1,-745,1]
    expect(el('live')).to_have_text('-7.45 dB')
    assert el('value').input_value()=='-7.45'
    press('Enter')
    p.keyboard.type('9')
    assert state()==[2,-745,1]
    press('Escape')
    assert state()==[-1,-745,1]
    el('size').select_option(label='圆屏 · 360 × 360')
    el('exact').tap()
    layout(375,812)
    p.screenshot(path=out/'keypad-mobile.png',full_page=True)
    for k in '-5.25':
        tap(k)
    tap(10)
    assert state()==[-1,-525,1]
    layout(1230,830)
    r=el('screen').bounding_box()
    p.touchscreen.tap(r['x']+r['width']*.5,r['y']+r['height']*.32)
    assert state()==[0,-525,1]
    press('Delete')
    p.keyboard.type('.554')
    assert state()==[4,-525,1]
    press('Backspace')
    press('Enter')
    assert state()==[-1,50,2]
    save('exportDemo','keypad-saved.html')
    save('exportC','keypad-saved.h')
    assert '-4800, 600, 5, 50, 2' in (out/'keypad-saved.h').read_text(encoding='utf8')
    p.goto((out/'keypad-saved.html').as_uri())
    assert state()==[-1,50,0]
    expect(el('live')).to_have_text('0.50 dB')
    el('step').fill('0.20')
    assert el('exact').is_disabled()
    el('reset').click()
    assert state()==[-1,50,0]
    p.goto(sim.as_uri())
    el('projectOpen').click()
    orig=p.evaluate('readProject()')
    el('projectRuler').click()
    fr=p.frame_locator('#rulerFrame')
    fr.locator('#exact').tap()
    p.keyboard.type('25.5')
    press('Escape')
    expect(el('rulerDialog')).to_be_visible()
    expect(fr.locator('#live')).to_have_text('23.5 °C')
    p.keyboard.type('26.5')
    press('Enter')
    expect(fr.locator('#live')).to_have_text('26.5 °C')
    el('closeRuler').click()
    assert p.evaluate('readProject()')==orig
    assert not errors,errors
    print('Offline keypad touch, physical keys, blocked drafts, cancel, round mobile, export, reopen and embedded isolation passed.')
    b.close()
