/**
 * Event bus between the TS-only `apiFetch` wrapper and the React world.
 * The wrapper must not set React state directly (that would pull React into
 * every module), so it signals via this bus, and the ForceUpdateProvider
 * subscribes.
 *
 * `trigger` is idempotent — once a force update has been detected, it stays
 * triggered. There is no reset; the only way out is `window.location.reload()`.
 */

type Listener = () => void;

class ForceUpdateBus {
  private listeners = new Set<Listener>();
  private triggered = false;

  trigger(): void {
    if (this.triggered) return;
    this.triggered = true;
    this.listeners.forEach((listener) => listener());
  }

  isTriggered(): boolean {
    return this.triggered;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    // If already triggered, notify newly mounting listeners immediately.
    if (this.triggered) listener();
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const forceUpdateBus = new ForceUpdateBus();
