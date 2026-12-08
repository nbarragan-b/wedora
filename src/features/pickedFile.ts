import { File } from 'expo-file-system';

/** Un archivo elegido con expo-document-picker. En web viene el File del navegador. */
export type PickedFile = { name: string; uri: string; mimeType: string | null; file?: Blob };

/** El contenido del archivo para subirlo a Storage. En iOS y Android se lee del caché con expo-file-system. */
export async function readPickedFile(f: PickedFile): Promise<ArrayBuffer | Blob> {
  return new File(f.uri).arrayBuffer();
}
