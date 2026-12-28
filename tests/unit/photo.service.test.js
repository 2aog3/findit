const sharp = require('sharp');
const fs = require('fs/promises');
const { UPLOAD_DIR } = require('../../src/config/multer');
const { detectExtension, cleanPhoto, photoError, savePhoto, thumbName } = require('../../src/services/photo.service');

const blank = (width, height) => sharp({ create: { width, height, channels: 3, background: '#2440a8' } }).png().toBuffer();

test.each([
  ['one side over 10,000 pixels', 10_001, 8],
  ['over 50 million pixels', 7_100, 7_100],
])('refuses %s with a message that says so, although the file is small', async (name, width, height) => {
  const bomb = await blank(width, height);
  expect(bomb.length).toBeLessThan(2 * 1024 * 1024);
  expect(await cleanPhoto(bomb)).toBeNull();
  expect(await photoError(bomb)).toMatch('too large');
}, 30_000);

test('accepts a picture exactly at the side limit', async () => {
  expect(await cleanPhoto(await blank(10_000, 8))).not.toBeNull();
});

test('a damaged file is not called too large', async () => {
  expect(await photoError((await blank(40, 30)).subarray(0, 40))).toMatch('JPEG, PNG or WebP');
});

test('both pictures are processed with a time limit', async () => {
  const timeout = jest.spyOn(sharp.prototype, 'timeout');
  await cleanPhoto(await blank(40, 30));
  expect(timeout.mock.calls).toEqual([[{ seconds: 10 }], [{ seconds: 10 }]]);
  timeout.mockRestore();
});

test('a failed thumbnail write leaves no file behind', async () => {
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const before = await fs.readdir(UPLOAD_DIR);
  const photo = await cleanPhoto(await blank(40, 30));
  const realWrite = fs.writeFile;
  const write = jest.spyOn(fs, 'writeFile').mockImplementation((file, data) => (
    String(file).endsWith('.thumb.webp') ? Promise.reject(new Error('disk full')) : realWrite(file, data)
  ));
  await expect(savePhoto(photo)).rejects.toThrow('disk full');
  write.mockRestore();
  expect(await fs.readdir(UPLOAD_DIR)).toEqual(before);
});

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
