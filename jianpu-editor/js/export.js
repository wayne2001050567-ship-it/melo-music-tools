import { PAGE } from './render.js';

/** Rasterize the clean, print-mode SVG; never capture editor selection or panels. */
export async function pageToPng(page, scale = 2) {
  if (![2, 3].includes(scale)) throw new Error('請選擇 2 倍或 3 倍解析度。');
  if (!page || page.localName !== 'svg') throw new Error('找不到要匯出的譜面。');
  await document.fonts.ready;
  const copy = page.cloneNode(true);
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.setAttribute('width', PAGE.width); copy.setAttribute('height', PAGE.height);
  copy.removeAttribute('class'); copy.removeAttribute('style');
  copy.setAttribute('style', 'color:#252820;font-family:Arial,"PingFang TC","Microsoft JhengHei",sans-serif');
  const source = new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(source);
  try {
    const image = new Image();
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error('譜面影像轉換失敗，請重新匯出。')); image.src = url; });
    const canvas = document.createElement('canvas'); canvas.width = PAGE.width * scale; canvas.height = PAGE.height * scale;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('目前瀏覽器無法建立影像畫布。');
    context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('無法產生 PNG，請稍後再試。')), 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
