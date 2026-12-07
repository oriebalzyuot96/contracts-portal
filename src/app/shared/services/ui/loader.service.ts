import { ComponentPortal, DomPortalOutlet } from '@angular/cdk/portal';
import {
  afterNextRender,
  ApplicationRef,
  ComponentRef,
  Injectable,
  Injector,
  NgZone,
  inject,
} from '@angular/core';
import {
  NavigationCancel,
  NavigationCancellationCode,
  NavigationEnd,
  NavigationError,
  Router,
} from '@angular/router';
import { Observable, Subject, filter, take } from 'rxjs';
import { getComponentRootNode } from '../../../core/infrastructure/get-component-root-node';
import { LoaderComponent } from '../../components/ui/loader/loader.component';

const BOOT_SCREEN_SELECTOR = '.dc-boot';
/** Sent by assets/js/app-boot.js when it takes the boot screen of index.html away. */
const BOOT_SCREEN_DONE_EVENT = 'dc-boot-done';

@Injectable({ providedIn: 'root' })
export class LoaderService {
  private appRef = inject(ApplicationRef);
  private injector = inject(Injector);
  private ngZone = inject(NgZone);

  private _loading: boolean = false;
  private _changes = new Subject<void>();
  private el: HTMLElement | null = null;
  private counter = 0;
  private portalHost: DomPortalOutlet | null = null;
  private componentRef: ComponentRef<LoaderComponent> | null = null;
  private retryAttempts = 3;
  private retryInterval = 100; // ms
  private readonly overlayShowDelay = 300;
  private readonly overlayMinVisibleTime = 300;
  private readonly overlayFadeDuration = 150;
  private overlayShowTimer: ReturnType<typeof setTimeout> | null = null;
  private overlayHideTimer: ReturnType<typeof setTimeout> | null = null;
  private overlaySettleTimer: ReturnType<typeof setTimeout> | null = null;
  private overlayVisibleSince: number | null = null;
  private displayHolds = 0;
  private overlaySuppressions = 0;

  constructor() {
    this.watchBootScreen();
  }

  get changes(): Observable<void> {
    return this._changes.asObservable();
  }

  get isLoading(): boolean {
    return this._loading;
  }

  hasActiveLoading(): boolean {
    return this._loading;
  }

  initializeLoader(): void {
    if (this.el && this.portalHost && this.componentRef) {
      return;
    }

    this.el = document.createElement('div');
    this.el.classList.add('loading-overlay', 'idle');
    if ('popover' in this.el) {
      (this.el as HTMLElement & { popover?: 'manual' }).popover = 'manual';
    }

    this.portalHost = new DomPortalOutlet(this.el, this.appRef, this.injector);
    const portal = new ComponentPortal(LoaderComponent);
    this.componentRef = this.portalHost.attachComponentPortal(portal);
    this.componentRef.setInput('withStatus', true);
    this.componentRef.instance.stopAnimation();

    const rootNode = getComponentRootNode(this.componentRef);
    rootNode.classList.add('md');

    this.appendLoaderWithRetry();
  }

  start(): void {
    if (!this.el) {
      this.initializeLoader();
    }

    this.counter++;
    this.unfocusActiveElement();
    this._loading = true;
    this.ngZone.run(() => {
      this.handleUpdate();
    });
  }

  /** Shows the overlay without counting as loading: hasActiveLoading() and changes are unaffected. */
  holdOverlay(): void {
    if (!this.el) {
      this.initializeLoader();
    }
    this.displayHolds++;
    this.ngZone.run(() => this.syncOverlay());
  }

  releaseOverlay(): void {
    if (this.displayHolds === 0) {
      return;
    }
    this.displayHolds--;
    this.ngZone.run(() => this.syncOverlay());
  }

  suppressOverlay(): void {
    this.overlaySuppressions++;
    this.ngZone.run(() => this.syncOverlay());
  }

  restoreOverlay(): void {
    if (this.overlaySuppressions === 0) {
      return;
    }
    this.overlaySuppressions--;
    this.ngZone.run(() => this.syncOverlay());
  }

  forceStop(): void {
    this.counter = 0;
    this._loading = false;
    this.ngZone.run(() => this.handleUpdate());
  }

  stop(): void {
    if (this.counter <= 0) {
      this.counter = 0;
      this._loading = false;
      this.handleUpdate();
      return;
    }

    this.counter--;
    if (this.counter === 0) {
      this._loading = false;
      this.ngZone.run(() => {
        this.handleUpdate();
      });
    }
  }

  destroy(): void {
    this.clearOverlayShowTimer();
    this.clearOverlayHideTimer();
    this.clearOverlaySettleTimer();
    this.overlayVisibleSince = null;
    if (this.portalHost) {
      this.portalHost.detach();
      this.portalHost = null;
    }
    if (this.el && this.el.parentNode) {
      this.el.parentNode.removeChild(this.el);
      this.el = null;
    }
    this.componentRef = null;
    this._loading = false;
    this.counter = 0;
    this.displayHolds = 0;
    this.overlaySuppressions = 0;
    this._changes.next();
  }

  private handleUpdate(): void {
    this.syncOverlay();
    this._changes.next();
  }

  private syncOverlay(): void {
    if (!this.el) {
      return;
    }
    const wanted = this._loading || this.displayHolds > 0;
    if (wanted && this.overlaySuppressions === 0 && !this.bootScreenShowing()) {
      this.activateOverlay(this.el);
    } else {
      this.deactivateOverlay();
    }
  }

  /**
   * The boot screen of index.html is a loader of its own, so the overlay waits for it to leave. It
   * leaves with the first page the router settles on, or with a failed first navigation.
   */
  private watchBootScreen(): void {
    if (!document.querySelector(BOOT_SCREEN_SELECTOR)) {
      return;
    }
    window.addEventListener(
      BOOT_SCREEN_DONE_EVENT,
      () => this.ngZone.run(() => this.syncOverlay()),
      {
        once: true,
      }
    );
    // Resolved late: the router must not be built while an interceptor is first asking for this service.
    queueMicrotask(() => {
      this.injector
        .get(Router)
        .events.pipe(
          filter(
            event =>
              event instanceof NavigationEnd ||
              event instanceof NavigationError ||
              (event instanceof NavigationCancel &&
                event.code !== NavigationCancellationCode.Redirect &&
                event.code !== NavigationCancellationCode.SupersededByNewNavigation)
          ),
          take(1)
        )
        .subscribe(() =>
          afterNextRender(() => this.dismissBootScreen(), { injector: this.injector })
        );
    });
  }

  private dismissBootScreen(): void {
    document.querySelector(BOOT_SCREEN_SELECTOR)?.remove();
    this.ngZone.run(() => this.syncOverlay());
  }

  private bootScreenShowing(): boolean {
    const boot = document.querySelector(BOOT_SCREEN_SELECTOR);
    return !!boot && getComputedStyle(boot).display !== 'none';
  }

  private activateOverlay(el: HTMLElement): void {
    this.clearOverlayHideTimer();
    this.clearOverlaySettleTimer();
    el.classList.remove('idle');
    el.classList.add('active');
    if (document.body.contains(el) && document.body.lastElementChild !== el) {
      document.body.appendChild(el);
    }
    this.syncLoaderTopLayer(true);
    if (this.overlayVisibleSince === null && !this.overlayShowTimer) {
      this.overlayShowTimer = setTimeout(() => this.revealOverlay(), this.overlayShowDelay);
    }
  }

  private revealOverlay(): void {
    this.overlayShowTimer = null;
    this.overlayVisibleSince = Date.now();
    this.el?.classList.add('visible');
    this.componentRef?.instance.playAnimation();
  }

  private deactivateOverlay(): void {
    this.clearOverlayShowTimer();
    if (this.overlayVisibleSince === null) {
      this.hideOverlay();
      return;
    }
    if (this.overlayHideTimer) {
      return;
    }
    const remaining = this.overlayMinVisibleTime - (Date.now() - this.overlayVisibleSince);
    if (remaining <= 0) {
      this.hideOverlay();
      return;
    }
    this.overlayHideTimer = setTimeout(() => {
      this.overlayHideTimer = null;
      this.hideOverlay();
    }, remaining);
  }

  private hideOverlay(): void {
    this.overlayVisibleSince = null;
    this.el?.classList.remove('active', 'visible');
    this.syncLoaderTopLayer(false);
    if (!this.overlaySettleTimer && !this.el?.classList.contains('idle')) {
      this.overlaySettleTimer = setTimeout(() => this.settleOverlay(), this.overlayFadeDuration);
    }
  }

  private settleOverlay(): void {
    this.overlaySettleTimer = null;
    this.el?.classList.add('idle');
    this.componentRef?.instance.stopAnimation();
  }

  private clearOverlaySettleTimer(): void {
    if (this.overlaySettleTimer) {
      clearTimeout(this.overlaySettleTimer);
      this.overlaySettleTimer = null;
    }
  }

  private clearOverlayShowTimer(): void {
    if (this.overlayShowTimer) {
      clearTimeout(this.overlayShowTimer);
      this.overlayShowTimer = null;
    }
  }

  private clearOverlayHideTimer(): void {
    if (this.overlayHideTimer) {
      clearTimeout(this.overlayHideTimer);
      this.overlayHideTimer = null;
    }
  }

  private syncLoaderTopLayer(open: boolean): void {
    const el = this.el as HTMLElement & {
      showPopover?: () => void;
      hidePopover?: () => void;
    };
    if (!el?.showPopover || !el.hidePopover) {
      return;
    }
    let popoverOpen = false;
    try {
      popoverOpen = el.matches(':popover-open');
    } catch {
      popoverOpen = false;
    }
    try {
      if (open) {
        if (!popoverOpen) {
          el.showPopover();
        }
      } else if (popoverOpen) {
        el.hidePopover();
      }
    } catch {}
  }

  private unfocusActiveElement(): void {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }

  private appendLoaderWithRetry(attempt: number = 0): void {
    if (!document.body || !this.el) {
      if (attempt < this.retryAttempts) {
        setTimeout(() => this.appendLoaderWithRetry(attempt + 1), this.retryInterval);
        return;
      }
      return;
    }

    if (!document.body.contains(this.el)) {
      document.body.appendChild(this.el!);
    }
  }
}
