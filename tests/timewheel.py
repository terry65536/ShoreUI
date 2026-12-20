# SPDX-License-Identifier: MIT
"""Offline browser tests. Pass a simulator path and an optional sample directory."""
from pathlib import Path
import json,re,sys
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright,expect

root=Path(__file__).resolve().parents[1]
sim=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root/'sim/ShoreUI.html'
with TemporaryDirectory() as tmp,sync_playwright() as sp:
    out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else Path(tmp)
    out.mkdir(exist_ok=True,parents=True)
    b=sp.chromium.launch(headless=True,args=['--disable-background-networking','--disable-extensions','--disable-gpu'])
    ctx=b.new_context(offline=True,has_touch=True,accept_downloads=True,viewport={'width':1280,'height':844})
    errors=[]
    ctx.on('request',lambda r:errors.append(r.url[:100]) if not r.url.startswith('file:') else None)
    def page(file):
        p=ctx.new_page()
        p.set_default_timeout(7000)
        p.on('pageerror',lambda e:errors.append(str(e)[:120]))
        p.on('console',lambda m:errors.append(m.text[:120]) if m.type=='error' else None)
        p.goto(file.as_uri())
        return p
    def fit(p,w,h):
        p.set_viewport_size({'width':w,'height':h})
        p.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    def point(c,api,i,j,rows=0):
        c.scroll_into_view_if_needed()
        x,y,w,h=c.evaluate(f"""c=>{{const v={api}.wheel_info;
        return [v({i}),v({j})+({rows})*v(4),c.width,c.height]}}""")
        r=c.bounding_box()
        return (r['x']+r['width']*(x+.5)/w,r['y']+r['height']*(y+.5)/h)
    def tap(c,api,i,j,rows=0):
        c.page.touchscreen.tap(*point(c,api,i,j,rows))
    def hold(c,api):
        p=c.page
        p.mouse.move(*point(c,api,12,13))
        p.mouse.down()
        try:
            if api=='api':
                expect(c).to_have_attribute('aria-label',re.compile('^滚轮调时'))
            else:
                p.wait_for_function(api+'.wheel_info(0)>=0')
        finally:
            p.mouse.up()
    p=page(sim)
    el=lambda name:p.locator('#'+name)
    click=lambda name:el(name).click()
    lcd=el('lcd')
    p.evaluate('()=>{e.set(1439,60,0,0);render()}')
    before=p.evaluate('readProject()')
    click('wheelOpen')
    expect(el('wheelDraft')).to_have_text('23:59')
    expect(el('projectOpen')).to_be_disabled()
    tap(lcd,'e',1,3,1)
    tap(lcd,'e',2,3,1)
    expect(el('wheelDraft')).to_have_text('00:00')
    assert p.evaluate('readProject()')==before
    click('wheelCancel')
    assert p.evaluate('readProject()')==before
    expect(el('projectOpen')).to_be_enabled()
    hold(lcd,'e')
    lcd.press('ArrowRight')
    lcd.press('ArrowUp')
    expect(el('wheelDraft')).to_have_text('23:00')
    lcd.press('Enter')
    assert p.evaluate('[e.get(0),e.get(3),e.wheel_info(0)]')==[1380,0,-1]
    click('calibrate')
    p.evaluate("""()=>{
        function tap(x,y){e.touch(x,y,1);e.touch(x,y,0);render()}
        for(let i=0;i<5;i++)tap(e.cal_info(2),e.cal_info(3));
        tap(60,60)
    }""")
    assert p.evaluate('e.cal_info(0)')==4
    click('wheelOpen')
    tap(lcd,'e',2,3,-1)
    tap(lcd,'e',7,8)
    assert p.evaluate('[e.get(0),e.cal_info(0)]')==[1439,4]
    print('Main screen: midnight, draft isolation, cancel, speed long press, keyboard and calibrated touch passed.')
    click('projectOpen')
    doc=json.loads((root/'examples/projects/themed.shore.json').read_text(encoding='utf8'))
    doc.update(view='coast',name='暮港 · 滚轮调时')
    doc['coast'].update(minute=1062,playing=False)
    el('projectFile').set_input_files({'name':'input.shore.json','mimeType':'application/json',
                                      'buffer':json.dumps(doc).encode()})
    click('projectApply')
    click('labOpen')
    slots=p.locator('#labDeck canvas')
    hold(slots.first,'lab.screens[0].api')
    tap(slots.nth(1),'lab.screens[1].api',2,3,1)
    assert p.evaluate('lab.screens.map(s=>s.api.wheel_info(0))')==[1063]*3
    expect(el('labSeek')).to_be_disabled()
    p.screenshot(path=out/'timewheel-lab.png')
    slots.nth(2).press('ArrowUp')
    assert p.evaluate('lab.screens.map(s=>s.api.wheel_info(0))')==[1064]*3
    tap(slots.nth(2),'lab.screens[2].api',7,8)
    assert p.evaluate('lab.screens.map(s=>[s.api.get(0),s.api.wheel_info(0)])')==[[1064,-1]]*3
    expect(el('labSeek')).to_be_enabled()
    click('labClose')
    p.wait_for_function('lab===null')
    assert p.evaluate('readProject()')==doc
    print('Multi-screen: field focus, shared draft and commit from another screen. Main project unchanged.')
    for group,tag in [(0,'timewheel'),(3,'timewheel-round'),(1,'timewheel-tall'),(2,'timewheel-square')]:
        el('shapes').locator('button').nth(group).click()
        click('wheelOpen')
        expect(el('wheelDraft')).to_have_text('17:42')
        original=lcd.evaluate('c=>c.toDataURL()')
        if group==0:p.screenshot(path=out/'timewheel-main.png')
        lcd.press('Escape')
        body=p.evaluate("""()=>{
            const doc=readProject();
            return playerHtml(doc,{...sceneFor(doc),editTime:true});
        }""")
        file=out/(tag+'.html')
        file.write_text(body,encoding='utf8')
        q=page(file)
        cv=q.locator('#screen')
        assert q.evaluate("Object.keys(scene).sort().join()")=='editTime,name,palette,screen,state,view'
        assert cv.evaluate('c=>c.toDataURL()')==original
        expect(q.locator('#value')).to_have_text('17:42')
        for size in [(320,660),(812,375),(390,820),(1040,768)]:
            fit(q,*size)
            if group==3 and size[0]==390:q.screenshot(path=out/'timewheel-mobile.png')
        if group==0:q.screenshot(path=out/'timewheel.png')
        tap(cv,'api',1,3,-1)
        tap(cv,'api',2,3,1)
        assert q.evaluate('api.wheel_info(0)')==1003
        tap(cv,'api',7,8)
        assert q.evaluate('[api.get(0),api.get(3)]')==[1003,0]
        hold(cv,'api')
        q.locator('#next').tap()
        q.locator('#alt').tap()
        assert q.evaluate('api.get(0)')==1003
        q.locator('#reset').tap()
        assert cv.evaluate('c=>c.toDataURL()')==original
        q.close()
    print('Standalone themed demos: four form factors, touch, custom colors, original RGB565 pixels and reset passed.')
    click('projectOpen')
    click('projectDesk')
    with p.expect_download() as event:
        click('deskHTML')
    event.value.save_as(out/'timewheel-desk.html')
    q=page(out/'timewheel-desk.html')
    cv=q.locator('#screen')
    tabs=q.locator('#tabs button')
    tabs.nth(1).click()
    hold(cv,'api')
    tap(cv,'api',1,3,1)
    tabs.nth(0).click()
    tabs.nth(1).click()
    assert q.evaluate('api.wheel_info(0)')==-1
    hold(cv,'api')
    assert q.evaluate('api.wheel_info(0)')==1062
    tap(cv,'api',2,3,1)
    tap(cv,'api',7,8)
    hold(cv,'api')
    assert q.evaluate('api.wheel_info(0)')==1063
    q.close()
    assert not errors,errors
    print('Desktop export: page change discards draft, confirmed minute persists, no network or console errors.')
    b.close()
