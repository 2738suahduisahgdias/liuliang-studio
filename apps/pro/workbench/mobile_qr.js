// Core Image ships with macOS. Return QR modules to the local PNG renderer.
ObjC.import('CoreImage');
ObjC.import('AppKit');
function run(args) {
  const filter = $.CIFilter.filterWithName('CIQRCodeGenerator');
  filter.setValueForKey($(args[0]).dataUsingEncoding($.NSUTF8StringEncoding), 'inputMessage');
  const rep = $.NSCIImageRep.imageRepWithCIImage(filter.outputImage);
  const image = $.NSImage.alloc.initWithSize(rep.size);
  image.addRepresentation(rep);
  const pixels = $.NSBitmapImageRep.imageRepWithData(image.TIFFRepresentation);
  const rows = [];
  for (let y = 0; y < pixels.pixelsHigh; y++) {
    let row = '';
    for (let x = 0; x < pixels.pixelsWide; x++) {
      const color = pixels.colorAtXY(x,y).colorUsingColorSpace($.NSColorSpace.deviceRGBColorSpace);
      row += color.redComponent < .5 && color.alphaComponent > .5 ? '1' : '0';
    }
    rows.push(row);
  }
  return rows.join('\n');
}
