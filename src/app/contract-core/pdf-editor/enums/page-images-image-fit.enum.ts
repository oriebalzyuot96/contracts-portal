/** How a new picture takes the place of the old one. */
export enum ImageFit {
  /** Exactly the old frame, stretched if the shapes differ. */
  Keep = 'keep',
  /** Inside the old frame, centred, keeping its own proportions. */
  Fit = 'fit',
}
