const sharp = require('sharp');
const { detectExtension, cleanPhoto, thumbName } = require('../../src/services/photo.service');

test('a large photo becomes a WebP of at most 1600px, with a 480px thumbnail and no EXIF', async () => {
  const big = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#2440a8' } })
    .withExif({ IFD0: { Copyright: 'someone' } }).jpeg().toBuffer();
  const { data, thumb, extension } = await cleanPhoto(big);
  expect(extension).toBe('webp');
  const full = await sharp(data).metadata();
  expect([full.format, full.width, full.height, full.exif]).toEqual(['webp', 1600, 1067, undefined]);
  expect((await sharp(thumb).metadata()).width).toBe(480);
});

test('a small photo is not enlarged', async () => {
  const small = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#2440a8' } }).png().toBuffer();
  expect((await sharp((await cleanPhoto(small)).data).metadata()).width).toBe(40);
});

test('the thumbnail sits beside the photo', () => {
  expect(thumbName('abc.jpg')).toBe('abc.thumb.webp');
});

test.each([
  ['jpg', Buffer.from('ffd8ffe000104a464946', 'hex')],
  ['png', Buffer.from('89504e470d0a1a0a0000000d', 'hex')],
  ['webp', Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'latin1')],
  [null, Buffer.from('GIF89a')],
  [null, Buffer.from('<svg onload="alert(1)"></svg>')],
  [null, Buffer.alloc(0)],
])('detects %s from the first bytes', (extension, buffer) => {
  expect(detectExtension(buffer)).toBe(extension);
});
