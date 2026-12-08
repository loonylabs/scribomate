/**
 * Event bus between the TS-only `apiFetch` wrapper and the React world for the
 * Google Drive reconnect case. The wrapper must not set React state directly
 * (that would pull React into every module), so it signals through this bus,
 * and the `GDriveReconnectModal` subscribes.
 *
 * Analogous to `forceUpdateBus`, but **resettable**: unlike a force update
 * (resolvable only by a reload), the user can reconnect or dismiss the popup
 * here — both actions call `reset()`, so a later failed export can raise the
 * popup again.
 *
 * Triggered as soon as an API response carries the `X-GDrive-Reconnect: required`
 * header (emitted by `errors.gdriveReconnectRequired()`).
 */

type Listener = (active: boolean) => void;

class GDriveReconnectBus {
  private listeners = new Set<Listener>();
  private active = false;

  /** Signals that Google Drive needs to be reconnected. Idempotent while active. */
  trigger(): void {
    if (this.active) return;
    this.active = true;
    this.listeners.forEach((listener) => listener(true));
  }

  /** Clears the state (the user reconnected or dismissed the popup). */
  reset(): void {
    if (!this.active) return;
    this.active = false;
    this.listeners.forEach((listener) => listener(false));
  }

  isActive(): boolean {
    return this.active;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    // If already triggered, notify newly mounting listeners immediately.
    if (this.active) listener(true);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const gdriveReconnectBus = new GDriveReconnectBus();
