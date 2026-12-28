/** Hands a file made in the browser to the person as a download. */
export function saveFile(name: string, content: BlobPart, type = "application/octet-stream") {
  // Never opened in the page: an attachment from a stranger could be a script.
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
