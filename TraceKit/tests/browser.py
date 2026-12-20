# SPDX-License-Identifier: MIT
"""Offline integration tests, optional screenshot output in argv[1]."""
import csv, io, json, sys, zlib
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
examples=root/'examples/data'
sample=(examples/'sample.log').read_text(encoding='ascii')
screens=[(w,h,int(i==3)) for i,g in enumerate(json.loads((root/'sim/sizes.json').read_text()))
         for w,h in g]
def block(w=240,h=240,r=1,d=2,j=24,rows=None,end=54,cancel=0):
    if rows is None:rows=[(0,w//2,h//2)]
    body=f'ST1,B,{w},{h},{r},{d},{j},{len(rows)},{end},{cancel}\n'
    body+=''.join(f'ST1,P,{k},{ms},{x},{y}\n' for k,(ms,x,y) in enumerate(rows))
    return body+f'ST1,E,{zlib.crc32(body.encode()):08X}\n'

with sync_playwright() as sp:
    b=sp.chromium.launch(headless=True,args=['--disable-gpu','--disable-background-networking'])
    ctx=b.new_context(offline=True,has_touch=True,accept_downloads=True,viewport={'width':1360,'height':1010})
    issues=[]
    ctx.on('request',lambda r:issues.append(r.url[:80]) if not r.url.startswith(('file:','blob:','data:')) else None)
    p=ctx.new_page()
    p.set_default_timeout(4500)
    p.on('pageerror',lambda e:issues.append(str(e)[:140]))
    p.goto((root/'TraceKit.html').as_uri())
    el=lambda k:p.locator('#'+k)
    def check(k,s):
        expect(el(k)).to_have_text(s)
    def shot(name):
        if len(sys.argv)<2:return
        folder=Path(sys.argv[1]);folder.mkdir(exist_ok=True,parents=True)
        p.screenshot(path=str(folder/(name+'.png')),full_page=True,animations='disabled')
    def download(k):
        with p.expect_download() as ev:el(k).click()
        return ev.value.path().read_text(encoding='utf8')
    def upload(data):
        el('logFile').set_input_files(dict(name='input.log',mimeType='text/plain',
            buffer=data.encode('utf8') if isinstance(data,str) else data))
    def paste(data):
        el('logPaste').click()
        el('clipboard').fill(data)
        el('pasteForm').locator('button.primary').click()
    expect(el('failure')).to_be_hidden()
    el('filterTab').click()
    check('pointCount','81');check('duration','1396ms');check('peak','88ms')
    check('rawEvents','52');check('stableEvents','41')
    check('intervalInfo','中位数 16 ms · 末点至抬手 18 ms')
    shot('desktop')
    el('longest').click()
    check('counter','42 / 81');check('when','第 42 点 · 741 ms · 间隔 88 ms')
    el('intervals').click(position={'x':2,'y':40});check('counter','2 / 81')
    el('resume').click()
    raw=(examples/'touch-jumps.csv').read_text().strip().splitlines()[1:]
    timing=list(csv.DictReader(io.StringIO(download('timedCSV'))))
    assert [v['x']+','+v['y'] for v in timing[:-1]]==raw
    assert timing[-1]['event']=='up' and timing[-1]['delta_ms']=='18' and timing[-1]['t_ms']=='1396'
    assert timing[41]['delta_ms']=='88'
    el('shots').select_option(index=1)
    check('pointCount','1');check('peak','—');expect(el('longest')).to_be_disabled()
    check('counter','1 / 1')
    el('shots').select_option(index=2)
    check('result','取消末次手势')
    assert download('timedCSV').endswith('cancel,,70,17,,\n')
    assert '#define SHORE_FILTER_PROJECT {3, 32}' in download('saveConfig')
    el('modes').locator('button').first.click()
    check('result','移动')
    # Changing a trial threshold cannot rewrite the recorded release.
    assert download('timedCSV').endswith('cancel,,70,17,,\n')
    el('resume').click();check('result','取消末次手势')
    log='\r\n'.join('\x1b[32mI (182) app: '+s+'\x1b[0m' for s in sample.splitlines())
    paste(log)
    expect(el('pasteDialog')).to_be_hidden()
    check('origin','导入日志 · 校验通过')
    assert el('shots').locator('option').count()==3
    check('pointCount','81')
    paste('ST1,B,0')
    expect(el('pasteError')).to_contain_text('保留')
    el('closePaste').click()
    check('pointCount','81')
    el('logFile').set_input_files(examples/'long.log')
    check('pointCount','512')
    check('jumpText','120 px')
    for _ in range(2):el('resume').click()
    assert el('size').locator('option').count()==len(screens)+1
    assert el('raw').evaluate('e=>[e.width,e.height]')==[236,206]
    assert len(download('timedCSV').splitlines())==514
    el('examples').click();el('longest').click()
    before=download('timedCSV')
    bad=['unrelated console output',b'\xff\xfe',b'X'*(512*1024+1),
         block().replace('120,120','121,120'),block().replace('ST1,P,0','ST1,P,1'),
         block().split('ST1,E')[0],block().split('\n',1)[1],block()*33,block()+block()[:-6],
         block(127,240,0),block(240,239,1),block(1024,641,0),block(128,600,0),
         block(rows=[(0,0,0)]),block(rows=[(0,240,120)]),block(rows=[(1,1,120)]),
         block(rows=[(0,110,110),(28,110,113),(27,111,110)]),block(d=4,j=4),
         block(rows=[(0,110,110),(55,110,113)]),block(end=600001),block(cancel=1),
         block().replace('ST1,P','ST1,Q'),block().replace(',0,120',',-1,120'),
         block(rows=[(0,120,120)]*513)]
    for data in bad:
        # Clear the previous error by reloading the same record via the UI.
        el('resume').click();el('longest').click()
        expect(el('logStatus')).to_be_hidden()
        upload(data)
        expect(el('logStatus')).to_contain_text('保留')
        check('counter','42 / 81')
        assert el('shots').locator('option').count()==3
    assert download('timedCSV')==before
    # Test each resolution via actual ST1 file imports. A custom display is
    # supported even when it is not in the original preset list.
    for start in (0,32):
        batch=screens[start:start+32]
        upload(''.join(block(*s) for s in batch))
        expect(el('shots').locator('option')).to_have_count(len(batch))
        for i,(w,h,r) in enumerate(batch):
            el('shots').select_option(index=i)
            assert el('raw').evaluate('e=>[e.width,e.height]')==[w,h]
            assert p.locator('.pair.round').count()==r
            check('pointCount','1')
    upload(block(rows=[(0,111,111),(0,112,111)],end=0))
    check('peak','0ms')
    el('longest').click();check('counter','2 / 2')
    el('examples').click()
    el('help').locator('summary').click()
    coords=download('saveRaw')
    assert coords.strip().splitlines()[1:]==raw
    el('file').set_input_files(examples/'touch-jumps.csv')
    expect(el('untimed')).to_be_visible()
    el('restoreShot').click()
    check('rawEvents','52');check('stableEvents','41')
    el('help').locator('summary').click()
    for width in [1360,960,768,620,390,320]:
        p.set_viewport_size({'width':width,'height':844})
        p.evaluate('()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))')
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
        for key in ['raw','stable','intervals','shots','numbers']:
            box=el(key).bounding_box()
            assert box and box['x']>=0 and box['x']+box['width']<=width+1,(key,width)
        if width==390:shot('mobile')
        box=el('raw').bounding_box()
        x,y=box['x']+box['width']/2,box['y']+box['height']/2
        p.mouse.move(x,y);p.mouse.down()
        assert abs(el('raw').bounding_box()['y']-box['y'])<1,width
        p.mouse.move(x+11,y-8,steps=3)
        p.keyboard.press('Escape');p.mouse.up()
        check('counter','81 / 81');expect(el('timing')).to_be_visible()
    el('raw').tap();expect(el('untimed')).to_be_visible()
    el('restoreShot').click();check('counter','81 / 81')
    expect(el('failure')).to_be_hidden()
    assert not issues,issues
    print(f'Offline UI passed: {len(screens)} presets, custom 512 points, 6 widths, {len(bad)} invalid imports, seek, touch, cancellation, timing and header downloads.')
    b.close()
