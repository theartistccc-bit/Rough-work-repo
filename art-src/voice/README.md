# Voice recordings

- `raw/` the recordings as received, named by line ID (data/dialogue.json).
- `clean/` ready for the game: mono, noise reduced, loudness evened to -18 LUFS.

Ekanem's lines were recorded by a roadside, so they are cleaned with:

    ffmpeg -i raw/<id>.aac -ac 1 -af "highpass=f=90,arnndn=m=sh.rnnn:mix=0.9,afftdn=nr=10:nf=-45,loudnorm=I=-18:TP=-2:LRA=9" -ar 44100 -c:a aac -b:a 128k clean/<id>.m4a

`sh.rnnn` is the free "somnolent-hogwash" RNNoise speech model (GregorR/rnnoise-models).
Clean recordings only need the loudnorm step, so every voice plays at the same level.

In the game: copy a clean file to `assets/voice/<id>.m4a` and add `"voice": "voice/<id>.m4a"` to that line in data/dialogue.json.

Game level: the files in `assets/voice/` are the clean files made louder for play:

    ffmpeg -i clean/<id>.m4a -ac 1 -af "acompressor=threshold=-24dB:ratio=3:attack=5:release=120:makeup=2,loudnorm=I=-14:TP=-1:LRA=7" -ar 44100 -c:a aac -b:a 128k ../../assets/voice/<id>.m4a

## Lip sync

`make_lips.py` runs Rhubarb Lip Sync on every voice line and writes `<line>.lips.json` beside it
(mouth shapes over time). Re-run it whenever a voice file changes:

    RHUBARB=/path/to/rhubarb python3 art-src/voice/make_lips.py
