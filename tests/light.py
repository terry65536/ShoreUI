# SPDX-License-Identifier: MIT
"""Offline UI test. Optional arguments are the HTML path and export directory."""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright

html = Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parents[1]/'sim/ShoreUI.html'
dest = Path(sys.argv[2]) if len(sys.argv)>2 else None
if dest:
    dest.mkdir(parents=True, exist_ok=True)
with sync_playwright() as app:
    b=app.chromium.launch(headless=True,args=['--disable-background-networking','--disable-extensions','--disable-gpu'])
    ctx=b.new_context(viewport={'width':1360,'height':860},offline=True,has_touch=True,accept_downloads=True)
    page=ctx.new_page()
    page.set_default_timeout(12000)
    errors=[]
    page.on('pageerror',lambda ex:errors.append(str(ex)))
    page.on('console',lambda msg:errors.append(msg.text[:200]) if msg.type=='error' else None)
    page.goto(html.resolve().as_uri())
    run=page.evaluate
    def get(id):
        return page.locator('#'+id)
    def click(id):
        get(id).click()
    def nth(id,i):
        get(id).locator('button').nth(i).tap()
    def txt(id):
        return get(id).inner_text()
    def check():
        assert not errors,errors
        assert run('document.documentElement.scrollWidth<=innerWidth+1')
    def snap(name):
        check()
        if dest:
            page.screenshot(path=dest/(name+'.png'),animations='disabled')
    def tap(c,x,y):
        c.scroll_into_view_if_needed()
        box=c.bounding_box()
        page.touchscreen.tap(box['x']+x*box['width'],box['y']+y*box['height'])
    def main(level,k,on):
        assert run('[0,1,2].map(i=>e.light_info(i))')==[level,k,on],run('light')
        assert txt('lightPercent')==str(level)+'%'
        assert txt('lightKelvin')==str(k)+' K'
        assert int(txt('lightWarm'))+int(txt('lightCool'))==((1023*level+50)//100 if on else 0)
        assert get('lightPower').get_attribute('aria-checked')==('true' if on else 'false')
    def lab(level,k,on):
        states=run('lab.screens.map(p=>[0,1,2,3,4,6].map(i=>p.api.light_info(i)))')
        assert states[0]==states[1]==states[2],states
        assert states[0][:3]==[level,k,on],states
        assert txt('labTime')==str(level)+'%'
        assert str(k)+' K' in txt('labValue')
    def download(name):
        with page.expect_download() as result:
            click('download')
        item=result.value
        assert item.suggested_filename.startswith('ShoreUI-light-')
        assert item.path().read_bytes().startswith(b'\x89PNG')
        if dest:
            item.save_as(dest/name)
        click('shotClose')
    lcd=get('lcd')
    run('set(742,60,2,0)')
    click('lightTab')
    main(68,4000,1)
    snap('light-panel')
    click('labOpen')
    lab(68,4000,1)
    click('labExport')
    download('light.png')
    panels=page.locator('#labDeck canvas')
    tap(panels.nth(0),.62,.79)
    lab(18,2700,1)
    tap(panels.nth(1),.86,.73)
    lab(18,6500,1)
    tap(panels.nth(2),.50,.358)
    lab(18,6500,0)
    click('labNext')
    panels.nth(2).press('ArrowDown')
    lab(19,6400,0)
    click('labView')
    lab(19,6400,1)
    get('labTheme').select_option(index=2)
    nth('labSets',1)
    lab(19,6400,1)
    assert run('lab.screens.every(p=>p.api.light_info(6)===2)')
    click('labRestore')
    lab(68,4000,1)
    click('labClose')
    main(68,4000,1)
    nth('lightScenes',2)
    main(96,6000,1)
    tap(lcd,.28,.375)
    main(96,6000,0)
    lcd.press('ArrowLeft')
    lcd.press('ArrowUp')
    main(95,6100,0)
    lcd.press('Space')
    main(95,6100,1)
    get('lightLevel').press('Home')
    get('lightColor').press('End')
    main(1,6500,1)
    nth('lightScenes',1)
    click('calibrate')
    assert get('labOpen').is_disabled()
    for x,y in [(.16,.16),(.84,.16),(.84,.84),(.16,.84),(.65,.43)]:
        tap(lcd,x,y)
    assert '校准完成' in txt('calTitle'),txt('calTitle')
    tap(lcd,.5,.5)
    main(68,4000,1)
    tap(lcd,.28,.375)
    main(68,4000,0)
    click('calibrate')
    click('lightPower')
    nth('themes',1)
    click('custom')
    get('circle').check()
    get('pixelsX').fill('128')
    page.locator('#sizeform button[type=submit]').click()
    main(68,4000,1)
    tap(lcd,.5,.114)
    assert 49<=run('light.level')<=52
    tap(lcd,.76,.81)
    assert run('light.kelvin')==6500
    nth('lightScenes',0)
    main(18,2700,1)
    click('code')
    code=txt('sample')
    assert 'SHORE_ROUND' in code and 'SHORE_SAND' in code and '{18, 2700, true}' in code
    if dest:
        (dest/'light-snippet.c').write_text(code+'\n',encoding='utf8')
    click('close')
    click('save')
    assert run("$('shot').naturalWidth===128")
    download('light-128.png')
    page.set_viewport_size({'width':320,'height':650})
    run('window.scrollTo(0,0)')
    # ResizeObserver updates the canvas after the CSS layout changes.
    run('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))')
    assert run("""$('device').offsetWidth <= $('fit').clientWidth &&
                  $('device').offsetHeight <= $('fit').clientHeight""")
    snap('light-narrow')
    click('meterTab')
    assert txt('readTime')=='11:55'
    click('labOpen')
    assert get('labSeek').get_attribute('min')=='0' and '温度' in txt('labValue')
    click('labClose')
    click('lightTab')
    main(18,2700,1)
    nth('mode',0)
    assert run('[e.get(0),e.get(2),e.get(3)]')==[742,2,0]
    click('lightTab')
    main(18,2700,1)
    click('reset')
    assert run('!lightMode&&!meterMode&&e.light_info(0)===-1')
    click('lightTab')
    main(68,4000,1)
    check()
    b.close()
    print('PASS light presets, calibrated power, keyboard, switches, three screens, 128 px circle, code, PNG and mobile.')
