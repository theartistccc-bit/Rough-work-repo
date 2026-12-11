"""Makes the mouth-shape timeline for each voice line (assets/voice/<line>.lips.json) with Rhubarb Lip Sync.

Run:  RHUBARB=/path/to/rhubarb python3 art-src/voice/make_lips.py
Rhubarb (free, MIT): https://github.com/DanielSWolf/rhubarb-lip-sync/releases  (Linux zip, ~90 MB; not kept in the repo)
The English line text from data/dialogue.json is passed as a hint, which helps it place the sounds.
Output: {"cues": [[start_seconds, shape], ...]} with shapes A-H and X (rest), Rhubarb's standard set.
"""
import json
import os
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RH = os.environ.get('RHUBARB', 'rhubarb')
D = json.loads((ROOT / 'data' / 'dialogue.json').read_text())

for line_id, l in D['lines'].items():
    v = l.get('voice')
    if not v: continue
    src = ROOT / 'assets' / v
    if not src.exists(): continue
    out = src.with_name(src.name.replace('.m4a', '.lips.json'))
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / 'a.wav'
        txt = Path(tmp) / 'a.txt'
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(src), '-ar', '16000', '-ac', '1', str(wav)], check=True)
        txt.write_text(l.get('en') or '')
        res = subprocess.run([RH, '-q', '-f', 'json', '-r', 'phonetic', '-d', str(txt), str(wav)],
                             check=True, capture_output=True, text=True)
    cues = [[round(c['start'], 2), c['value']] for c in json.loads(res.stdout)['mouthCues']]
    out.write_text(json.dumps({'cues': cues}, separators=(',', ':')))
    print(line_id, len(cues), 'cues ->', out.name)
