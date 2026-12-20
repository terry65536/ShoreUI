# SPDX-License-Identifier: MIT
"""Exercise large light controls through the public offline UI and actual downloads."""
from pathlib import Path
from tempfile import TemporaryDirectory
import csv, json, sys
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
        q.set_default_timeout(20000)
        q.on('pageerror',lambda e:errors.append(str(e)[:140]))
        q.goto(file.as_uri())
        return q
    p=page(demos/'light-reach.html')
    el=lambda key:p.locator('#'+key)
    click=lambda key:el(key).click()
    read=lambda:p.evaluate('readProject()')
    def photo(name):
        p.mouse.move(5,5)
        p.screenshot(path=out/('lamp-'+name+'.png'),animations='disabled')
    def fit(w,h):
        p.set_viewport_size(dict(width=w,height=h))
        p.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        for f in p.frames:assert f.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    def save(key,file):
        with p.expect_download() as event:click(key)
        event.value.save_as(out/file)
        return (out/file).read_text(encoding='utf8')
    def upload(doc):
        el('projectFile').set_input_files(dict(name='light.json',mimeType='application/json',buffer=json.dumps(doc).encode()))
    def install(doc):
        click('projectOpen')
        upload(doc)
        click('projectApply')
        expect(el('projects')).to_be_hidden()
        assert read()==doc
    pixels=lambda q,key:q.locator('#'+key).evaluate('c=>c.toDataURL()')
    expect(el('reachTitle')).to_contain_text('灯光调节')
    expect(el('standardCount')).to_have_text('0 / 3 ≥ 32 px')
    expect(el('largeCount')).to_have_text('3 / 3 ≥ 32 px')
    photo('pair')
    for w,h in [(320,674),(390,850),(844,390),(1360,920)]:
        fit(w,h)
        if w==390:photo('mobile')
    box=el('largeScreen').bounding_box()
    el('largeScreen').tap(position={'x':box['width']*.5,'y':box['height']*.36})
    expect(el('largeState')).to_have_text('已关')
    expect(el('standardState')).to_have_text('已开')
    el('largeScreen').press('Space')
    el('largeScreen').press('ArrowRight')
    el('largeScreen').press('ArrowUp')
    expect(el('largeTime')).to_have_text('69% · 4100 K')
    expect(el('standardTime')).to_have_text('68% · 4000 K')
    click('reachReset')
    el('reachSize').select_option(label='横屏 · 240 × 135')
    expect(el('largeCount')).to_have_text('6 / 6 ≥ 32 px')
    photo('wide')
    p.locator('#reachRows [data-id="11"]').click()
    expect(el('reachTip')).to_contain_text('夜间')
    el('reachSize').select_option(label='圆屏 · 466 × 466')
    expect(el('reachTip')).to_contain_text('灯光开关')
    click('reachScale')
    el('scaleSpan').fill('38')
    expect(el('scaleCards')).to_contain_text('1 / 3 达到参考值')
    expect(el('scaleCards')).to_contain_text('3 / 3 达到参考值')
    expect(el('scaleConclusion')).to_contain_text('34.52 mm')
    photo('scale')
    save('scaleSvg','light-layouts.svg')
    save('scaleCsv','light-mm.csv')
    click('scaleClose')
    click('reachTry')
    capture=pixels(p,'largeScreen')
    save('reachExport','light-layouts.csv')
    assert pixels(p,'largeScreen')==capture
    with (out/'light-layouts.csv').open(encoding='ascii') as f:
        rows=list(csv.DictReader(f))
    assert len(rows)==147 and sum(int(r['standard_px'])<32 for r in rows)==40
    assert all(int(r['large_px'])>=32 and int(r['delta_px'])>=0 for r in rows)
    print('147 rows, direct touch and keyboard, independent lamps, 38 mm check and mobile passed.')
    p.goto(sim.as_uri())
    baseline=json.loads((root/'examples/projects/harbor.shore.json').read_text(encoding='utf8'))
    baseline.update(name='琥珀 · 阅读灯',view='light')
    baseline['light'].update(level=68,kelvin=4000,on=True)
    install(baseline)
    standard=pixels(p,'lcd')
    expect(el('lampStandard')).to_have_attribute('aria-pressed','true')
    click('lampCompare')
    f=p.frame_locator('#atlasFrame')
    fe=lambda key:f.locator('#'+key)
    expect(fe('applyStandard')).to_be_disabled()
    fe('largeScreen').press('Space')
    fe('reachNext').click()
    fe('applyLarge').tap()
    expect(el('atlas')).to_be_hidden()
    both=dict(baseline,version=4,light=dict(baseline['light'],largeTouch=True))
    assert read()==both
    chosen=pixels(p,'lcd')
    assert standard!=chosen
    expect(el('lampLarge')).to_have_attribute('aria-pressed','true')
    photo('editor')
    click('lampStandard')
    assert read()==baseline and pixels(p,'lcd')==standard
    click('lampLarge')
    click('labOpen')
    assert p.evaluate("""()=>{
        const sizes=profiles.flatMap((g,i)=>g.map((_,j)=>[i,j]));
        const ref=new WebAssembly.Instance(engine,{}).exports;
        ref._initialize();
        for(let i=0;i<sizes.length;i+=3){
            labMount(sizes.slice(i,i+3));
            for(const s of lab.screens){
                const doc=readProject();doc.screen=projectScreen(s.spec);
                const c=document.createElement('canvas');c.width=doc.screen.w;c.height=doc.screen.h;
                blitDevice(c,mountDevice(ref,sceneFor(doc)));
                if(s.api.light_large_touch(-1)!==1||c.toDataURL()!==s.canvas.toDataURL())return false;
            }
        }
        return true;
    }""")
    click('labClose')
    click('projectOpen')
    assert json.loads(save('projectSave','amber.shore.json'))==both
    save('projectDemo','amber-light.html')
    click('projectDesk')
    click('deskAll')
    expect(el('deskStatus')).to_contain_text('灯光页使用大触区')
    preview=p.frame_locator('#deskFrame')
    expect(preview.locator('#tabs')).to_have_attribute('data-page','4')
    preview.locator('#tabs button').nth(3).click()
    desk_pixels=pixels(preview,'screen')
    save('deskHTML','amber.html')
    header=save('deskHeader','amber.h')
    assert 'shore_light_set_large_touch(shore_desk_light(desk), true)' in header
    assert 'shore_set_large_touch(shore_desk_coast(desk), true)' in header
    click('deskClose')
    click('projectClose')
    for name in ['amber','amber-light']:
        q=page(out/(name+'.html'))
        for _ in range(2):
            if name=='amber':
                q.locator('#tabs button').nth(3).click()
                assert q.evaluate('api.large_touch(-1)')==1
            else:
                assert q.evaluate("scene.view==='light'&&scene.state.largeTouch&&!scene.state.histories&&!scene.state.coast")
            assert q.evaluate('api.light_large_touch(-1)')==1
            assert pixels(q,'screen')==(chosen if name=='amber-light' else desk_pixels)
            q.locator('#reset').click()
        q.close()
    for index,suffix in [(3,'-round'),(0,'')]:
        p.evaluate('n=>choose(n,1)',index)
        click('code')
        source=save('downloadSource','amber-light'+suffix+'.c')
        assert 'shore_light_set_large_touch(lamp, true)' in source
        assert 'shore_set_large_touch(' not in source
        click('close')
    p.evaluate('choose(3,1)')
    assert read()==both
    print('v4, 33 multi-screen frames, paired exports, reset, C sources and desktop header passed.')
    install(baseline)
    click('projectOpen')
    click('projectUndo')
    click('projectApply')
    assert read()==both
    bare=dict(both,coast=dict(both['coast']))
    del bare['coast']['largeTouch']
    del bare['palette']
    install(bare)
    click('meterTab')
    inactive=read()
    assert inactive['light']['largeTouch'] and inactive['version']==4
    install(baseline)
    install(inactive)
    click('lightTab')
    assert read()==bare and p.evaluate('e.light_large_touch(-1)===1')
    click('projectOpen')
    bad=[dict(both,version=3),dict(baseline,version=4),dict(both,palette=None),dict(both,coast=dict(both['coast'],largeTouch=False))]
    for v in [0,1,None,'true',{},[],False]:
        bad.append(dict(bare,light=dict(bare['light'],largeTouch=v)))
    for doc in bad:
        upload(doc)
        expect(el('projectNotice')).to_contain_text('载入失败')
        assert read()==bare
        expect(el('projectApply')).to_be_hidden()
    click('projectClose')
    click('calibrate')
    assert p.evaluate("""()=>{
        if(changeLampLayout(false))return false;
        function touch(x,y){e.touch(x,y,1);e.touch(x,y,0);render()}
        for(let i=0;i<5;i++)touch(e.cal_info(2),e.cal_info(3));
        touch(60,60);
        return e.cal_info(0)===4&&e.light_large_touch(-1)===1;
    }""")
    fit(320,680)
    click('lampCompare')
    expect(fe('applyLarge')).to_be_disabled()
    fit(320,680)
    fe('applyStandard').click()
    expect(el('atlas')).to_be_hidden()
    assert read()['version']==1 and p.evaluate('e.cal_info(0)===4&&e.light_large_touch(-1)===0')
    click('lampLarge')
    click('reset')
    assert read()['version']==1 and 'largeTouch' not in read()['light']
    assert not errors,errors
    print(len(bad),'malformed documents rejected. Hidden lamp, calibration, undo, apply, reset and offline operation passed.')
    b.close()
