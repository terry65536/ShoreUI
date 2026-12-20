# SPDX-License-Identifier: MIT
"""Offline regression suite. Requires Python Playwright and Chromium.
python tests/projects.py [path/to/ShoreUI.html] [optional empty output directory]
"""
import base64
import copy
import json
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

html = (Path(sys.argv[1]) if len(sys.argv)>1 else
        Path(__file__).resolve().parents[1]/'sim/ShoreUI.html').resolve()

with TemporaryDirectory() as tmp, sync_playwright() as app:
    out = Path(sys.argv[2]).resolve() if len(sys.argv)>2 else Path(tmp)
    out.mkdir(exist_ok=True, parents=True)
    browser=app.chromium.launch(headless=True,args=['--disable-background-networking',
                                                 '--disable-extensions','--disable-gpu'])
    ctx=browser.new_context(viewport={'width':1280,'height':800},offline=True,
                            has_touch=True,accept_downloads=True)
    errors=[]
    def page_for(path):
        p=ctx.new_page()
        p.set_default_timeout(9000)
        p.on('pageerror',lambda ex:errors.append(str(ex)[:180]))
        p.on('console',lambda m:errors.append(m.text[:180]) if m.type=='error' else None)
        p.on('request',lambda r:errors.append(r.url[:120]) if not r.url.startswith('file:') else None)
        p.goto(path.as_uri())
        return p
    page=page_for(html)
    run=page.evaluate
    def el(id):
        return page.locator('#'+id)
    def click(id):
        el(id).click()
    def nth(id,i):
        el(id).locator('button').nth(i).tap()
    def snap(p,name):
        p.screenshot(path=out/(name+'.png'),animations='disabled')
        assert not errors,errors
    def fit(p,w,h):
        p.set_viewport_size({'width':w,'height':h})
        p.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(w,h)
    def tap(p,id,x,y):
        c=p.locator('#'+id)
        c.scroll_into_view_if_needed()
        b=c.bounding_box()
        p.touchscreen.tap(b['x']+b['width']*x,b['y']+b['height']*y)
    def download(id,path):
        with page.expect_download() as event:
            click(id)
        d=event.value
        assert d.suggested_filename.startswith('ShoreUI-')
        d.save_as(path)
    def read():
        return run('readProject()')
    def load(data):
        if isinstance(data,dict):
            data=json.dumps(data,ensure_ascii=False).encode()
        el('projectFile').set_input_files({'name':'test.shore.json','mimeType':'application/json','buffer':data})
    def pending(data):
        load(data)
        el('projectApply').wait_for(state='visible')
    def save(id,title):
        click('projectOpen')
        el('projectName').fill(title)
        el('projectName').blur()
        if id=='bay':
            snap(page,'project-window')
        download('projectSave',out/(id+'.shore.json'))
        download('projectDemo',out/(id+'.html'))
        expected=read()
        doc=json.loads((out/(id+'.shore.json')).read_text(encoding='utf8'))
        assert doc==expected,(id,expected,doc)
        assert doc['name']==title
        click('projectClose')
        text=(out/(id+'.html')).read_text(encoding='utf8')
        seed=json.loads(base64.b64decode(re.search(r"decode\('([A-Za-z0-9+/=]+)'\)",text)[1]))
        assert sorted(seed)==['name','screen','state','view']
        assert seed['name']==title and seed['screen']==doc['screen']
        assert 'histories' not in seed['state'] and 'projectUndo' not in text
        if doc['view']=='meter':
            assert sorted(seed['state'])==['data','detail','first','kind','selected','step','theme']
            assert seed['state']['data']==doc['meter']['histories'][doc['meter']['kind']]['data']
        else:
            assert seed['state']==doc[doc['view']] and 'data' not in seed['state']
        return doc
    def player(id):
        p=page_for(out/(id+'.html'))
        assert not errors,errors
        assert p.locator('#failure').is_hidden()
        assert p.evaluate("cv.toDataURL()")==run("canvas.toDataURL()"),id+' pixel mismatch'
        return p
    # Paused coast, independent motion and deterministic reset.
    run('set(1062,60,0,0)')
    bay=save('bay','白屿湾的黄昏')
    p=player('bay')
    before=p.evaluate('cv.toDataURL()')
    snap(p,'project-player')
    p.locator('#next').click()
    assert p.evaluate('api.get(0)')==1077
    tap(p,'screen',.50,.26)
    p.locator('#value',has_text='17:58').wait_for()
    p.locator('#reset').click()
    assert p.evaluate('cv.toDataURL()')==before
    p.locator('#alt').click()
    assert p.evaluate('api.get(6)')==1
    p.locator('#about').click()
    assert len(p.locator('#legal').inner_text())>1000
    p.keyboard.press('Escape')
    for w,h in [(1024,600),(812,375),(660,680),(375,667),(320,640)]:
        fit(p,w,h)
        assert p.evaluate("cv.clientWidth>50&&cv.clientHeight>50&&cv.clientWidth<by('stage').clientWidth")
    p.close()
    print('Coast demo matched initial pixels. Navigation, offline playback, reset and responsive layouts passed.')
    # Custom screen + remembered comparison + optional panel settings.
    click('custom')
    el('circle').check()
    el('pixelsX').fill('365')
    page.locator('#sizeform button[type=submit]').click()
    click('lightTab')
    nth('lightScenes',2)
    nth('themes',2)
    click('panelOpen')
    el('panelSize').select_option('240x240')
    el('panelTurn').select_option('180')
    el('panelY').fill('23')
    el('panelRows').fill('16')
    el('panelRound').check()
    el('panelBgr').select_option('1')
    click('panelClose')
    click('labOpen')
    page.locator('#labDeck select').nth(1).select_option('0-7')
    click('labPin')
    assert el('labPin').get_attribute('aria-pressed')=='true'
    click('labClose')
    lamp=save('lamp','日光 · 圆形调光台')
    assert lamp['panel']['y']==23 and lamp['panel']['round']
    assert lamp['comparison'][1]['w']==536 and lamp['custom']==[lamp['screen']]
    p=player('lamp')
    assert p.evaluate("frame.classList.contains('round')")
    tap(p,'screen',.50,.36)
    assert p.evaluate('api.light_info(2)')==0
    p.locator('#screen').press('ArrowDown')
    assert p.evaluate('api.light_info(1)')==5900
    p.locator('#alt').click()
    assert p.evaluate('[api.light_info(0),api.light_info(1),api.light_info(2)]')==[18,2700,1]
    p.locator('#reset').click()
    assert p.evaluate('api.light_info(0)')==96
    p.close()
    print('Lamp demo matched initial pixels. Round mask, power, presets and keyboard passed.')
    # A pinned gap over midnight, plus independent edits to other quantities.
    nth('shapes',0)
    click('meterTab')
    for i,csv in [(1,'23:55,61.2\n00:00,0.0\n00:05,100.0'),
                  (2,'12:30,4.12\n12:31,4.05\n12:32,3.98'),
                  (0,'23:35,19.8\n23:40,20.0\n23:45,20.5\n23:50,20.2\n23:55,20.8\n00:00,\n00:05,21.4\n00:10,21.5\n00:15,21.2\n00:20,21.0\n00:25,21.1\n00:30,21.2\n00:35,20.9')]:
        nth('quantity',i)
        click('openCsv')
        el('csvData').fill(csv)
        click('csvApply')
    click('findGap')
    click('detailToggle')
    nth('themes',0)
    meter=save('log','午夜温度 · 缺测回看')
    assert meter['meter']['histories']['temperature']['selected']==5
    p=player('log')
    assert p.locator('#value').inner_text()=='00:00 · 缺测'
    p.locator('#next').click()
    assert '21.4' in p.locator('#value').inner_text()
    p.locator('#alt').click()
    assert p.evaluate('api.meter_info(1)')==12
    p.locator('#act').click()
    assert not p.evaluate('api.meter_info(9)')
    p.locator('#reset').click()
    assert p.evaluate('api.meter_info(3)')==-32768
    p.close()
    print('Sensor demo matched initial pixels. Current quantity only, midnight, gaps and detail passed.')

    # Preview and cancel, reject bad content atomically, then restore and undo.
    click('projectOpen')
    pending(lamp)
    assert read()==meter and el('projectFrame').evaluate('c=>c.width')==365
    snap(page,'project-review')
    click('projectCancel')
    assert read()==meter
    cases=[b'not json',b'[]',b'x'*65537]
    for path,value in [('format','unknown'),('version',2),('view','other'),('name','  '),
                       ('name','a'*41),('screen.h',129),('screen.w',1025),('screen.round','yes'),
                       ('light.level',0),('light.on',12),('light.kelvin',2750),
                       ('comparison',[]),('coast.speed',0),('coast.minute',1440),
                       ('coast.phase',4294967296),('coast.fraction',60000),('coast.idle',3001),
                       ('coast.hidden',True),('panel.rot',63),('panel.y',160),('panel.rows',7),
                       ('meter.histories.humidity.data',[-1]),('meter.histories.voltage.selected',96),
                       ('meter.histories.temperature.step',16),('meter.histories.temperature.data',[1]*97),
                       ('meter.kind','missing'),('custom',[lamp['screen'],lamp['screen']]),
                       ('__proto__',{'injected':1})]:
        obj=copy.deepcopy(lamp)
        node=obj
        *parts,field=path.split('.')
        for part in parts:
            node=node[part]
        node[field]=value
        cases.append(obj)
    for i,obj in enumerate(cases):
        run("$('projectNotice').textContent=''")
        load(obj)
        page.wait_for_function("$('projectNotice').textContent.includes('载入失败')")
        assert read()==meter and el('projectApply').is_hidden(),i
    assert run("({}).injected===undefined")
    # A slower read from an earlier selection must not win.
    run("""()=>{const read=File.prototype.text;
         File.prototype.text=function(){File.prototype.text=read;
            return new Promise(ok=>{window.finishFirst=()=>ok(read.call(this))})}}""")
    load(bay)
    pending(lamp)
    run("finishFirst()")
    page.wait_for_function("$('projectSize').textContent.includes('365')")
    click('projectApply')
    assert read()==lamp,(read(),lamp)
    click('panelOpen')
    assert el('panelY').input_value()=='23' and el('panelRows').input_value()=='16'
    assert el('panelRound').is_checked() and el('panelBgr').input_value()=='1'
    click('panelClose')
    click('labOpen')
    assert run('lab.screens.map(p=>p.canvas.width)')==[365,536,170]
    assert el('labPin').get_attribute('aria-pressed')=='true'
    click('labClose')
    click('projectOpen')
    click('projectUndo')
    assert el('projectView').inner_text()=='温度精读'
    click('projectApply')
    assert read()==meter and el('reading').inner_text()=='缺测'
    click('projectOpen')
    assert el('projectUndo').is_hidden()
    pending(bay)
    click('projectApply')
    assert read()==bay
    print(len(cases),'invalid files rejected. Pinning, panel restore, stale read, cancel and undo passed.')
    # Simulate a very late animated frame, hiding panorama controls.
    run("""()=>{e.style(1,1,0);set(1439,300,1,1);
       for(let i=0;i<27;i++)render(125);$('projectOpen').click()}""")
    animated=read()
    assert animated['coast']['hidden'] and animated['coast']['phase']>=27
    assert animated['coast']['fraction']>0
    sample=run("""()=>{const s=readProject();s.coast.phase=4294967294;
       const d=prepareProject(s).device;const a=d.api;
       const phase=a.scene_clock(0)>>>0;a.tick(125);a.tick(125);
       return [phase,a.scene_clock(0)>>>0,a.get(10)]}""")
    assert sample==[4294967294,0,0],sample
    def compare_project():
        return run("""()=>{const p=readProject();const {api,address}=prepareProject(p).device;
         const a=new Uint16Array(e.memory.buffer,ptr,w*h),b=new Uint16Array(api.memory.buffer,address,w*h);
         return a.every((v,i)=>b[i]===v)}""")
    assert compare_project()
    pending(meter)
    click('projectApply')
    assert read()==meter and compare_project()
    nth('quantity',1)
    assert run('e.meter_info(3)')==1000
    nth('quantity',2)
    assert run('e.meter_info(3)')==398
    click('lightTab')
    assert run('e.light_info(0)')==96
    nth('mode',0)
    assert run('[e.get(0),e.get(3)]')==[1062,0]
    # A name is only text in the exported page. No arbitrary markup from
    # the name, other datasets, demo editor or preview travels with it.
    click('projectOpen')
    el('projectName').fill('海湾 </script> <b>演示</b> 🌊')
    download('projectDemo',Path(tmp)/'title.html')
    p=page_for(Path(tmp)/'title.html')
    assert p.locator('#title').inner_text()=='海湾 </script> <b>演示</b> 🌊'
    assert p.locator('#title b').count()==0
    p.close()
    fit(page,320,640)
    snap(page,'project-mobile')
    assert run("$('projects').scrollWidth<=$('projects').clientWidth+1")
    click('projectClose')
    assert not errors,errors
    print('Animated panorama, phase wrap, hidden controls, three histories, escaped title and mobile passed.')
    browser.close()
