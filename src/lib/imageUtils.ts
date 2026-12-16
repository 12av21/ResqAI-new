export async function compressImageFile(
  file: File,
  maxDimension = 640,
  quality = 0.72
): Promise<{ dataUrl: string; base64: string } | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = Math.max(img.width, img.height);
        const scale = maxSide > maxDimension ? maxDimension / maxSide : 1;
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);

        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        let base64 = dataUrl.split(',')[1] || '';
        if (base64.length > 240_000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.48);
          base64 = dataUrl.split(',')[1] || '';
        }
        if (base64.length > 290_000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.32);
          base64 = dataUrl.split(',')[1] || '';
        }
        resolve({ dataUrl, base64 });
      };
      img.onerror = () => resolve(null);
      img.src = String(reader.result);
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

export function base64ToDataUrl(base64?: string | null): string | null {
  if (!base64 || base64.trim().length === 0) return null;
  if (base64.startsWith('data:image/')) return base64;
  return `data:image/jpeg;base64,${base64}`;
}
