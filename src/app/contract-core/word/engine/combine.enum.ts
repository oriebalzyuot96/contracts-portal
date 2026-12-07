/** What tracked changes cannot carry over from the other version. */
export enum CombineGap {
  Headers = 'headers',
  Notes = 'notes',
  Comments = 'comments',
  Pictures = 'pictures',
  Objects = 'objects',
}
