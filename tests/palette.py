# SPDX-License-Identifier: MIT
"""Exercise the local studio with Playwright. Pass simulator path and optional sample directory."""
from pathlib import Path
import json,sys
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright,expect

root=Path(__file__).resolve().parents[1]
sim=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root/'sim/ShoreUI.html'
demo=sim.parent/'palette.html'
if demo==root/'sim/palette.html' or not demo.exists():
    demo=root/'examples/demos/palette.html'
with TemporaryDirectory() as temp,sync_playwright() as app:
    out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else Path(temp)
    out.mkdir(exist_ok=True,parents=True)
    browser=app.chromium.launch(headless=True,args=['--disable-background-networking','--disable-extensions','--disable-gpu'])
    ctx=browser.new_context(offline=True,has_touch=True,accept_downloads=True,viewport={'width':1290,'height':854})
    errors=[]
    ctx.on('request',lambda r:errors.append(r.url[:80]) if not r.url.startswith('file:') else None)
    p=ctx.new_page()
    p.set_default_timeout(7000)
    p.on('pageerror',lambda err:errors.append(str(err)[:130]))
    p.on('console',lambda m:errors.append(m.text[:130]) if m.type=='error' else None)
    p.goto(demo.as_uri())
    el=lambda id:p.locator('#'+id)
    val=lambda:p.evaluate('colors.slice()')
    state=lambda:p.evaluate('screens.map(s=>s.slice())')
    pix=lambda:p.evaluate('devices.map(d=>d.cv.toDataURL())')
    def save(id,name):
        with p.expect_download() as download:
            el(id).click()
        download.value.save_as(out/name)
    def fit(w,h):
        p.set_viewport_size({'width':w,'height':h})
        p.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        for frame in p.frames:
            assert frame.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(w,h,frame.url[:45])
    def tap(id,x,y):
        rect=el(id).bounding_box()
        p.touchscreen.tap(rect['x']+x*rect['width'],rect['y']+y*rect['height'])
    assert not errors,errors
    expect(el('error')).to_be_hidden()
    initial=val()
    assert initial==[0x171932,0xf4f3ff,0xa49dff,0xffb882]
    assert len(pix())==3
    p.screenshot(path=out/'palette.png',full_page=True)
    save('exportC','palette.h')
    save('save','palette.json')
    for w,h in [(320,635),(375,812),(812,375),(935,620),(1290,854)]:
        fit(w,h)
        assert p.evaluate('devices.every(d=>d.cv.clientWidth>40&&d.cv.clientHeight>40)')
        if w==375:p.screenshot(path=out/'palette-mobile.png',full_page=True)
    tap('screen1',.25,.51)
    index=p.evaluate('devices[1].api.meter_info(1)')
    assert index!=34
    tap('screen2',.5,.32)
    p.keyboard.type('27')
    assert p.evaluate('devices[2].api.keypad_info(1)')==270
    before=pix()
    p.locator('#presets button').nth(2).tap()
    assert all(a!=b for a,b in zip(before,pix()))
    assert p.evaluate('devices[2].api.keypad_info(1)')==270
    assert p.evaluate('devices[1].api.meter_info(1)')==index
    el('undo').click()
    assert pix()==before
    el('redo').click()
    el('screen2').focus()
    p.keyboard.press('Enter')
    assert p.evaluate('devices[2].api.ruler_info(0)')==270
    before=val()
    el('sw2').tap()
    expect(el('choose')).to_be_visible()
    tap('wheel',.28,.48)
    el('cancel').tap()
    assert val()==before
    el('sw2').tap()
    tap('wheel',.31,.40)
    next_color=p.evaluate('picker.api.picker_info(3)')
    el('apply').tap()
    assert val()[2]==next_color and next_color!=before[2]
    el('hex1').fill('gg1122')
    assert el('save').is_disabled() and el('exportC').is_disabled() and el('exportDemo').is_disabled()
    p.keyboard.press('Escape')
    assert el('hex1').input_value().lower()=='#%06x'%before[1]
    el('hex1').fill(el('hex0').input_value())
    assert el('ratio1').text_content()=='1.00×'
    el('fix').click()
    assert float(el('ratio1').text_content()[:-1])>=4.5
    assert all(float(el('ratio'+str(i)).text_content()[:-1])>=3 for i in [2,3])
    el('file').set_input_files(out/'palette.json')
    expect(el('notice')).to_contain_text('已载入')
    assert val()==initial
    invalid=['[]','{','x'*2050]+[json.dumps({'format':'shore-palette/1','colors':x}) for x in (
        [1,2,3,4],['#002233']*3,['#12345678']*4,['#abcdef']*5,['#ZZ1111']*4)]
    for i,bad in enumerate(invalid):
        p.evaluate("by('notice').textContent=''")
        el('file').set_input_files({'name':str(i)+'.json','mimeType':'application/json','buffer':bad.encode()})
        expect(el('notice')).to_contain_text('未载入')
        assert val()==initial
    assert el('size0').locator('option').count()==33
    for mode in range(10):
        el('mode0').select_option(str(mode))
        assert state()[0][0]==mode
    assert p.evaluate('devices[0].api.wheel_info(0)')==1062
    p.evaluate('devices[0].cv.focus()')
    p.keyboard.press('ArrowUp')
    assert p.evaluate('devices[0].api.wheel_info(0)')==1122
    el('reset').click()
    p.locator('#presets button').nth(2).tap()
    el('mode0').select_option('6')
    el('mode1').select_option('3')
    el('mode2').select_option('4')
    el('size1').select_option('0')
    el('size2').select_option('27')
    saved=val(),state(),pix()
    save('save','palette-sand.json')
    save('exportDemo','palette-sand.html')
    save('exportC','palette-sand.h')
    assert '0xFFF3DE, 0x302439, 0x007667, 0xAB413B' in (out/'palette-sand.h').read_text(encoding='utf8')
    p.screenshot(path=out/'palette-sand.png',full_page=True)
    p.goto((out/'palette-sand.html').as_uri())
    assert (val(),state(),pix())==saved
    el('license').tap()
    assert 'MIT' in el('licenseText').inner_text()
    p.goto(sim.as_uri())
    el('projectOpen').click()
    orig=p.evaluate('readProject()')
    el('projectPalette').click()
    fr=p.frame_locator('#rulerFrame')
    expect(fr.locator('#hex0')).to_have_value('#171932')
    fr.locator('#hex1').fill('#FDF7ED')
    fr.locator('#sw3').click()
    fr.locator('#cancel').click()
    expect(fr.locator('#hex1')).to_have_value('#FDF7ED')
    for w,h in [(320,680),(812,375),(1290,854)]:
        fit(w,h)
    el('closeRuler').click()
    assert p.evaluate('readProject()')==orig
    assert not errors,errors
    print('Three live screens, ten modes, touch, keyboard, RGB565 contrast, undo, import, 8 rejected files, C, standalone HTML, embedded and mobile passed.')
    browser.close()
