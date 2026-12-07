/** A page's on-screen box, as its element reports it (CSS px, viewport coordinates). */
export interface PageBox {
  readonly page: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}
