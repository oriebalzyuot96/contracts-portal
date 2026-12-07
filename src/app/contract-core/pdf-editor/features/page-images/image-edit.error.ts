import type { ImageEditProblem } from '../../enums/page-images-image-edit-problem.enum';

/** A picture edit that cannot be made, with the reason shown to the person. */
export class ImageEditError extends Error {
  readonly problem: ImageEditProblem;

  constructor(problem: ImageEditProblem) {
    super(problem);
    this.problem = problem;
    this.name = 'ImageEditError';
  }
}
