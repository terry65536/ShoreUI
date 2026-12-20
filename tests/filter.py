# SPDX-License-Identifier: MIT
"""Exercise touch filtering through the public offline UI and actual downloads."""
from pathlib import Path
from tempfile import TemporaryDirectory
import csv, io, json, sys
from playwright.sync_api import sync_playwright,expect

root=Path(__file__).resolve().parents[1]
sim=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root/'sim/ShoreUI.html'
demos=root/'examples/demos' if sim.parent==root/'sim' else sim.parent
with TemporaryDirectory() as tmp,sync_playwright() as sp:
    out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else Path(tmp)
    out.mkdir(exist_ok=True,parents=True)
    b=sp.chromium.launch(headless=True,args=['--disable-gpu','--disable-background-networking'])
    ctx=b.new_context(has_touch=True,offline=True,accept_downloads=True,viewport={'width':1360,'height':920})
    errors=[]
    ctx.on('request',lambda r:errors.append(r.url[:100]) if not r.url.startswith(('file:','blob:','data:')) else None)
    def page(file):
        q=ctx.new_page()
        q.set_default_timeout(7500)
        q.on('pageerror',lambda e:errors.append(str(e)[:140]))
        q.goto(file.as_uri())
        return q
    p=page(demos/'filter.html')
    el=lambda key:p.locator('#'+key)
    def save(key,filename):
        with p.expect_download() as event:el(key).click()
        event.value.save_as(out/filename)
        return (out/filename).read_text(encoding='utf8')
    def photo(name):
        p.mouse.move(1,1)
        p.screenshot(path=out/(name+'.png'),full_page=True,animations='disabled')
    def fit(w,h):
        p.set_viewport_size(dict(width=w,height=h))
        p.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(w,h)
    def option(group,i):el(group).locator('button').nth(i).click()
    def upload(body):
        el('file').set_input_files(dict(name='touch.csv',mimeType='text/csv',buffer=body.encode()))
    def trace():
        return p.evaluate('csv()')
    def point(canvas,x,y):
        box=el(canvas).bounding_box()
        return (box['x']+x*box['width']/240,box['y']+y*box['height']/240)
    expect(el('failure')).to_be_hidden()
    fit(1360,900)
    photo('filter')
    assert el('size').locator('option').count()==33
    raw=save('saveCSV','touch-comparison.csv')
    rows=list(csv.DictReader(io.StringIO(raw)))
    assert len(rows)==81 and rows[-1]['release']=='up'
    assert sum(r['decision']=='spike' for r in rows)==2
    assert [int(rows[-1][k]) for k in ['raw_changes','filtered_changes','raw_brightness','filtered_brightness']]==[52,41,69,70]
    el('help').locator('summary').click()
    xy=save('saveRaw','touch-jumps.csv')
    el('help').locator('summary').click()
    assert len(xy.splitlines())==82
    el('step').focus();p.keyboard.press('Home')
    expect(el('counter')).to_have_text('1 / 81')
    el('next').click();expect(el('counter')).to_have_text('2 / 81')
    el('back').click();expect(el('counter')).to_have_text('1 / 81')
    option('modes',0)
    expect(el('counter')).to_have_text('1 / 81')
    assert p.evaluate('records.every(r=>String(r.a)===String(r.b))')
    el('step').focus();p.keyboard.press('End')
    assert p.evaluate('by("raw").toDataURL()===by("stable").toDataURL()')
    option('modes',2)
    assert trace().splitlines()==raw.splitlines()
    el('axis').select_option('2');el('paths').uncheck()
    el('theme').select_option(index=1)
    for w,h in [(320,656),(390,844),(820,480),(935,700),(1360,900)]:
        fit(w,h)
        if w==390:photo('filter-mobile')
    el('theme').select_option(index=0);el('paths').check()
    # Test every panel using the real LVGL dial and actual CSV export data.
    for i in range(33):
        el('size').select_option(index=i)
        for j in [0,1,2,3]:
            option('scenes',j)
            assert p.evaluate('points.every(p=>inside(...p))&&records.every(r=>inside(r.b[0],r.b[1]))'),(i,j)
            assert p.evaluate('records.length===cursor && records[cursor-1].release==="up"'),(i,j)
            if j==1:assert int(el('spikes').text_content())==2,(i,j)
    el('size').select_option(index=29)
    assert p.evaluate('String(screenSize)==="240,240,1"')
    option('scenes',1)
    el('dead').focus();p.keyboard.press('ArrowRight')
    el('jump').focus()
    for _ in range(8):p.keyboard.press('ArrowRight')
    header=save('saveConfig','filter.h')
    assert header==(root/'examples/profiles/filter.h').read_text(encoding='utf8')
    el('reset').click()
    assert trace().splitlines()==raw.splitlines()
    # Reject bad data without replacing the current trajectory.
    for bad in ['x,y\n','x,y\n0,0','x,y\n240,120','x,y\n0x20,50','X,Y\n20,20',
                'x,y\n123,4.2','x,y\n100,100\n\n100,101','x,y\n-1,120','x,y\n100,90,2',
                'x,y\n'+'120,120\n'*513,'x,y\n'+'1'*65537]:
        el('reset').click()
        upload(bad)
        expect(el('notice')).to_have_class('warn')
        assert trace().splitlines()==raw.splitlines()
    upload('\ufeffx,y\r\n120,120\r\n121,121\r\n')
    expect(el('sample')).to_have_text('导入轨迹 · 2 点')
    upload(raw)
    expect(el('sample')).to_have_text('导入轨迹 · 81 点')
    assert trace().splitlines()==raw.splitlines()
    el('size').select_option(index=22)
    expect(el('notice')).to_have_class('warn')
    assert p.evaluate('String(screenSize)==="240,240,1"')
    option('scenes',0)
    upload(xy)
    expect(el('sample')).to_have_text('导入轨迹 · 81 点')
    assert trace().splitlines()==raw.splitlines()
    p.mouse.move(*point('raw',120,24));p.mouse.down()
    p.mouse.move(*point('raw',156,32),steps=6);p.mouse.up()
    expect(el('sample')).to_contain_text('手绘轨迹')
    drawn=trace()
    assert len(drawn.splitlines())>=6
    p.mouse.move(*point('stable',120,24));p.mouse.down()
    p.mouse.move(*point('stable',-2,0));p.mouse.up()
    assert trace()==drawn
    p.touchscreen.tap(*point('stable',120,86))
    assert p.evaluate('records.length===1&&records[0].a[4]===0&&records[0].b[4]===0')
    upload('x,y\n120,86\n120,170\n')
    expect(el('result')).to_have_text('取消末次手势')
    assert p.evaluate('records[1].release==="cancel"&&records[1].b[4]===1')
    el('legal').click();expect(el('license')).to_be_visible();el('close').click()
    p.close()
    p=page(sim)
    el('projectOpen').click()
    el('projectFile').set_input_files(root/'examples/projects/amber.shore.json')
    el('projectApply').click();expect(el('projects')).to_be_hidden()
    el('projectOpen').click()
    original=p.evaluate('readProject()')
    el('projectFilter').click()
    frame=el('rulerFrame').element_handle().content_frame()
    expect(frame.locator('#spikes')).to_have_text('2')
    assert frame.evaluate('String(screenSize)==="160,160,1"&&by("theme").selectedIndex===3')
    frame.locator('#modes button').nth(3).click()
    with p.expect_download() as event:frame.locator('#saveConfig').click()
    event.value.save_as(out/'filter-strong.h')
    assert '{4, 18}' in (out/'filter-strong.h').read_text()
    fit(390,844)
    assert frame.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    el('closeRuler').click()
    assert original==p.evaluate('readProject()')
    assert not errors,errors
    b.close()
    print('Touch lab: 132 traces, 5 viewport widths, 11 rejected files, native taps, drag, cancel, CSV round trips, exported settings, palette and project isolation passed.')
