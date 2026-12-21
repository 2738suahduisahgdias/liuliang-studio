'use strict';
// No network. Only the mode is on the command line. Keys and QR content are
// short-lived binary input on stdin and are never put in files or diagnostic text.
const fs = require('node:fs');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

function pngChunk(name, data) {
  const type = Buffer.from(name, 'ascii');
  const header = Buffer.alloc(4), check = Buffer.alloc(4);
  header.writeUInt32BE(data.length);
  check.writeUInt32BE(zlib.crc32(Buffer.concat([type, data])));
  return Buffer.concat([header, type, data, check]);
}

function qrPng(bytes) {
  const candidates = [
    'qrcode-terminal/vendor/QRCode'
  ];
  let QRCode;
  for (const name of candidates) {
    try { QRCode = require(name); break; } catch {}
  }
  if (!QRCode) throw new Error();
  const qr = new QRCode(-1, 0); // M, automatic version
  qr.addData(bytes.toString('latin1'));
  qr.make();
  const count = qr.getModuleCount(), unit = 8, size = (count + 8) * unit;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  const data = Buffer.alloc(size * (size + 1), 255);
  for (let y = 0; y < size; y++) data[y * (size + 1)] = 0;
  for (let y = 0; y < count; y++) {
    for (let x = 0; x < count; x++) {
      if (!qr.isDark(y, x)) continue;
      for (let i = 0; i < unit; i++) {
        const start = ((y + 4) * unit + i) * (size + 1) + 1 + (x + 4) * unit;
        data.fill(0, start, start + unit);
      }
    }
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'),
    pngChunk('IHDR', header), pngChunk('IDAT', zlib.deflateSync(data)), pngChunk('IEND', Buffer.alloc(0))]);
}

try {
  const input = fs.readFileSync(0);
  if (process.argv[2] === 'qr') {
    process.stdout.write(qrPng(input));
  } else if (process.argv[2] === 'media') {
    // Same wire format as @tencent-weixin/openclaw-weixin src/cdn/aes-ecb.ts.
    const decipher = crypto.createDecipheriv('aes-128-ecb', input.subarray(0, 16), null);
    const output = decipher.update(input.subarray(16));
    const tail = decipher.final();
    process.stdout.write(output);
    process.stdout.write(tail);
  } else process.exitCode = 1;
} catch { process.exitCode = 1; }
