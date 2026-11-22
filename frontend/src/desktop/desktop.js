/**
 * Desktop (Electron) runtime detection. The Windows Desktop Admin App loads this SAME frontend build; its preload
 * script exposes a small frozen bridge as window.aopDesktop. In a normal browser — and inside the Visual Editor's
 * website preview iframe, where the preload does not run — it is absent and nothing desktop-specific happens.
 */
export const desktop = typeof window !== 'undefined' && window.aopDesktop && window.aopDesktop.isDesktop === true ? window.aopDesktop : null;
export const isDesktop = !!desktop;

/** Fire a native Windows notification (no-op on the web). */
export function desktopNotify(title, body, route) {
  if (desktop) desktop.notify(title, body, route).catch(() => {});
}
