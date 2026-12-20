"""Build a self-contained WASM simulator with Zig 0.14.1 and LVGL 9.6."""
import sys, subprocess, base64, html as markup
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sim = root/'sim'
lv = Path(sys.argv[1]).resolve()
build = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else root/'build'
build.mkdir(exist_ok=True, parents=True)
src = lv/'src'
groups = ['core/**','display','draw','draw/convert','draw/sw','draw/sw/blend','draw/snapshot',
          'misc/**','tick','logging','debugging/**','fs/**','stdlib','stdlib/clib','image/**',
          'font/fmt_txt','indev','layouts','libs/bin_decoder','libs/rle','osal','themes','widgets/image']
files = [src/'lv_init.c',src/'font/lv_font.c',src/'font/lv_font_montserrat_14.c']
for group in groups:
    files.extend(sorted(src.glob(group+'/*.c')))
files += sorted((root/'src').rglob('*.c')) + [sim/'host.c']
args = ['-target','wasm32-wasi','-mexec-model=reactor','-O2','-DNDEBUG','-s',
        '-DLV_CONF_INCLUDE_SIMPLE','-DLV_LVGL_H_INCLUDE_SIMPLE','-DSHORE_SIM_SNAPSHOT','-std=gnu11',
        '-I'+str(lv),'-I'+str(lv/'include'),'-I'+str(sim),'-I'+str(root/'include'),
        '-I'+str(root/'src'),'-Wl,--export-dynamic','-Wl,--export-memory',
        '-Wl,-z,stack-size=262144','-o','shore.wasm'] + [str(f) for f in files]
rsp = build/'cc.rsp'
rsp.write_text('\n'.join('"'+a.replace('\\','/')+'"' for a in args),encoding='utf8')
subprocess.run(['zig','cc','@cc.rsp'], cwd=build,check=True)
wasm = (build/'shore.wasm').read_bytes()
import json,re
device = (sim/'device.js').read_text(encoding='utf8')
player = (sim/'player.html').read_text(encoding='utf8').replace('@@DEVICE@@',device)
player = player.replace('@@FEED_CSS@@',(sim/'feed.css').read_text(encoding='utf8'))
player = player.replace('@@FEED_JS@@',(sim/'feed.js').read_text(encoding='utf8'))
sample = (root/'examples/data/feed.csv').read_text(encoding='utf8')
player = player.replace('@@FEED_CSV@@',json.dumps(sample).replace('<','\\u003c'))
page = (sim/'index.html').read_text(encoding='utf8')
presets = json.loads(re.search(r"const profiles=(.*);",page)[1])
ruler = (sim/'ruler.html').read_text(encoding='utf8')
ruler = ruler.replace('@@STYLE@@',(sim/'ruler.css').read_text(encoding='utf8'))
ruler = ruler.replace('@@SCRIPT@@',(sim/'ruler.js').read_text(encoding='utf8'))
ruler = ruler.replace('@@SIZES@@',json.dumps(presets))
ruler = ruler.replace('@@PIXELS@@',device[device.index('function rgb565Pixels'):device.index('function blitDevice')])
page = page.replace('@@RULER@@',json.dumps(ruler,ensure_ascii=False).replace('<','\\u003c'))
countdown = (sim/'countdown.html').read_text(encoding='utf8')
countdown = countdown.replace('@@STYLE@@',(sim/'ruler.css').read_text(encoding='utf8')+'\n'+(sim/'countdown.css').read_text(encoding='utf8'))
countdown = countdown.replace('@@SCRIPT@@',(sim/'countdown.js').read_text(encoding='utf8'))
countdown = countdown.replace('@@SIZES@@',json.dumps(presets))
countdown = countdown.replace('@@PIXELS@@',device[device.index('function rgb565Pixels'):device.index('function blitDevice')])
page = page.replace('@@COUNTDOWN@@',json.dumps(countdown,ensure_ascii=False).replace('<','\\u003c'))
picker = (sim/'picker.html').read_text(encoding='utf8')
picker = picker.replace('@@STYLE@@',(sim/'ruler.css').read_text(encoding='utf8')+'\n'+(sim/'picker.css').read_text(encoding='utf8'))
picker = picker.replace('@@SCRIPT@@',(sim/'picker.js').read_text(encoding='utf8'))
picker = picker.replace('@@SIZES@@',json.dumps(presets))
picker = picker.replace('@@PIXELS@@',device[device.index('function rgb565Pixels'):device.index('function blitDevice')])
page = page.replace('@@PICKER@@',json.dumps(picker,ensure_ascii=False).replace('<','\\u003c'))
studio = (sim/'palette.html').read_text(encoding='utf8')
studio = studio.replace('@@STYLE@@',(sim/'palette.css').read_text(encoding='utf8'))
studio = studio.replace('@@SCRIPT@@',(sim/'palette.js').read_text(encoding='utf8'))
studio = studio.replace('@@SIZES@@',json.dumps(presets))
studio = studio.replace('@@PIXELS@@',device[device.index('function rgb565Pixels'):device.index('function blitDevice')])
page = page.replace('@@PALETTE@@',json.dumps(studio,ensure_ascii=False).replace('<','\\u003c'))
lab = (sim/'filter.html').read_text(encoding='utf8')
lab = lab.replace('@@STYLE@@',(sim/'filter.css').read_text(encoding='utf8'))
lab = lab.replace('@@SCRIPT@@',(sim/'filter.js').read_text(encoding='utf8'))
lab = lab.replace('@@SIZES@@',json.dumps(presets))
lab = lab.replace('@@PIXELS@@',device[device.index('function rgb565Pixels'):device.index('function blitDevice')])
page = page.replace('@@FILTER@@',json.dumps(lab,ensure_ascii=False).replace('<','\\u003c'))
page = page.replace('@@DEVICE@@',device)
page = page.replace('@@DESK@@',(sim/'desk.js').read_text(encoding='utf8'))
page = page.replace('@@PROJECT@@',(sim/'project.js').read_text(encoding='utf8'))
page = page.replace('@@PROJECT_CSS@@',(sim/'project.css').read_text(encoding='utf8'))
page = page.replace('@@PLAYER@@',json.dumps(player,ensure_ascii=False).replace('<','\\u003c'))
page = page.replace('@@METER@@',(sim/'meter.js').read_text(encoding='utf8'))
page = page.replace('@@LIGHT@@',(sim/'light.js').read_text(encoding='utf8'))
page = page.replace('@@LIGHT_CSS@@',(sim/'light.css').read_text(encoding='utf8'))
page = page.replace('@@PANEL@@',(sim/'panel.js').read_text(encoding='utf8'))
page = page.replace('@@MULTISCREEN@@',(sim/'multiscreen.js').read_text(encoding='utf8'))
page = page.replace('@@MULTISCREEN_CSS@@',(sim/'multiscreen.css').read_text(encoding='utf8'))
atlas = (sim/'atlas.html.in').read_text(encoding='utf8')
atlas = atlas.replace('@@STYLE@@','\n'.join((sim/f).read_text(encoding='utf8') for f in ('atlas.css','reach.css','scale.css')))
atlas = atlas.replace('@@REACH_PAGE@@',(sim/'reach.html.in').read_text(encoding='utf8'))
atlas = atlas.replace('@@SCALE_PAGE@@',(sim/'scale.html.in').read_text(encoding='utf8'))
atlas = atlas.replace('@@SCALE_JS@@',(sim/'scale.js').read_text(encoding='utf8'))
atlas = atlas.replace('@@REACH_JS@@',(sim/'reach.js').read_text(encoding='utf8'))
atlas = atlas.replace('@@SCRIPT@@',(sim/'atlas.js').read_text(encoding='utf8'))
atlas = atlas.replace('@@DEVICE@@',device)
atlas = atlas.replace('@@TARGETS@@',(sim/'targets.js').read_text(encoding='utf8'))
page = page.replace('@@ATLAS_TEMPLATE@@',json.dumps(atlas,ensure_ascii=False).replace('<','\\u003c'))
page = page.replace('@@ATLAS_LINK@@',(sim/'atlas-link.js').read_text(encoding='utf8'))
licenses = '\n\n'.join(f.read_text(encoding='utf8') for f in sorted((root/'licenses').glob('*.txt'))+[root/'LICENSE'])
html = page.replace('@@WASM@@',base64.b64encode(wasm).decode()).replace('@@LICENSES@@',markup.escape(licenses))
(build/'ShoreUI.html').write_text(html, encoding='utf8')
initial = dict(screen=[480,320,0],theme=0,mode=0,lo=160,hi=320,step=5,value=235,decimals=1)
demo = ruler.replace('__RULER_INIT__',json.dumps(initial)).replace('__RULER_BYTES__',base64.b64encode(wasm).decode())
demo = demo.replace('__RULER_LEGAL__',base64.b64encode(licenses.encode()).decode())
(build/'ruler.html').write_text(demo,encoding='utf8')
keypad = dict(initial,mode=2,lo=-4800,hi=600,step=5,value=-1230,decimals=2,open=True)
(build/'keypad.html').write_text(demo.replace(json.dumps(initial),json.dumps(keypad),1),encoding='utf8')
palette = dict(screen=[480,320,0],theme=0,hsv=[1720,704,918],slots=[0xff886b,0xffd07e,0x50e5cf,0xb19dff])
picker = picker.replace('__PICKER_INIT__',json.dumps(palette)).replace('__PICKER_BYTES__',base64.b64encode(wasm).decode())
picker = picker.replace('__PICKER_LEGAL__',base64.b64encode(licenses.encode()).decode())
(build/'picker.html').write_text(picker,encoding='utf8')
countdown = countdown.replace('__COUNTDOWN_INIT__',json.dumps(dict(screen=[240,240,1],theme=0,seconds=1500)))
countdown = countdown.replace('__COUNTDOWN_BYTES__',base64.b64encode(wasm).decode())
countdown = countdown.replace('__COUNTDOWN_LEGAL__',base64.b64encode(licenses.encode()).decode())
(build/'countdown.html').write_text(countdown,encoding='utf8')
lab = lab.replace('__FILTER_INIT__',json.dumps(dict(screen=[240,240,1],theme=0)))
lab = lab.replace('__FILTER_BYTES__',base64.b64encode(wasm).decode())
lab = lab.replace('__FILTER_LEGAL__',base64.b64encode(licenses.encode()).decode())
(build/'filter.html').write_text(lab,encoding='utf8')
scheme = dict(colors=[0x171932,0xf4f3ff,0xa49dff,0xffb882],screens=[[0,480,272,0],[1,320,170,0],[2,240,240,1]])
studio = studio.replace('__PALETTE_INIT__',json.dumps(scheme)).replace('__PALETTE_BYTES__',base64.b64encode(wasm).decode())
studio = studio.replace('__PALETTE_LEGAL__',base64.b64encode(licenses.encode()).decode())
(build/'palette.html').write_text(studio,encoding='utf8')
samples=json.loads((root/'examples/projects/themed.shore.json').read_text(encoding='utf8'))
coast=dict(samples['coast'],minute=1062,playing=False)
meter=dict(samples['meter']['histories']['temperature'],kind=0,theme=0)
scene_list=[dict(view='coast',state=coast),
            dict(view='meter',state=meter,palette=samples['palette']),
            dict(view='light',state=dict(samples['light'],theme=0)),
            dict(view='coast',state=dict(coast,minute=1320,bay=1,panorama=True)),
            dict(view='coast',state=coast,editTime=True,palette=samples['palette'])]
for i,scene in enumerate(scene_list):
    scene['title']=['潮汐仪表','温度曲线','灯光调节','全景时钟','滚轮调时'][i]
catalog=dict(scenes=scene_list,sizes=presets,defaults=list(map(len,presets)))
atlas=atlas.replace('__ATLAS_WASM__',base64.b64encode(wasm).decode())
atlas=atlas.replace('__ATLAS_LEGAL__',base64.b64encode(licenses.encode()).decode())
for name in ('atlas','reach','scale','light-reach'):
    seed = base64.b64encode(json.dumps(dict(catalog,reach=name!='atlas',measure=name=='scale',lamp=name=='light-reach')).encode()).decode()
    demo = atlas.replace('__ATLAS_SEED__',seed)
    if name=='reach':
        demo=demo.replace('<title>ShoreUI · 屏型总览</title>', '<title>ShoreUI · 大触区对照</title>')
    if name=='scale':
        demo=demo.replace('<title>ShoreUI · 屏型总览</title>', '<title>ShoreUI · 实物尺寸</title>')
    if name=='light-reach':
        demo=demo.replace('<title>ShoreUI · 屏型总览</title>', '<title>ShoreUI · 灯光触区对照</title>')
    (build/(name+'.html')).write_text(demo,encoding='utf8')
print(f'{len(wasm):,} bytes of WebAssembly -> {build/"ShoreUI.html"}')
