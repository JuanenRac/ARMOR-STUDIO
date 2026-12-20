/**
 * Saves text as a file through the browser; nothing is uploaded anywhere. The address of the file is released a little later, not in the same breath as the click: some browsers (an old
 * Firefox, Safari) start the download after the click returns and found the file already gone.
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>. GPL-3.0-or-later.
 */
export function downloadText(filename: string, text: string, mime: string): void {
  downloadBlob(filename, new Blob([text], { type: mime }));
}

/** The same for a file that is not text (a compressed copy the server made). */
export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = filename; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
