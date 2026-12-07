/** What a Word conversion is busy with, for the progress it reports. */
export enum WordConvertStage {
  /** Reading the text of each page. */
  Pages = 'pages',
  /** Drawing the pictures of the pages. */
  Pictures = 'pictures',
}
