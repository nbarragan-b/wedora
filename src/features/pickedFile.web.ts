/** Un archivo elegido con expo-document-picker. En web viene el File del navegador. */
export type PickedFile = { name: string; uri: string; mimeType: string | null; file?: Blob };

/** En web, el File que eligió el navegador. */
export async function readPickedFile(f: PickedFile): Promise<ArrayBuffer | Blob> {
  return f.file ?? (await fetch(f.uri)).blob();
}
