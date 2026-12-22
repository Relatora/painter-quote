/**
 * Header readers for the photo test. Reading two numbers from a file header is all the
 * runner needs, which is not worth an image library as a dependency.
 *
 * Both take a Node Buffer.
 */

/** Width and height from the file header, for JPEG, PNG and WebP. Null if unreadable. */
export function imageSize(b) {
  // PNG: fixed IHDR position.
  if (b[0] === 0x89 && b[1] === 0x50) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
  // JPEG: walk the segments to the first start-of-frame marker.
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null
      const marker = b[i + 1]
      const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
      if (isFrame) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) }
      i += 2 + b.readUInt16BE(i + 2)
    }
    return null
  }
  // WebP: lossy, lossless and extended variants keep the size in different places.
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = b.toString('ascii', 12, 16)
    if (chunk === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff }
    if (chunk === 'VP8L') {
      const bits = b.readUInt32LE(21)
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
    }
    if (chunk === 'VP8X') return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 }
  }
  return null
}

/** True when a JPEG still carries an EXIF block, i.e. it has not been through resize.html. */
export function hasExif(b) {
  let i = 2
  while (i + 10 < b.length && b[i] === 0xff) {
    const marker = b[i + 1]
    if (marker === 0xda) return false // start of scan: no metadata after this point
    if (marker === 0xe1 && b.toString('ascii', i + 4, i + 8) === 'Exif') return true
    i += 2 + b.readUInt16BE(i + 2)
  }
  return false
}
