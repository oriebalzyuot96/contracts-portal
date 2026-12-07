/** The built-in table styles: their w:style body, the key of their translated name, and their preview fills. */

export enum TableStyleGroup {
  General = 'general',
  Colour = 'colour',
  Contract = 'contract',
}

export interface TableStyleBody {
  name: string;
  key: string;
  group: TableStyleGroup;
  /** The header and band fills of the preview, as RRGGBB. */
  head: string;
  band: string;
  /** Everything after w:uiPriority: the table properties and the w:tblStylePr parts, in schema order. */
  xml: string;
}

const LINE = (color: string, sz = 4, val = 'single') => `w:val="${val}" w:sz="${sz}" w:space="0" w:color="${color}"`;
const SIDES = (sides: Record<string, string>) =>
  ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
    .filter(s => sides[s])
    .map(s => `<w:${s} ${sides[s]}/>`)
    .join('');
const BORDERS = (color: string, inside = true) =>
  `<w:tblBorders>${SIDES({
    top: LINE(color),
    left: LINE(color),
    bottom: LINE(color),
    right: LINE(color),
    ...(inside ? { insideH: LINE(color), insideV: LINE(color) } : {}),
  })}</w:tblBorders>`;
const TABLE = (borders: Record<string, string>) => `<w:tblPr><w:tblBorders>${SIDES(borders)}</w:tblBorders></w:tblPr>`;
const CELL = (fill?: string, borders?: Record<string, string>) =>
  `<w:tcPr>${borders ? `<w:tcBorders>${SIDES(borders)}</w:tcBorders>` : ''}${
    fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ''
  }</w:tcPr>`;
const FILL = (fill: string) => CELL(fill);
const PART = (type: string, inner: string) => `<w:tblStylePr w:type="${type}">${inner}</w:tblStylePr>`;
const BOLD = '<w:rPr><w:b/></w:rPr>';
const WHITE_BOLD = '<w:rPr><w:b/><w:color w:val="FFFFFF"/></w:rPr>';
const CENTER = '<w:pPr><w:jc w:val="center"/></w:pPr>';

interface Family {
  id: string;
  /** The translation keys of the light, medium and dark styles. */
  keys: Record<string, string>;
  dark: string;
  medium: string;
  wash: string;
  line: string;
}

const FAMILIES: Family[] = [
  { id: 'Blue', keys: { Light: 'WORD_EDITOR_TABLE_STYLE_BLUE_LIGHT', Medium: 'WORD_EDITOR_TABLE_STYLE_BLUE_MEDIUM', Dark: 'WORD_EDITOR_TABLE_STYLE_BLUE_DARK' }, dark: '1F4E79', medium: '2E75B6', wash: 'DEEAF6', line: '9DC3E6' },
  { id: 'Green', keys: { Light: 'WORD_EDITOR_TABLE_STYLE_GREEN_LIGHT', Medium: 'WORD_EDITOR_TABLE_STYLE_GREEN_MEDIUM', Dark: 'WORD_EDITOR_TABLE_STYLE_GREEN_DARK' }, dark: '1E5631', medium: '3A7D44', wash: 'E2F0D9', line: 'A9D18E' },
  { id: 'Gold', keys: { Light: 'WORD_EDITOR_TABLE_STYLE_GOLD_LIGHT', Medium: 'WORD_EDITOR_TABLE_STYLE_GOLD_MEDIUM', Dark: 'WORD_EDITOR_TABLE_STYLE_GOLD_DARK' }, dark: '7F6000', medium: 'BF9000', wash: 'FFF2CC', line: 'FFD966' },
  { id: 'Maroon', keys: { Light: 'WORD_EDITOR_TABLE_STYLE_MAROON_LIGHT', Medium: 'WORD_EDITOR_TABLE_STYLE_MAROON_MEDIUM', Dark: 'WORD_EDITOR_TABLE_STYLE_MAROON_DARK' }, dark: '6B1D2A', medium: 'A23B4C', wash: 'F6E0E3', line: 'E3A6B0' },
];

/** Light: rules in the family colour and washed bands; medium: a solid header over washed bands; dark: a dark frame and header, a stressed first column and total row. */
function familyStyles(f: Family): Record<string, TableStyleBody> {
  const named = (variant: string, title: string, head: string, band: string, xml: string): [string, TableStyleBody] => [
    `DcTable${f.id}${variant}`,
    { name: `${f.id} ${title}`, key: f.keys[variant], group: TableStyleGroup.Colour, head, band, xml },
  ];
  return Object.fromEntries([
    named(
      'Light',
      'light',
      f.wash,
      'FFFFFF',
      TABLE({ top: LINE(f.medium, 8), bottom: LINE(f.medium, 8), insideH: LINE(f.line) }) +
        PART('firstRow', `<w:rPr><w:b/><w:color w:val="${f.dark}"/></w:rPr>${CELL(undefined, { bottom: LINE(f.medium, 8) })}`) +
        PART('lastRow', `${BOLD}${CELL(undefined, { top: LINE(f.medium, 8) })}`) +
        PART('band1Horz', FILL(f.wash))
    ),
    named(
      'Medium',
      'medium',
      f.medium,
      f.wash,
      `<w:tblPr>${BORDERS(f.line)}</w:tblPr>` +
        PART('firstRow', WHITE_BOLD + FILL(f.medium)) +
        PART('lastRow', BOLD + CELL(f.wash, { top: LINE(f.medium, 12, 'double') })) +
        PART('firstCol', BOLD) +
        PART('band1Horz', FILL(f.wash)) +
        PART('band1Vert', FILL(f.wash))
    ),
    named(
      'Dark',
      'dark',
      f.dark,
      f.line,
      TABLE({ top: LINE(f.dark, 12), left: LINE(f.dark, 12), bottom: LINE(f.dark, 12), right: LINE(f.dark, 12), insideH: LINE('FFFFFF'), insideV: LINE('FFFFFF') }) +
        PART('firstRow', WHITE_BOLD + FILL(f.dark)) +
        PART('lastRow', WHITE_BOLD + FILL(f.medium)) +
        PART('firstCol', WHITE_BOLD + FILL(f.medium)) +
        PART('lastCol', BOLD) +
        PART('band1Horz', FILL(f.line)) +
        PART('band2Horz', FILL(f.wash)) +
        PART('band1Vert', FILL(f.line))
    ),
  ]);
}

const GENERAL: Record<string, TableStyleBody> = {
  DcTableGrid: {
    name: 'Grid',
    key: 'WORD_EDITOR_TABLE_STYLE_GRID',
    group: TableStyleGroup.General,
    head: 'E7E9EC',
    band: 'FFFFFF',
    xml: `<w:tblPr>${BORDERS('808080')}</w:tblPr>${PART('firstRow', BOLD)}`,
  },
  DcTableAccent: {
    name: 'Accent header',
    key: 'WORD_EDITOR_TABLE_STYLE_ACCENT',
    group: TableStyleGroup.General,
    head: '1F6F68',
    band: 'DCEFEB',
    xml: `<w:tblPr>${BORDERS('9FB8B4')}</w:tblPr>${PART('firstRow', WHITE_BOLD + FILL('1F6F68'))}${PART('lastRow', BOLD + FILL('DCEFEB'))}`,
  },
  DcTableBanded: {
    name: 'Banded rows',
    key: 'WORD_EDITOR_TABLE_STYLE_BANDED',
    group: TableStyleGroup.General,
    head: 'E7E9EC',
    band: 'F3F4F6',
    xml: `${TABLE({ top: LINE('808080'), bottom: LINE('808080') })}${PART('firstRow', BOLD + FILL('E7E9EC'))}${PART('band1Horz', FILL('F3F4F6'))}${PART('lastRow', BOLD)}`,
  },
  DcTableList: {
    name: 'Light list',
    key: 'WORD_EDITOR_TABLE_STYLE_LIST',
    group: TableStyleGroup.General,
    head: 'FFFFFF',
    band: 'FFFFFF',
    xml: `${TABLE({ top: LINE('404040', 8), bottom: LINE('404040', 8), insideH: LINE('BFBFBF') })}${PART('firstRow', BOLD + CELL(undefined, { bottom: LINE('404040', 8) }))}`,
  },
  DcTableColumn: {
    name: 'Accent first column',
    key: 'WORD_EDITOR_TABLE_STYLE_COLUMN',
    group: TableStyleGroup.General,
    head: 'DCEFEB',
    band: 'FFFFFF',
    xml: `<w:tblPr>${BORDERS('C9CED4')}</w:tblPr>${PART('firstCol', BOLD + FILL('DCEFEB'))}${PART('lastCol', BOLD)}${PART('firstRow', BOLD)}`,
  },
  DcTableDark: {
    name: 'Dark',
    key: 'WORD_EDITOR_TABLE_STYLE_DARK',
    group: TableStyleGroup.General,
    head: '262B33',
    band: 'E7E9EC',
    xml: `<w:tblPr>${BORDERS('FFFFFF')}</w:tblPr>${PART('firstRow', WHITE_BOLD + FILL('262B33'))}${PART('band1Horz', FILL('E7E9EC'))}${PART('band2Horz', FILL('F3F4F6'))}`,
  },
  DcTablePlain: {
    name: 'Plain',
    key: 'WORD_EDITOR_TABLE_STYLE_PLAIN',
    group: TableStyleGroup.General,
    head: 'FFFFFF',
    band: 'FFFFFF',
    xml: `${TABLE({})}${PART('firstRow', BOLD)}${PART('lastRow', BOLD)}`,
  },
  DcTableGridLight: {
    name: 'Light grid, banded columns',
    key: 'WORD_EDITOR_TABLE_STYLE_GRID_COLUMNS',
    group: TableStyleGroup.General,
    head: 'F2F2F2',
    band: 'F7F7F7',
    xml: `<w:tblPr>${BORDERS('D9D9D9')}</w:tblPr>${PART('firstRow', BOLD + CELL('F2F2F2', { bottom: LINE('7F7F7F', 8) }))}${PART('firstCol', BOLD)}${PART('band1Vert', FILL('F7F7F7'))}`,
  },
  DcTableTotals: {
    name: 'Totals emphasis',
    key: 'WORD_EDITOR_TABLE_STYLE_TOTALS',
    group: TableStyleGroup.General,
    head: 'D9D9D9',
    band: 'F2F2F2',
    xml: `<w:tblPr>${BORDERS('BFBFBF')}</w:tblPr>${PART('firstRow', BOLD + FILL('D9D9D9'))}${PART('lastRow', BOLD + CELL('F2F2F2', { top: LINE('404040', 12, 'double') }))}${PART('lastCol', BOLD + FILL('F2F2F2'))}`,
  },
};

const CONTRACT: Record<string, TableStyleBody> = {
  DcTablePayment: {
    name: 'Payment schedule',
    key: 'WORD_EDITOR_TABLE_STYLE_PAYMENT',
    group: TableStyleGroup.Contract,
    head: '1F3864',
    band: 'EEF2F8',
    xml: `<w:tblPr>${BORDERS('B4C2D9')}</w:tblPr>${PART('firstRow', CENTER + WHITE_BOLD + FILL('1F3864'))}${PART('lastRow', BOLD + CELL('D6DFEE', { top: LINE('1F3864', 12, 'double') }))}${PART('lastCol', BOLD)}${PART('band1Horz', FILL('EEF2F8'))}`,
  },
  DcTableParties: {
    name: 'Contract parties',
    key: 'WORD_EDITOR_TABLE_STYLE_PARTIES',
    group: TableStyleGroup.Contract,
    head: 'E8E3D3',
    band: 'FFFFFF',
    xml: `<w:tblPr>${BORDERS('A6A6A6')}</w:tblPr>${PART('firstRow', CENTER + BOLD + FILL('E8E3D3'))}${PART('firstCol', BOLD + FILL('F5F2EA'))}`,
  },
  DcTableSignatures: {
    name: 'Signatures',
    key: 'WORD_EDITOR_TABLE_STYLE_SIGNATURES',
    group: TableStyleGroup.Contract,
    head: 'F2F2F2',
    band: 'FFFFFF',
    xml: `${TABLE({ top: LINE('404040', 8), left: LINE('404040', 8), bottom: LINE('404040', 8), right: LINE('404040', 8), insideH: LINE('BFBFBF', 4, 'dotted'), insideV: LINE('404040') })}${PART('firstRow', CENTER + BOLD + CELL('F2F2F2', { bottom: LINE('404040', 8) }))}${PART('firstCol', BOLD)}`,
  },
  DcTableMinimal: {
    name: 'Minimal lines',
    key: 'WORD_EDITOR_TABLE_STYLE_MINIMAL',
    group: TableStyleGroup.Contract,
    head: 'FFFFFF',
    band: 'FFFFFF',
    xml: `${TABLE({ insideH: LINE('D9D9D9') })}${PART('firstRow', BOLD + CELL(undefined, { bottom: LINE('595959', 6) }))}${PART('lastRow', BOLD + CELL(undefined, { top: LINE('595959', 6) }))}`,
  },
  DcTableFormal: {
    name: 'Formal bordered',
    key: 'WORD_EDITOR_TABLE_STYLE_FORMAL',
    group: TableStyleGroup.Contract,
    head: 'EDEDED',
    band: 'FFFFFF',
    xml: `${TABLE({ top: LINE('000000', 6, 'double'), left: LINE('000000', 6, 'double'), bottom: LINE('000000', 6, 'double'), right: LINE('000000', 6, 'double'), insideH: LINE('000000'), insideV: LINE('000000') })}${PART('firstRow', CENTER + BOLD + CELL('EDEDED', { bottom: LINE('000000', 6, 'double') }))}${PART('lastRow', BOLD)}${PART('firstCol', BOLD)}`,
  },
};

export const TABLE_STYLE_BODIES: Record<string, TableStyleBody> = {
  ...GENERAL,
  ...Object.assign({}, ...FAMILIES.map(familyStyles)),
  ...CONTRACT,
};

/** The groups of the gallery in the order shown, with the key of their headings. */
export const TABLE_STYLE_GROUPS: { id: TableStyleGroup; key: string }[] = [
  { id: TableStyleGroup.General, key: 'WORD_EDITOR_TABLE_STYLE_GROUP_GENERAL' },
  { id: TableStyleGroup.Colour, key: 'WORD_EDITOR_TABLE_STYLE_GROUP_COLOUR' },
  { id: TableStyleGroup.Contract, key: 'WORD_EDITOR_TABLE_STYLE_GROUP_CONTRACT' },
];
