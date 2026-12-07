/** The designed headers and footers of Insert > Header and Insert > Footer. */
export enum PartDesign {
  Blank = 'blank',
  ThreeColumns = 'three',
  Logo = 'logo',
  Rule = 'rule',
  Band = 'band',
  PageNumber = 'pageNumber',
}

/** Where a page number sits on its line; start is the left in English and the right in Arabic. */
export enum NumberPlace {
  Start = 'start',
  Center = 'center',
  End = 'end',
}

export enum NumberFormat {
  Plain = 'plain',
  PageOfTotal = 'pageOfTotal',
  Dashes = 'dashes',
}
