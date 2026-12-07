// The icons of the site: those of the Font Awesome packages and our own (src/assets/font-awesome-custom), drawn as an
// inline SVG. The few features of Font Awesome's library and Vue component the site uses, without them: they were
// 20 KiB (Brotli) of the startup JS, and injected 33 KB of CSS in the page. Their markup and classes are kept, styled by
// src/assets/css/fontawesome.css

import { type FunctionalComponent, h, mergeProps, type PropType, type VNode } from 'vue';

// as the icons of the Font Awesome packages: [width, height, aliases, unicode, path(s)]
export interface IconDefinition {
  prefix: string;
  iconName: string;
  icon: [number, number, (string | number)[], string | null, string | string[]];
}

export interface IconLookup {
  prefix: string;
  iconName: string;
}

// 'check', 'fa-check' or 'fa-regular fa-circle' (as the classes of Font Awesome's web fonts), ['far', 'circle'], or
// { prefix, iconName }
export type IconProp = string | [string, string] | IconLookup;

const icons = new Map<string, IconDefinition>();
const key = (prefix: string, iconName: string) => `${prefix}/${iconName}`;

/** Registers icons under their name and their aliases (e.g. trash-alt for trash-can) */
export function addIcons(...definitions: IconDefinition[]) {
  definitions.forEach((definition) => {
    icons.set(key(definition.prefix, definition.iconName), definition);
    definition.icon[2].forEach(
      (alias) => typeof alias === 'string' && icons.set(key(definition.prefix, alias), definition)
    );
  });
}

// the styles of the class names: fa-regular fa-circle is ['far', 'circle']
const STYLES: Record<string, string> = { 'fa-solid': 'fas', 'fa-regular': 'far', 'fa-brands': 'fab' };

export function toLookup(icon: IconProp): IconLookup {
  if (typeof icon === 'string') {
    const words = icon.trim().split(/\s+/);
    const style = words.find((word) => STYLES[word] || ['fas', 'far', 'fab'].includes(word));
    const name = words.filter((word) => word !== style).at(-1) ?? '';
    return { prefix: style ? (STYLES[style] ?? style) : 'fas', iconName: name.replace(/^fa-/, '') };
  }
  return Array.isArray(icon) ? { prefix: icon[0], iconName: icon[1] } : icon;
}

export function findIcon(icon: IconProp): IconDefinition | undefined {
  const { prefix, iconName } = toLookup(icon);
  return icons.get(key(prefix, iconName));
}

const paths = (definition: IconDefinition) => [definition.icon[4]].flat();

/** SVG markup of a registered icon that renders on its own, e.g. as a data: URL; empty if it is not registered */
export function iconSvg(icon: IconProp): string {
  const definition = findIcon(icon);
  if (!definition) {
    warnMissing(icon);
    return '';
  }
  const [width, height] = definition.icon;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" data-prefix="${definition.prefix}" data-icon="${definition.iconName}" ` +
    `class="svg-inline--fa fa-${definition.iconName}" role="img" viewBox="0 0 ${width} ${height}" aria-hidden="true">` +
    paths(definition)
      .map((d) => `<path fill="currentColor" d="${d}"></path>`)
      .join('') +
    '</svg>'
  );
}

// the transform prop, as Font Awesome's power transforms: 'shrink-6 up-2 rotate-45 flip-h', or { rotate: 45 }. Sizes
// and moves are in 1/16 em
interface Transform {
  size: number;
  x: number;
  y: number;
  rotate: number;
  flipX: boolean;
  flipY: boolean;
}

export type TransformProp = string | Partial<Transform>;

const IDENTITY: Transform = { size: 16, x: 0, y: 0, rotate: 0, flipX: false, flipY: false };

export function parseTransform(transform: TransformProp | undefined): Transform | undefined {
  if (!transform) {
    return undefined;
  }
  if (typeof transform !== 'string') {
    return { ...IDENTITY, ...transform };
  }
  const result = { ...IDENTITY };
  transform
    .toLowerCase()
    .split(/\s+/)
    .forEach((token) => {
      const [name, ...rest] = token.split('-');
      const value = parseFloat(rest.join('-'));
      if (name === 'flip') {
        result.flipX ||= rest[0] === 'h';
        result.flipY ||= rest[0] === 'v';
      } else if (!isNaN(value)) {
        if (name === 'grow') result.size += value;
        else if (name === 'shrink') result.size -= value;
        else if (name === 'left') result.x -= value;
        else if (name === 'right') result.x += value;
        else if (name === 'up') result.y -= value;
        else if (name === 'down') result.y += value;
        else if (name === 'rotate') result.rotate += value;
      }
    });
  return result;
}

// the units of the paths: 512 per em, 32 per 1/16 em
const UNITS_PER_16TH = 32;
// as Font Awesome, the vertical center of every icon, of its 512 units high ones: also ours of 14, 16 or 64 units, whose
// transforms were drawn this way
const CENTER_Y = 256;

/** The path of an icon, transformed around the center of its container (the icon, or its mask), as Font Awesome draws it */
function transformed(
  definition: IconDefinition,
  containerWidth: number,
  transform: Transform,
  attributes: Record<string, string>
): VNode {
  const scale = transform.size / 16;
  return h('g', { transform: `translate(${containerWidth / 2} ${CENTER_Y})` }, [
    h(
      'g',
      {
        transform:
          `translate(${transform.x * UNITS_PER_16TH}, ${transform.y * UNITS_PER_16TH})  ` +
          `scale(${scale * (transform.flipX ? -1 : 1)}, ${scale * (transform.flipY ? -1 : 1)})  ` +
          `rotate(${transform.rotate} 0 0)`,
      },
      paths(definition).map((d) =>
        h('path', { ...attributes, d, transform: `translate(${-definition.icon[0] / 2} ${-CENTER_Y})` })
      )
    ),
  ]);
}

let maskCount = 0;

/** The icon cut out of the mask icon (e.g. an exclamation mark in a square) */
function masked(definition: IconDefinition, mask: IconDefinition, transform: Transform): VNode[] {
  const id = ++maskCount;
  return [
    h('defs', [
      h(
        'clipPath',
        { id: `clip-${id}` },
        paths(mask).map((d) => h('path', { fill: 'currentColor', d }))
      ),
      h(
        'mask',
        {
          x: '0',
          y: '0',
          width: '100%',
          height: '100%',
          id: `mask-${id}`,
          maskUnits: 'userSpaceOnUse',
          maskContentUnits: 'userSpaceOnUse',
        },
        [
          h('rect', { x: '0', y: '0', width: '100%', height: '100%', fill: 'white' }),
          transformed(definition, mask.icon[0], transform, { fill: 'black' }),
        ]
      ),
    ]),
    h('rect', {
      fill: 'currentColor',
      'clip-path': `url(#clip-${id})`,
      mask: `url(#mask-${id})`,
      x: '0',
      y: '0',
      width: '100%',
      height: '100%',
    }),
  ];
}

// in development, as Font Awesome: an icon used without being registered (src/js/vue-plugins/font-awesome-config.ts)
const missing = new Set<string>();
function warnMissing(icon: IconProp) {
  const { prefix, iconName } = toLookup(icon);
  if (import.meta.env.DEV && !missing.has(key(prefix, iconName))) {
    missing.add(key(prefix, iconName));
    console.error(`Icon not registered: ${prefix} ${iconName}`);
  }
}

export interface FaIconProps {
  icon?: IconProp | null;
  fixedWidth?: boolean;
  spin?: boolean;
  inverse?: boolean;
  // lg, xl, 2xl, 2x or 3x, the sizes of src/assets/css/fontawesome.css
  size?: string;
  // the only rotation the site uses: another needs its rule in src/assets/css/fontawesome.css
  rotation?: 180 | '180';
  flip?: 'horizontal' | 'vertical' | 'both';
  transform?: TransformProp;
  mask?: IconProp;
  title?: string;
}

/**
 * <fa-icon icon="check" fixed-width />: the svg of a registered icon, with Font Awesome's classes, named after the icon
 * and not its alias (info-circle is circle-info). Nothing for an icon that is not registered. An icon with a title is
 * wrapped in a span that carries it, so that the browser shows the tooltip (as with Font Awesome 7, which rendered no
 * title)
 */
export const FaIcon: FunctionalComponent<FaIconProps> = (props, { attrs }) => {
  // no icon yet (a computed one), as Font Awesome: nothing
  if (!props.icon) {
    return null;
  }
  const definition = findIcon(props.icon);
  const mask = props.mask ? findIcon(props.mask) : undefined;
  if (!definition || (props.mask && !mask)) {
    warnMissing(definition ? props.mask! : props.icon);
    return null;
  }

  const transform = parseTransform(props.transform);
  const [width, height] = (mask ?? definition).icon;
  const classes = [
    'svg-inline--fa',
    `fa-${definition.iconName}`,
    {
      'fa-fw': props.fixedWidth,
      'fa-spin': props.spin,
      'fa-inverse': props.inverse,
      [`fa-${props.size}`]: !!props.size,
      [`fa-rotate-${props.rotation}`]: !!props.rotation,
      'fa-flip-horizontal': props.flip === 'horizontal' || props.flip === 'both',
      'fa-flip-vertical': props.flip === 'vertical' || props.flip === 'both',
    },
  ];

  let content: VNode[];
  if (mask) {
    content = masked(definition, mask, transform ?? IDENTITY);
  } else if (transform) {
    content = [transformed(definition, width, transform, { fill: 'currentColor' })];
  } else {
    content = paths(definition).map((d) => h('path', { fill: 'currentColor', d }));
  }

  const svg = h(
    'svg',
    mergeProps(
      {
        class: classes,
        // the center of the transforms of Font Awesome's CSS (layers)
        style:
          transform && !mask
            ? {
                'transform-origin': `${width / height / 2 + transform.x / 16}em ${0.5 + transform.y / 16}em`,
              }
            : undefined,
        'data-prefix': definition.prefix,
        'data-icon': definition.iconName,
        role: 'img',
        viewBox: `0 0 ${width} ${height}`,
        'aria-hidden': 'true',
      },
      attrs
    ),
    content
  );
  return props.title ? h('span', { title: props.title }, [svg]) : svg;
};
FaIcon.displayName = 'FaIcon';
FaIcon.inheritAttrs = false;
FaIcon.props = {
  // not required, as with Font Awesome: an icon known later
  icon: [String, Array, Object] as PropType<IconProp | null>,
  fixedWidth: Boolean,
  spin: Boolean,
  inverse: Boolean,
  size: String,
  rotation: [Number, String] as PropType<FaIconProps['rotation']>,
  flip: String as PropType<FaIconProps['flip']>,
  transform: [String, Object] as PropType<TransformProp>,
  mask: [String, Array, Object] as PropType<IconProp>,
  title: String,
};

/** <fa-layers>: icons stacked on each other (src/assets/css/fontawesome.css) */
export const FaLayers: FunctionalComponent<{ fixedWidth?: boolean }> = (props, { slots }) =>
  h('div', { class: ['fa-layers', { 'fa-fw': props.fixedWidth }] }, slots.default?.());
FaLayers.displayName = 'FaLayers';
FaLayers.props = { fixedWidth: Boolean };
