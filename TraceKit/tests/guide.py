# SPDX-License-Identifier: MIT
"""Guided capture, round screen touch, cancellation and offline file round-trip."""
import json,sys,zlib
from pathlib import Path
from playwright.sync_api import sync_playwright,expect

root=Path(__file__).resolve().parents[1]
out=Path(sys.argv[1]) if len(sys.argv)>1 else None
if out:out.mkdir(exist_ok=True,parents=True)
with sync_playwright() as sp:
    b=sp.chromium.launch(headless=True,args=['--disable-gpu','--disable-background-networking'])
    p=b.new_page(offline=True,has_touch=True,viewport={'width':1160,'height':780},accept_downloads=True)
    p.set_default_timeout(9000)
    issues=[]
    p.on('pageerror',lambda e:issues.append(str(e)[:160]))
    p.on('request',lambda r:issues.append(r.url[:80]) if not r.url.startswith(('file:','data:','blob:')) else None)
    p.goto((root/'TraceKit.html').as_uri())
    el=lambda key:p.locator('#'+key)
    check=lambda key,txt:expect(el(key)).to_have_text(txt)
    def download(key,name):
        with p.expect_download() as event:el(key).click()
        assert event.value.suggested_filename==name
        return event.value.path().read_text(encoding='utf8')
    def snap(name):
        if out:p.screenshot(path=str(out/(name+'.png')))
    def point(rx=.5,ry=.38):
        box=el('guideCanvas').bounding_box()
        return box['x']+box['width']*rx,box['y']+box['height']*ry
    def ready():
        expect(el('tuneReady')).to_be_visible()
        expect(el('failure')).to_be_hidden()
    def steps(n):
        check('guideCount',f'{n:02d} / 12')
    ready()
    el('guideOpen').click()
    assert el('guideSize').locator('option').count()==33
    for w in (320,360,390,680,741,800,915,1160):
        p.set_viewport_size({'width':w,'height':780})
        p.evaluate('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))')
        assert el('guideDialog').evaluate('e=>e.scrollWidth<=e.clientWidth+1'),w
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),w
        assert el('guideCanvas').evaluate('e=>e.offsetWidth>100 && e.offsetHeight>80'),w
    p.mouse.click(*point());steps(0);expect(el('guideSize')).to_be_disabled()
    p.mouse.click(*point(.1,.8));steps(0)
    expect(el('guideHint')).to_contain_text('没有记入')
    p.mouse.move(*point());p.mouse.down();p.mouse.move(0,0);p.mouse.up();steps(0)
    p.clock.install()
    p.clock.pause_at(p.evaluate('Date.now()')/1000+1)
    labels=[]
    for i,intent in enumerate('sllslsslslls'):
        hold=intent=='l'
        check('guidePrompt','长按圆靶' if hold else '轻点圆靶')
        labels.append(dict(intent='long' if hold else 'short',check=i>=8))
        t=680+i*10 if hold else 80+i*5
        p.mouse.move(*point());p.mouse.down();p.clock.run_for(t);p.mouse.up()
        steps(i+1)
        expect(el('guideLast')).to_contain_text(str(t)+' ms')
        if i==6:snap('guide')
    p.clock.resume()
    check('guidePrompt','采样完成')
    log=download('guideDownload','shore-guided.log')
    assert log.count('ST1,B,')==log.count('SG1,')==12
    for line in log.splitlines():
        if line.startswith('SG1,'):
            payload,crc=line.rsplit(',',1)
            assert f'{zlib.crc32((payload+chr(10)).encode()):08X}'==crc
    el('guideApply').click();ready()
    expect(el('batch')).to_have_value('guided1')
    check('trainScore','8/8→8/8');check('checkScore','4/4→4/4')
    data=json.loads(download('saveMarks','shore-press-marks.json'))
    assert data['labels']==labels and 'SG1,' not in data['log']
    def upload(s):
        el('logFile').set_input_files(dict(name='demo.log',mimeType='text/plain',buffer=s.encode()))
    upload(log);expect(el('batch')).to_have_value('log');ready()
    assert json.loads(download('saveMarks','shore-press-marks.json'))==data
    upload(log.replace('short','long',1));expect(el('logStatus')).to_contain_text('引导标记校验失败')
    assert json.loads(download('saveMarks','shore-press-marks.json'))==data
    p.set_viewport_size({'width':390,'height':840})
    el('guideOpen').tap();steps(12);el('guideReset').tap()
    el('guideSize').select_option(index=29)
    assert el('guideCanvas').get_attribute('data-round') is not None
    p.touchscreen.tap(*point());p.touchscreen.tap(*point());steps(1)
    snap('guide-mobile')
    p.keyboard.press('Escape');expect(el('guideDialog')).to_be_hidden()
    el('guideOpen').tap();steps(1);check('guidePrompt','已停止')
    partial=download('guideDownload','shore-guided.log')
    assert 'ST1,B,240,240,1,' in partial and partial.count('SG1,')==1
    el('guideApply').tap();ready();expect(el('batch')).to_have_value('guided2')
    expect(el('suggestSave')).to_be_disabled()
    el('batch').select_option('guided1');ready()
    assert json.loads(download('saveMarks','shore-press-marks.json'))==data
    el('guideOpen').tap();el('guideReset').tap()
    p.touchscreen.tap(*point());p.touchscreen.tap(*point(.5,.84))
    check('guidePrompt','已停止');steps(0)
    expect(el('guideApply')).to_be_disabled()
    assert not issues,issues
    b.close()
    print('Guide UI passed: 8 widths, 12 timed presses, 8+4 scoring, SG1 CRC, file round-trip, touch / stop / Esc, separate sessions.')
