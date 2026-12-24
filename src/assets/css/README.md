# The CSS of the site

Plain CSS, built by [Lightning CSS](https://lightningcss.dev) (`css.transformer` in `vite.config.ts`): no Sass, no CSS
framework. The class names are Bulma's (`.button`, `.columns`, `.is-primary`...): the CSS behind them is ours
(c2corg/c2c_ui#4907).

## Files

The global CSS, imported by `src/main.ts` in this order:

| File                 | What                                                                                      |
| -------------------- | ----------------------------------------------------------------------------------------- |
| `tokens.css`         | The design tokens: colors, font sizes, radius, shadows, layout sizes (`--c2c-*`)          |
| `scrollbar.css`      | The scrollbars                                                                            |
| `external-links.css` | The icon after the links to other sites                                                   |
| `bulma/`             | The classes from Bulma 0.9.4 (see `bulma/README.md`), with `bulma/palette.css` for colors |
| `checkradio.css`     | Checkboxes and radios `<input class="is-checkradio">`                                     |
| `switch.css`         | Switches `<input type="checkbox" class="switch">`                                         |
| `helpers.css`        | The helper classes of the site (`.is-nowrap`, `.is-ellipsed`, print helpers...)           |
| `fontawesome.css`    | Font Awesome's classes                                                                    |

`media.css` has the breakpoints only: it writes no CSS.

The style of a component is in its `.vue` file, `<style scoped>` most of the time.

## Writing a style

- **Tokens, not values**: `color: var(--c2c-primary)`, `font-size: var(--c2c-size-7)`, `border-radius:
var(--c2c-radius)`. A color or a size used in several places becomes a token in `tokens.css`.
- **Breakpoints**: the custom media of `media.css`, never a width. The style imports `media.css` first.

  ```css
  @import '@/assets/css/media.css';

  @media screen and (--c2c-min-tablet) {
    ...
  }
  ```

  - `--c2c-min-tablet`, `-desktop`, `-widescreen`, `-fullhd`: from the breakpoint on (769px, 1024px, 1216px, 1408px).
  - `--c2c-max-tablet`, `-desktop`, `-widescreen`, `-fullhd`: up to the breakpoint, included.
  - `--c2c-mobile` (up to 768px) and `--c2c-touch` (up to 1023px): Bulma's, below the tablet and desktop breakpoints.

- **Nesting**: native CSS nesting, lowered by Lightning CSS for the browsers that lack it. `&` is needed for a class or
  a pseudo-class on the same element (`&.is-active`, `&:hover`). `&-suffix` (Sass) does not exist: write the full
  class name. Nesting under a selector list (`.a, .b { .c {} }`) gives `:is(.a, .b) .c`, whose specificity is that of
  the most specific selector of the list.
- **Variants by custom properties**: a variant sets custom properties, one rule uses them. See `bulma/palette.css`
  (`--palette`... for `.is-primary`...), `checkradio.css` (`--checkradio-size`).
- **Scoped styles**: `:deep(.child)` for the elements of a child component, `:slotted(.x)` for the content of a slot.
  A scoped style imports only `media.css`: Vue would scope the rules of any other imported file, which would then not
  match the elements a library creates.
- **No `//` comments**: they are not CSS.

## The dark theme

`html[data-theme='dark']` (`src/App.vue`) redefines tokens: a component that uses the right token needs no dark rule.
Pick the token by what the color is for, never by how it looks in the light theme:

- **A surface** (card, panel, overlay): `--app-surface`; a bar: `--app-bar`; the shell of the site (navigation, side menu):
  `--app-nav-background`. Not `white`, `--c2c-white`, `--c2c-light` or `lightgray`.
- **A field, a checkbox or radio box**: `--app-field-background`, border `--app-control-border`. The off track of a switch:
  `--app-switch-off`, border `--app-switch-off-border`.
- **Text, muted text, a border**: `--c2c-text`, `--app-text-muted`, `--app-border`. Not `black`, `#333` or `lightgray`.
- **A link, or text in the blue**: `--c2c-link-text`, `--c2c-primary-text` (hover: `--c2c-primary-text-hover`). On a
  surface that keeps its color in both themes: `--c2c-blue-on-light` or `--c2c-blue-on-dark`.
- **A fill, a border or a background in the blue**: `--c2c-link`, `--c2c-primary`. White text goes on them, so they stay
  the same blue on both themes (`--c2c-link-text` under white text is 2.3:1).
- **What floats over the page or a map** (a sheet, a popover, a panel, a modal): `--c2c-floating-radius` and
  `--c2c-floating-shadow`, closed by `<close-button>` (`generics/buttons/CloseButton.vue`). A tooltip: the class
  `.floating-tooltip` (`helpers.css`).

- A text token is not a fill: `--c2c-grey-darker` is near white on the dark theme, `--c2c-grey-dark` is its light text.
  `--c2c-white` stays white on purpose (the text on the colored buttons): a surface is `--app-surface`.
- The `-on-light` and `-on-dark` blues are the values; `-light` alone means a pale tint (`--c2c-primary-light`).
- A `html[data-theme='dark']` rule is for what a token cannot do: a third-party stylesheet (`vue-multiselect`), a
  different property (a thin outline for a glow), a surface with an exception. When only a color differs, add a role
  token in `App.vue` (its value in both themes) rather than a rule in the component.
- Every `html[data-theme='dark']` rule goes in `@media screen`: a page prints in the light theme, whatever the theme on
  screen (browsers print the text colors but not the backgrounds). For the same reason, a script does not choose what
  is printed from the theme (`effectiveTheme`): render both variants, and let the CSS show one.
- Contrast: text 4.5:1, a control or an icon 3:1, on every dark surface (`#1a1a1a` to `#3a3a3a`).

## Browsers

The browsers are those of `.browserslistrc` (c2corg/c2c_ui#4880, reviewed in c2corg/c2c_ui#4923): Lightning CSS
adds the prefixes and lowers what they lack (nesting, custom media, `color-mix()` of static colors). It cannot lower:

- `color-mix()` with `var()`: not before Safari 16.2 and Chrome 111 (c2corg/c2c_ui#4963);
- container queries (iOS 16), `:has()` (Firefox 121), `popover` (Firefox 125).

## Classes

Bulma's class names, as in [Bulma 0.9.4's documentation](https://versions.bulma.io/0.9.4/documentation/), which still
describes what they do. Only those the site uses exist (`bulma/README.md`).

- **Layout**: `.columns` / `.column` (`.is-4`, `.is-half`, `.is-narrow`, `.is-multiline`, `.is-mobile`...),
  `.container`, `.section`, `.level`, `.media`.
- **Elements**: `.box`, `.button` (`.buttons` for a group), `.content`, `.delete`, `.icon`, `.image`,
  `.notification`, `.progress`, `.table`, `.tag` (`.tags`), `.title` / `.subtitle`.
- **Forms**: `.field`, `.control`, `.input`, `.textarea`, `.select`, `.file`, `.help`, `.label`, and ours:
  `.is-checkradio`, `.switch`.
- **Components**: `.card`, `.dropdown`, `.modal`, `.tabs`.
- **Modifiers**: colors `.is-white`, `.is-light`, `.is-dark`, `.is-primary`, `.is-link`, `.is-info`, `.is-success`,
  `.is-warning`, `.is-danger`, and `.is-light` with a color for its light variant; sizes `.is-small`, `.is-medium`,
  `.is-large`; states `.is-active`, `.is-loading`.
- **Helpers**: text `.has-text-centered`, `.has-text-primary`, `.has-text-weight-bold`, `.is-size-1` to `.is-size-7`,
  `.is-italic`; visibility `.is-hidden-mobile`, `.is-hidden-tablet`...; flex `.is-flex`...; spacing `.mt-1`...; and
  those of `helpers.css`.

A class of Bulma the site does not use yet (`.is-outlined`, `.mt-6`...) does not exist: write its rules in the module
of `bulma/`.

## Checks

- `npm run lint:style`: stylelint (`.stylelintrc.json`).
- `src/styles.spec.ts` (`npm test`) fails when:
  - a style does not compile with Lightning CSS, or warns;
  - it uses a token or a breakpoint that does not exist;
  - it uses Sass;
  - a scoped style imports another file than `media.css`;
  - a dark rule is not in `@media screen`;
  - the global CSS has a class the code does not use.
