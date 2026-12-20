# SPDX-License-Identifier: MIT
"""Headless offline tests for the atlas touch inspector and CSV."""
from pathlib import Path
import base64, csv, sys
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
sim=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root/'sim/ShoreUI.html'
demo=root/'examples/demos/atlas.html' if sim.parent==root/'sim' else sim.parent/'atlas.html'
with TemporaryDirectory() as temp,sync_playwright() as sp:
    out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else Path(temp)
    out.mkdir(exist_ok=True,parents=True)
    b=sp.chromium.launch(headless=True,args=['--disable-gpu','--disable-background-networking'])
    page=b.new_page(has_touch=True,offline=True,accept_downloads=True,viewport={'width':1320,'height':910})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)[:140]))
    page.on('request',lambda r:errors.append(r.url[:130]) if not r.url.startswith(('file:','blob:')) else None)
    page.goto(demo.as_uri())
    def el(id):return page.locator('#'+id)
    def hit(id):el(id).click()
    def ready():expect(el('zip')).to_be_enabled(timeout=30000)
    def photo(name):page.screenshot(path=out/(name+'.png'))
    def snap():return page.evaluate("[$('native').toDataURL().split(',')[1],Array.from(new Uint8Array(raw.buffer))]")
    def save(id,name):
        with page.expect_download() as down:hit(id)
        down.value.save_as(out/name)
        return out/name
    def fit(w,h):
        page.set_viewport_size({'width':w,'height':h})
        assert page.evaluate("""()=>['detail','zones','zoneList'].every(id=>{
            const e=$(id);return e.scrollWidth<=e.clientWidth+1})""")
    ready()
    page.locator('.tile').nth(4).tap()
    original=snap()
    hit('showTargets')
    expect(el('zones')).to_be_visible()
    assert page.locator('#zoneList button').count()==6
    el('threshold').select_option('24')
    assert page.locator('#zoneList .warn').count()==0
    el('threshold').select_option('32')
    assert page.locator('#zoneList .warn').count()==5
    page.locator('[data-zone="2"]').tap()
    expect(el('zoneRead')).to_contain_text('播放暂停')
    photo('targets-small')
    dims=page.evaluate('({x:probe.x,y:probe.y})')
    hit('allZones')
    box=el('overlay').bounding_box()
    el('overlay').tap(position={'x':(dims['x']+.5)*box['width']/160,'y':(dims['y']+.5)*box['height']/128})
    expect(el('zoneRead')).to_contain_text('播放暂停')
    assert page.evaluate('probe')==dims
    rejected=[]
    page.on('download',lambda d:rejected.append(d.suggested_filename))
    page.evaluate("()=>{$('zoneCsv').click();$('zoneCsv').click();$('zoneCsv').click();$('nextTile').click()}")
    expect(el('sizeTitle')).to_contain_text('128 × 160')
    hit('prevTile')
    assert page.evaluate("highlight===0&&probe===null")
    hit('allZones')
    csv_path=save('zoneCsv','targets-coast.csv')
    assert rejected==['ShoreUI-targets-33.csv']
    with csv_path.open(encoding='ascii') as f:rows=list(csv.DictReader(f))
    assert len(rows)==198
    assert {r['target'] for r in rows}=={'tide','scene','stats','bay','play','speed'}
    assert len(set((r['shape'],r['width_px'],r['height_px'],r['target_id']) for r in rows))==198
    for row in rows:
        size=int(row['side_px'])
        assert size**2<=int(row['area_px2'])
        assert int(row['square_x'])+size<=int(row['width_px'])
        assert int(row['square_y'])+size<=int(row['height_px'])
        assert int(row['threshold_px'])==32 and int(row['below_threshold'])==int(size<32)
    assert snap()==original
    assert save('png','original.png').read_bytes()==base64.b64decode(original[0])
    el('endian').select_option('le')
    assert save('binary','original.bin').read_bytes()==bytes(original[1])
    hit('zoom')
    for w,h in [(320,680),(812,375),(1100,780)]:
        fit(w,h)
        assert page.evaluate("$('overlay').clientWidth===160&&$('native').clientWidth===160")
    hit('return')
    fit(1320,910)
    page.locator('#filters button').last.click()
    el('view').select_option('2')
    ready()
    page.locator('.tile').first.tap()
    expect(el('zones')).to_be_hidden()
    hit('showTargets')
    el('overlay').tap(position={'x':3,'y':3})
    expect(el('zoneRead')).to_contain_text('圆屏显示范围以外')
    page.locator('[data-zone="9"]').tap()
    photo('targets')
    fit(375,825)
    photo('targets-mobile')
    fit(320,670)
    fit(1320,910)
    with save('zoneCsv','targets-light.csv').open(encoding='ascii') as f:
        light=list(csv.DictReader(f))
    assert len(light)==18 and all(r['shape']=='round' for r in light)
    assert {r['target'] for r in light}=={'power','brightness','kelvin'}
    hit('return')
    for value,ids in [('1',{17,18}),('3',{1,2,3,4}),('4',{19,20,21,22})]:
        el('view').select_option(value)
        ready()
        page.locator('.tile').first.tap()
        hit('showTargets')
        found=set(page.evaluate('targetData.zones.map(z=>z.id)'))
        assert found==ids,(value,found)
        hit('return')
    print('All five scenes, native pointer selection, 320 px and landscape, round mask, CSV and cancellation passed.')
    print('Coast',len(rows),'rows,',sum(int(r['below_threshold']) for r in rows),'under 32 px. Native PNG and RGB565 unchanged.')
    page.goto(sim.as_uri())
    page.wait_for_function("typeof engine==='object'&&!!e")
    hit('atlasOpen')
    frame=page.frame_locator('#atlasFrame')
    expect(frame.locator('#zip')).to_be_enabled(timeout=30000)
    before=page.evaluate('readProject()')
    frame.locator('.tile').first.click()
    frame.locator('#showTargets').click()
    frame.locator('[data-zone="3"]').click()
    with page.expect_download() as down:frame.locator('#zoneCsv').click()
    assert down.value.suggested_filename=='ShoreUI-targets-33.csv'
    frame.locator('#return').click()
    frame.locator('#close').click()
    expect(el('atlas')).to_be_hidden()
    assert page.evaluate('readProject()')==before
    assert not errors,errors
    print('Embedded downloads, project isolation and offline execution passed.')
    b.close()
