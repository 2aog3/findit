const { detectExtension } = require('../../src/services/photo.service');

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
