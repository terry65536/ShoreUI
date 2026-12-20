# SPDX-License-Identifier: MIT
"""Real offline Chromium, no device, no network or OS input required."""
from pathlib import Path
import csv,io,json,sys
from playwright.sync_api import sync_playwright,expect

root=Path(__file__).resolve().parents[1]
out=Path(sys.argv[1]) if len(sys.argv)>1 else None
if out:out.mkdir(exist_ok=True,parents=True)
fixture=json.loads((root/'examples/data/calibration.json').read_text())
blocks=['ST1,B,'+s for s in fixture['log'].split('ST1,B,')[1:]]
def file(text,name='device.log'):
    return dict(name=name,mimeType='text/plain',buffer=text if isinstance(text,bytes) else text.encode())
with sync_playwright() as sp:
    b=sp.chromium.launch(headless=True,args=['--disable-gpu','--disable-background-networking'])
    ctx=b.new_context(offline=True,has_touch=True,accept_downloads=True,viewport={'width':1360,'height':960})
    p=ctx.new_page();p.set_default_timeout(12000)
    issues=[]
    p.on('pageerror',lambda err:issues.append(str(err)[:140]))
    p.on('request',lambda req:issues.append(req.url[:80]) if not req.url.startswith(('file:','data:','blob:')) else None)
    p.goto((root/'TraceKit.html').as_uri())
    el=lambda key:p.locator('#'+key)
    check=lambda key,txt:expect(el(key)).to_have_text(txt)
    def ready():
        expect(el('tuneReady')).to_be_visible()
        expect(el('failure')).to_be_hidden()
    def row(i):
        return p.locator('.mapRow').nth(i-1)
    def saved(key,name):
        with p.expect_download() as ev:el(key).click()
        assert ev.value.suggested_filename==name
        return ev.value.path().read_text(encoding='utf8')
    def screenshot(name):
        if out:p.screenshot(path=str(out/(name+'.png')),full_page=True,animations='disabled')
    def captureMarks():
        return saved('saveMarks','shore-press-marks.json')
    def waitLayout():
        p.evaluate('()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok())))')
    ready()
    check('recommended','525ms');check('plateau','最高分段 475–575 ms')
    check('trainScore','6/8→8/8');check('checkScore','3/4→3/4')
    check('judgement','漏掉长按');check('recordIndex','记录 11 · 525 ms')
    check('inputDown','520 ms');check('inputUp','750 ms')
    check('outAction','开始播放')
    screenshot('tune')
    csvText=saved('exportMatrix','shore-press-matrix.csv')
    grid=list(csv.DictReader(io.StringIO(csvText)))
    assert len(grid)==660
    assert [r['threshold_ms'] for r in grid if r['selected']=='1']==['525']*12
    assert sum(r['selected']=='1' and r['result']=='miss' for r in grid)==1
    header=saved('suggestSave','shore_press_local.h')
    assert '#define SHORE_PRESS_MS 525' in header
    marks=captureMarks();assert json.loads(marks)==fixture
    if out:
        (out/'tune.csv').write_bytes(csvText.encode())
        (out/'tune.h').write_bytes(header.encode())
    # Verify full-page, touch and narrow layouts, plus controls with shrinking text.
    for width in (1440,1060,992,901,820,680,420,390,320):
        p.set_viewport_size({'width':width,'height':844});waitLayout()
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
        for key in ('batch','matrixBox','ticks','candidate','baseCol','bestCol','inspectScreen','review','suggestSave'):
            box=el(key).bounding_box()
            assert box and box['x']>=0 and box['x']+box['width']<=width+1 and box['width']>28,(width,key,box)
        assert el('baseCol').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
        if width==390:screenshot('tune-mobile')
    el('baseCol').tap();check('outAction','进入全景');check('judgement','命中')
    el('bestCol').tap();check('outAction','开始播放')
    el('review').tap();check('aText','400 ms');check('bText','525 ms')
    check('stateA','进入全景');check('stateB','开始播放')
    check('now','750 / 750 ms')
    el('tuneTab').tap();ready();check('recordIndex','记录 11 · 525 ms')
    p.set_viewport_size({'width':1360,'height':960});waitLayout()
    # A validation-only edit never influences the suggestion.
    row(11).locator('select').select_option('short')
    check('recommended','525ms');check('checkScore','2/4→4/4')
    row(11).locator('select').select_option('long')
    row(11).locator('button').last.click();check('trainScore','7/9→9/9')
    # 475 and 500 tie, and the nearer midpoint candidate to 400 wins.
    check('plateau','最高分段 475–500 ms');check('recommended','475ms')
    row(11).locator('button').last.click();check('recommended','525ms')
    heat=row(2).locator('canvas');heat.click(position={'x':1,'y':10})
    check('viewMs','150 ms');check('recordIndex','记录 02 · 150 ms')
    check('judgement','误触长按');check('outAction','打开调时滚轮')
    # Atomic multi-file import, unmarked by default and never carrying unrelated serial messages.
    values=['INFO device-local-debug\n'+blocks[3],blocks[4]]
    el('logFile').set_input_files([file(s,f'chip{i}.log') for i,s in enumerate(values)])
    expect(el('batchLabel')).to_contain_text('2 条记录 ·')
    ready();expect(el('suggestSave')).to_be_disabled()
    row(1).locator('select').select_option('short')
    expect(el('suggestSave')).to_be_disabled()
    row(2).locator('select').select_option('long')
    check('recommended','525ms');check('trainScore','1/2→2/2')
    check('viewMs','525 ms')
    expect(el('tuneHint')).to_contain_text('没有独立验证')
    userMarks=captureMarks()
    assert 'device-local-debug' not in userMarks
    assert json.loads(userMarks)['log']==blocks[3]+blocks[4]
    for bad in [[file(blocks[0]),file('ST1,B,0')],[file(blocks[0]*32),file(blocks[1])],
                [file('x'*262145),file('x'*262144)], [file(blocks[0]),file(b'\xff')]]:
        el('logFile').set_input_files(bad)
        expect(el('logStatus')).to_contain_text('保留')
        assert captureMarks()==userMarks
        el('filterTab').click();el('tuneTab').click()
    el('marksFile').set_input_files(file('{"format":2}','oops.json'))
    expect(el('logStatus')).to_contain_text('保留')
    assert captureMarks()==userMarks
    el('marksFile').set_input_files(file(userMarks,'restored.json'))
    expect(el('batch')).to_have_value('saved')
    ready();check('recommended','525ms')
    assert captureMarks()==userMarks
    el('batch').select_option('demo');ready()
    assert captureMarks()==marks
    # Intentional stop, tab changes, cancellation and replacement during a scan.
    el('logFile').set_input_files(file(blocks[0]*32))
    expect(el('scanPanel')).to_be_visible()
    el('scanAction').click();check('scanAction','继续')
    expect(el('suggestSave')).to_be_disabled()
    el('scanAction').click()
    el('filterTab').click();expect(el('scanPanel')).to_be_hidden()
    el('tuneTab').click()
    el('logFile').set_input_files(file(blocks[4]))
    expect(el('batchLabel')).to_contain_text('1 条记录 ·')
    ready();expect(p.locator('.mapRow')).to_have_count(1)
    expect(el('suggestSave')).to_be_disabled()
    # A contact outside supported targets remains available for inspection.
    el('logFile').set_input_files((root/'examples/data/long.log'))
    expect(el('batchLabel')).to_have_text('1 条记录 · 55 个候选阈值')
    expect(el('inputLocation')).to_contain_text('236 × 206')
    expect(row(1).locator('select')).to_be_disabled()
    check('judgement','未计分')
    # Full supported count, with a 512-sample gesture at both ends.
    long=(root/'examples/data/long.log').read_text()
    el('logFile').set_input_files(file(long+blocks[0]*30+long))
    expect(el('batchLabel')).to_contain_text('32 条记录')
    expect(el('tuneReady')).to_be_visible(timeout=45000)
    expect(p.locator('.mapRow')).to_have_count(32)
    row(32).locator('button').first.click()
    check('recordIndex','记录 32 · 400 ms')
    assert len(saved('exportMatrix','shore-press-matrix.csv').splitlines())==1761
    assert not issues,issues
    b.close()
    print('Calibration UI: 9 widths, 660 example and 1760 stress-test CSV rows, two-panel review, mark round-trip, hold-out isolation, multi-file rejection, interruption and stale scan replacement passed.')
