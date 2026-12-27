"""Decode only still product photos; strip personal metadata before sending."""
from PIL import Image, ImageOps
import sys
from pathlib import Path
import io

raw=sys.stdin.buffer.read(6*1024**2+1)
with Image.open(io.BytesIO(raw), formats=['JPEG','PNG','WEBP']) as im:
    if min(im.size)<128 or max(im.size)>5000 or getattr(im,'n_frames',1)!=1:
        sys.exit(2)
    photo=ImageOps.exif_transpose(im).convert('RGBA')
    bg=Image.new('RGB',photo.size,'white')
    bg.paste(photo,mask=photo.getchannel('A'))
    bg.thumbnail((2048,2048),Image.Resampling.LANCZOS)
    if min(bg.size)<128:
        sys.exit(2)
    bg.save(Path(sys.argv[1]),format='JPEG',quality=95,optimize=True)
