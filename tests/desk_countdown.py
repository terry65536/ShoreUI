# SPDX-License-Identifier: MIT
"""Check desktop countdown using offline touch and the real downloads. Arguments: simulator HTML and an optional empty sample directory."""
import base64
import json
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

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
        getattr(target,'page',target).touchscreen.tap(box['x']+x*box['width'],box['y']+y*box['height'])
    def fit(target,width,height):
        target.set_viewport_size({'width':width,'height':height})
        target.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        for frame in target.frames:
            assert frame.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),(width,height)
    def install(name,title,w,h,r):
        doc=json.loads((root/'examples/projects'/(name+'.shore.json')).read_text(encoding='utf8'))
        doc['name']=title
        doc['screen']=dict(w=w,h=h,round=r)
        click('projectOpen')
        p.locator('#projectFile').set_input_files(dict(name='input.shore.json',mimeType='application/json',buffer=json.dumps(doc).encode()))
        click('projectApply')
        expect(p.locator('#projects')).to_be_hidden()
        click('projectOpen')
        before=p.evaluate('readProject()')
        click('projectDesk')
        frame=p.locator('#deskFrame').element_handle().content_frame()
        ready(frame)
        assert p.locator('#deskDuration').input_value()=='0'
        assert frame.locator('#timeTab').count()==0
        return before,frame
    def select(frame,seconds):
        p.select_option('#deskDuration',str(seconds))
        expect(frame.locator('#timeTab')).to_contain_text('%02d:%02d'%(seconds//60,seconds%60))
    def close(before):
        click('deskClose')
        expect(p.locator('#deskPreview')).to_be_hidden()
        assert p.evaluate('readProject()')==before
        click('projectClose')
    def pair(tag,seconds):
        download('deskHTML',tag+'.html')
        download('deskHeader',tag+'.h')
        header=(dest/(tag+'.h')).read_text(encoding='utf8')
        assert 'shore_desk_add_countdown(desk, '+str(seconds)+')' in header
        text=(dest/(tag+'.html')).read_text(encoding='utf8')
        data=json.loads(base64.b64decode(re.search(r"decode\('([\w+/=]+)'\)",text)[1]))
        assert data['state']['countdown']==seconds
        return data
    def area(q):
        return q.evaluate('[0,1,2,3].map(i=>api.desk_time_area(i))')
    def enter(q):
        x,y,x2,y2=area(q)
        assert min(x,y)>=0
        tap(q,(x+x2+1)/2/q.evaluate('cv.width'),(y+y2+1)/2/q.evaluate('cv.height'))
        tab(q,6)
    def play(q):
        x,y=q.evaluate('[api.countdown_info(13)/cv.width,api.countdown_info(14)/cv.height]')
        tap(q,x,y)
    def photo(q,tag):
        q.mouse.move(1,1)
        q.screenshot(path=dest/(tag+'.png'),animations='disabled',full_page=True)
    before,fr=install('desk','白屿湾 · 专注桌面',480,320,False)
    select(fr,1500)
    home=fr.evaluate('cv.toDataURL()')
    data=pair('focus-bay',1500)
    assert 'extra' not in data['state']
    fit(p,320,650);fit(p,812,375);fit(p,1280,840)
    photo(p,'focus-editor')
    enter(fr);play(fr)
    expect(fr.locator('#timeTab')).to_have_attribute('data-phase','1')
    fr.locator('#tabs button').first.click()
    ready(fr)
    assert fr.evaluate('api.countdown_info(2)')==1
    close(before)
    q=load(dest/'focus-bay.html')
    ready(q)
    assert home==q.evaluate('cv.toDataURL()')
    assert q.evaluate('api.countdown_info(2)')==0
    photo(q,'focus-bay')
    q.keyboard.press('8');tab(q,6)
    play(q)
    q.keyboard.press('Space')
    assert q.evaluate('api.countdown_info(2)')==2
    q.keyboard.press('+')
    q.keyboard.press('r')
    assert q.evaluate('api.countdown_info(1)')==1560000
    q.keyboard.press('Home');ready(q)
    q.locator('#reset').click()
    assert home==q.evaluate('cv.toDataURL()')
    q.close()
    before,fr=install('amber','暮湾 · 5 秒体验',360,360,True)
    select(fr,5)
    click('deskAll');tab(fr,4)
    expect(fr.locator('#timeTab')).to_contain_text('00:05')
    click('deskCompare');tab(fr,5)
    fr.locator('#timeTab').click();tab(fr,6)
    fr.locator('#tabs button').first.click();ready(fr)
    click('deskAll');tab(fr,4)
    fit(p,360,760);fit(p,1280,840)
    data=pair('focus-dusk',5)
    assert len(data['state']['extra'])==2 and 'palette' in data
    close(before)
    q=load(dest/'focus-dusk.html')
    tab(q,4)
    for size in [(320,568),(390,844),(812,375),(1280,840)]:fit(q,*size)
    q.keyboard.press('Home');ready(q)
    fit(q,390,844);photo(q,'focus-mobile')
    enter(q);play(q)
    q.keyboard.press('3');tab(q,3)
    expect(q.locator('#timeTab')).to_have_text(re.compile(r'00:0[1-4]'))
    old=q.evaluate('api.desk_info(6)')
    q.keyboard.press('7');tab(q,5)
    q.keyboard.press('ArrowLeft')
    stamp=q.evaluate('api.compare_info(1)')
    expect(q.locator('#timeTab')).to_have_text('时间到',timeout=7000)
    tab(q,5)
    assert q.evaluate('api.compare_info(1)')==stamp and q.evaluate('api.desk_info(6)')==old
    assert q.evaluate('api.countdown_info(4)')==1
    q.keyboard.press('Home');ready(q);photo(q,'focus-done')
    q.locator('#timeTab').click();tab(q,6)
    assert q.evaluate('api.countdown_info(2)')==3
    q.locator('#reset').click()
    assert q.evaluate('api.countdown_info(4)')==0 and q.evaluate('api.countdown_info(2)')==0
    q.close()
    assert not errors,errors
    browser.close()
    print('Offline focus desk: two downloads, pointer, keys, responsive screens, real elapsed time, single completion and project isolation passed.')
