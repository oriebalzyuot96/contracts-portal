import { Injectable, OnDestroy } from '@angular/core';
import { BehaviorSubject, Observable, Subject, defer, fromEvent } from 'rxjs';
import { debounceTime, distinctUntilChanged, map, startWith, takeUntil } from 'rxjs/operators';
import { WidthScreen } from '../../types/enums/width-screen';

@Injectable({
  providedIn: 'root',
})
export class ScreenSizeService implements OnDestroy {
  private isSmallScreenSubject: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(
    window.innerWidth < WidthScreen.Tablet
  );
  isSmallScreen$: Observable<boolean> = this.isSmallScreenSubject.asObservable();

  private isMobileSubject: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(
    window.innerWidth < WidthScreen.Mobile
  );
  isMobile$: Observable<boolean> = this.isMobileSubject.asObservable();

  private isSmallMobilePrimarySubject: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(
    window.innerWidth < WidthScreen.SmallMobilePrimary
  );
  isSmallMobilePrimary$: Observable<boolean> = this.isSmallMobilePrimarySubject.asObservable();

  private isSmallMobileSecondarySubject: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(
    window.innerWidth < WidthScreen.SmallMobileSecondary
  );
  isSmallMobileSecondary$: Observable<boolean> = this.isSmallMobileSecondarySubject.asObservable();

  private resizeListener: () => void;
  private resizeObserver: ResizeObserver;
  private readonly resizeSubject = new Subject<void>();
  private readonly destroy$ = new Subject<void>();

  constructor() {
    this.checkScreenSize();
    this.resizeSubject
      .pipe(debounceTime(100), takeUntil(this.destroy$))
      .subscribe(() => this.checkScreenSize());
    this.resizeListener = () => {
      if (this.isInspectToolLikelyOpened()) {
        this.checkScreenSize();
      } else {
        this.resizeSubject.next();
      }
    };
    window.addEventListener('resize', this.resizeListener);

    this.resizeObserver = new ResizeObserver(() => {
      this.checkScreenSize();
    });
    this.resizeObserver.observe(document.body);
  }

  public forceScreenSizeCheck(): void {
    this.checkScreenSize();
  }

  /**
   * Emits only when a breakpoint flips. The body observer fires on every layout change (and on
   * phones on every scroll that moves the address bar); repeating an unchanged value makes
   * subscribers that re-layout on each emission resize the body again, in an endless loop.
   */
  private checkScreenSize(): void {
    const width = window.innerWidth;
    this.emitIfChanged(this.isSmallScreenSubject, width < WidthScreen.Tablet);
    this.emitIfChanged(this.isMobileSubject, width < WidthScreen.Mobile);
    this.emitIfChanged(this.isSmallMobilePrimarySubject, width < WidthScreen.SmallMobilePrimary);
    this.emitIfChanged(this.isSmallMobileSecondarySubject, width < WidthScreen.SmallMobileSecondary);
  }

  private emitIfChanged(subject: BehaviorSubject<boolean>, value: boolean): void {
    if (subject.getValue() !== value) subject.next(value);
  }

  private isInspectToolLikelyOpened(): boolean {
    return window.innerWidth < WidthScreen.Tablet !== this.isSmallScreenSubject.getValue();
  }

  isSmallScreenSync(): boolean {
    return this.isSmallScreenSubject.getValue();
  }

  isMobileSync(): boolean {
    return this.isMobileSubject.getValue();
  }

  isSmallMobilePrimarySync(): boolean {
    return this.isSmallMobilePrimarySubject.getValue();
  }

  isSmallMobileSecondarySync(): boolean {
    return this.isSmallMobileSecondarySubject.getValue();
  }

  isLessThanSync(width: number): boolean {
    return window.innerWidth < width;
  }

  /** The current answer first, then only when it flips; the listener goes with the subscription. */
  getIsLessThan(width: number): Observable<boolean> {
    return defer(() =>
      fromEvent(window, 'resize').pipe(
        map(() => window.innerWidth < width),
        startWith(window.innerWidth < width),
        distinctUntilChanged()
      )
    );
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    window.removeEventListener('resize', this.resizeListener);
    this.resizeObserver.unobserve(document.body);
  }
}
