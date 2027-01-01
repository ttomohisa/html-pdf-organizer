const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const sourceOf = require('./helpers/function-source.cjs');
const targets = process.env.PDF_ORGANIZER_HTML ? [process.env.PDF_ORGANIZER_HTML] : ['src/index.template.html', 'pdf-organizer.html'];
const buffer = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAYAAACddGYaAAAAE0lEQVR4nGP8wCVXzwAFTAxIAAAmSgGbgBuJjwAAAABJRU5ErkJggg==','base64');
// Hand-sized Pillow fixtures: one animates the red IDAT image; the other's
// IDAT image is a separate poster and only its green and blue frames animate.
const animations = [
  'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAYAAACddGYaAAAACGFjVEwAAAACAAAAAPONk3AAAAAaZmNUTAAAAAAAAAADAAAAAgAAAAAAAAAAAAEABAAANShxUgAAABNJREFUeJxj/MAlV88ABUwMSAAAJkoBm4AbiY8AAAAaZmNUTAAAAAEAAAADAAAAAgAAAAAAAAAAAAEABAAArlubhgAAABdmZEFUAAAAAnicY2T4IPKfAQqYGJAAAC6EAgfeMWeBAAAAAElFTkSuQmCC',
  'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAYAAACddGYaAAAACGFjVEwAAAACAAAAAPONk3AAAAATSURBVHicY/zAJVfPAAVMDEgAACZKAZuAG4mPAAAAGmZjVEwAAAAAAAAAAwAAAAIAAAAAAAAAAAABAAQAADUocVIAAAAXZmRBVAAAAAF4nGNk+CDynwEKmBiQAAAuhAIHcZgqSwAAABpmY1RMAAAAAgAAAAMAAAACAAAAAAAAAAAAAQAEAADYvqK7AAAAF2ZkQVQAAAADeJxjZBD60MAABUwMSAAAIo4BhnyE3K8AAAAASUVORK5CYII='
].map(s => Buffer.from(s, 'base64'));
function tiff(value, little) {
  const b = Buffer.alloc(26), v = new DataView(b.buffer, b.byteOffset, b.length);
  b.write(little ? 'II' : 'MM'); v.setUint16(2,42,little); v.setUint32(4,8,little);
  v.setUint16(8,1,little); v.setUint16(10,274,little); v.setUint16(12,3,little);
  v.setUint32(14,1,little); v.setUint16(18,value,little); return b;
}
function attachExif(image, field) {
  const chunk = Buffer.alloc(12 + field.length);
  chunk.writeUInt32BE(field.length); chunk.write('eXIf', 4); field.copy(chunk,8);
  // CRC-32 for a valid PNG chunk.
  let crc = -1;
  for (const byte of chunk.subarray(4,-4)) {
    crc ^= byte;
    for (let j=0; j<8; j++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  chunk.writeUInt32BE((crc ^ -1) >>> 0,chunk.length-4);
  return Buffer.concat([image.subarray(0,33),chunk,image.subarray(33)]);
}
for (const file of targets) {
  const html = fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
  const names = ['readTiffOrientation', 'getJpegExifOrientation', 'preparePngForImport', 'isTouchCardClick', 'selectPage'];
  const state = { pages: 'abcd'.split('').map(id=>({id})), selected: new Set() };
  const ctx = vm.createContext({ window: {matchMedia: media => ({matches:media==='(pointer: coarse)'})}, t: ()=>'load failed', state, refreshSelectionUi() {} });
  vm.runInContext(names.map(n=>sourceOf(html,n)).join('\n'),ctx);
  test(file+': both APNG frame conventions use intact default image data; ordinary PNG stays untouched',()=>{
    const input=buffer(png);
    assert.equal(ctx.preparePngForImport(input).buffer,input);
    for(const apng of animations) {
      const original=Buffer.from(apng), prepared=ctx.preparePngForImport(buffer(apng));
      assert.equal(prepared.orientation,1);
      assert.deepEqual(Buffer.from(prepared.buffer),png);
      assert.deepEqual(apng,original);
    }
    for(let missing=1; missing<=12; missing++) {
      assert.deepEqual(Buffer.from(ctx.preparePngForImport(buffer(png.subarray(0,-missing))).buffer),png,
        'only the incomplete IEND is repaired; the static image bytes stay intact');
    }
    const badTail=Buffer.from(png.subarray(0,-3)); badTail[badTail.length-1]^=255;
    assert.throws(()=>ctx.preparePngForImport(buffer(badTail)),/load failed/);
    assert.throws(()=>ctx.preparePngForImport(buffer(animations[0].subarray(0,-3))),/load failed/);
    assert.throws(()=>ctx.preparePngForImport(buffer(png.subarray(0,31))),/load failed/);
  });
  test(file+': PNG + APNG read little/big-endian Exif, strip orientation exactly once; JPEG keeps matching orientation',()=>{
    for(const little of [true,false]) for(let n=1;n<=8;n++) {
      const meta=tiff(n,little);
      const jpeg = Buffer.concat([Buffer.from([255,216,255,225,0,meta.length+8]),Buffer.from('Exif\0\0'),meta,Buffer.from([255,217])]);
      assert.equal(ctx.getJpegExifOrientation(buffer(jpeg)),n);
      for(const input of [png,...animations]) {
        const prepared=ctx.preparePngForImport(buffer(attachExif(input,meta)));
        assert.equal(prepared.orientation,n);
        assert.deepEqual(Buffer.from(prepared.buffer),n===1?attachExif(png,meta):png);
      }
    }
    const short=tiff(6,true).subarray(0,12);
    assert.equal(ctx.preparePngForImport(buffer(attachExif(png,short))).orientation,1);
    assert.equal(ctx.preparePngForImport(buffer(attachExif(png,tiff(9,true)))).orientation,1);
  });
  test(file+': card selection follows the current pointer, preserves modifier/keyboard selection',()=>{
    const pick=(id,event={},remember)=>{const e={detail:1,...event};ctx.selectPage(id,ctx.isTouchCardClick(e,id,remember)?{ctrlKey:true}:e);};
    const ids=()=>Array.from(state.selected);
    pick('a',{pointerType:'touch'});pick('b',{pointerType:'touch'});assert.deepEqual(ids(),['a','b']);
    // WebKit dispatches a compatibility click identified as mouse after touch pointerdown.
    pick('a',{pointerType:'mouse'}, {id:'a',type:'touch'});assert.deepEqual(ids(),['b']);
    pick('a',{pointerType:'mouse'}, {id:'a',type:'mouse'});assert.deepEqual(ids(),['a']);
    pick('c',{pointerType:'mouse',shiftKey:true});assert.deepEqual(ids(),['a','b','c']);
    pick('b',{pointerType:'pen',ctrlKey:true});assert.deepEqual(ids(),['a','c']);
    pick('d',{detail:0},{id:'d',type:'touch'});assert.deepEqual(ids(),['d']);
    pick('c',{sourceCapabilities:{firesTouchEvents:true}});assert.deepEqual(ids(),['d','c']);
    pick('a',{sourceCapabilities:{firesTouchEvents:false}});assert.deepEqual(ids(),['a']);
  });
}
