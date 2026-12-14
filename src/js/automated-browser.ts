// A browser driven by a program (Puppeteer, Playwright, Selenium), or Chrome without a window: the scrapers that render
// the pages. The maps show them no base layer, whose providers count each tile (OpenTopoMap asked us about a surge of
// such clients in November 2026). Those that hide both signals still get the maps, as anyone
export const isAutomatedBrowser = (nav: Pick<Navigator, 'webdriver' | 'userAgent'> = navigator) =>
  nav.webdriver === true || nav.userAgent.includes('HeadlessChrome');
