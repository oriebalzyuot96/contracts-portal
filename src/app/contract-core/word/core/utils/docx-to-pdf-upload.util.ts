/** How a Word upload became a PDF (for dev diagnostics only). */
export type DocxToPdfUploadSource = 'client' | 'api';

/**
 * Convert a `.docx` for contract upload via PopulateTemplate (API).
 * Client export remains available on `/convert` and editor flows.
 */
export async function convertDocxToPdfForUpload(
  file: File,
  apiConvert: () => Promise<File>,
  _onExportProgress?: (done: number, total: number) => void
): Promise<{ file: File; source: DocxToPdfUploadSource }> {
  void file;
  return { file: await apiConvert(), source: 'api' };
}