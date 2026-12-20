# SPDX-License-Identifier: MIT
"""Headless offline test. Arguments: simulator HTML and an optional empty sample directory."""
import base64
import json
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
html = (Path(sys.argv[1]) if len(sys.argv)>1 else root/'sim/ShoreUI.html').resolve()
with TemporaryDirectory() as temp, sync_playwright() as app:
    dest = Path(sys.argv[2]).resolve() if len(sys.argv)>2 else Path(temp)
    dest.mkdir(parents=True, exist_ok=True)
    browser=app.chromium.launch(headless=True,args=['--disable-background-networking',
                                                    '--disable-extensions','--disable-gpu'])
    ctx=browser.new_context(offline=True,viewport={'width':1280,'height':840},
                            has_touch=True,accept_downloads=True)
    errors=[]
    ctx.on('request',lambda req:errors.append(req.url[:100]) if not req.url.startswith('file:') else None)
    def load(file):
        p=ctx.new_page()
        p.set_default_timeout(7000)
        p.on('pageerror',lambda e:errors.append(str(e)[:150]))
        p.on('console',lambda m:errors.append(m.text[:120]) if m.type=='error' else None)
        p.goto(file.as_uri())
        return p
    p=load(html)
    def click(id):
        p.locator('#'+id).click()
    def download(id,name):
        with p.expect_download() as event:
            click(id)
        event.value.save_as(dest/name)
    def ready(target):
        target.locator('#tabs[data-page="0"]').wait_for()
    def tab(target,n):
        target.locator('#tabs[data-page="'+str(n)+'"]').wait_for()
    def tap(target,x,y):
        cv=target.locator('#screen')
        cv.scroll_into_view_if_needed()
        box=cv.bounding_box()
        target.page.touchscreen.tap(box['x']+x*box['width'],box['y']+y*box['height'])
    def fit(target,width,height):
        target.set_viewport_size({'width':width,'height':height})
        target.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        for frame in target.frames:
            assert frame.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),(width,height)
    def export(doc,slug):
        click('projectOpen')
        p.locator('#projectFile').set_input_files({'name':'desk.shore.json','mimeType':'application/json',
            'buffer':json.dumps(doc,ensure_ascii=False).encode()})
        click('projectApply')
        click('projectOpen')
        original=p.evaluate('readProject()')
        assert doc==original
        if slug=='desk':
            download('projectSave','desk.shore.json')
        click('projectDesk')
        fr=p.locator('#deskFrame').element_handle().content_frame()
        ready(fr)
        pixels=fr.evaluate('cv.toDataURL()')
        if slug=='desk':
            p.screenshot(path=dest/'desk-window.png')
            tap(fr,.72,.77)
            tab(fr,3)
            tap(fr,.28,.355)
            assert fr.evaluate('api.desk_info(6)')==0
            tap(fr,.5,.983)
            ready(fr)
            assert fr.evaluate('cv.toDataURL()')!=pixels
            for w,h in [(320,650),(812,375),(390,800),(1280,840)]:
                fit(p,w,h)
        download('deskHTML',slug+'.html')
        download('deskHeader',slug+'.h')
        click('deskClose')
        assert p.evaluate('readProject()')==original
        click('projectClose')
        header=(dest/(slug+'.h')).read_text(encoding='utf8')
        assert 'shore_desk_from_project' in header and doc['name'] not in header
        source=(dest/(slug+'.html')).read_text(encoding='utf8')
        seed=json.loads(base64.b64decode(re.search(r"decode\('([A-Za-z0-9+/=]+)'\)",source)[1]))
        assert sorted(seed)==['name','screen','state','view']
        assert seed['view']=='desk' and seed['name']==doc['name']
        assert sorted(seed['state'])==['coast','light','meter']
        assert sorted(seed['state']['meter'])==['data','detail','first','kind','selected','step','theme']
        assert seed['state']['meter']['data']==doc['meter']['histories'][doc['meter']['kind']]['data']
        player=load(dest/(slug+'.html'))
        ready(player)
        assert player.evaluate('cv.toDataURL()')==pixels
        assert player.locator('#title').text_content()==doc['name']
        return player
    doc=json.loads((root/'examples/projects/bay.shore.json').read_text(encoding='utf8'))
    doc['name']='白屿湾 · 海岸桌面'
    doc['meter']['histories']['temperature'].update(
        first=480,data=[210,211,213,210,220,225,219,215,216,219,211,231,228,230,235,237],selected=15)
    demo=export(doc,'desk')
    demo.screenshot(path=dest/'desk-player.png')
    fr=demo.main_frame
    tap(fr,.25,.25)
    tab(fr,1)
    tap(fr,.5,.985)
    ready(fr)
    tap(fr,.28,.75)
    tab(fr,2)
    tap(fr,.35,.56)
    chosen=demo.evaluate('api.desk_info(1)')
    assert 0<chosen<15
    tap(fr,.5,.985)
    ready(fr)
    tap(fr,.75,.75)
    tab(fr,3)
    tap(fr,.28,.35)
    assert demo.evaluate('api.desk_info(6)')==0
    demo.keyboard.press('Home')
    ready(fr)
    demo.keyboard.press('2')
    tab(fr,2)
    assert demo.evaluate('api.desk_info(1)')==chosen
    demo.locator('#reset').click()
    ready(fr)
    assert demo.evaluate('[api.desk_info(1),api.desk_info(6)]')==[15,1]
    for size in [(320,600),(812,375),(390,844),(650,600)]:
        fit(demo,*size)
    demo.close()
    print('Desktop export, isolated preview, touch navigation, selection, power, reset and layout passed.')
    doc=json.loads((root/'examples/projects/log.shore.json').read_text(encoding='utf8'))
    demo=export(doc,'desk-log')
    assert 'SHORE_METER_MISSING' in (dest/'desk-log.h').read_text()
    demo.locator('#tabs button').nth(2).click()
    tab(demo,2)
    assert demo.evaluate('[api.desk_info(1),api.desk_info(2),api.desk_info(3)]')==[5,-32768,1]
    demo.close()
    doc['screen']={'w':360,'h':360,'round':True}
    doc['name']='松岬港 · 圆屏桌面'
    doc['coast'].update(bay=1,minute=1310,theme=2)
    doc['meter']['kind']='humidity'
    doc['meter']['histories']['humidity'].update(data=[661,622,610,587,579,589,605,613],selected=7)
    demo=export(doc,'desk-round')
    assert 'SHORE_HUMIDITY' in (dest/'desk-round.h').read_text()
    assert demo.locator('#case.round').is_visible()
    demo.screenshot(path=dest/'desk-round.png')
    tap(demo.main_frame,.31,.72)
    tab(demo,2)
    assert demo.evaluate('api.desk_info(2)')==613
    tap(demo.main_frame,.5,.978)
    ready(demo)
    demo.close()
    doc['name']='</script><b>潮间</b>'
    doc['meter']['kind']='voltage'
    demo=export(doc,'desk-voltage')
    assert 'SHORE_VOLTAGE' in (dest/'desk-voltage.h').read_text()
    assert demo.locator('#title b').count()==0
    assert not errors,errors
    browser.close()
    print('Matched all four exported first frames. Verified midnight gaps, humidity, voltage, escaped names and data scope.')
