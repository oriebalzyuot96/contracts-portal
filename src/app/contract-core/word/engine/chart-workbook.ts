import { ChartType, type ChartTable } from './chart-write';
import { columnName } from './formula';
import { loadZip } from './zip';

const SHEET_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const DOC_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

export const WORKBOOK_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const textCell = (ref: string, value: string) =>
  value === '' ? '' : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
const numberCell = (ref: string, value: number | null) =>
  value === null || !Number.isFinite(value) ? '' : `<c r="${ref}"><v>${value}</v></c>`;

/**
 * The workbook Word opens for Edit Data: categories in column A from row 2, each series in its own
 * column from B with its name in row 1, the layout the chart's cell references point at.
 */
export async function chartWorkbook(table: ChartTable): Promise<Uint8Array> {
  const header = table.series.map((s, i) => textCell(`${columnName(i + 1)}1`, s.name)).join('');
  const rows = table.categories
    .map((category, r) => {
      const row = r + 2;
      const numeric = table.type === ChartType.Scatter && category.trim() !== '' && Number.isFinite(Number(category));
      const first = numeric ? numberCell(`A${row}`, Number(category)) : textCell(`A${row}`, category);
      const cells = table.series.map((s, i) => numberCell(`${columnName(i + 1)}${row}`, s.values[r] ?? null)).join('');
      return `<row r="${row}">${first}${cells}</row>`;
    })
    .join('');
  const sheet = `${XML_HEAD}<worksheet xmlns="${SHEET_NS}"><sheetData><row r="1">${header}</row>${rows}</sheetData></worksheet>`;
  const Zip = await loadZip();
  const zip = new Zip();
  zip.file(
    '[Content_Types].xml',
    `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`
  );
  zip.file('_rels/.rels', `${XML_HEAD}<Relationships xmlns="${REL_NS}"><Relationship Id="rId1" Type="${DOC_REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file(
    'xl/workbook.xml',
    `${XML_HEAD}<workbook xmlns="${SHEET_NS}" xmlns:r="${DOC_REL}"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`
  );
  zip.file('xl/_rels/workbook.xml.rels', `${XML_HEAD}<Relationships xmlns="${REL_NS}"><Relationship Id="rId1" Type="${DOC_REL}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`);
  zip.file('xl/worksheets/sheet1.xml', sheet);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
