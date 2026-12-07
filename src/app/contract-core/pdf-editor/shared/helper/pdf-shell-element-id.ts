/** DOM id of one page's shell in an editor instance; screens use it to find the page under a pointer. */
export function pdfShellElementId(instanceId: string, pageIndex: number): string {
  return `pdf-page-${instanceId}-${pageIndex}`;
}
