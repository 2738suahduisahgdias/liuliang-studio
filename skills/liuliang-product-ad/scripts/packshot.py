#!/usr/bin/env python3
"""Turn a flat front label into a silent, frame-exact studio shot."""
import argparse
import json
import os
from pathlib import Path
import re
import shutil
import hashlib
import subprocess as sp
import tempfile


def run():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--shape', required=True, choices=['jar', 'box'])
    p.add_argument('--label', type=Path, required=True, help='Flat PNG, JPEG or WebP artwork')
    p.add_argument('--out', type=Path, required=True)
    p.add_argument('--size', default='1920x1080')
    p.add_argument('--fps', type=int, default=24)
    p.add_argument('--frames', type=int, required=True)
    p.add_argument('--aspect', type=float, help='Object height / width')
    p.add_argument('--depth', type=float, help='Box depth / width')
    p.add_argument('--body', default='30243F')
    p.add_argument('--cap', help='Jar cap color, defaults to body')
    p.add_argument('--background', default='29223A')
    p.add_argument('--start-angle', type=float, default=-32)
    p.add_argument('--end-angle', type=float, default=0)
    p.add_argument('--start-zoom', type=float, default=1.06)
    p.add_argument('--end-zoom', type=float, default=1.0)
    a = p.parse_args()
    if not re.fullmatch(r'\d{2,4}x\d{2,4}', a.size):
        p.error('--size must be WIDTHxHEIGHT')
    w,h = map(int,a.size.split('x'))
    if min(w,h) < 64 or max(w,h)>4096 or w%2 or h%2:
        p.error('Use even dimensions between 64 and 4096')
    if not 1 <= a.fps <= 120 or not 1 <= a.frames <= 120*a.fps:
        p.error('Use 1–120 fps and 1 frame to 120 seconds')
    jar = a.shape == 'jar'
    if (jar and a.depth is not None) or (not jar and a.cap is not None):
        p.error('--depth is for boxes and --cap is for jars')
    aspect = a.aspect if a.aspect is not None else (1 if jar else 1.4)
    depth = a.depth if a.depth is not None else (1 if jar else .45)
    if not .4 <= aspect <= 3 or not .1 <= depth <= 1.4:
        p.error('Use --aspect 0.4–3 and --depth 0.1–1.4')
    if not all(-80 <= v <= 80 for v in (a.start_angle,a.end_angle)):
        p.error('The unlabeled back is not modeled. Keep angles between -80 and 80')
    if not all(.5 <= v <= 2.5 for v in (a.start_zoom,a.end_zoom)):
        p.error('Use zoom 0.5–2.5')
    colors = [a.body, a.cap or a.body, a.background]
    if any(not re.fullmatch('#?[0-9a-fA-F]{6}', c) for c in colors):
        p.error('Use six hexadecimal digits per color')
    out = a.out.absolute()
    if out.suffix.lower()!='.mp4' or out.is_symlink() or out.exists():
        p.error('Choose a new .mp4 output')
    if not a.label.is_file():
        p.error('Missing local label file')
    with a.label.open('rb') as f:
        magic=f.read(12)
    decoder = ('png' if magic.startswith(b'\x89PNG\r\n\x1a\n') else
               'jpeg' if magic.startswith(b'\xff\xd8') else
               'webp' if magic[:4]==b'RIFF' and magic[8:]==b'WEBP' else None)
    if not decoder:
        p.error('Use a PNG, JPEG or WebP file')
    cc=os.getenv('LL_ZIG') or shutil.which('c++') or shutil.which('clang++')
    if not cc or not all(shutil.which(s) for s in ['ffmpeg','ffprobe']):
        p.error('Needs c++ (C++17), ffmpeg and ffprobe on PATH')
    ff=['ffmpeg','-nostdin','-v','error','-n']
    probe=['ffprobe','-v','error','-select_streams','v:0','-of','json']
    art=a.label.resolve()
    info=json.loads(sp.check_output(probe+['-f',decoder+'_pipe',
        '-show_entries','stream=width,height',str(art)]))['streams'][0]
    tw,th=info['width'],info['height']
    if min(tw,th)<2 or tw*th>50000000:
        p.error('Label must be at least 2x2 and no more than 50 megapixels')
    out.parent.mkdir(parents=True, exist_ok=True)
    cpp_src=Path(__file__).with_suffix('.cpp')
    cache_dir=Path.home()/'.cache'/'liuliang-product-ad'
    cache_dir.mkdir(parents=True,exist_ok=True)
    cpp_hash=hashlib.sha256(cpp_src.read_bytes()).hexdigest()[:16]
    exe=cache_dir/f'pack-{cpp_hash}'
    if not exe.is_file():
        tmp_exe=cache_dir/f'.pack-{os.getpid()}'
        sp.run([cc,*(['c++'] if os.getenv('LL_ZIG') else []),'-O3','-std=c++17','-pthread',str(cpp_src),'-o',str(tmp_exe)],check=True)
        tmp_exe.replace(exe)
    with tempfile.TemporaryDirectory(prefix='.pack-',dir=out.parent) as folder:
        root=Path(folder)
        raw,clip=root/'art.rgba',root/'shot.mp4'
        sp.run(ff+['-noautorotate','-f',decoder+'_pipe','-i',str(art),
                   '-frames:v','1','-pix_fmt','rgba','-f','rawvideo',str(raw)],check=True)
        if raw.stat().st_size!=tw*th*4:
            raise ValueError('Invalid label dimensions')
        args=[exe,a.shape,w,h,a.frames,tw,th,aspect,depth,
              a.start_angle,a.end_angle,a.start_zoom,a.end_zoom,
              *(c.lstrip('#') for c in colors)]
        with raw.open('rb') as source, sp.Popen(list(map(str,args)),stdin=source,stdout=sp.PIPE) as stage:
            try:
                sp.run(ff+['-f','rawvideo','-s',a.size,'-pix_fmt','rgb24','-framerate',str(a.fps),
                    '-i','pipe:0','-an','-vf','scale=out_color_matrix=bt709,format=yuv420p,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
                    '-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',
                    '-c:v','libx264','-preset','fast','-crf','15','-movflags','+faststart',str(clip)],
                    stdin=stage.stdout,check=True)
            finally:
                stage.stdout.close()
            if stage.wait():
                raise RuntimeError('Renderer failed')
        check=json.loads(sp.check_output(probe+['-count_frames','-show_entries',
            'stream=width,height,nb_read_frames,avg_frame_rate',str(clip)]))['streams'][0]
        if (check['width'],check['height'],int(check['nb_read_frames']),check['avg_frame_rate']) != (w,h,a.frames,f'{a.fps}/1'):
            raise ValueError('Frame count, size or rate mismatch')
        try:
            os.link(clip,out)
        except OSError:
            with clip.open('rb') as s_fp, out.open('xb') as d_fp:
                shutil.copyfileobj(s_fp, d_fp, 1024*1024)
        print(json.dumps(dict(out=str(out),**check),ensure_ascii=False))


if __name__=='__main__':
    try:
        run()
    except (OSError, sp.CalledProcessError, ValueError, IndexError, KeyError, RuntimeError) as exc:
        raise SystemExit(str(exc))
