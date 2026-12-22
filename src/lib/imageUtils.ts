/**
 * Compresses an uploaded image File into a crisp, CardDAV-friendly JPEG data URI
 * (max 512x512, ~30–80 KB) so vCard payloads stay fast across Nextcloud and Android.
 */
export async function compressAvatarImage(file: File, maxDim = 512, quality = 0.82): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Bitte eine gültige Bilddatei (JPEG, PNG oder WebP) wählen.');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('Die Bilddatei ist zu groß (maximal 12 MB).');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Bild konnte nicht gelesen werden.'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('Leere Bilddatei.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Bildformat wird vom Browser nicht unterstützt (z. B. HEIC). Bitte JPEG/PNG/WebP verwenden.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas-Rendering nicht verfügbar.'));
          return;
        }
        // White fill avoids black background when converting transparent PNGs to JPEG
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}
