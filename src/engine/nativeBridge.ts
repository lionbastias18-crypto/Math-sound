import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result === 'string') {
        const comma = result.indexOf(',');
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      } else {
        reject(new Error('No se pudo convertir el archivo para guardado nativo.'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('Error de lectura.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Exports a Blob both on web (anchor download) and on Capacitor Android (Documents + Share sheet).
 */
export async function saveExportedBlob(blob: Blob, filename: string): Promise<string> {
  if (isNativeAndroid()) {
    const base64 = await blobToBase64(blob);
    const saved = await Filesystem.writeFile({
      path: `NumerosMusica/${filename}`,
      data: base64,
      directory: Directory.Documents,
      recursive: true,
    });
    try {
      await Share.share({
        title: filename,
        url: saved.uri,
        dialogTitle: 'Compartir exportación',
      });
    } catch {
      // User dismissed share sheet; file remains safely saved in Documents
    }
    return `Guardado en Documentos/NumerosMusica/${filename}`;
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  return `Descargado como ${filename}`;
}
