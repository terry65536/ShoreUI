# SPDX-License-Identifier: MIT
"""Playwright + Pillow. Verify actual offline downloads against separate LVGL instances."""
import base64
import csv
import io
import json
import sys
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
sim=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root/'sim/ShoreUI.html'
demo=root/'examples/demos/atlas.html' if sim.parent==root/'sim' else sim.parent/'atlas.html'
if not demo.is_file() or '@@SCRIPT@@' in demo.read_text(encoding='utf8'):
    raise SystemExit(f'Missing compiled atlas. Run sim/build.py first or use the packaged demo: {demo}')

# Use a fresh WASM instance for each reference. The atlas itself reuses
# one instance across all dimensions, scenes, filtered lists and exports.
reference="""input=>{
 const {scene,d}=input;
 const {api,address}=bootDevice(engine,{...scene,screen:d});
 if(scene.editTime&&scene.field){api.wheel_key(1);api.redraw()}
 const data=new Uint16Array(api.memory.buffer,address,d.w*d.h);
 const out=new Uint8Array(data.length*4);
 for(let i=0;i<data.length;i++){
   const x=i%d.w+.5-d.w/2,y=Math.floor(i/d.w)+.5-d.h/2;
   if(d.round&&x*x+y*y>(d.w/2)**2)continue;
   const c=data[i],r=c>>11,g=(c>>5)&63,b=c&31;
   out[4*i]=r*8+Math.floor(r/4);out[4*i+1]=g*4+Math.floor(g/16);
   out[4*i+2]=b*8+Math.floor(b/4);out[4*i+3]=255;
 }
 if(input.raw)return bytes64(new Uint8Array(data.buffer,data.byteOffset,data.byteLength));
 return bytes64(out);
}"""

with TemporaryDirectory() as temp,sync_playwright() as sp:
    out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else Path(temp)
    out.mkdir(parents=True,exist_ok=True)
    browser=sp.chromium.launch(headless=True,args=['--disable-background-networking','--disable-extensions','--disable-gpu'])
    ctx=browser.new_context(offline=True,has_touch=True,accept_downloads=True,viewport={'width':1400,'height':940})
    errors=[]
    ctx.on('request',lambda r:errors.append(r.url[:90]) if not r.url.startswith(('file:','blob:')) else None)
    def open_page(file):
        page=ctx.new_page()
        page.set_default_timeout(20000)
        page.on('pageerror',lambda e:errors.append(str(e)[:130]))
        page.on('console',lambda m:errors.append(m.text[:130]) if m.type=='error' else None)
        page.goto(file.as_uri())
        return page
    def fit(page,w,h):
        page.set_viewport_size({'width':w,'height':h})
        page.evaluate('()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
        for f in page.frames:
            assert f.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(w,h,f.url[:45])
    def completed(target,n):
        expect(target.locator('#zip')).to_be_enabled(timeout=30000)
        assert target.locator('.tile canvas').count()==n
        expect(target.locator('#problem')).to_be_hidden()
    def save(page,target,id,name):
        with page.expect_download(timeout=45000) as down:
            target.locator('#'+id).click()
        down.value.save_as(out/name)
        return out/name
    def rgba(data,w,h):
        with Image.open(io.BytesIO(data)) as img:
            assert img.size==(w,h)
            return img.convert('RGBA').tobytes()
    p=open_page(sim)
    p.locator('#projectOpen').wait_for()
    p.wait_for_function("typeof engine==='object'&&!!e")
    def ref(scene,d,raw=False):
        return base64.b64decode(p.evaluate(reference,dict(scene=scene,d=d,raw=raw)))
    a=open_page(demo)
    el=lambda id:a.locator('#'+id)
    completed(a,33)
    assert [int(t) for t in a.locator('#filters span').all_text_contents()]==[33,10,11,6,6]
    a.screenshot(path=out/'atlas.png')
    for width,height in [(320,650),(812,375),(390,840)]:
        fit(a,width,height)
    a.screenshot(path=out/'atlas-mobile.png')
    fit(a,1400,940)
    cover=save(a,a,'sheet','atlas-all.png')
    with Image.open(cover) as img:
        assert img.size==(1944,2494),img.size
    archive=save(a,a,'zip','ShoreUI-33-screens.zip')
    scene=a.evaluate('scene')
    sizes=a.evaluate('items')
    expected=[(w,h,i==3) for i,group in enumerate(p.evaluate('profiles')) for w,h in group]
    assert sorted((d['w'],d['h'],d['round']) for d in sizes)==sorted(expected)
    tags=['wide','tall','square','round']
    count=0
    with zipfile.ZipFile(archive) as z:
        assert z.testzip() is None and len(z.namelist())==34
        rows=list(csv.DictReader(io.StringIO(z.read('screens.csv').decode('ascii'))))
        assert len(rows)==33
        for d,row in zip(sizes,rows):
            w,h=d['w'],d['h']
            name=tags[d['group']]+'-'+str(w)+'x'+str(h)+'.png'
            assert name==row['file'] and row['shape']==tags[d['group']]
            assert [int(row[k]) for k in ['width_px','height_px','rgb565_frame_bytes','rgb565_24_rows_bytes']]==[w,h,w*h*2,w*48]
            assert rgba(z.read(name),w,h)==ref(scene,d),name
            count+=w*h
    print('All 33 PNGs and 33 manifest rows match independent renders, including circular alpha:',count,'pixels.')
    a.locator('.tile').nth(3).tap()
    expect(el('detail')).to_be_visible()
    a.screenshot(path=out/'atlas-detail.png')
    for width,height in [(320,660),(390,840),(812,375),(1400,940)]:
        fit(a,width,height)
        assert el('detail').evaluate('d=>d.scrollWidth<=d.clientWidth+1'),(width,height)
    d=sizes[3]
    single=save(a,a,'png','round.png')
    assert rgba(single.read_bytes(),466,466)==ref(scene,d)
    raw=ref(scene,d,True)
    be=save(a,a,'binary','round-be.bin').read_bytes()
    el('endian').select_option('le')
    le=save(a,a,'binary','round-le.bin').read_bytes()
    assert len(be)==len(le)==466*466*2 and le==raw and be[::2]==le[1::2] and be[1::2]==le[::2]
    a.keyboard.press('ArrowLeft')
    expect(el('sizeTitle')).to_contain_text('方屏')
    el('return').click()
    a.locator('#filters button').nth(1).click()
    completed(a,10)
    a.locator('.tile').last.click()
    el('zoom').click()
    assert el('native').evaluate('c=>[c.clientWidth,c.clientHeight]')==[1024,600]
    assert el('stage').evaluate('e=>e.scrollWidth>e.clientWidth')
    el('return').click()
    el('legal').click()
    assert 'MIT' in a.locator('#license pre').text_content()
    el('done').click()
    print('Native inspector, 1:1 scroll, keyboard, BE and LE downloads, narrow and landscape layouts passed.')
    # A new filter, cancellation or theme change must not leave a stale archive.
    downloads=[]
    a.on('download',lambda d:downloads.append(d.suggested_filename))
    a.evaluate("()=>{$('zip').click();$('cancel').click();$('sheet').click();$('filters').lastChild.click()}")
    completed(a,6)
    for n in range(5):
        el('view').select_option(str(n))
        completed(a,6)
        d=a.evaluate('items[1]')
        a.locator('.tile').nth(1).click()
        image=el('native').evaluate('c=>c.toDataURL().split(",")[1]')
        assert rgba(base64.b64decode(image),d['w'],d['h'])==ref(a.evaluate('scene'),d)
        el('return').click()
    assert downloads==[],downloads
    assert not errors,errors
    a.close()
    print('All five scene types, filter changes, cancellation and stale-export isolation passed.')

    def click(id):
        p.locator('#'+id).click()
    def read():
        return p.evaluate('readProject()')
    def upload(doc):
        click('projectOpen')
        p.locator('#projectFile').set_input_files(dict(name='test.json',mimeType='application/json',
                                                     buffer=json.dumps(doc).encode()))
        click('projectApply')
    def embedded(which='atlasOpen',count=33):
        click(which)
        expect(p.locator('#atlas')).to_be_visible()
        f=p.frame_locator('#atlasFrame')
        completed(f,count)
        return f
    def close(f):
        f.locator('#close').click()
        expect(p.locator('#atlas')).to_be_hidden()
    # The current frame must match the host, without exposing the project
    # title, panel settings, or another sensor channel to the atlas.
    doc=json.loads((root/'examples/projects/themed.shore.json').read_text(encoding='utf8'))
    doc['name']='Private title <unrelated>'
    doc['meter']['histories']['temperature'].update(selected=8,detail=True)
    upload(doc)
    before=read()
    assert before==doc
    f=embedded()
    internal=f.locator('body').evaluate('()=>seed')
    assert internal['source']=='main' and len(internal['scenes'])==1
    assert all(x not in json.dumps(internal) for x in ['Private title','histories','voltage','humidity','panel'])
    tile=f.locator('.tile').first
    tile.click()
    native=f.locator('#native')
    assert native.evaluate('c=>c.toDataURL()')==p.locator('#lcd').evaluate('c=>c.toDataURL()')
    f.locator('#return').click()
    f.locator('#theme').select_option('2')
    completed(f,33)
    assert f.locator('body').evaluate("()=>!scene.palette&&scene.state.theme===2")
    close(f)
    assert read()==before
    click('lightTab')
    f=embedded()
    f.locator('.tile').first.click()
    assert native.evaluate('c=>c.toDataURL()')==p.locator('#lcd').evaluate('c=>c.toDataURL()')
    f.locator('#return').click()
    f.locator('[data-id="3"]').click()
    completed(f,6)
    testzip=save(p,f,'zip','round-light.zip')
    with zipfile.ZipFile(testzip) as z:
        assert z.testzip() is None and len(z.namelist())==7
    f.locator('.tile').first.click()
    f.locator('#use').tap()
    expect(p.locator('#atlas')).to_be_hidden()
    assert read()['screen']==dict(w=466,h=466,round=True)
    assert read()['light']==before['light'] and read()['palette']==before['palette']
    assert read()['meter']==before['meter']
    print('Embedded light and detail match main pixels. Theme isolation, in-frame ZIP, scope and size selection passed.')
    # Deduplicate a built-in, preserve a user-defined shape, and bound large pages.
    custom=[dict(w=210+i,h=151,round=False) for i in range(41)]
    doc.update(view='coast',custom=custom+[dict(w=480,h=320,round=False)],screen=custom[15])
    upload(doc)
    f=embedded(count=36)
    assert f.locator('body').evaluate('()=>all.length')==74
    expect(f.locator('.tile').first).to_contain_text('225 × 151')
    f.locator('#next').click()
    completed(f,36)
    f.locator('#next').click()
    completed(f,2)
    expect(f.locator('#next')).to_be_disabled()
    f.locator('[data-id="4"]').click()
    completed(f,36)
    f.locator('#next').click()
    completed(f,5)
    expect(f.locator('#page')).to_have_text('37 – 41 / 41')
    f.locator('.tile').last.click()
    expect(f.locator('#sizeTitle')).to_contain_text('250 × 151')
    f.locator('#use').click()
    expect(p.locator('#atlas')).to_be_hidden()
    assert read()['screen']==custom[-1]
    print('74 unique screens, 41 custom, deduplication, page boundaries, filters and last-screen selection passed.')
    simple=dict(doc,custom=[],screen=dict(w=480,h=320,round=False))
    upload(simple)
    main=read()
    click('labOpen')
    p.evaluate("""()=>{
       const first=lab.screens[0];
       first.api.set(124,60,2,0);first.api.wheel_open();first.api.redraw();
       first.api.wheel_key(1);first.api.wheel_key(2);labDraw(first);
    }""")
    f=embedded('labAtlas')
    expect(f.locator('#title')).to_have_text('滚轮调时')
    expect(f.locator('#context')).to_have_text('02:05')
    f.locator('.tile').first.click()
    assert native.evaluate('c=>c.toDataURL()')==p.locator('#labDeck canvas').first.evaluate('c=>c.toDataURL()')
    f.locator('#return').click()
    f.locator('[data-id="3"]').click()
    completed(f,6)
    f.locator('.tile').nth(1).click()
    f.locator('#use').click()
    expect(p.locator('#atlas')).to_be_hidden()
    assert p.evaluate('lab.screens[0].spec')==[3,1]
    assert p.evaluate('lab.screens.map(s=>[s.api.wheel_info(0),s.api.wheel_info(9)])')==[[125,1]]*3
    click('labClose')
    p.wait_for_function('lab===null')
    assert read()==main
    fit(p,320,660)
    f=embedded()
    fit(p,320,660)
    f.locator('.tile').nth(3).tap()
    fit(p,320,660)
    f.locator('#return').click()
    close(f)
    assert read()==main
    assert not errors,errors
    print('Multi-screen wheel draft, focus and first-slot handoff, 320 px viewport, parent isolation and offline execution passed.')
    browser.close()
