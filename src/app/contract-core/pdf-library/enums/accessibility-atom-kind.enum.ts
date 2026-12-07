/** What a run of page operators paints; each run is wrapped (or not) as one unit. */
export enum AtomKind {
  Text = 'text',
  Path = 'path',
  /** A path that only sets the clip (`n`); it paints nothing and is never wrapped. */
  Clip = 'clip',
  Image = 'image',
  Form = 'form',
  Shading = 'shading',
}
