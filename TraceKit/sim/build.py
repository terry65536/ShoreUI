# SPDX-License-Identifier: MIT
"""Assemble the offline TraceKit page using only the Python standard library."""
import sys,base64,json
from pathlib import Path
sim=Path(__file__).resolve().parent
root=sim.parent
def read(path):
    return path.read_text(encoding='utf8')
def inline(value):
    return json.dumps(value,ensure_ascii=False).replace('<','\\u003c')
def b64(data):
    return base64.b64encode(data).decode('ascii')
def assemble(wasm):
    css='\n'.join(read(sim/s) for s in ('filter.css','trace.css','press.css','tune.css','guide.css','sweep.css'))
    code='\n'.join(read(sim/s) for s in ('filter.js','protocol.js','trial.js','score.js','press.js','tune.js',
                                       'guide.js','sweep-model.js','sweep.js','trace.js'))
    licenses='\n\n'.join(read(p) for p in sorted((root/'licenses').glob('*.txt'))+[root/'LICENSE'])
    page=read(sim/'filter.html')
    fields={'@@TUNE_VIEW@@':read(sim/'tune.html'),'@@PRESS_VIEW@@':read(sim/'press.html'),
            '@@GUIDE_VIEW@@':read(sim/'guide.html'),
            '@@SWEEP_VIEW@@':read(sim/'sweep.html'),
            '@@STYLE@@':css,'@@SCRIPT@@':code,'@@PIXELS@@':read(sim/'pixels.js'),
            '@@SWEEP_DEMO@@':inline(read(root/'examples/data/sweep.log')),
            '@@MARKS@@':inline(read(root/'examples/data/calibration.json')),
            '@@SIZES@@':inline(json.loads(read(sim/'sizes.json'))),
            '__FILTER_INIT__':inline(dict(screen=[240,240,1],theme=0)),
            '__FILTER_BYTES__':b64(wasm.read_bytes()),'__FILTER_LEGAL__':b64(licenses.encode()),
            '@@RECORDS@@':inline(read(root/'examples/data/sample.log'))}
    for key,val in fields.items():
        if page.count(key)!=1:
            raise ValueError(key)
        page=page.replace(key,val)
    return page
if __name__=='__main__':
    wasm=Path(sys.argv[1]) if len(sys.argv)>1 else sim/'shore.wasm'
    dest=Path(sys.argv[2]) if len(sys.argv)>2 else root/'TraceKit.html'
    dest.write_bytes(assemble(wasm).encode('utf8'))
    print(dest.name,dest.stat().st_size,'bytes')
