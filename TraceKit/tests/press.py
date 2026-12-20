# SPDX-License-Identifier: MIT
"""Test visible controls and exported artifacts against real offline WASM."""
from pathlib import Path
import csv, io, sys, zlib
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
out=Path(sys.argv[1]) if len(sys.argv)>1 else None
if out:out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as sp:
    b=sp.chromium.launch(headless=True,args=['--disable-gpu','--disable-background-networking'])
    ctx=b.new_context(offline=True,accept_downloads=True,has_touch=True,viewport={'width':1360,'height':940})
    errors=[]
    p=ctx.new_page();p.set_default_timeout(5000)
    p.on('pageerror',lambda e:errors.append(str(e)[:150]))
    p.on('request',lambda r:errors.append(r.url[:100]) if not r.url.startswith(('blob:','data:','file:')) else None)
    p.goto((root/'TraceKit.html').as_uri())
    el=lambda name:p.locator('#'+name)
    check=lambda name,text:expect(el(name)).to_have_text(text)
    def grab(name):
        if out:p.screenshot(path=str(out/(name+'.png')),full_page=True)
    def save(key,filename=None):
        with p.expect_download() as dl:el(key).click()
        if filename:assert dl.value.suggested_filename==filename
        return dl.value.path().read_text(encoding='utf8')
    def rows():
        return list(csv.DictReader(io.StringIO(save('results','shore-press-comparison.csv'))))
    def upload(data):
        el('logFile').set_input_files({'name':'replay.log','mimeType':'text/plain','buffer':data})
    def tap(name):
        el(name).tap()
    def frames():
        p.evaluate('()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok())))')
    expect(el('failure')).to_be_hidden()
    el('pressTab').click()
    check('difference','400 ms');check('stateA','进入全景');check('stateB','开始播放')
    check('now','550 / 550 ms')
    grab('comparison')
    default=rows()
    assert len(default)==28 and default[-1]['event']=='up'
    assert default[19]['a_long']=='-1' and default[20]['a_long']=='400'
    assert default[-1]['a_panorama']=='1' and default[-1]['b_playing']=='1'
    header=save('pressSave','shore_press_local.h')
    assert header==(root/'examples/profiles/press.h').read_text(encoding='utf8')
    if out:
        (out/'press.h').write_text(header,encoding='utf8',newline='\n')
        (out/'press.csv').write_text(save('results'),encoding='utf8',newline='\n')
    tap('goDiff');check('now','400 / 550 ms');check('stateB','保持按下')
    el('before').click();check('stateA','保持按下')
    el('after').click();check('stateA','进入全景')
    el('rail').click(position={'x':25,'y':42})
    check('now','0 / 550 ms')
    el('end').click();check('stateB','开始播放')
    p.locator('[data-ms="400"]').click()
    check('difference','无差异');expect(el('goDiff')).to_be_disabled()
    check('stateB','进入全景')
    el('bMs').focus();p.keyboard.press('ArrowRight')
    check('bText','401 ms');check('evtB','长按 · 420 ms')
    assert '#define SHORE_PRESS_MS 401' in save('pressSave')
    el('defaults').click()
    el('case').select_option(index=1)
    check('stateA','打开调时滚轮');check('stateB','切换倍速')
    el('device').select_option(index=29)
    el('largePress').check()
    check('stateA','打开调时滚轮');check('stateB','切换倍速')
    assert rows()[-1]['large']=='1'
    grab('round')
    el('case').select_option(index=2)
    check('difference','无差异');check('evtA','未触发长按')
    expect(el('summary')).to_contain_text('空档')
    # Playback obeys the visible stop control. Browser virtual time avoids
    # race conditions on busy hosts, while the C clock still uses ST1 times.
    p.clock.install()
    p.clock.pause_at(p.evaluate('Date.now()')/1000+2)
    el('playOne').evaluate('e=>e.click()')
    check('now','0 / 750 ms')
    p.clock.run_for(200)
    mid=el('now').text_content();assert mid not in ('0 / 750 ms','750 / 750 ms')
    p.keyboard.press('Escape');p.clock.run_for(1200)
    check('now',mid);check('playOne','▶ 播放一次')
    el('playOne').evaluate('e=>e.click()');p.clock.run_for(1000)
    check('now','750 / 750 ms');check('playOne','▶ 播放一次')
    p.clock.resume()
    el('largePress').uncheck()
    for ix in range(33):
        el('device').select_option(index=ix)
        check('stateA','开始播放');check('difference','无差异')
    el('device').select_option(index=0)
    el('case').select_option(index=0)
    upload((root/'examples/data/sample.log').read_bytes())
    expect(el('device')).to_be_disabled()
    check('now','1396 / 1396 ms')
    data=rows()
    assert len(data)==82 and data[41]['t_ms']=='741' and data[-1]['dead_px']=='2'
    assert data[-1]['jump_px']=='24'
    el('case').select_option(index=5);check('now','70 / 70 ms')
    data=rows()
    assert data[-1]['a_cancel']==data[-1]['b_cancel']=='1'
    el('recordFilter').uncheck();assert rows()[-1]['b_cancel']=='0'
    upload(b'ST1,B,12')
    expect(el('logStatus')).to_contain_text('保留')
    check('now','70 / 70 ms')
    upload((root/'examples/data/long.log').read_bytes())
    check('now','6150 / 6150 ms')
    assert len(rows())==513
    el('filterTab').click()
    check('pointCount','512');expect(el('pressPage')).to_be_hidden()
    el('tryTiming').click()
    check('now','6150 / 6150 ms')
    el('recordFilter').check()
    # Explicitly exercise a same-millisecond press and release.
    body=b'ST1,B,240,240,1,0,0,2,0,0\nST1,P,0,0,120,95\nST1,P,1,0,120,95\n'
    log=body+f'ST1,E,{zlib.crc32(body):08X}\n'.encode()
    el('logPaste').click();el('clipboard').fill(log.decode())
    el('pasteForm').locator('.primary').click()
    check('now','0 / 0 ms');assert len(rows())==3
    el('before').click();check('stepLabel','采样 2 / 2')
    el('after').click();check('stepLabel','抬手 · 2 个按下点')
    el('case').select_option(index=0)
    expect(el('device')).to_be_enabled()
    for width in (1440,980,900,731,620,390,320):
        p.set_viewport_size({'width':width,'height':844});frames()
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
        for key in ('viewA','viewB','device','case','results','pressSave','rail','at'):
            box=el(key).bounding_box()
            assert box and box['x']>=0 and box['x']+box['width']<=width+1 and box['width']>25,(width,key,box)
        if width==390:grab('comparison-mobile')
    tap('goDiff');check('now','400 / 550 ms')
    expect(el('failure')).to_be_hidden()
    assert not errors,errors
    b.close()
    print('Playback controls, interruption, thresholds, header, CSV, ST1, invalid input, tabs, 33 screens and 7 viewport widths passed.')
