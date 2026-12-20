# SPDX-License-Identifier: MIT
"""Offline browser checks for the physical inspector and printed drawing."""
import base64
import csv
import math
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
sim=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root/'sim/ShoreUI.html'
demos=root/'examples/demos' if sim.parent==root/'sim' else sim.parent
with TemporaryDirectory() as temp,sync_playwright() as sp:
    out=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else Path(temp)
    out.mkdir(exist_ok=True,parents=True)
    browser=sp.chromium.launch(headless=True,args=['--disable-background-networking','--disable-gpu'])
    ctx=browser.new_context(offline=True,accept_downloads=True,has_touch=True,viewport={'width':1320,'height':880})
    errors=[]
    ctx.on('request',lambda r:errors.append(r.url[:120]) if not r.url.startswith(('file:','blob:','data:')) else None)
    p=ctx.new_page()
    p.on('pageerror',lambda e:errors.append(str(e)[:140]))
    p.set_default_timeout(20000)
    el=lambda name:p.locator('#'+name)
    hit=lambda name:el(name).click()
    def save(name,target):
        with p.expect_download() as dl:hit(name)
        dl.value.save_as(out/target)
        assert dl.value.suggested_filename.endswith('.'+target.split('.')[-1])
        return out/target
    def fit(w,h):
        p.set_viewport_size({'width':w,'height':h})
        p.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        assert p.evaluate("""()=>['scale','scaleCards','scaleRows'].every(id=>{
            const c=$(id);return c.scrollWidth<=c.clientWidth+1
        })&&document.body.scrollWidth<=innerWidth"""),(w,h)
        assert p.evaluate("""()=>[...$('scaleCards').querySelectorAll('canvas')].every(c=>{
            const a=c.getBoundingClientRect(),b=c.parentElement.getBoundingClientRect();
            return a.width>20&&a.height>20&&a.width<=b.width&&a.height<=b.height&&
                Math.abs(a.width-c.width*a.height/c.height)<2;
        })"""),(w,h)
    def photo(name):p.screenshot(path=out/(name+'.png'))
    def check_svg(file,w,h,sides):
        doc=ET.parse(file).getroot()
        assert doc.get('width').endswith('mm') and doc.get('height').endswith('mm')
        assert list(map(float,doc.get('viewBox').split()))==[0,0,float(doc.get('width')[:-2]),float(doc.get('height')[:-2])]
        assert doc.find('.//*[@id="ruler50"]').get('d').endswith(' h50')
        assert not doc.findall('.//{*}script')
        images=doc.findall('.//{*}image')
        assert len(images)==len(sides)
        for image in images:
            assert math.isclose(float(image.get('width')),w,abs_tol=1e-6)
            assert math.isclose(float(image.get('height')),h,abs_tol=1e-6)
            assert image.get('href').startswith('data:image/png;base64,')
            assert base64.b64decode(image.get('href').split(',')[1]).startswith(b'\x89PNG')
        rects=doc.findall('.//*[@class="hit"]')
        assert [float(r.get('width')) for r in rects]==[side for side in sides for _ in range(2)]
        assert all(r.get('width')==r.get('height') for r in rects)
        assert all(not v.lower().startswith(('http:','https:','file:')) for x in doc.iter() for v in x.attrib.values())
        return doc
    p.goto((demos/'scale.html').as_uri())
    expect(el('scale')).to_be_visible()
    expect(el('scaleDensity')).to_contain_text('127.0 PPI')
    expect(el('scaleTip')).to_contain_text('示例尺寸')
    expect(el('scaleConclusion')).to_contain_text('45.72 mm')
    expect(el('scaleConclusion')).to_contain_text('30.00 mm')
    # Tap the actual LVGL hit square on the magnified canvas.
    canvas=p.locator('#scaleCards canvas').first
    xy=canvas.evaluate("""c=>{
        const z=scaleView.parts[0].data.zones.find(q=>q.id===3);
        return {x:(z.x+z.size/2)*c.clientWidth/c.width,y:(z.y+z.size/2)*c.clientHeight/c.height};
    }""")
    canvas.tap(position=xy)
    expect(p.locator('#scaleRows [data-id="3"]')).to_have_attribute('aria-pressed','true')
    p.locator('#scaleRows [data-id="7"]').tap()
    expect(el('scaleCards')).to_contain_text('4.20 mm')
    expect(el('scaleCards')).to_contain_text('6.40 mm')
    photo('scale')
    svg=save('scaleSvg','scale-round.svg')
    doc=check_svg(svg,32,32,[4.2,6.4])
    assert '示例尺寸' in ''.join(doc.itertext())
    with save('scaleCsv','scale-round.csv').open(encoding='ascii') as f:
        rows=list(csv.DictReader(f))
    assert len(rows)==12 and sum(int(r['below_threshold']) for r in rows)==5
    for r in rows:
        assert r['example']=='1' and r['required_px']=='30' and r['shape']=='round'
        assert math.isclose(float(r['side_mm']),.2*int(r['side_px']))
    # Give the exported SVG a separate offline page. Check the intrinsic
    # size in CSS pixels and actual rendering, not a simulated printer.
    viewer=Path(temp)/'viewer.html'
    viewer.write_text('<!doctype html><style>body{margin:0}</style><img src="'+svg.as_uri()+'">',encoding='utf8')
    proof=ctx.new_page()
    proof.goto(viewer.as_uri())
    im=proof.locator('img')
    assert im.evaluate('i=>Math.abs(i.naturalWidth-180*96/25.4)<1 && i.naturalHeight>700')
    im.screenshot(path=out/'scale-paper.png')
    proof.close()
    for w,h in [(320,670),(390,844),(844,390),(1024,780),(1320,880)]:
        fit(w,h)
        if w==390:photo('scale-mobile')
    el('scaleSpan').fill('29.999')
    expect(el('scaleTip')).to_contain_text('33 px')
    assert p.locator('#scaleRows [data-id="7"] span.low').count()==2
    el('scaleSpan').fill('30')
    assert p.locator('#scaleRows [data-id="7"] span.low').count()==1
    el('scaleSpan').fill('32')
    el('scaleGoal').fill('6.4')
    assert p.locator('#scaleRows [data-id="7"] span.low').count()==1
    el('scaleGoal').fill('6.4001')
    assert p.locator('#scaleRows [data-id="7"] span.low').count()==2
    el('scaleGoal').fill('6')
    for field,values,restore in [('scaleSpan',['','4.9','401','1e2','<script>','0x20'],'32'),('scaleGoal',['','0','31','-1','2a'],'6')]:
        for value in values:
            el(field).fill(value)
            expect(el('scaleResults')).to_be_hidden()
            expect(el('scaleCsv')).to_be_disabled()
            expect(el('scaleSvg')).to_be_disabled()
            expect(el(field)).to_have_attribute('aria-invalid','true')
        el(field).fill(restore)
        expect(el('scaleCsv')).to_be_enabled()
    el('scaleUnit').select_option('in')
    el('scaleSpan').fill('1,28')
    expect(el('scaleDensity')).to_contain_text('32.51 × 32.51 mm')
    expect(el('scaleDensity')).to_contain_text('125.0 PPI')
    expect(el('scaleTip')).not_to_contain_text('示例尺寸')
    el('scaleSpan').press('Escape')
    expect(el('scale')).to_be_hidden()
    expect(el('reach')).to_be_visible()
    # A live, modified trial must survive opening a fresh reference pair.
    el('largeScreen').press('Enter')
    expect(el('largeTime')).to_contain_text('松岬港')
    before=p.evaluate("[$('largeScreen').toDataURL(),$('standardScreen').toDataURL()]")
    hit('reachScale')
    expect(el('scaleUnit')).to_have_value('in')
    expect(el('scaleSpan')).to_have_value('1.28')
    assert p.evaluate("scaleView.parts[1].canvas.toDataURL()!==$('largeScreen').toDataURL()")
    hit('scaleClose')
    assert p.evaluate("[$('largeScreen').toDataURL(),$('standardScreen').toDataURL()]")==before
    print('Round geometry, SVG, 50 mm ruler, CSV, threshold edges, invalid inputs and trial isolation passed.')

    el('reachSize').select_option(label='横屏 · 320 × 240')
    hit('reachScale')
    expect(el('scaleSpan')).to_have_value('48')
    expect(el('scaleTip')).to_contain_text('示例尺寸')
    el('scaleUnit').select_option('in')
    el('scaleSpan').fill('2.5')
    expect(el('scaleDensity')).to_contain_text('50.80 × 38.10 mm')
    expect(el('scaleDensity')).to_contain_text('160.0 PPI')
    for _ in range(3):
        el('scaleUnit').select_option('mm')
        expect(el('scaleSpan')).to_have_value('50.8')
        el('scaleUnit').select_option('in')
    assert math.isclose(p.evaluate('scaleView.metrics.width'),50.8)
    fit(320,680)
    fit(1320,880)
    el('scaleUnit').select_option('mm')
    el('scaleSpan').fill('100')
    wide=ET.parse(save('scaleSvg','wide.svg')).getroot()
    images=wide.findall('.//{*}image')
    assert len(images)==2 and float(images[0].get('y'))+75<float(images[1].get('y'))
    assert all(float(im.get('width'))==100 and float(im.get('height'))==75 for im in images)
    hit('scaleClose')
    # Compare the live report with the existing raw C hit maps for all presets.
    assert p.evaluate("""()=>{
        const pick=$('reachSize');
        if(pick.options.length!==33)return false;
        for(let i=0;i<33;i++){
            pick.selectedIndex=i;pick.onchange();$('reachScale').click();
            const {d,parts,metrics:s}=scaleView;
            if(parts.length!==2||s.pitch<=0||Math.abs(s.height*d.w-s.width*d.h)>1e-7)return false;
            for(const [j,part] of parts.entries()){
                for(const z of part.data.zones){
                    const b=$('scaleRows').querySelector('[data-id="'+z.id+'"]');
                    if(!b||b.children[j+1].textContent!==(s.width/d.w*z.size).toFixed(2))return false;
                    if(b.children[j+1].classList.contains('low')!==(s.width*z.size+1e-8<s.goal*d.w))return false;
                }
            }
            $('scaleClose').click();
        }
        return true;
    }""")
    print('Repeated conversion, 320 px viewport, stacked print layout and all 33 live reference pairs passed.')
    hit('reachBack')
    for mode in (2,1,3,4,0):
        el('view').select_option(str(mode))
        expect(el('zip')).to_be_enabled(timeout=30000)
        if mode==2: p.locator('#filters button').last.click()
        expect(el('zip')).to_be_enabled(timeout=30000)
        p.locator('.tile').first.click()
        hit('showTargets')
        if mode==2:p.locator('#zoneList [data-zone="9"]').tap()
        snapshot=p.evaluate("[selected,highlight,probe,$('native').toDataURL(),$('overlay').toDataURL()]")
        hit('zoneScale')
        assert p.locator('.physicalCard').count()==1
        assert el('scaleRows').locator('button').count()==el('zoneList').locator('button').count()
        if mode==2:
            expect(el('scaleCards')).to_contain_text('亮度环')
            el('scaleSpan').fill('38')
            p.mouse.move(6,6)
            photo('scale-light')
            with save('scaleCsv','scale-light.csv').open(encoding='ascii') as f:light=list(csv.DictReader(f))
            assert {r['target'] for r in light}=={'power','brightness','kelvin'}
            assert all(r['example']=='0' and float(r['width_mm'])==38 for r in light)
            radius=p.evaluate("scaleView.parts[0].data.zones.find(z=>z.id===9).size*scaleView.metrics.pitch")
            check_svg(save('scaleSvg','scale-light.svg'),38,38,[round(radius,6)])
        el('scaleSpan').press('ArrowRight')
        el('scaleSpan').press('Escape')
        expect(el('scale')).to_be_hidden()
        expect(el('detail')).to_be_visible()
        assert p.evaluate("[selected,highlight,probe,$('native').toDataURL(),$('overlay').toDataURL()]")==snapshot
        hit('return')
        expect(el('detail')).to_be_hidden()
    print('All five atlas scenes passed. Native canvas, selected position and overlay preserved.')
    p.goto(sim.as_uri())
    p.evaluate('set(1062,60,0,0)')
    hit('touchCompare')
    f=p.frame_locator('#atlasFrame')
    before=p.evaluate('readProject()')
    f.locator('#reachScale').click()
    f.locator('#scaleSpan').fill('67')
    with p.expect_download() as dl:f.locator('#scaleCsv').click()
    dl.value.save_as(out/'embedded.csv')
    with (out/'embedded.csv').open(encoding='ascii') as file:
        assert all(float(r['width_mm'])==67 for r in csv.DictReader(file))
    f.locator('#scaleSpan').press('Escape')
    expect(f.locator('#scale')).to_be_hidden()
    expect(f.locator('#reach')).to_be_visible()
    f.locator('#reachBack').click()
    f.locator('#close').click()
    expect(el('atlas')).to_be_hidden()
    assert p.evaluate('readProject()')==before
    assert not errors,errors
    print('Embedded measurements, download, Escape, project isolation and offline operation passed.')
    browser.close()
