// Shrinks pictures (wallpapers, thumbnails) away from the page's own thread, so nothing stutters while a big photo is decoded.
onmessage = async e => {
  const { n, blob, max, type } = e.data;
  try {
    const im = await createImageBitmap(blob), k = Math.min(1, max / Math.max(im.width, im.height)), c = new OffscreenCanvas(Math.max(1, Math.round(im.width * k)), Math.max(1, Math.round(im.height * k)));
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); im.close();
    postMessage({ n, blob: await c.convertToBlob({ type, quality: .86 }) });
  } catch (x) { postMessage({ n, error: String(x && x.message || x) }); }
};
