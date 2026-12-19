"""Install only verified public model weights into the application."""
from pathlib import Path
import hashlib, subprocess, tempfile, os
D=Path(__file__).resolve().parent
clip='https://huggingface.co/Xenova/chinese-clip-vit-base-patch16/resolve/f26904860903e70e050b8f48255e5f48401816e9/'
zoo='https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/'
assets={
 'onnx/model_quantized.onnx':'a2c2849329eafb24100acec5a9421a39f8cb445296444c5c98855b69e5e7a751',
 'tokenizer.json':'7dfbf1966ebf99d471c3796e9b457329d2b2182b817e144f1e904b957745c839',
 'preprocessor_config.json':'61a78fdd2c7ac17b54b6190c0f4cb23423192c535003d52528d01e318a47608b',
 'face_detection_yunet/face_detection_yunet_2023mar.onnx':'8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4',
 'face_recognition_sface/face_recognition_sface_2021dec.onnx':'0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79'}
def digest(p):
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def download(url,p,expected):
 p.parent.mkdir(parents=True,exist_ok=True)
 if p.is_file() and digest(p)==expected:return
 print('下载并校验',p.name,flush=True)
 with tempfile.TemporaryDirectory(dir=p.parent) as tmp:
  target=Path(tmp)/'download'
  subprocess.run(['curl','--proto','=https','-fsSL','--retry','3','--max-time','900','-o',str(target),url],check=True)
  if digest(target)!=expected:raise ValueError('校验失败 '+p.name)
  target.replace(p)
if __name__=='__main__':
 for name,expected in assets.items():
  face=name.startswith('face_')
  p=(D/'D06/models' if face else D.parent/'镜寻/models')/Path(name).name
  download((zoo if face else clip)+name,p,expected)
  if face:p.with_suffix('.onnx.ref').write_text(expected)
if __name__=='__main__':
 download('https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base.bin',D/'D06/models/ggml-base.bin','60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe')
