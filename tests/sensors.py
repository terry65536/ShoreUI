# SPDX-License-Identifier: MIT
"""Offline desktop regression. Optional arguments: simulator and empty sample directory."""
import base64
import json
import re
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
html=(Path(sys.argv[1]) if len(sys.argv)>1 else root/'sim/ShoreUI.html').resolve()
kinds=['temperature','humidity','voltage']
series=[
    [188,194,202,211,215,209,203,201,197,211,220,223,225,220,222,228,237,243],
    [622,625,617,613,595,580,602,621,659,662,661,647,646,638,622,631,585,562],
    [396,387,383,375,369,367,366,358,352,349,345,334,337,340,334,329,330,332]]
def project(i):
    d=json.loads((root/'examples/projects/desk.shore.json').read_text(encoding='utf8'))
    d['name']=['白屿湾 · 环境读数','松岬港 · 夜间回看','月牙岛 · 跨日缺测'][i]
    d['screen']=dict(zip(('w','h','round'),[(480,320,False),(360,360,True),(320,480,False)][i]))
    d['coast'].update(phase=0,fraction=0,bay=i,theme=[0,2,1][i],minute=[1062,1310,6][i])
    d['meter'].update(kind=kinds[i],theme=d['coast']['theme'])
    for k,name in enumerate(kinds):
        row=d['meter']['histories'][name]
        row.update(first=485,step=5,data=series[k].copy(),selected=17,detail=False)
        if i==1:
            row.update(first=1200+k*10,step=5+k,selected=12+k,detail=k==1)
        if i==2:
            row.update(first=1395,selected=9 if k==2 else 10,detail=k==2)
            row['data'][9]=None
    return d

with TemporaryDirectory() as tmp, sync_playwright() as app:
    out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else Path(tmp)
    out.mkdir(exist_ok=True,parents=True)
    b=app.chromium.launch(headless=True,args=['--disable-background-networking','--disable-extensions','--disable-gpu'])
    ctx=b.new_context(offline=True,has_touch=True,accept_downloads=True,viewport={'width':1280,'height':840})
    errors=[]
    ctx.on('request',lambda r:errors.append(r.url[:100]) if not r.url.startswith('file:') else None)
    def load(path):
        pg=ctx.new_page()
        pg.set_default_timeout(8000)
        pg.on('pageerror',lambda e:errors.append(str(e)[:140]))
        pg.on('console',lambda m:errors.append(m.text[:140]) if m.type=='error' else None)
        pg.goto(path.as_uri())
        return pg
    p=load(html)
    def click(id):
        p.locator('#'+id).click()
    def download(id,file):
        with p.expect_download() as d:
            click(id)
        d.value.save_as(out/file)
    def ready(frame,n):
        frame.locator('#tabs[data-page="'+str(n)+'"]').wait_for()
    def tap(pg,x,y):
        target=pg.locator('#screen')
        target.scroll_into_view_if_needed()
        rect=target.bounding_box()
        pg.touchscreen.tap(rect['x']+x*rect['width'],rect['y']+y*rect['height'])
    def fit(pg,width,height):
        pg.set_viewport_size({'width':width,'height':height})
        pg.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        for fr in pg.frames:
            assert fr.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(width,height)
    def scene(path):
        text=path.read_text(encoding='utf8')
        return json.loads(base64.b64decode(re.search(r"decode\('([\w+/=]+)'\)",text)[1]))
    for i,tag in enumerate(['sensors','sensors-round','sensors-midnight']):
        d=project(i)
        click('projectOpen')
        p.locator('#projectFile').set_input_files({'name':'sample.shore.json','mimeType':'application/json',
                                                'buffer':json.dumps(d,ensure_ascii=False).encode()})
        click('projectApply')
        click('projectOpen')
        assert p.evaluate('readProject()')==d
        download('projectSave',tag+'.shore.json')
        click('projectDesk')
        frame=p.frame_locator('#deskFrame')
        ready(frame,0)
        assert p.locator('#deskOne').get_attribute('aria-pressed')=='true'
        click('deskAll')
        ready(frame,4)
        assert '54' in p.locator('#deskStatus').inner_text()
        first=frame.locator('#screen').evaluate('el=>el.toDataURL()')
        if i==0:
            p.screenshot(path=out/'sensors-window.png')
            for w,h in [(320,650),(812,375),(390,800),(1280,840)]:
                fit(p,w,h)
        download('deskHTML',tag+'.html')
        download('deskHeader',tag+'.h')
        seed=scene(out/(tag+'.html'))['state']
        assert sorted(seed)==['coast','extra','light','meter']
        assert seed['meter']['kind']==i and len(seed['extra'])==2
        assert sorted(s['kind'] for s in [seed['meter'],*seed['extra']])==[0,1,2]
        for s in [seed['meter'],*seed['extra']]:
            src=d['meter']['histories'][kinds[s['kind']]]
            assert all(s[key]==src[key] for key in ['first','step','data','selected','detail'])
        click('deskOne')
        ready(frame,0)
        download('deskHTML','single.html')
        download('deskHeader','single.h')
        one=scene(out/'single.html')['state']
        assert 'extra' not in one and one['meter']==seed['meter']
        assert 'shore_desk_add_sensor' not in (out/'single.h').read_text()
        click('deskAll')
        ready(frame,4)
        click('deskClose')
        click('projectDesk')
        ready(frame,0)
        assert p.locator('#deskAll').get_attribute('aria-pressed')=='false'
        click('deskClose')
        click('projectClose')
        assert p.evaluate('readProject()')==d
        q=load(out/(tag+'.html'))
        ready(q,4)
        assert q.evaluate('cv.toDataURL()')==first
        q.screenshot(path=out/(tag+'-player.png'))
        for k in (0,1,2):
            x,y=([(0.17,.45),(.50,.45),(.83,.45)] if i==0 else
                 [(.5,.25),(.5,.5),(.5,.75)] if i==1 else
                 [(.5,.17),(.5,.47),(.5,.78)])[k]
            tap(q,x,y)
            ready(q,2)
            row=d['meter']['histories'][kinds[k]]
            ix=row['selected']
            value=row['data'][ix]
            assert q.evaluate('[8,1,2,3,9].map(k=>api.desk_info(k))')==[
                k,ix,-32768 if value is None else value,int(row['detail']),
                (row['first']+ix*row['step'])%1440]
            tap(q,.50,.983)
            ready(q,4)
        q.keyboard.press('4')
        ready(q,2)
        assert q.evaluate('api.desk_info(8)')==0
        if i==0:
            tap(q,.34,.56)
            selected=q.evaluate('api.desk_info(1)')
            assert 0<selected<17
            q.keyboard.press('5')
            assert q.evaluate('api.desk_info(1)')==17
            q.keyboard.press('4')
            assert q.evaluate('api.desk_info(1)')==selected
        q.keyboard.press('6')
        assert '电压' in q.locator('#view').inner_text()
        q.keyboard.press('Home')
        ready(q,0)
        q.locator('#tabs button').nth(2).click()
        ready(q,4)
        q.locator('#reset').click()
        ready(q,4)
        assert q.evaluate('cv.toDataURL()')==first
        for size in [(320,650),(800,375),(390,844)]:
            fit(q,*size)
        q.close()
        print(tag,'matched preview, details, timestamps, touch, keyboard, reset and single-item export.')
    assert not errors,errors
    b.close()
