# SPDX-License-Identifier: MIT
"""Exercise comparison through the same offline export path as a user."""
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
sim=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root/'sim/ShoreUI.html'
def project(overnight):
    p=json.loads((root/'examples/projects/sensors.shore.json').read_text(encoding='utf8'))
    p['name']='松岬港 · 午夜记录' if overnight else '白屿湾 · 晨间记录'
    p['screen']=dict(w=360,h=360,round=True) if overnight else dict(w=480,h=320,round=False)
    p['coast'].update(minute=60 if overnight else 540,theme=2 if overnight else 0,bay=int(overnight))
    p['meter'].update(kind='voltage' if overnight else 'temperature',theme=p['coast']['theme'])
    series=[
      [196,194,192,197,206,211,216,221,217,215,212,214,218,230,238,240,234,229,225,231,236,243,249,251,247],
      [648,659,668,660,650,627,615,621,625,None,None,639,620,615,596,584,578,585,590,601,588,571,568,575,582],
      [332,334,336,335,333,330,328,331,334,336,337,337,334,332,325,318,317,320,325,331,333,335,334,332,331]]
    for k,name in enumerate(['temperature','humidity','voltage']):
        first,step,data=420,5,series[k]
        if overnight:
            first=0 if k==2 else 1380
            step=6 if k==1 else 5
            data=data[-(13 if k==2 else 21 if k==1 else 25):]
        p['meter']['histories'][name].update(first=first,step=step,data=data,selected=len(data)-1,detail=False)
    return p

with TemporaryDirectory() as tmp, sync_playwright() as app:
    out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else Path(tmp)
    out.mkdir(parents=True,exist_ok=True)
    b=app.chromium.launch(headless=True,args=['--disable-background-networking','--disable-extensions','--disable-gpu'])
    ctx=b.new_context(offline=True,has_touch=True,accept_downloads=True,viewport={'width':1180,'height':820})
    errors=[]
    ctx.on('request',lambda r:errors.append(r.url[:100]) if not r.url.startswith('file:') else None)
    def open_page(file):
        pg=ctx.new_page()
        pg.set_default_timeout(7000)
        pg.on('pageerror',lambda e:errors.append(str(e)[:110]))
        pg.on('console',lambda m:errors.append(m.text[:110]) if m.type=='error' else None)
        pg.goto(file.as_uri())
        return pg
    def fit(pg,w,h):
        pg.set_viewport_size({'width':w,'height':h})
        pg.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        for fr in pg.frames:
            assert fr.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(fr.url[:20],w,h)
    def tap(pg,x,y):
        canvas=pg.locator('#screen')
        canvas.scroll_into_view_if_needed()
        r=canvas.bounding_box()
        pg.touchscreen.tap(r['x']+r['width']*x,r['y']+r['height']*y)
    p=open_page(sim)
    def click(key):
        p.locator('#'+key).click()
    def download(key,filename):
        with p.expect_download() as d:
            click(key)
        d.value.save_as(out/filename)
    for night,tag in enumerate(['compare','compare-overnight']):
        scene=project(night)
        click('projectOpen')
        p.locator('#projectFile').set_input_files({'name':'input.shore.json','mimeType':'application/json',
                                                  'buffer':json.dumps(scene,ensure_ascii=False).encode()})
        click('projectApply')
        click('projectOpen')
        assert p.evaluate('readProject()')==scene
        download('projectSave',tag+'.shore.json')
        click('projectDesk')
        frame=p.frame_locator('#deskFrame')
        expect(frame.locator('#compareTab')).to_be_hidden()
        click('deskCompare')
        expect(frame.locator('#tabs')).to_have_attribute('data-page','5')
        assert not p.locator('#nextVoltage').is_checked()
        if night:
            expect(frame.locator('#screen')).to_have_attribute('aria-label','同刻对照 01:00，温度24.7°C，湿度58.2%，电压无采样点')
            click('nextVoltage')
        text='同刻对照 '+('01:00' if night else '09:00')+'，温度24.7°C，湿度58.2%，电压3.31V'
        expect(frame.locator('#screen')).to_have_attribute('aria-label',text)
        first=frame.locator('#screen').evaluate('c=>c.toDataURL()')
        for size in [(320,650),(650,620),(670,540),(812,375),(1180,820)]:
            fit(p,*size)
        download('deskHTML',tag+'.html')
        download('deskHeader',tag+'.h')
        code=(out/(tag+'.h')).read_text(encoding='utf8')
        assert 'SHORE_DESK_COMPARE' in code and ('shore_meter_set_day' in code)==bool(night)
        click('deskOne')
        expect(p.locator('#deskDays')).to_be_hidden()
        expect(frame.locator('#tabs')).to_have_attribute('data-page','0')
        expect(frame.locator('#compareTab')).to_be_hidden()
        click('deskClose')
        assert p.evaluate('readProject()')==scene
        click('projectClose')
        q=open_page(out/(tag+'.html'))
        expect(q.locator('#tabs')).to_have_attribute('data-page','5')
        expect(q.locator('#screen')).to_have_attribute('aria-label',text)
        assert q.evaluate('cv.toDataURL()')==first
        assert q.evaluate('api.compare_info(1)')==(1500 if night else 540)
        assert q.evaluate('api.compare_info(0)')==(1380 if night else 420)
        q.screenshot(path=out/(tag+'-player.png'))
        q.keyboard.press('ArrowLeft')
        assert q.evaluate('api.compare_info(1)')==(1495 if night else 535)
        if night:
            assert q.evaluate('api.compare_info(4)')==5
            assert '湿度无采样点' in q.locator('#screen').get_attribute('aria-label')
            tap(q,.28,.13)
            assert q.evaluate('api.compare_info(1)')==1494 and q.evaluate('api.compare_info(4)')==2
            tap(q,.5,.13)
        else:
            tap(q,.58,.50)
            assert q.evaluate('api.compare_info(1)')==470
            assert '湿度缺测' in q.locator('#screen').get_attribute('aria-label')
            q.keyboard.press('End')
        assert q.evaluate('cv.toDataURL()')==first
        q.locator('#feedToggle').tap()
        q.locator('#feedBatch').tap()
        assert q.evaluate('api.desk_info(0)')==5
        q.keyboard.press('ArrowLeft')
        pin=q.evaluate('api.compare_info(1)')
        q.locator('#feedBatch').tap()
        assert q.evaluate('api.compare_info(1)')==pin
        q.locator('#reset').tap()
        assert q.evaluate('cv.toDataURL()')==first
        q.locator('#feedToggle').tap()
        tap(q,.5,.983)
        expect(q.locator('#tabs')).to_have_attribute('data-page','4')
        rect=q.locator('#screen').bounding_box()
        q.mouse.move(rect['x']+.5*rect['width'],rect['y']+.48*rect['height'])
        q.mouse.down()
        expect(q.locator('#tabs')).to_have_attribute('data-page','5')
        q.mouse.up()
        q.keyboard.press('Home')
        q.keyboard.press('7')
        expect(q.locator('#compareTab')).to_have_attribute('aria-pressed','true')
        for size in [(320,650),(350,700),(800,375),(390,844),(1180,820)]:
            fit(q,*size)
        q.close()
        print(tag,'preview, HTML/C export, touch, hold, gap, stepping, playback, reset and isolation OK')
    assert not errors,errors
    b.close()
