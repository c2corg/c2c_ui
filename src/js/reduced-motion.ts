/** Whether the user asked their system for less motion (vestibular disorders, motion sickness...) */
export const prefersReducedMotion = (): boolean =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** The behavior of a scroll the site starts: smooth, but at once for a user who asked for less motion */
export const scrollBehavior = (): ScrollBehavior => (prefersReducedMotion() ? 'auto' : 'smooth');
