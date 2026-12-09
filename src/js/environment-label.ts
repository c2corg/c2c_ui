import config from './config';

/**
 * Name of the non-production environment this app is served for (e.g. 'preprod'), given when the container starts
 * (C2C_ENV_LABEL, see docker/runtime-config.sh). Empty in production.
 */
export const environmentLabel: string = window.CAMPTOCAMP_RUNTIME_CONFIG?.environmentLabel ?? '';

/**
 * The app writes to another database than production's: the selected backend (dev server, GitHub Pages previews) is not
 * prod, or the container names its environment (the preprod container keeps the `prod` urls entry, overridden)
 */
export const isNonProductionBackend: boolean = config.urls.name !== 'prod' || Boolean(environmentLabel);

/**
 * The features not yet on camptocamp.org (the outings of the other sites, and their /metaskirando menu entry): shown on
 * a backend that can be chosen, and on every non-production container. The preprod container keeps the `prod` urls
 * entry (only its api is overridden), so the backend name alone would hide them there too.
 */
export const isNotYetOnProduction = (): boolean =>
  config.isBackendSelectable ||
  config.urls.name !== 'prod' ||
  Boolean(window.CAMPTOCAMP_RUNTIME_CONFIG?.environmentLabel);
