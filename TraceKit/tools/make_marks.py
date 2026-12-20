# SPDX-License-Identifier: MIT
"""Build a reproducible, labelled set. These gestures are entirely synthetic."""
from pathlib import Path
import json, zlib
# Intent, last down, physical up, target (alternating rows in each split).
gestures=[
    ('short',160,190), ('short',260,290), ('short',400,430), ('short',460,490),
    ('long',580,615), ('long',660,690), ('long',780,810), ('long',920,955),
    ('short',300,335), ('short',440,475), ('long',520,750), ('long',700,735)]
blocks=[]
for i,(_,last,up) in enumerate(gestures):
    x,y=(427,28) if i%2 else (239,122)
    rows=list(range(0,last+1,20))
    body=f'ST1,B,480,320,0,2,24,{len(rows)},{up},0\n'
    for j,t in enumerate(rows):
        dx,dy=(0,0) if not j else ((j*7+i)%3-1,(j*5+i)%3-1)
        body+=f'ST1,P,{j},{t},{x+dx},{y+dy}\n'
    blocks.append(body+f'ST1,E,{zlib.crc32(body.encode()):08X}\n')
data={'format':'shore-press-marks/1','log':''.join(blocks),
      'labels':[{'intent':intent,'check':i>=8} for i,(intent,_,_) in enumerate(gestures)]}
path=Path(__file__).resolve().parents[1]/'examples/data/calibration.json'
path.write_bytes((json.dumps(data,indent=2)+'\n').encode())
print('Wrote',len(blocks),'synthetic gestures to',path.name)
