# SPDX-License-Identifier: MIT
"""Offline project palette, scoped exports, real input, rollback and RGB565 frame checks."""
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import expect, sync_playwright

root=Path(__file__).resolve().parents[1]
html=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root/'sim/ShoreUI.html'
base=json.loads((root/'examples/projects/compare.shore.json').read_text(encoding='utf8'))
base['view']='meter'
base['meter']['theme']=1
base['light']['theme']=2
colors=[0x211536,0xFFF3E9,0xFFA187,0x7EEBD9]
title='暮港 · 杏桃与薄荷'

with TemporaryDirectory() as tmp,sync_playwright() as app:
    out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else Path(tmp)
    out.mkdir(exist_ok=True,parents=True)
    browser=app.chromium.launch(headless=True,args=['--disable-background-networking','--disable-extensions','--disable-gpu'])
    ctx=browser.new_context(offline=True,accept_downloads=True,has_touch=True,viewport={'width':1320,'height':890})
    errors=[]
    ctx.on('request',lambda r:errors.append(r.url[:100]) if not r.url.startswith('file:') else None)
    def open_page(file):
        page=ctx.new_page()
        page.set_default_timeout(6500)
        page.on('pageerror',lambda err:errors.append(str(err)[:150]))
        page.on('console',lambda m:errors.append(m.text[:130]) if m.type=='error' else None)
        page.goto(file.as_uri())
        return page
    p=open_page(html)
    el=lambda name:p.locator('#'+name)
    click=lambda name:el(name).click()
    read=lambda:p.evaluate('readProject()')
    pixels=lambda page,id:page.locator('#'+id).evaluate('c=>c.toDataURL()')
    def upload(doc):
        el('projectFile').set_input_files({'name':'in.json','mimeType':'application/json',
                                           'buffer':json.dumps(doc).encode()})
    def apply(doc):
        click('projectOpen')
        upload(doc)
        click('projectApply')
    def save(id,name,frame=p):
        with p.expect_download() as event:
            frame.locator('#'+id).click()
        event.value.save_as(out/name)
    def fit(w,h):
        p.set_viewport_size({'width':w,'height':h})
        p.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        for frame in p.frames:
            assert frame.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(w,h,frame.url[:30])
    def check_main():
        assert p.evaluate("""()=>{
          const scene=sceneFor(readProject()), actual=$('lcd').toDataURL();
          const cv=document.createElement('canvas');
          cv.width=w;cv.height=h;
          blitDevice(cv,bootDevice(engine,scene));
          if(cv.toDataURL()!==actual)return false;
          if(!scene.palette)return true;
          delete scene.palette;
          blitDevice(cv,bootDevice(engine,scene));
          return cv.toDataURL()!==actual;
        }"""),read()['view']
    apply(base)
    assert read()==base
    original=pixels(p,'lcd')
    click('projectOpen')
    el('projectName').fill(title)
    click('projectPalette')
    studio=p.frame_locator('#rulerFrame')
    expect(studio.locator('#usePalette')).to_be_visible()
    # Neither a message from another window nor malformed studio data may apply.
    p.evaluate("window.postMessage({type:'shore-apply-palette',colors:[1,2,3,4]},'*')")
    studio.locator('#hex0').evaluate("()=>parent.postMessage({type:'shore-apply-palette',colors:[1,-1,3,4]},'*')")
    studio.locator('#hex0').fill('#xx')
    expect(studio.locator('#usePalette')).to_be_disabled()
    for i,c in enumerate(colors):
        studio.locator('#hex'+str(i)).fill('#%06X'%c)
    expect(studio.locator('#usePalette')).to_be_enabled()
    assert read()==base
    save('exportDemo','themed-studio.html',studio)
    standalone=open_page(out/'themed-studio.html')
    assert standalone.evaluate('colors')==colors
    assert standalone.evaluate("!initial.embedded && !('histories' in initial)")
    expect(standalone.locator('#usePalette')).to_be_hidden()
    standalone.close()
    studio.locator('#usePalette').tap()
    expect(el('rulerDialog')).to_be_hidden()
    expect(el('projectName')).to_have_value(title)
    assert read()==dict(base,version=2,palette=colors)
    assert pixels(p,'projectFrame')==pixels(p,'lcd')!=original
    save('projectSave','themed.shore.json')
    doc=json.loads((out/'themed.shore.json').read_text(encoding='utf8'))
    assert doc==read()==dict(base,name=title,version=2,palette=colors)
    for size in [(320,650),(812,375),(1320,890)]:
        fit(*size)
    click('projectDesk')
    desk=p.frame_locator('#deskFrame')
    click('deskCompare')
    expect(desk.locator('#tabs')).to_have_attribute('data-page','5')
    first=pixels(desk,'screen')
    save('deskHeader','themed.h')
    save('deskHTML','themed.html')
    player=open_page(out/'themed.html')
    assert player.evaluate('scene.palette')==colors
    assert pixels(player,'screen')==first
    player.screenshot(path=out/'themed-player.png')
    player.close()
    click('deskClose')
    click('projectClose')
    expect(el('themes')).to_be_hidden()
    expect(el('activePalette')).to_be_visible()
    p.screenshot(path=out/'themed.png')
    print('Applied four colors, preserved data and draft, checked standalone studio and desk HTML.')
    # Validate before allocation, with or without a custom palette on the main screen.
    click('projectOpen')
    for bad in [None, False, [], {}, [1,2,3], [1,2,3,4,5], [0,1,2,-1], [0,1,2,16777216],
                [0,1,2,0.25], [0,1,2,'#ffaa11'], [0,1,2,None], [0,1,2,True]]:
        upload(dict(doc,palette=bad))
        expect(el('projectNotice')).to_contain_text('载入失败')
        assert read()==doc and not el('projectApply').is_visible()
    for bad in [dict(doc,version=1),dict(base,version=2),dict(doc,version=3),dict(doc,extra=5)]:
        upload(bad)
        expect(el('projectNotice')).to_contain_text('载入失败')
        assert read()==doc and not el('projectApply').is_visible()
    upload(base)
    expect(el('projectApply')).to_be_visible()
    assert pixels(p,'projectFrame')==original
    click('projectCancel')
    assert read()==doc
    click('projectRestore')
    assert read()==dict(base,name=title)
    assert pixels(p,'lcd')==original
    click('projectClose')
    apply(doc)
    check_main()
    apply(base)
    assert pixels(p,'lcd')==original
    click('projectOpen')
    click('projectUndo')
    expect(el('projectColors')).to_be_visible()
    assert not el('projectRestore').is_visible()
    click('projectApply')
    assert read()==doc
    check_main()
    print('16 invalid projects rejected. Preview cancel, v1 restore, v2 load and undo passed.')
    for view,kind in [('meter','meter'),('light','light'),('coast','ui')]:
        if view=='light':
            click('lightTab')
            el('lightScenes').locator('button').nth(0).tap()
        if view=='coast':
            el('mode').locator('button').first.tap()
        assert read()['view']==view
        check_main()
        click('code')
        snippet=el('sample').text_content()
        assert 'shore_'+kind+'_palette(' in snippet and all('0x%06X'%c in snippet for c in colors)
        (out/('themed-'+kind+'.c')).write_text(snippet+'\n',encoding='utf8')
        click('close')
        click('projectOpen')
        save('projectDemo','themed-'+kind+'.html')
        click('projectClose')
        page=open_page(out/('themed-'+kind+'.html'))
        scene=page.evaluate('scene')
        assert scene['view']==view and scene['palette']==colors
        assert 'histories' not in scene['state'] and 'extra' not in scene['state']
        assert ('data' in scene['state'])==(view=='meter')
        assert pixels(page,'screen')==pixels(p,'lcd')
        page.close()
        click('labOpen')
        expect(el('labTheme')).to_be_disabled()
        assert el('labTheme').evaluate('s=>s.selectedIndex')==3
        count=p.evaluate("""()=>{
          const list=profiles.flatMap((group,i)=>group.map((_,j)=>[i,j]));
          const ref=new WebAssembly.Instance(engine,{}).exports;
          ref._initialize();
          for(let i=0;i<list.length;i+=3){
            labMount([0,1,2].map(j=>list[(i+j)%list.length]));
            for(const {api,ptr,spec,canvas} of lab.screens){
              const [w,h]=labSize(spec), size=w*h, s=lab.state;
              const address=ref.boot(w,h,spec[0]===3);
              if(lab.series){
                const {data,first,step}=lab.series;
                new Int16Array(ref.memory.buffer,ref.meter_data(),data.length)
                  .set(data.map(v=>v===null?-32768:v));
                ref.meter_slots(lab.quantity,s.theme,first,step,data.length);
                ref.meter_pick(s.index);ref.meter_detail(s.detail);
              }else if(lab.lamp){
                ref.light_set(s.level,s.kelvin,s.on,s.theme);
              }else{
                ref.set(s.minute,s.speed,s.bay,0);
                ref.style(s.theme,s.panorama,s.still);
              }
              if(!ref.palette(1,...projectPalette))throw Error('palette');
              ref.redraw();
              const rgba=canvas.getContext('2d').getImageData(0,0,w,h).data;
              const source=new Uint16Array(ref.memory.buffer,address,size);
              const live=new Uint16Array(api.memory.buffer,ptr,size);
              for(let k=0;k<size;k++){
                const pixel=(rgba[4*k]>>3)<<11|(rgba[4*k+1]>>2)<<5|(rgba[4*k+2]>>3);
                if(source[k]!==live[k]||pixel!==live[k])throw Error(spec+' pixel '+k);
              }
            }
          }
          return list.length;
        }""")
        assert count==33
        click('labClose')
        p.wait_for_function('lab===null')
        print(view,count,'themed multi-screen frames match; single-view HTML and C checked.')
        for shape in [3,1,2,0]:
            el('shapes').locator('button').nth(shape).click()
            check_main()
            if shape==3:
                click('code')
                circular=el('sample').text_content()
                assert circular==snippet.replace('SHORE_RECT','SHORE_ROUND')
                (out/('themed-'+kind+'-round.c')).write_text(circular+'\n',encoding='utf8')
                click('close')
    click('meterTab')
    click('calibrate')
    assert p.evaluate("""()=>{
        function tap(x,y){e.touch(x,y,1);e.touch(x,y,0);render()}
        for(let i=0;i<5;i++)tap(e.cal_info(2),e.cal_info(3));
        tap(60,60);
        return e.cal_info(0)===4;
    }""")
    for size in [(320,660),(390,840),(780,470),(1320,890)]:
        fit(*size)
    click('editPalette')
    expect(studio.locator('#hex0')).to_have_value('#211536')
    studio.locator('#presets button').nth(1).tap()
    click('closeRuler')
    assert read()['palette']==colors
    click('quickPalette')
    expect(studio.locator('#hex0')).to_have_value('#211536')
    studio.locator('#presets button').nth(1).tap()
    studio.locator('#usePalette').tap()
    expect(el('rulerDialog')).to_be_hidden()
    assert read()['palette'][0]==0x092d33
    assert p.evaluate('e.cal_info(0)')==4
    check_main()
    # Clear with a different underlying page. The hidden coast must not keep its overlay.
    click('restorePalette')
    assert p.evaluate('e.cal_info(0)')==4
    el('mode').locator('button').first.click()
    check_main()
    assert read()['version']==1 and 'palette' not in read()
    assert not errors,errors
    print('View transitions, resizing, cancellation, quick apply and fallback to built-in passed.')
    browser.close()
