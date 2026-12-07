import { faCheck, faExclamation, faSquare, faTrashCan } from '@fortawesome/free-solid-svg-icons';
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { h } from 'vue';

import { addIcons, FaIcon, FaLayers, findIcon, iconSvg, parseTransform, toLookup } from './icons';

import outing from '@/assets/font-awesome-custom/js/document-type/outing';

addIcons(faCheck, faExclamation, faSquare, faTrashCan, outing);

const render = (props: Record<string, unknown>) => mount(() => h(FaIcon, props as never));
const CHECK = faCheck.icon[4] as string;

// the markup is Font Awesome's (@fortawesome/vue-fontawesome 3), which the styles and the specs of the site expect
describe('icons', () => {
  afterEach(() => vi.restoreAllMocks());

  it('finds an icon by its name, an alias, a prefix, with or without fa-', () => {
    expect(findIcon('check')).toBe(faCheck);
    expect(findIcon('fa-check')).toBe(faCheck);
    expect(findIcon(['fas', 'trash-alt'])).toBe(faTrashCan);
    expect(findIcon({ prefix: 'document-type', iconName: 'outing' })).toBe(outing);
    expect(findIcon(['far', 'check'])).toBeUndefined();
  });

  it('renders an icon as Font Awesome', () => {
    expect(render({ icon: 'check' }).html()).toBe(
      `<svg class="svg-inline--fa fa-check" data-prefix="fas" data-icon="check" role="img" viewBox="0 0 448 512" ` +
        `aria-hidden="true">\n  <path fill="currentColor" d="${CHECK}"></path>\n</svg>`
    );
  });

  it('names the icon, not the alias asked for, as Font Awesome', () => {
    const svg = render({ icon: 'trash-alt' });
    expect(svg.classes()).toContain('fa-trash-can');
    expect(svg.attributes('data-icon')).toBe('trash-can');
  });

  it('reads the class names of the web fonts', () => {
    expect(toLookup('fa-regular fa-window-maximize')).toEqual({ prefix: 'far', iconName: 'window-maximize' });
    expect(toLookup('fa-solid fa-check')).toEqual({ prefix: 'fas', iconName: 'check' });
    expect(toLookup('far fa-circle')).toEqual({ prefix: 'far', iconName: 'circle' });
  });

  it('renders nothing without an icon, as a computed one not known yet', () => {
    expect(render({ icon: undefined }).find('svg').exists()).toBe(false);
  });

  it('gives the classes of the props, and the attributes to the svg', () => {
    const svg = render({
      icon: 'check',
      fixedWidth: true,
      spin: true,
      inverse: true,
      size: '2x',
      rotation: 180,
      flip: 'both',
      class: 'has-text-primary',
      style: { color: 'green' },
    });
    expect(svg.classes()).toEqual([
      'svg-inline--fa',
      'fa-check',
      'fa-fw',
      'fa-spin',
      'fa-inverse',
      'fa-2x',
      'fa-rotate-180',
      'fa-flip-horizontal',
      'fa-flip-vertical',
      'has-text-primary',
    ]);
    expect(svg.attributes('style')).toBe('color: green;');
  });

  it('reads the boolean props given as attributes, in kebab-case', () => {
    const svg = mount({ template: '<fa-icon icon="check" fixed-width spin />', components: { FaIcon } });
    expect(svg.classes()).toEqual(['svg-inline--fa', 'fa-check', 'fa-fw', 'fa-spin']);
  });

  it('parses the power transforms', () => {
    expect(parseTransform('shrink-3 flip-h left-1 down-3')).toEqual({
      size: 13,
      x: -1,
      y: 3,
      rotate: 0,
      flipX: true,
      flipY: false,
    });
    expect(parseTransform('grow-2 up-18 rotate-45 flip-v')).toMatchObject({
      size: 18,
      y: -18,
      rotate: 45,
      flipY: true,
    });
    expect(parseTransform({ rotate: -45 })).toMatchObject({ size: 16, rotate: -45 });
    expect(parseTransform(undefined)).toBeUndefined();
  });

  it('transforms the path around the center of the icon, as Font Awesome', () => {
    const svg = render({ icon: 'check', transform: 'shrink-3 flip-h left-1 down-3' });
    expect(svg.attributes('style')).toBe('transform-origin: 0.375em 0.6875em;');
    const groups = svg.findAll('g');
    expect(groups[0].attributes('transform')).toBe('translate(224 256)');
    expect(groups[1].attributes('transform')).toBe('translate(-32, 96)  scale(-0.8125, 0.8125)  rotate(0 0 0)');
    expect(svg.find('path').attributes('transform')).toBe('translate(-224 -256)');
  });

  it('centers the transforms of an icon of 64 units at the height of the 512 units ones, as Font Awesome', () => {
    const svg = render({ icon: ['document-type', 'outing'], transform: 'shrink-4 up-2 left-2' });
    expect(svg.attributes('style')).toBe('transform-origin: 0.375em 0.375em;');
    expect(svg.findAll('g')[0].attributes('transform')).toBe('translate(32 256)');
    expect(svg.findAll('g')[1].attributes('transform')).toBe('translate(-64, -64)  scale(0.75, 0.75)  rotate(0 0 0)');
    expect(svg.find('path').attributes('transform')).toBe('translate(-32 -256)');
  });

  it('cuts an icon out of a mask icon', () => {
    const svg = render({ icon: 'exclamation', transform: 'shrink-6 rotate-45', mask: 'square' });
    expect(svg.attributes('viewBox')).toBe('0 0 448 512');
    expect(svg.attributes('style')).toBeUndefined();
    const clipId = svg.find('clipPath').attributes('id');
    const maskId = svg.find('mask').attributes('id');
    expect(svg.find('clipPath path').attributes('d')).toBe(faSquare.icon[4]);
    expect(svg.find('mask g').attributes('transform')).toBe('translate(224 256)');
    expect(svg.find('mask path').attributes()).toMatchObject({ fill: 'black', transform: 'translate(-64 -256)' });
    expect(svg.find('svg > rect').attributes()).toMatchObject({
      fill: 'currentColor',
      'clip-path': `url(#${clipId})`,
      mask: `url(#${maskId})`,
    });
    // another icon, other ids
    expect(render({ icon: 'exclamation', mask: 'square' }).find('clipPath').attributes('id')).not.toBe(clipId);
  });

  it('wraps an icon with a title in a span that carries it', () => {
    const wrapper = render({ icon: 'check', title: 'Saved', class: 'foo' });
    expect(wrapper.element.tagName).toBe('SPAN');
    expect(wrapper.attributes('title')).toBe('Saved');
    expect(wrapper.find('svg').classes()).toContain('foo');
    expect(wrapper.find('svg').attributes('title')).toBeUndefined();
  });

  it('renders nothing for an icon not registered, and says so once in development', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(render({ icon: 'not-an-icon' }).find('svg').exists()).toBe(false);
    render({ icon: 'not-an-icon' });
    expect(error).toHaveBeenCalledOnce();
    expect(error).toHaveBeenCalledWith('Icon not registered: fas not-an-icon');
  });

  it('stacks icons in layers', () => {
    const layers = mount(() => h(FaLayers, { fixedWidth: true, class: 'fa-lg' }, () => [h(FaIcon, { icon: 'check' })]));
    expect(layers.element.tagName).toBe('DIV');
    expect(layers.classes()).toEqual(['fa-layers', 'fa-fw', 'fa-lg']);
    expect(layers.find('svg').exists()).toBe(true);
  });

  it('gives the markup of a standalone SVG, usable as an image source', () => {
    const svg = iconSvg({ prefix: 'fas', iconName: 'check' });
    expect(svg).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" data-prefix="fas" data-icon="check" class="svg-inline--fa fa-check" ' +
        `role="img" viewBox="0 0 448 512" aria-hidden="true"><path fill="currentColor" d="${CHECK}"></path></svg>`
    );
    expect(new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('parsererror')).toBeNull();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(iconSvg('not-an-svg-icon')).toBe('');
    expect(error).toHaveBeenCalledWith('Icon not registered: fas not-an-svg-icon');
  });
});
