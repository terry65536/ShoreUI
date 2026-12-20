# SPDX-License-Identifier: MIT
"""Test the shipped players and editor while offline. Optionally save screenshots."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
sim = (Path(sys.argv[1]) if len(sys.argv) > 1 else root/'sim/ShoreUI.html').resolve()
out = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else None
if out:
    out.mkdir(parents=True, exist_ok=True)
header = b'sensor,slot,value\n'
sample = (root/'examples/data/feed.csv').read_bytes()
with sync_playwright() as app:
    b = app.chromium.launch(headless=True, args=['--disable-background-networking',
                                                 '--disable-extensions', '--disable-gpu'])
    ctx = b.new_context(offline=True, has_touch=True, viewport={'width': 1280, 'height': 840})
    errors = []
    ctx.on('request', lambda r: errors.append(r.url[:100]) if not r.url.startswith('file:') else None)
    p = ctx.new_page()
    p.set_default_timeout(6000)
    p.on('pageerror', lambda e: errors.append(str(e)[:150]))
    p.on('console', lambda m: errors.append(m.text[:150]) if m.type == 'error' else None)
    def el(key):
        return p.locator('#'+key)
    def press(key):
        el(key).tap()
    def data():
        return p.evaluate('''()=>[0,1,2].map(k=>[api.feed_last(k)>>>0,
                      ...[0,1,2,3,4].map(i=>api.feed_info(k,i))])''')
    def load(blob, name='trace.csv'):
        el('feedFile').set_input_files({'name': name, 'mimeType':'text/csv','buffer':blob})
    def fit(w,h):
        p.set_viewport_size({'width':w,'height':h})
        p.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'), (w,h)
        assert p.evaluate('''()=>[...document.querySelectorAll('.packet,#feedStep,#feedBatch')]
                  .every(b=>b.scrollWidth<=b.clientWidth+1)'''), (w,h)
    def snap(name):
        if out:
            p.evaluate('window.scrollTo(0,0)')
            p.screenshot(path=out/(name+'.png'),full_page=True)
    for i,tag in enumerate(['sensors','sensors-round','sensors-midnight']):
        fit(1280,840)
        p.goto((root/'examples/demos'/(tag+'.html')).as_uri())
        expect(el('feedCount')).to_have_text('0 / 12')
        assert p.evaluate('demoTrace').splitlines()==sample.decode().splitlines()
        base=data()
        assert [x[0] for x in base]==[0,0,0]
        press('feedStep')
        assert data()[0][0]==1
        press('feedToggle')
        expect(el('replay')).to_be_hidden()
        press('feedToggle')
        expect(el('feedCount')).to_have_text('1 / 12')
        press('feedAgain')
        assert data()==base
        press('feedBatch')
        press('feedBatch')
        expect(el('feedCount')).to_have_text('6 / 12')
        assert [x[0] for x in data()]==[3,2,2]
        assert [x[5]-y[5] for x,y in zip(data(),base)]==[2,1,2]
        expect(el('feedNote')).to_contain_text('漏采 1 条')
        if not i:
            snap('feed')
            assert data()[0]==[3,21,20,585,254,20]
            assert data()[1][4]==-32768
        else:
            assert [x[2:5] for x in data()]==[x[2:5] for x in base]
        press('feedBatch')
        expect(el('feedNote')).to_have_text('温度 已补录 · 湿度 已补录 · 电压 重复')
        assert [x[5]-y[5] for x,y in zip(data(),base)]==[3,2,2]
        p.locator('.packet').first.tap()
        assert p.evaluate('[api.desk_info(0),api.desk_info(8)]')==[2,0]
        press('feedBatch')
        expect(el('feedStep')).to_be_disabled()
        expect(el('feedBatch')).to_be_disabled()
        assert p.evaluate('api.desk_info(0)')==2
        assert [x[0] for x in data()]==[4,3,3]
        if not i:
            assert [x[4] for x in data()]==[257,572,329]
        press('reset')
        assert data()==base
        for size in [(320,650),(812,375),(390,844),(900,640)]:
            fit(*size)
            if not i and size[0]==320:
                press('feedBatch')
                press('feedBatch')
                snap('feed-mobile')
                press('feedAgain')
        print(tag,'offline replay, partial batches, details, reset and narrow screens passed')
    fit(1280,840)
    trace=header+b'temperature,2,-0.3\ntemperature,1,0\ntemperature,1,0\ntemperature,1,3.5\nvoltage,4294967295,3.03\nvoltage,1,0'
    load(b'\xef\xbb\xbf'+trace.replace(b'\n',b'\r\n'))
    expect(el('feedCount')).to_have_text('0 / 6')
    press('feedBatch')
    assert p.evaluate('[api.feed_info(0,23),api.feed_info(0,24)]')==[0,-3]
    state=data()
    invalid=[b'',b'\xff',header,b'X'+sample,b'x'*65537,header+b'temperature,1,0\n'*513]
    invalid.extend(header+b'temperature,1,12\n'+row for row in [
        b'temperature,0,11',b'temperature,4294967296,0',b'bad,1,12',b'temperature,1,2.15',
        b'humidity,1,-1',b'humidity,1,100.1',b'voltage,1,1e2',b'voltage,2,100',
        b'temperature,3,0,4',b'temperature,1,NaN',b'temperature,1,-1000'])
    for blob in invalid:
        el('feedError').evaluate('e=>e.hidden=true')
        load(blob)
        expect(el('feedError')).to_be_visible()
        expect(el('feedCount')).to_have_text('3 / 6')
        assert data()==state
    press('feedBatch')
    expect(el('feedNote')).to_have_text('温度 冲突 · 电压 漏采 4294967294 条 · 电压 过期')
    assert data()[0]==state[0] and data()[2][:2]==[4294967295,96]
    assert p.evaluate('api.feed_info(2,100)')==303
    fit(320,650)
    press('feedExample')
    assert data()==base
    expect(el('feedCount')).to_have_text('0 / 12')
    load(sample,'local.csv')
    expect(el('feedSource')).to_have_text('local.csv')
    press('feedStep')
    assert data()[0][0]==1
    fit(1280,840)
    p.goto(sim.as_uri())
    press('projectOpen')
    # While the modal is open the animated coast clock is paused, too.
    original=p.evaluate('readProject()')
    press('projectDesk')
    frame=p.frame_locator('#deskFrame')
    expect(frame.locator('#feedToggle')).to_be_hidden()
    press('deskAll')
    frame.locator('#feedToggle').tap()
    frame.locator('#feedBatch').tap()
    expect(frame.locator('#feedCount')).to_have_text('3 / 12')
    press('deskClose')
    after=p.evaluate('readProject()')
    assert after==original,[k for k in after if after[k]!=original[k]]
    press('projectClose')
    assert p.evaluate('readProject().meter')==original['meter']
    assert not errors,errors
    b.close()
    print(len(invalid),'invalid files rejected without changes. CSV, uint32, conflicts, expiry and editor isolation passed.')
