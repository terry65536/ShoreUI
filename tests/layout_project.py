# SPDX-License-Identifier: MIT
"""Test layout choice from main screen through JSON, compiled C and isolated players."""
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import expect, sync_playwright

root=Path(__file__).resolve().parents[1]
html=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root/'sim/ShoreUI.html'
base=json.loads((root/'examples/projects/themed.shore.json').read_text(encoding='utf8'))
base.update(name='暮潮 · 大触区',view='coast',screen=dict(w=160,h=160,round=True))
base['coast'].update(minute=1062,bay=0,playing=False)
v1=dict(base,version=1)
del v1['palette']
v3=dict(base,version=3,coast=dict(base['coast'],largeTouch=True))
plain=dict(v1,version=3,coast=dict(v1['coast'],largeTouch=True))

with TemporaryDirectory() as tmp,sync_playwright() as app:
    out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else Path(tmp)
    out.mkdir(exist_ok=True,parents=True)
    browser=app.chromium.launch(headless=True,args=['--disable-background-networking','--disable-extensions','--disable-gpu'])
    ctx=browser.new_context(offline=True,accept_downloads=True,has_touch=True,viewport={'width':1390,'height':960})
    errors=[]
    ctx.on('request',lambda r:errors.append(r.url[:100]) if not r.url.startswith(('file:','blob:')) else None)
    def open_page(file):
        page=ctx.new_page()
        page.set_default_timeout(12000)
        page.on('pageerror',lambda err:errors.append(str(err)[:132]))
        page.goto(file.as_uri())
        return page
    p=open_page(html)
    el=lambda name:p.locator('#'+name)
    click=lambda name:el(name).click()
    read=lambda:p.evaluate('readProject()')
    pixels=lambda page,id:page.locator('#'+id).evaluate('c=>c.toDataURL()')
    def save(id,name):
        with p.expect_download() as event:click(id)
        event.value.save_as(out/name)
        return event.value.suggested_filename
    def upload(doc):
        el('projectFile').set_input_files(dict(name='local.json',mimeType='application/json',
                                               buffer=json.dumps(doc).encode()))
    def install(doc):
        click('projectOpen')
        upload(doc)
        click('projectApply')
        expect(el('projects')).to_be_hidden()
        assert read()==doc
    def fit(w,h):
        p.set_viewport_size(dict(width=w,height=h))
        p.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        for f in p.frames:
            assert f.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(w,h,f.url[:30])
    def check_layout(large):
        assert p.evaluate('e.large_touch(-1)')==int(large)
        expect(el('largeTouch')).to_have_attribute('aria-pressed',str(large).lower())
        expect(el('standardTouch')).to_have_attribute('aria-pressed',str(not large).lower())
        assert p.evaluate("""()=>{
            const cv=document.createElement('canvas');
            cv.width=w;cv.height=h;
            blitDevice(cv,bootDevice(engine,sceneFor(readProject())));
            return cv.toDataURL()===$('lcd').toDataURL();
        }""")
    def source(kind,suffix=''):
        click('code')
        text=el('sample').text_content()
        path='harbor-'+kind+suffix+'.c'
        assert save('downloadSource',path)=='shore_'+('coast' if kind=='ui' else kind)+'.c'
        assert (out/path).read_text(encoding='utf8')==text+'\n'
        click('close')
        return text
    install(v1)
    initial=pixels(p,'lcd')
    click('largeTouch')
    check_layout(True)
    assert read()==plain and initial!=pixels(p,'lcd')
    click('projectOpen')
    save('projectSave','plain.shore.json')
    assert json.loads((out/'plain.shore.json').read_text(encoding='utf8'))==plain
    click('projectClose')
    click('standardTouch')
    assert read()==v1 and initial==pixels(p,'lcd')
    install(base)
    click('touchCompare')
    f=p.frame_locator('#atlasFrame')
    fe=lambda key:f.locator('#'+key)
    expect(fe('standardCount')).to_have_text('1 / 6 ≥ 32 px')
    expect(fe('largeCount')).to_have_text('6 / 6 ≥ 32 px')
    expect(fe('applyStandard')).to_be_disabled()
    p.screenshot(path=out/'layout-choice.png')
    fe('largeScreen').press('Enter')
    fe('reachNext').click()
    p.evaluate("window.postMessage({type:'atlas-layout',large:true},'*')")
    fe('reach').evaluate("()=>parent.postMessage({type:'atlas-layout',large:'true'},'*')")
    expect(el('atlas')).to_be_visible()
    assert read()==base
    fe('applyLarge').tap()
    expect(el('atlas')).to_be_hidden()
    assert read()==v3
    check_layout(True)
    chosen=pixels(p,'lcd')
    p.screenshot(path=out/'layout-main.png')
    click('touchCompare')
    expect(fe('applyLarge')).to_be_disabled()
    expect(fe('standardCount')).to_have_text('1 / 6 ≥ 32 px')
    fe('applyStandard').tap()
    expect(el('atlas')).to_be_hidden()
    assert read()==base
    click('largeTouch')
    assert read()==v3
    assert p.evaluate('compareAnimation(60).matches')==8
    click('wheelOpen')
    assert p.evaluate("!changeCoastLayout(false)&&e.large_touch(-1)===1")
    click('wheelCancel')
    assert read()==v3
    print('v1, v2, v3, live apply, isolation, invalid messages and wheel guards passed.')

    click('labOpen')
    assert p.evaluate("""()=>{
        const sizes=profiles.flatMap((group,i)=>group.map((_,j)=>[i,j]));
        const ref=new WebAssembly.Instance(engine,{}).exports;
        ref._initialize();
        for(let i=0;i<sizes.length;i+=3){
            labMount(sizes.slice(i,i+3));
            for(const s of lab.screens){
                const doc=readProject();doc.screen=projectScreen(s.spec);
                const c=document.createElement('canvas');c.width=doc.screen.w;c.height=doc.screen.h;
                blitDevice(c,mountDevice(ref,sceneFor(doc)));
                if(s.api.large_touch(-1)!==1||c.toDataURL()!==s.canvas.toDataURL())return false;
            }
        }
        return true;
    }""")
    click('labClose')
    click('atlasOpen')
    expect(fe('title')).to_contain_text('大触区')
    f.locator('.tile').first.click()
    fe('showTargets').click()
    assert f.locator('#zoneList .warn').count()==0
    fe('return').click()
    fe('close').click()
    expect(el('atlas')).to_be_hidden()
    assert read()==v3
    print('All 33 multi-screen layouts match. Atlas shows six targets at or above 32 px on the 160 px round screen.')
    click('projectOpen')
    expect(el('projectSummary')).to_contain_text('大触区')
    save('projectSave','harbor.shore.json')
    assert json.loads((out/'harbor.shore.json').read_text(encoding='utf8'))==v3
    save('projectDemo','harbor-ui.html')
    click('projectDesk')
    click('deskAll')
    expect(el('deskStatus')).to_contain_text('大触区')
    # The desk reserves a return bar. Compare its coast to the actual
    # embedded desk preview, whose viewport differs from the single page.
    preview=p.frame_locator('#deskFrame')
    expect(preview.locator('#tabs')).to_have_attribute('data-page','4')
    preview.locator('#tabs button').nth(1).click()
    expect(preview.locator('#tabs')).to_have_attribute('data-page','1')
    desk_frame=pixels(preview,'screen')
    save('deskHTML','harbor.html')
    save('deskHeader','harbor.h')
    click('deskClose')
    click('projectClose')
    assert 'shore_set_large_touch(shore_desk_coast(desk), true)' in (out/'harbor.h').read_text(encoding='utf8')
    assert 'shore_set_large_touch(ui, true)' in source('ui','-round')
    for name in ['harbor-ui','harbor']:
        player=open_page(out/(name+'.html'))
        if name=='harbor':
            player.locator('#tabs button').nth(1).click()
        else:
            assert player.evaluate('scene.state.largeTouch&&!scene.state.histories')
        assert player.evaluate('api.large_touch(-1)')==1
        expected=desk_frame if name=='harbor' else chosen
        assert pixels(player,'screen')==expected,name
        player.locator('#reset').click()
        assert player.evaluate('api.large_touch(-1)')==1
        if name=='harbor':
            player.locator('#tabs button').nth(1).click()
        assert pixels(player,'screen')==expected,name
        player.close()
    p.evaluate('choose(0,1)')
    assert 'shore_set_large_touch' in source('ui')
    p.evaluate('choose(3,1)')
    check_layout(True)
    print('Browser-downloaded desk and single-view players match their previews, including a reset.')
    for kind,button in [('meter','meterTab'),('light','lightTab')]:
        click(button)
        expect(el('touchLayout')).to_be_hidden()
        assert read()['version']==3 and read()['coast']['largeTouch']
        click('projectOpen')
        save('projectDemo','harbor-'+kind+'.html')
        click('projectClose')
        player=open_page(out/('harbor-'+kind+'.html'))
        assert player.evaluate('scene.view')==kind
        assert 'largeTouch' not in player.evaluate('JSON.stringify(scene)')
        assert pixels(player,'screen')==pixels(p,'lcd')
        player.close()
        assert 'shore_set_large_touch' not in source(kind,'-round')
        p.evaluate('choose(0,1)')
        assert 'shore_set_large_touch' not in source(kind)
        p.evaluate('choose(3,1)')
        saved=read()
        install(v1)
        install(saved)
        el('mode').locator('button').first.tap()
        check_layout(True)
        assert pixels(p,'lcd')==chosen
    print('Meter and light exports scoped to their own view. Inactive coast survives load, resize and restore.')
    install(plain)
    install(base)
    click('projectOpen')
    click('projectUndo')
    click('projectApply')
    assert read()==plain
    check_layout(True)
    click('projectOpen')
    invalid=[dict(base,version=3),dict(v3,version=2),dict(plain,version=1),dict(v3,palette=None),
             dict(v3,palette=[1,2,3]),dict(plain,largeTouch=True)]
    for value in [1,0,'true',False,None,[],{}]:
        invalid.append(dict(plain,coast=dict(plain['coast'],largeTouch=value)))
    for bad in invalid:
        upload(bad)
        expect(el('projectNotice')).to_contain_text('载入失败')
        assert read()==plain
        expect(el('projectApply')).to_be_hidden()
    upload(v3)
    expect(el('projectApply')).to_be_visible()
    assert pixels(p,'projectFrame')==chosen
    click('projectCancel')
    click('projectClose')
    assert read()==plain
    click('calibrate')
    assert p.evaluate("""()=>{
        if(e.cal_info(0)!==1||changeCoastLayout(false))return false;
        function touch(x,y){e.touch(x,y,1);e.touch(x,y,0);render()}
        for(let i=0;i<5;i++)touch(e.cal_info(2),e.cal_info(3));
        touch(60,60);
        return e.cal_info(0)===4&&e.large_touch(-1)===1;
    }""")
    click('standardTouch')
    check_layout(False)
    click('largeTouch')
    check_layout(True)
    assert read()==plain and p.evaluate('e.cal_info(0)')==4
    fit(320,680)
    click('touchCompare')
    expect(fe('applyStandard')).to_be_enabled()
    fit(320,680)
    fe('applyStandard').click()
    expect(el('atlas')).to_be_hidden()
    assert read()==v1
    assert p.evaluate('e.cal_info(0)')==4
    print('Five-point calibration retained after direct and side-by-side layout changes.')
    click('largeTouch')
    click('code')
    fit(320,680)
    click('close')
    click('reset')
    assert read()['version']==1 and p.evaluate('e.large_touch(-1)')==0
    assert not errors,errors
    print(len(invalid),'invalid files rejected. Undo, preview, mobile, reset and no-network checks passed.')
    browser.close()
