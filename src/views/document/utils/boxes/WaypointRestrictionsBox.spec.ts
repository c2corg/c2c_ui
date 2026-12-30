import { shallowMount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import WaypointRestrictionsBox from './WaypointRestrictionsBox.vue';

import type { WaypointRestriction } from '@/js/apis/c2c/schemas';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// as GET /waypoints/{id} gives it (v6_api tests/waypoint_restrictions/test_read.py)
const restriction = (fields: Partial<WaypointRestriction> = {}): WaypointRestriction => ({
  source: 'ffvl',
  source_ref: '1447',
  status: 'actif',
  restrictions: null,
  warnings: null,
  alert: null,
  source_updated_at: '2026-11-16T15:27:04+00:00',
  fetched_at: '2026-12-15T06:00:00+00:00',
  ...fields,
});

const mountBox = (restrictions?: WaypointRestriction[]) =>
  shallowMount(WaypointRestrictionsBox, {
    props: {
      document: { type: 'w', document_id: 1, waypoint_type: 'paragliding_takeoff', restrictions } as C2cDocument,
    },
    global: {
      stubs: { FaIcon: true },
      config: {
        globalProperties: {
          $gettext: (text: string, params?: Record<string, string>) =>
            text.replace(/%\{(\w+)\}/g, (_, key: string) => params?.[key] ?? ''),
          $dateUtils: { toLocalizedString: (date: string) => `day of ${date.slice(0, 10)}` },
        } as never,
      },
    },
  });

describe('WaypointRestrictionsBox', () => {
  it('is not shown without restrictions', () => {
    // another waypoint type (no field), a take-off without any, the editing view
    expect(mountBox().find('.waypoint-restrictions-box').exists()).toBe(false);
    expect(mountBox([]).find('.waypoint-restrictions-box').exists()).toBe(false);
    // an unknown source has no title nor link here
    expect(
      mountBox([restriction({ source: 'other' })])
        .find('.waypoint-restrictions-box')
        .exists()
    ).toBe(false);
  });

  it('shows the status, the texts of the FFVL, the page of the site and its date', () => {
    const wrapper = mountBox([
      restriction({
        status: 'non_praticable_temporaire',
        alert: 'Hélicoptères sous le col',
        restrictions: 'Interdit du 15 février au 15 juin\n(nidification)',
        warnings: 'Ligne électrique en bout d’attéro',
      }),
    ]);

    const tag = wrapper.find('.tag');
    expect(tag.text()).toBe('Temporarily closed');
    expect(tag.classes()).toContain('is-danger');
    expect(wrapper.find('.restriction-alert').text()).toContain('Hélicoptères sous le col');
    const texts = wrapper.findAll('.restriction-field .restriction-text').map((text) => text.text());
    expect(texts).toEqual(['Interdit du 15 février au 15 juin\n(nidification)', 'Ligne électrique en bout d’attéro']);
    expect(wrapper.find('.restriction-source a').attributes('href')).toBe(
      'https://federation.ffvl.fr/sites_pratique/voir/1447'
    );
    expect(wrapper.find('.restriction-source').text()).toContain('updated by the FFVL on day of 2026-11-16');
  });

  it('colours the statuses from open to forbidden, and shows an unknown one as the FFVL writes it', () => {
    const tagOf = (status: string) => mountBox([restriction({ status })]).find('.tag');

    expect(tagOf('actif').classes()).toContain('is-success');
    expect(tagOf('actif_autorisation_systematique_requise').classes()).toContain('is-warning');
    expect(tagOf('interdit_sauf_autorisation').classes()).toContain('is-danger');
    expect(tagOf('interdit').text()).toBe('Forbidden');
    expect(tagOf('en_cours_de_validation').text()).toBe('en_cours_de_validation');
    expect(tagOf('en_cours_de_validation').classes()).toContain('is-light');
    // names of the prototype of an object are no statuses
    for (const status of ['constructor', 'toString', '__proto__']) {
      expect(tagOf(status).text()).toBe(status);
      expect(tagOf(status).classes()).toContain('is-light');
    }
  });

  it('colours an active site orange when it has restrictions', () => {
    const tagOf = (fields: Partial<WaypointRestriction>) => mountBox([restriction(fields)]).find('.tag');

    expect(tagOf({}).text()).toBe('Active');
    expect(tagOf({ status: 'actif_autorisation_systematique_requise' }).text()).toBe(
      'Active, authorisation always required'
    );
    expect(tagOf({ restrictions: 'Interdit du 15 février au 15 juin' }).classes()).toContain('is-warning');
    expect(tagOf({ restrictions: 'Interdit du 15 février au 15 juin' }).text()).toBe('Active');
    // no restrictions, or only warnings: still green
    expect(tagOf({ restrictions: ' \n ' }).classes()).toContain('is-success');
    expect(tagOf({ warnings: 'Ligne électrique en bout d’attéro' }).classes()).toContain('is-success');
    // a closed site stays red
    expect(tagOf({ status: 'interdit', restrictions: 'Arrêté préfectoral' }).classes()).toContain('is-danger');
  });

  it('leaves out what says there is nothing to say, and the missing parts', () => {
    for (const warnings of ['RAS', 'r.a.s.', 'Rien à signaler', 'néant', '   ', '\n\n', ' \t\r\n ']) {
      expect(
        mountBox([restriction({ warnings })])
          .find('.restriction-field')
          .exists()
      ).toBe(false);
    }
    // texts made only of spaces or line breaks
    const blank = mountBox([restriction({ alert: ' \n ', restrictions: '\n\t' })]);
    expect(blank.find('.restriction-alert').exists()).toBe(false);
    expect(blank.find('.restriction-field').exists()).toBe(false);
    const wrapper = mountBox([restriction({ status: null, source_updated_at: null, warnings: 'ras, sauf le vent' })]);
    expect(wrapper.find('.tag').exists()).toBe(false);
    expect(wrapper.find('.restriction-alert').exists()).toBe(false);
    expect(wrapper.find('.restriction-field').text()).toContain('ras, sauf le vent');
    expect(wrapper.find('.restriction-source').text()).not.toContain('updated');
  });

  it('folds a long text to its first lines, and unfolds it on demand', async () => {
    // the rules of the ski area of Mont Lachat: many lines
    const long = Array.from({ length: 12 }, (_, line) => `Ligne ${line + 1} du règlement du domaine`).join('\n');
    const wrapper = mountBox([restriction({ restrictions: long, warnings: 'Attention au télésiège' })]);
    const [rules, warnings] = wrapper.findAll('.restriction-field');

    const text = rules.find('.restriction-text');
    const button = rules.find('button.restriction-more');
    // all the text is there, only its first lines are shown
    expect(text.text()).toBe(long);
    expect(text.classes()).toContain('is-folded');
    expect(button.text()).toBe('Show more');
    expect(button.attributes('aria-expanded')).toBe('false');
    expect(button.attributes('aria-controls')).toBe(text.attributes('id'));

    await button.trigger('click');
    expect(text.classes()).not.toContain('is-folded');
    expect(button.text()).toBe('Show less');
    expect(button.attributes('aria-expanded')).toBe('true');
    await button.trigger('click');
    expect(text.classes()).toContain('is-folded');

    // a short text is shown whole, with no button
    expect(warnings.find('.restriction-text').classes()).not.toContain('is-folded');
    expect(warnings.find('button').exists()).toBe(false);
    // one long line, as many characters as fill the first lines on a phone
    const line = mountBox([restriction({ warnings: 'Interdit. '.repeat(40) })]);
    expect(line.find('.restriction-text').classes()).toContain('is-folded');
  });

  it('counts the full lines of a text, not its blank lines, and leaves them out of the folded text', async () => {
    // four paragraphs, as the FFVL writes them: shown whole
    const four = mountBox([restriction({ restrictions: 'Un\r\n\r\nDeux\r\n\r\nTrois\r\n\r\nQuatre' })]);
    expect(four.find('.restriction-text').classes()).not.toContain('is-folded');
    expect(four.find('button.restriction-more').exists()).toBe(false);

    // five: folded, its first full lines one after the other
    const wrapper = mountBox([restriction({ restrictions: 'Un\r\n\r\nDeux\r\n\r\nTrois\r\n\r\nQuatre\r\n\r\nCinq' })]);
    const text = wrapper.find('.restriction-text');
    expect(text.classes()).toContain('is-folded');
    expect(text.text()).toBe('Un\nDeux\nTrois\nQuatre\nCinq');

    // unfolded, the text as written, its paragraphs apart
    await wrapper.find('button.restriction-more').trigger('click');
    expect(text.text()).toContain('Un\r\n\r\nDeux');
  });

  it('shows the texts as text, not as HTML', () => {
    const wrapper = mountBox([restriction({ restrictions: '<b>Interdit</b> <img src=x onerror=alert(1)>' })]);

    expect(wrapper.find('.restriction-field img').exists()).toBe(false);
    expect(wrapper.find('.restriction-field .restriction-text').text()).toBe(
      '<b>Interdit</b> <img src=x onerror=alert(1)>'
    );
  });
});
