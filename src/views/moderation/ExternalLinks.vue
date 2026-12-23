<template>
  <div>
    <p class="mb-4" v-translate>
      The links to other sites in the texts of the collaborative documents, as the link checker of the site found them,
      by site. A dead or parked domain, a page that changed completely, or sent to the home page: to correct or remove
      in the texts. A link still fine can be said genuine, a whole site trusted.
    </p>

    <details class="mb-4 link-help">
      <summary class="has-text-link is-size-7" v-translate>What do the statuses and the reviews mean?</summary>
      <div class="content is-size-7 mt-2">
        <p v-translate>
          A followed link has no rel="nofollow": the search engines credit the site linked. Every other link of the
          texts is not followed, so that a domain taken over gains nothing from camptocamp. A link checked fine lately
          is followed without anything to do; one not checked fine for three months is not any more.
        </p>
        <dl>
          <template v-for="status of EXTERNAL_LINK_FILTERS" :key="status">
            <dt>
              <span class="tag" :class="tagClass(status)">{{ statusLabel(status) }}</span>
            </dt>
            <dd>{{ statusHelp(status) }}</dd>
          </template>
        </dl>
        <p class="has-text-weight-semibold" v-translate>The reviews</p>
        <dl>
          <dt v-translate>Still the right page</dt>
          <dd v-translate>
            The link is followed, unless dead, failing or for sale (a changed page too: its title becomes the one of
            reference, it is checked again at the next run). It stays reviewed until its title changes completely. For a
            site that cannot be checked automatically, it is the check by hand, for a year.
          </dd>
          <dt v-translate>Not the right page any more</dt>
          <dd v-translate>
            The site is fine, but this page is gone, or replaced by a generic one. Never followed, even of a trusted
            site, until undone. To correct in the texts.
          </dd>
          <dt v-translate>Taken over</dt>
          <dd v-translate>
            The domain belongs to someone else now. Never followed, until undone. To remove from the texts.
          </dd>
          <dt v-translate>Trust this site</dt>
          <dd v-translate>
            All the links of the site are followed, even those not checked or redirected to another site, but the dead,
            failing, for sale, changed ones, and those said not the right page any more or taken over.
          </dd>
          <dt v-translate>Check again</dt>
          <dd v-translate>The link is checked at the next run of the link checker (every 10 minutes), first.</dd>
          <dt v-translate>Use the new address</dt>
          <dd v-translate>
            For a link redirected to another address: the texts of the documents get the new address, each document a
            new version in your name (undone from its history). The link is checked again first: only a redirection to a
            page that answers is used, not one to a home or login page. Open the new address first: replace only if it
            is the right page.
          </dd>
        </dl>
        <p class="has-text-weight-semibold" v-translate>The lists</p>
        <dl>
          <template v-for="tab of VIEWS" :key="tab">
            <dt>{{ viewLabel(tab) }}</dt>
            <dd>{{ viewHelp(tab) }}</dd>
          </template>
        </dl>
      </div>
    </details>

    <!-- the lists: one at a time -->
    <div class="tabs mb-2 link-views">
      <!-- the tabs of the list below (not pages): one in the Tab order, the others reached with the arrow keys -->
      <ul role="tablist" :aria-label="$gettext('Lists')" @keydown="onTabKey">
        <li v-for="tab of VIEWS" :key="tab" role="presentation" :class="{ 'is-active': view === tab }">
          <a
            :id="'external-links-tab-' + tab"
            role="tab"
            class="view-tab"
            :class="'view-' + tab"
            :aria-selected="view === tab"
            aria-controls="external-links-panel"
            :tabindex="view === tab ? 0 : -1"
            @click="setView(tab)"
          >
            {{ viewLabel(tab) }}
            <span v-if="tab === 'new'" class="tag is-rounded ml-1" :class="{ 'is-primary': newLinks }">{{
              newLinks
            }}</span>
            <span v-if="tab === 'hand'" class="tag is-rounded ml-1" :class="{ 'is-primary': handChecks }">{{
              handChecks
            }}</span>
            <span v-if="tab === 'archived'" class="tag is-rounded ml-1">{{ archivedLinks }}</span>
            <span v-if="tab === 'videos'" class="tag is-rounded ml-1" :class="{ 'is-danger': videosNotPlayable }">{{
              videosNotPlayable
            }}</span>
          </a>
        </li>
      </ul>
    </div>
    <div id="external-links-panel" role="tabpanel" :aria-labelledby="'external-links-tab-' + view">
      <p class="is-size-7 has-text-grey mb-3 view-hint">{{ viewHelp(view) }}</p>

      <form class="field has-addons mb-2" role="search" @submit.prevent="search">
        <div class="control is-expanded">
          <input
            v-model="typed"
            type="search"
            class="input is-small link-search"
            :placeholder="$gettext('Site or address')"
            :aria-label="$gettext('Site or address')"
          />
        </div>
        <div class="control">
          <button type="submit" class="button is-small" :aria-label="$gettext('Search')">
            <fa-icon icon="search" />
          </button>
        </div>
      </form>

      <!-- the statuses of the two lists by status; separate buttons: they wrap on a phone -->
      <div v-if="byStatus" class="mb-2 status-filters">
        <p class="is-size-7 has-text-grey mb-1">
          {{ $gettext('Statuses shown:') }}
          <button type="button" class="link-button ml-1 statuses-all" @click="setStatuses([...EXTERNAL_LINK_FILTERS])">
            {{ $gettext('all') }}
          </button>
          ·
          <button type="button" class="link-button statuses-default" @click="setStatuses([...DEFAULT_STATUSES])">
            {{ $gettext('those to look at') }}
          </button>
        </p>
        <div class="buttons are-small mb-0">
          <button
            v-for="status of EXTERNAL_LINK_FILTERS"
            :key="status"
            type="button"
            class="button status-filter"
            :class="filterClass(status)"
            :aria-pressed="statuses.includes(status)"
            @click="toggleStatus(status)"
          >
            <fa-icon v-if="statuses.includes(status)" icon="check" class="mr-1" />
            <fa-icon v-else icon="circle" class="mr-1 status-dot" :class="dotClass(status)" />{{
              statusLabel(status)
            }}&nbsp;<span class="has-text-weight-semibold">{{ counts[status] ?? 0 }}</span>
          </button>
        </div>
      </div>

      <!-- what the list shows, each filter undone in one click -->
      <p class="is-size-7 mb-2 list-summary">
        <span class="has-text-weight-semibold">{{ viewLabel(view) }}</span>
        <template v-if="byStatus">
          · <span class="summary-statuses">{{ statusesSummary }}</span>
        </template>
        <span v-if="host" class="tag is-info is-light ml-1">
          <fa-icon icon="globe" class="mr-1" />{{ host }}
          <button class="delete is-small host-clear" :aria-label="$gettext('All sites')" @click="setHost(null)" />
        </span>
        <span v-if="q" class="tag is-light ml-1">
          « {{ q }} »
          <button
            class="delete is-small search-clear"
            :aria-label="$gettext('Clear the search')"
            @click="clearSearch"
          />
        </span>
        <span v-if="!page.error && (!page.loading || links.length)" class="has-text-grey">
          — {{ $gettext('Found:') }} {{ total }}
        </span>
      </p>

      <div v-if="page.error" class="notification is-danger" v-translate>The links could not be loaded.</div>
      <p v-else-if="!page.loading && links.length === 0" class="has-text-grey" v-translate>No link.</p>

      <section v-for="group of groups" :key="group.host" class="mb-5 external-host">
        <div class="is-flex is-align-items-center is-justify-content-space-between host-header">
          <h3 class="is-size-6 has-text-weight-semibold">
            <fa-icon icon="globe" class="mr-1 has-text-grey" />
            <!-- a button, as a link: reached with Tab, pressed with Enter -->
            <button
              v-if="!host"
              type="button"
              class="host-name"
              :title="$gettext('Only this site')"
              @click="setHost(group.host)"
            >
              {{ group.host }}
            </button>
            <span v-else>{{ group.host }}</span>
            <span v-if="group.trusted" class="tag is-success is-light ml-2" v-translate>Trusted site</span>
          </h3>
          <button
            class="button is-small host-trust"
            :class="{ 'is-loading': busy === 'host:' + group.host }"
            @click="trustHost(group.host, !group.trusted)"
          >
            <span v-if="group.trusted" v-translate>Do not trust this site</span>
            <span v-else v-translate>Trust this site</span>
          </button>
        </div>

        <div v-if="group.uncheckable" class="notification is-info is-light is-size-7 mt-2 mb-2 host-uncheckable">
          <p class="has-text-weight-semibold" v-translate>
            This site cannot be checked automatically: it refuses the link checker.
          </p>
          <p v-if="group.trusted" v-translate>
            The site is trusted: its links are taken as genuine (followed by the search engines), unless one of them is
            said not to be the right page any more.
          </p>
          <p v-else v-translate>
            The site is not trusted: its links are not followed by the search engines until checked by hand.
          </p>
          <p v-translate>
            You can check a link by hand: open it, then say whether it still leads to the right page. A check by hand
            counts for a year.
          </p>
        </div>

        <div v-for="link of group.links" :key="link.url" class="box external-link-item mt-2">
          <div class="is-flex is-justify-content-space-between is-align-items-start">
            <div class="link-body">
              <p class="is-size-7">
                <!-- the videos: what their site says (the video checker) only; the link checker's status says
                     nothing of them, their sites answer 200 even for a removed video -->
                <template v-if="!videosOnly">
                  <span class="tag mr-2 link-status-tag" :class="tagClass(link.status)">{{
                    statusLabel(link.status)
                  }}</span>
                  <span v-if="detail(link)" class="has-text-grey mr-2">{{ detail(link) }}</span>
                </template>
                <span
                  v-if="link.review"
                  class="tag is-light mr-2"
                  :class="link.review === 'genuine' ? 'is-success' : 'is-danger'"
                >
                  {{ reviewLabel(link.review) }}
                </span>
                <!-- a video: what its site says of it (the video checker), in every list -->
                <span v-if="link.video" class="tag mr-2 video-tag" :class="videoTagClass(link.video)">{{
                  videoLabel(link.video)
                }}</span>
                <!-- added lately by a contributor, not reviewed: in every list -->
                <span v-if="link.new" class="tag is-primary is-light mr-2 new-tag">{{ $gettext('New') }}</span>
                <!-- reviewed, but still to do: the address in the texts to update -->
                <span
                  v-if="link.review === 'genuine' && link.replaceable && link.final_url"
                  class="tag is-info is-light new-address-tag"
                  >{{ $gettext('New address to use') }}</span
                >
              </p>
              <p
                v-if="link.video?.status === 'ok' && link.video.title"
                class="is-size-7 has-text-grey mt-1 video-credit"
              >
                {{ link.video.title }}<template v-if="link.video.author_name"> · {{ link.video.author_name }}</template>
              </p>
              <p v-if="link.reviewed_at" class="is-size-7 has-text-grey mt-1 reviewed-by">
                {{
                  $gettext('Checked by hand on %{date}', { date: $dateUtils.toLocalizedString(link.reviewed_at, 'll') })
                }}
                <template v-if="link.reviewed_by?.name">· {{ link.reviewed_by.name }}</template>
                <span v-if="link.hand_check_due" class="has-text-warning-dark">
                  · {{ $gettext('more than a year ago: to check again') }}
                </span>
              </p>
              <p v-else-if="link.host_uncheckable" class="is-size-7 has-text-grey mt-1 reviewed-by" v-translate>
                Never checked by hand
              </p>
              <p class="mt-1 url">
                <a :href="link.url" target="_blank" rel="noopener noreferrer nofollow">{{ link.url }}</a>
              </p>
              <p v-if="link.final_url" class="is-size-7 url">
                <span class="has-text-grey">→</span>
                <a :href="link.final_url" target="_blank" rel="noopener noreferrer nofollow">{{ link.final_url }}</a>
                <span v-if="link.permanent === false" class="has-text-grey temporary-redirection" v-translate>
                  (temporary redirection)
                </span>
              </p>
              <div
                v-if="confirming === link.url && link.final_url"
                class="notification is-info is-light mt-2 replace-confirm"
              >
                <p v-translate>
                  The texts of the documents below get the new address. Each document gets a new version in your name.
                </p>
                <p class="is-size-7 mt-1 url">{{ link.url }} → {{ link.final_url }}</p>
                <p
                  v-if="temporaryRedirection(link)"
                  class="is-size-7 mt-1 has-text-weight-semibold replace-temporary"
                  v-translate
                >
                  The site redirects this link temporarily only: open the new address and replace only if it is the
                  right page.
                </p>
                <p
                  v-if="movedAgain.has(link.url)"
                  class="is-size-7 mt-1 has-text-weight-semibold replace-moved-again"
                  v-translate
                >
                  The link now leads to this other address: open it and replace only if it is the right page.
                </p>
                <p class="is-size-7 mt-1">
                  {{ $ngettext('%{n} document to change', '%{n} documents to change', link.documents_count) }}
                </p>
                <div class="buttons are-small mt-2">
                  <button
                    class="button is-info replace-confirm-button"
                    :class="{ 'is-loading': busy === 'replace:' + link.url }"
                    @click="replaceLink(link)"
                    v-translate
                  >
                    Replace
                  </button>
                  <button class="button replace-cancel" @click="confirming = null" v-translate>Cancel</button>
                </div>
              </div>
              <p
                v-if="replaceErrors.get(link.url)"
                class="notification is-danger is-light is-size-7 mt-2 replace-error"
              >
                {{ replaceErrors.get(link.url) }}
              </p>
              <div
                v-if="skippedBy.get(link.url)?.length"
                class="notification is-warning is-light is-size-7 mt-2 replace-skipped"
              >
                <p v-translate>
                  Not replaced in these texts, where the address is written otherwise: to change by hand.
                </p>
                <ul>
                  <li
                    v-for="skipped of skippedBy.get(link.url)"
                    :key="skipped.document_id + (skipped.lang ?? '') + (skipped.field ?? '')"
                  >
                    <router-link :to="skippedRoute(link, skipped)">{{ skippedTitle(link, skipped) }}</router-link>
                    <span v-if="skipped.field" class="tag is-info is-light ml-1">{{ $gettext('Website') }}</span>
                    <span v-else class="tag is-light ml-1">{{ skipped.lang }}</span>
                  </li>
                </ul>
              </div>
              <div v-if="!videosOnly && titleChanged(link)" class="is-size-7 mt-1 title-change">
                <p>
                  <span class="has-text-grey">{{ referenceTitleLabel(link) }}</span> « {{ link.first_title }} »
                </p>
                <p>
                  <span class="has-text-grey">{{ $gettext('Title now:') }}</span> « {{ link.last_title }} »
                </p>
              </div>
              <p v-else-if="!videosOnly && link.last_title" class="is-size-7 mt-1">
                <span class="has-text-grey">{{ $gettext('Title:') }}</span> « {{ link.last_title }} »
              </p>
              <!-- the videos: when the video checker asked their site -->
              <p v-if="videosOnly" class="is-size-7 has-text-grey mt-1 video-checked">
                <template v-if="link.video?.checked_at">
                  {{ $gettext('Checked %{ago}', { ago: $dateUtils.timeAgo(link.video.checked_at) }) }}
                </template>
                <template v-else>{{ $gettext('Not checked yet') }}</template>
                <!-- "Check again" asked (recheck): said here too -->
                <template v-if="recheckPending(link)">
                  · {{ $gettext('to be checked again at the next run') }}</template
                >
              </p>
              <p v-else class="is-size-7 has-text-grey mt-1">
                <template v-if="link.failures && link.first_failure_at">
                  {{
                    $ngettext('%{n} failure since %{date}', '%{n} failures since %{date}', link.failures, {
                      date: $dateUtils.toLocalizedString(link.first_failure_at, 'll'),
                    })
                  }}
                  ·
                </template>
                <template v-if="link.last_checked_at">
                  {{ $gettext('Checked %{ago}', { ago: $dateUtils.timeAgo(link.last_checked_at) }) }}
                </template>
                <template v-else>{{ $gettext('Not checked yet') }}</template>
                <template v-if="recheckPending(link)">
                  · {{ $gettext('to be checked again at the next run') }}</template
                >
              </p>
              <!-- the copy the Wayback Machine kept, proposed for a page gone, or used by the texts -->
              <link-archive
                v-if="link.archive"
                :link="link"
                :archive="link.archive"
                @decided="(decision, action) => onArchive(link, decision, action)"
              />
              <ul class="mt-2 documents">
                <li v-for="doc of link.documents" :key="doc.document_id">
                  <icon-document :document-type="letterToDocumentType[doc.document_type]" fixed-width />
                  <router-link :to="documentRoute(doc.document_type, doc.document_id, doc.langs[0])">
                    {{ titleOf(doc) }}
                  </router-link>
                  <span v-for="lang of doc.langs" :key="lang" class="tag is-light ml-1">{{ lang }}</span>
                  <!-- the address field of the document, not a text -->
                  <span v-for="field of doc.fields ?? []" :key="field" class="tag is-info is-light ml-1 field-tag">{{
                    $gettext('Website')
                  }}</span>
                  <!-- how the texts write the link: its labels, an image, the address alone -->
                  <template v-for="label of doc.labels ?? []" :key="label">
                    <span v-if="label" class="is-size-7 ml-1 link-label">«&nbsp;{{ label }}&nbsp;»</span>
                    <span v-else class="tag is-light ml-1 image-tag">{{ $gettext('Image') }}</span>
                    <!-- a new link whose label is the address of another site: half updated, or deceptive -->
                    <span
                      v-if="label && link.new && doc.other_site_labels?.includes(label)"
                      class="tag is-warning is-light ml-1 other-site-tag"
                      :title="
                        $gettext(
                          'This label is the address of another site than the link: the link was half updated, or it is deceptive'
                        )
                      "
                      >{{ $gettext('Label of another site') }}</span
                    >
                  </template>
                  <span
                    v-if="doc.bare"
                    class="tag is-light ml-1 bare-tag"
                    :title="$gettext('The address is written alone in the text, with no label')"
                    >{{ $gettext('Bare address') }}</span
                  >
                  <span v-if="doc.added_at" class="is-size-7 has-text-grey ml-1 added">
                    {{ $gettext('added') }} {{ $dateUtils.toLocalizedString(doc.added_at, 'll') }}
                    <template v-if="doc.added_by">
                      {{ $gettext('by') }} <contributor-link :contributor="doc.added_by" />
                    </template>
                  </span>
                </li>
                <li v-if="link.documents_count > link.documents.length" class="has-text-grey is-size-7">
                  {{ $ngettext('and %{n} other', 'and %{n} others', link.documents_count - link.documents.length) }}
                </li>
              </ul>
            </div>

            <div class="buttons are-small is-flex-shrink-0 ml-3 is-flex-direction-column is-align-items-stretch">
              <!-- a link checked by hand a year ago: confirmed again -->
              <button
                v-if="!link.review || link.hand_check_due"
                class="button is-success is-light review-genuine"
                :class="{ 'is-loading': busy === link.url }"
                :title="$gettext('The link still leads to the right page')"
                @click="review(link, 'genuine')"
              >
                <fa-icon icon="check" class="mr-1" /><span v-translate>Still the right page</span>
              </button>
              <p v-if="!link.review || link.hand_check_due" class="is-size-7 has-text-grey action-help" v-translate>
                Followed, unless it fails
              </p>
              <template v-if="!link.review">
                <button
                  class="button is-danger is-light review-gone"
                  :class="{ 'is-loading': busy === link.url }"
                  :title="$gettext('The page is gone, or the link leads to another page (a generic one...)')"
                  @click="review(link, 'gone')"
                >
                  <fa-icon icon="xmark" class="mr-1" /><span v-translate>Not the right page any more</span>
                </button>
                <p class="is-size-7 has-text-grey action-help" v-translate>Never followed: to correct</p>
                <button
                  class="button is-danger is-light review-taken-over"
                  :class="{ 'is-loading': busy === link.url }"
                  :title="$gettext('The domain was taken over: the link must be removed')"
                  @click="review(link, 'taken_over')"
                >
                  <span v-translate>Taken over</span>
                </button>
                <p class="is-size-7 has-text-grey action-help" v-translate>Never followed: to remove</p>
              </template>
              <button
                v-else
                class="button review-undo"
                :class="{ 'is-loading': busy === link.url }"
                @click="review(link, null)"
              >
                <span v-translate>Undo the review</span>
              </button>
              <template v-if="link.replaceable && link.final_url">
                <button
                  class="button is-info is-light replace"
                  :disabled="confirming === link.url"
                  :title="$gettext('Write the address the link leads to now in the texts')"
                  @click="askReplace(link)"
                >
                  <fa-icon icon="pen" class="mr-1" /><span v-translate>Use the new address</span>
                </button>
                <p class="is-size-7 has-text-grey action-help" v-translate>
                  In the texts: a new version of each document
                </p>
              </template>
              <button
                class="button recheck"
                :disabled="recheckPending(link)"
                :class="{ 'is-loading': busy === 'recheck:' + link.url }"
                @click="recheck(link)"
              >
                <fa-icon icon="rotate" class="mr-1" /><span v-translate>Check again</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <div v-if="actionError" class="notification is-danger" v-translate>The change could not be saved.</div>
      <div v-if="replaceUnsure" class="notification is-warning is-light replace-unsure">
        <button class="delete" :aria-label="$gettext('Close')" @click="replaceUnsure = null" />
        {{
          $gettext(
            'The server took too long to answer: the address may have been replaced all the same. The list is loaded again: if the link is still listed, it was not replaced, or only in some documents.'
          )
        }}
        <p class="is-size-7 url">{{ replaceUnsure }}</p>
      </div>
      <div v-if="replaced" class="notification is-success is-light replaced">
        <button class="delete" :aria-label="$gettext('Close')" @click="replaced = null" />
        {{ $gettext('Address replaced, documents changed:') }} {{ replaced.documents }}
        <p class="is-size-7 url">{{ replaced.url }} → {{ replaced.new_url }}</p>
      </div>

      <div class="has-text-centered mt-4">
        <button
          v-if="links.length < total"
          class="button"
          :class="{ 'is-loading': page.loading }"
          data-scroll-top-avoid
          @click="loadMore"
          v-translate
        >
          More
        </button>
        <span v-else-if="page.loading" class="button is-loading is-white" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref, shallowRef, watch } from 'vue';
import { useRoute } from 'vue-router';

import LinkArchive from './LinkArchive.vue';
import { documentRoute, documentTitle, type ListedDocument } from './deleted-documents';

import type { ApiData } from '@/js/apis/BaseApi';
import c2c from '@/js/apis/c2c';
import { apiErrors } from '@/js/apis/c2c/api-errors';
import {
  EXTERNAL_LINK_FILTERS,
  type ExternalLink,
  type LinkVideo,
  type ExternalLinkFilter,
  type ExternalLinkReview,
  type LinkArchive as Archive,
  type LinkArchiveAction,
} from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';
import constants from '@/js/constants';

const PAGE_SIZE = 30;

// listed by default, as the API: the links that need a look
const DEFAULT_STATUSES: ExternalLinkFilter[] = ['gone', 'dead', 'failing', 'parked', 'suspect', 'offsite'];

// by what is to do: red, to correct or remove; yellow, to look at; blue, fine, the address could be updated; green,
// fine; grey, nothing to do (or nothing the checker can tell)
const STATUS_COLORS: Record<ExternalLinkFilter, string | null> = {
  gone: 'is-danger',
  dead: 'is-danger',
  parked: 'is-danger',
  failing: 'is-warning',
  suspect: 'is-warning',
  offsite: 'is-warning',
  moved: 'is-info',
  ok: 'is-success',
  blocked: null,
  unchecked: null,
};

/** A status filter: solid in its color when selected, plain otherwise (a dot of its color) */
function filterClass(status: ExternalLinkFilter): string {
  if (statuses.value.includes(status)) {
    return STATUS_COLORS[status] ?? 'is-dark';
  }
  return 'is-unselected';
}

/** The dot of a status filter not selected: its color (grey: none) */
function dotClass(status: ExternalLinkFilter): string {
  const color = STATUS_COLORS[status];
  return color ? color.replace('is-', 'has-text-') : 'has-text-grey-light';
}

/** The tag of a status: its color, light (grey: none) */
function tagClass(status: ExternalLinkFilter): string {
  const color = STATUS_COLORS[status];
  return color ? `${color} is-light` : 'is-light';
}

const { $gettext, $documentUtils, $dateUtils } = useGlobalProperties();
const { letterToDocumentType } = constants;

const titleOf = (doc: ListedDocument) => documentTitle($documentUtils, doc);

// the lists: waiting for a decision (or still to do), settled, added lately, to check by hand, replaced by their
// archived copy, of the video sites
const VIEWS = ['review', 'reviewed', 'new', 'hand', 'archived', 'videos'] as const;
type View = (typeof VIEWS)[number];

// opened from a link marked on a document page (link-marks.ts)
const route = useRoute();

/** The list and search the address asks for: a link marked on a document page, its list (to check by hand for one) */
function fromRoute() {
  const url = typeof route.query.q === 'string' ? route.query.q.trim() : '';
  return { url, view: (route.query.view === 'hand' ? 'hand' : 'review') as View };
}

const routeAsked = fromRoute();

const view = ref<View>(routeAsked.view);
// the links reviewed genuine or of a trusted site
const reviewed = computed(() => view.value === 'reviewed');
// the links to check by hand, whatever their status
const hand = computed(() => view.value === 'hand');
// the links added lately by contributors, not reviewed, whatever their status
const newOnly = computed(() => view.value === 'new');
// the links whose texts link their archived copy
const archivedOnly = computed(() => view.value === 'archived');
// the links of the video sites, the removed or not playable videos first
const videosOnly = computed(() => view.value === 'videos');
// the lists filtered by status
const byStatus = computed(() => view.value === 'review' || view.value === 'reviewed');

// searched on the address of a link marked on a document page: every status
const statuses = ref<ExternalLinkFilter[]>(routeAsked.url ? [...EXTERNAL_LINK_FILTERS] : [...DEFAULT_STATUSES]);
const host = ref<string | null>(null);
// the search typed, and the one of the list
const typed = ref(routeAsked.url);
const q = ref(routeAsked.url);
const handChecks = ref(0);
const newLinks = ref(0);
const archivedLinks = ref(0);
const videosNotPlayable = ref(0);

const links = ref<ExternalLink[]>([]);
const total = ref(0);
const counts = ref<Record<string, number>>({});
// the query the list shows: an answer to an earlier one (filters changed meanwhile) is dropped
let generation = 0;

const page = shallowRef<ApiData>(load(0));

// the action going on: a URL (review), 'recheck:' + URL, 'host:' + host, 'replace:' + URL
const busy = ref<string | null>(null);
const actionError = ref(false);
// when a moderator asked to check a link again: the last check the server had then (its clock, not the browser's),
// until the list shows another one
const rechecked = reactive(new Map<string, string | null>());

/** A check asked for and not shown yet */
function recheckPending(link: ExternalLink): boolean {
  return rechecked.has(link.url) && rechecked.get(link.url) === (link.last_checked_at ?? null);
}

/** The links of the page by site, in the order of the API (by host) */
const groups = computed(() => {
  const result: { host: string; trusted: boolean; uncheckable: boolean; links: ExternalLink[] }[] = [];
  for (const link of links.value) {
    const last = result[result.length - 1];
    if (last?.host === link.host) {
      last.links.push(link);
    } else {
      result.push({
        host: link.host,
        trusted: link.host_review === 'trusted',
        uncheckable: !!link.host_uncheckable,
        links: [link],
      });
    }
  }
  return result;
});

function viewLabel(tab: View): string {
  switch (tab) {
    case 'review':
      return $gettext('To review');
    case 'reviewed':
      return $gettext('Reviewed');
    case 'new':
      return $gettext('New links');
    case 'archived':
      return $gettext('Archived');
    case 'videos':
      return $gettext('Videos');
    default:
      return $gettext('To check by hand');
  }
}

function viewHelp(tab: View): string {
  switch (tab) {
    case 'review':
      return $gettext(
        'The links waiting for a decision, and the reviewed ones still to act on: not followed (dead, failing, for sale, changed, not the right page any more), or redirected to a new address to use.'
      );
    case 'reviewed':
      return $gettext(
        'The links said still the right page, or of a trusted site. There, a link redirected can still get its new address.'
      );
    case 'new':
      return $gettext(
        'The links added to the texts in the last 30 days by contributors and not reviewed yet, whatever their status, the last added first. A review takes a link off this list.'
      );
    case 'archived':
      return $gettext(
        'The links replaced in the texts by the copy of their page the Wayback Machine kept, the last decided first. Another copy can be chosen, or the decision undone: the texts link the address again.'
      );
    case 'videos':
      return $gettext(
        'The links to YouTube, Vimeo and Dailymotion, whatever their status, the videos their site says removed or not playable on other sites first. These sites show a page even for a removed video: the video checker asks them about each video.'
      );
    default:
      return $gettext(
        'The links of the sites the link checker cannot read, never checked by hand or more than a year ago, whatever their status.'
      );
  }
}

/** The statuses shown, said in short */
const statusesSummary = computed(() => {
  const shown = statuses.value;
  if (EXTERNAL_LINK_FILTERS.every((status) => shown.includes(status))) {
    return $gettext('all statuses');
  }
  if (shown.length === DEFAULT_STATUSES.length && DEFAULT_STATUSES.every((status) => shown.includes(status))) {
    return $gettext('the statuses to look at');
  }
  return EXTERNAL_LINK_FILTERS.filter((status) => shown.includes(status))
    .map(statusLabel)
    .join(', ');
});

function statusLabel(status: ExternalLinkFilter): string {
  switch (status) {
    case 'gone':
      return $gettext('Not the right page (by hand)');
    case 'dead':
      return $gettext('Dead');
    case 'failing':
      return $gettext('Failing');
    case 'parked':
      return $gettext('Domain for sale');
    case 'suspect':
      return $gettext('Suspect page');
    case 'offsite':
      return $gettext('Redirected to another site');
    case 'moved':
      return $gettext('Moved');
    case 'blocked':
      return $gettext('Not checkable');
    case 'ok':
      return $gettext('OK');
    default:
      return $gettext('Not checked yet');
  }
}

function statusHelp(status: ExternalLinkFilter): string {
  switch (status) {
    case 'gone':
      return $gettext(
        'Said by a moderator: the page is gone, or the link leads to another page now. Never followed, even of a trusted site. To correct in the texts.'
      );
    case 'dead':
      return $gettext(
        'Failed at least 3 times over 2 weeks, or no web address (a file of a computer, a malformed address). Not followed. Checked again every 3 months. To correct or remove in the texts.'
      );
    case 'failing':
      return $gettext(
        'Failed lately: page not found, no such domain, invalid certificate, sent to the home page or a login page, password asked... Not followed. Checked again every week: dead after 3 failures over 2 weeks, back to fine at the first good answer.'
      );
    case 'parked':
      return $gettext(
        'The domain is for sale, or parked. Never followed, even reviewed or of a trusted site. To remove, or to say taken over.'
      );
    case 'suspect':
      return $gettext(
        'The title of the page changed completely since the link was first checked, or looks like spam. Not followed. To open: still the right page, or not.'
      );
    case 'offsite':
      return $gettext(
        'Redirected to another site. Followed only once said still the right page, or of a trusted site. To open.'
      );
    case 'moved':
      return $gettext(
        'Redirected to another page of the same site, or to the same page on a new domain. Followed. The address could be updated in the texts.'
      );
    case 'blocked':
      return $gettext(
        'The site forbids the link checkers (robots.txt): never asked. Followed only once said still the right page, or of a trusted site.'
      );
    case 'ok':
      return $gettext('Fine. Followed. Checked again every month.');
    default:
      return $gettext(
        'Not checked yet, or the site gave only answers telling nothing (refused, overloaded...). Followed only once said still the right page, or of a trusted site.'
      );
  }
}

/** Why it failed, or the HTTP status of the answer */
function detail(link: ExternalLink): string | null {
  switch (link.error) {
    case 'dns':
      return $gettext('No such domain');
    case 'dns_temporary':
      return $gettext('Domain not found for now');
    case 'private':
      return $gettext('Private address');
    case 'tls':
      return $gettext('Invalid certificate');
    case 'tls_chain':
      return $gettext('Incomplete certificate');
    case 'refused':
      return $gettext('Connection refused');
    case 'connection':
      return $gettext('Connection error');
    case 'timeout':
      return $gettext('No answer');
    case 'too_many_redirects':
      return $gettext('Too many redirections');
    case 'port':
      return $gettext('Unusual port');
    case 'scheme':
      return $gettext('Redirected out of the web');
    case 'home':
      return $gettext('Sent to the home page');
    case 'login':
      return link.http_status === 401 ? $gettext('Password required') : $gettext('Sent to a login page');
    case 'closed':
      return $gettext('Site closed by its host');
    case 'local_file':
      return $gettext('A file of a computer, not a web page');
    case 'malformed':
      return $gettext('Malformed address');
    case 'title_changed':
      return $gettext('Title changed completely');
    case 'spam_title':
      return $gettext('Spam word in the title');
    default:
      return link.http_status && link.http_status !== 200 ? `HTTP ${link.http_status}` : null;
  }
}

function reviewLabel(review: string): string {
  switch (review) {
    case 'genuine':
      return $gettext('Reviewed genuine');
    case 'gone':
      return $gettext('Not the right page any more');
    default:
      return $gettext('Reviewed taken over');
  }
}

/** A page whose title is not the one of reference any more (whatever its status: a little or completely) */
const titleChanged = (link: ExternalLink) =>
  !!link.first_title && !!link.last_title && link.first_title !== link.last_title;

/** What the site of a video says of it, in short */
function videoLabel(video: LinkVideo): string {
  switch (video.status) {
    case 'gone':
      return $gettext('video removed');
    case 'restricted':
      return $gettext('video not playable here');
    case 'ok':
      return $gettext('video plays');
    default:
      return $gettext('video not checked yet');
  }
}

function videoTagClass(video: LinkVideo): string {
  switch (video.status) {
    case 'gone':
      return 'is-danger';
    case 'restricted':
      return 'is-warning';
    case 'ok':
      return 'is-success is-light';
    default:
      return 'is-light';
  }
}

/** The title of reference: the one of the first check, or of the review saying the link genuine */
function referenceTitleLabel(link: ExternalLink): string {
  if (link.review === 'genuine' && link.reviewed_at) {
    return `${$gettext('Title when reviewed')} (${$dateUtils.toLocalizedString(link.reviewed_at, 'll')}):`;
  }
  return $gettext('Title at the first check:');
}

function filters() {
  return {
    statuses: statuses.value,
    host: host.value ?? undefined,
    reviewed: reviewed.value,
    q: q.value || undefined,
    hand: hand.value,
    newLinks: newOnly.value,
    archived: archivedOnly.value,
    videos: videosOnly.value,
  };
}

function load(offset: number): ApiData {
  const asked = generation;
  return c2c.moderator.getExternalLinks(offset, PAGE_SIZE, filters()).then((response) => {
    if (asked !== generation) {
      return;
    }
    const known = new Set(links.value.map((link) => link.url));
    links.value.push(...response.data.links.filter((link) => !known.has(link.url)));
    setCounts(response.data);
  });
}

function setCounts(data: {
  total: number;
  counts: Record<string, number>;
  hand_checks?: number | null;
  new_links?: number | null;
  archived_links?: number | null;
  videos_not_playable?: number | null;
}) {
  total.value = data.total;
  counts.value = data.counts;
  handChecks.value = data.hand_checks ?? 0;
  newLinks.value = data.new_links ?? 0;
  archivedLinks.value = data.archived_links ?? 0;
  videosNotPlayable.value = data.videos_not_playable ?? 0;
}

/** The counts again, after a change made here: the list stays as it is (no jump to the top) */
function refreshCounts() {
  const asked = generation;
  c2c.moderator.getExternalLinks(0, 1, filters()).then(
    (response) => {
      if (asked === generation) {
        setCounts(response.data);
      }
    },
    () => undefined
  );
}

/** Whether a link changed here still belongs to the list, as the API filters it */
function stillListed(link: ExternalLink): boolean {
  if (archivedOnly.value) {
    return link.archive?.review === 'validated';
  }
  if (newOnly.value) {
    // a review takes it off, so does trusting its site
    return !link.review && link.host_review !== 'trusted';
  }
  if (hand.value) {
    return !!link.hand_check_due;
  }
  if (videosOnly.value) {
    // every link of a video site, a review or a trusted site does not change it (a video written in a field,
    // or an older API: no video said)
    return true;
  }
  const listed: ExternalLinkFilter = link.review === 'gone' ? 'gone' : link.status;
  if (!statuses.value.includes(listed)) {
    return false;
  }
  // a link a review or a trusted site does not credit is listed either way: dead, failing, parked, gone, and
  // suspect (but reviewed genuine since); so is one redirected to a new address to use (still to do)
  const settled = link.review === 'genuine' || link.host_review === 'trusted';
  const failed =
    ['dead', 'failing', 'parked'].includes(link.status) ||
    (link.status === 'suspect' && link.review !== 'genuine') ||
    link.review === 'gone' ||
    (!!link.replaceable && !!link.final_url);
  return reviewed.value ? settled : !settled || failed;
}

/** After a change: the links that left the list removed from it, the counts refreshed */
function settle(changed: ExternalLink[]) {
  drop(new Set(changed.filter((link) => !stillListed(link)).map((link) => link.url)));
}

/** Rows taken off the list, the counts refreshed */
function drop(left: Set<string>) {
  if (left.size) {
    links.value = links.value.filter((link) => !left.has(link.url));
    if (page.value.loading) {
      // a page asked for before: its offset counted the rows removed, it could skip one; asked again
      generation++;
      page.value = load(links.value.length);
    }
  }
  refreshCounts();
}

function reload() {
  generation++;
  links.value = [];
  total.value = 0;
  page.value = load(0);
}

function loadMore() {
  page.value = load(links.value.length);
}

function search() {
  q.value = typed.value.trim();
  reload();
}

function clearSearch() {
  typed.value = '';
  q.value = '';
  reload();
}

// the address changed with the tab shown (another mark, or "Other sites" again): its list and search; the filters
// changed here stay while it does not change
watch([() => route.query.q, () => route.query.view], () => {
  const { url, view: tab } = fromRoute();
  view.value = tab;
  typed.value = url;
  q.value = url;
  statuses.value = url ? [...EXTERNAL_LINK_FILTERS] : [...DEFAULT_STATUSES];
  host.value = null;
  reload();
});

function setView(tab: View) {
  if (view.value !== tab) {
    view.value = tab;
    reload();
  }
}

/** The arrow keys, Home and End on the tabs: the tab selected, and focused */
function onTabKey(event: KeyboardEvent) {
  const index = VIEWS.indexOf(view.value);
  const moves: Record<string, number> = {
    ArrowRight: (index + 1) % VIEWS.length,
    ArrowLeft: (index - 1 + VIEWS.length) % VIEWS.length,
    Home: 0,
    End: VIEWS.length - 1,
  };
  const next = moves[event.key];
  if (next === undefined) {
    return;
  }
  event.preventDefault();
  const tab = VIEWS[next]!;
  setView(tab);
  nextTick(() => document.getElementById('external-links-tab-' + tab)?.focus());
}

function setStatuses(selected: ExternalLinkFilter[]) {
  // none selected: the default ones (as the API)
  statuses.value = selected.length ? selected : [...DEFAULT_STATUSES];
  reload();
}

function toggleStatus(status: ExternalLinkFilter) {
  setStatuses(
    statuses.value.includes(status) ? statuses.value.filter((s) => s !== status) : [...statuses.value, status]
  );
}

function setHost(value: string | null) {
  host.value = value;
  reload();
}

function act(key: string, action: () => ApiData, after: () => void) {
  busy.value = key;
  actionError.value = false;
  action().then(
    () => {
      busy.value = null;
      after();
    },
    () => {
      busy.value = null;
      actionError.value = true;
    }
  );
}

function review(link: ExternalLink, value: ExternalLinkReview | null) {
  // the title the moderator saw, the one the API takes as reference (not a newer one loaded meanwhile)
  const seenTitle = link.last_title;
  act(
    link.url,
    () => c2c.moderator.reviewExternalLink(link.url, value),
    () => {
      // the row shown now: the list may have been loaded again meanwhile
      const shown = links.value.find((l) => l.url === link.url);
      if (!shown) {
        return;
      }
      shown.review = value;
      shown.reviewed_at = value ? new Date().toISOString() : null;
      shown.reviewed_by = null;
      if (value) {
        // reviewed: not new any more
        shown.new = false;
      }
      if (value === 'genuine' && seenTitle) {
        // the title seen becomes the one of reference (as the API)
        shown.first_title = seenTitle;
      }
      // a review is the check by hand; undone, a link of a site that cannot be checked is to check again
      shown.hand_check_due = value === null && !!shown.host_uncheckable;
      settle([shown]);
    }
  );
}

function trustHost(name: string, trusted: boolean) {
  act(
    'host:' + name,
    () => c2c.moderator.reviewExternalHost(name, trusted ? 'trusted' : null),
    () => {
      const ofHost = links.value.filter((link) => link.host === name);
      for (const link of ofHost) {
        link.host_review = trusted ? 'trusted' : null;
      }
      settle(ofHost);
    }
  );
}

// the link whose replacement is asked, waiting for a confirmation
const confirming = ref<string | null>(null);
// why a replacement was refused, by link
const replaceErrors = reactive(new Map<string, string>());
// the texts that write the address otherwise (not replaced), by link
const skippedBy = reactive(new Map<string, ReplaceSkipped[]>());
// the last replacement done (its row left the list)
const replaced = ref<{ url: string; new_url: string; documents: number } | null>(null);
// a replacement whose answer did not come back (a proxy gave up: 502, 503, 504, or no answer): it may have been
// done all the same, the list is loaded again to tell
const replaceUnsure = ref<string | null>(null);

/** Whether a failed request may have been done all the same: no answer of the API itself */
function unsure(error: unknown): boolean {
  const status = (error as { response?: { status?: number } } | null)?.response?.status;
  return status === undefined || [502, 503, 504].includes(status);
}

type ReplaceSkipped = { document_id: number; lang?: string | null; field?: string | null };

/** Why the API refused to replace a link (its message), translated */
function replaceError(error: unknown): string {
  const description = apiErrors(error)[0]?.description;
  switch (description) {
    case 'the link is not redirected any more':
      return $gettext('The link is not redirected any more.');
    case 'the new address does not answer':
      return $gettext('The new address does not answer.');
    case 'the new address is not the page any more':
      return $gettext('The link now leads to another page (a home page, a login page, another site...).');
    case 'the new address cannot be written in a text':
      return $gettext('The new address cannot be written in a text: change it by hand.');
    case 'the link now leads to another address':
      return $gettext('The link now leads to another address: check it again first.');
    case 'the site refuses the link checker':
      return $gettext('The site refuses the link checker: change the link by hand.');
    case 'the site does not answer, try later':
      return $gettext('The site does not answer: try later.');
    case 'the site answers too slowly, try later':
      return $gettext('The site answers too slowly: try later.');
    default:
      return $gettext('The change could not be saved.');
  }
}

// the links the API found redirected to another page than the one shown: the new one shown, to confirm
const movedAgain = reactive(new Set<string>());

/** Whether the link is known to be redirected temporarily only (said in the confirmation) */
function temporaryRedirection(link: ExternalLink): boolean {
  return link.permanent === false;
}

function askReplace(link: ExternalLink) {
  confirming.value = link.url;
  replaceErrors.delete(link.url);
}

function replaceLink(link: ExternalLink) {
  const newUrl = link.final_url;
  if (!newUrl) {
    return;
  }
  busy.value = 'replace:' + link.url;
  replaceErrors.delete(link.url);
  replaceUnsure.value = null;
  // a temporary redirection accepted too: the moderator sees the new address in the confirmation, and the API
  // still refuses a home, login or missing page
  c2c.moderator.replaceExternalLink(link.url, newUrl, true).then(
    ({ data }) => {
      busy.value = null;
      confirming.value = null;
      replaced.value = { url: data.url, new_url: data.new_url, documents: data.documents.length };
      if (data.skipped.length) {
        // still linked by these texts: the row stays
        skippedBy.set(link.url, data.skipped);
        const shown = links.value.find((l) => l.url === link.url);
        if (shown) {
          shown.replaceable = false;
        }
        return;
      }
      links.value = links.value.filter((l) => l.url !== link.url);
      refreshCounts();
    },
    (error: unknown) => {
      busy.value = null;
      if (unsure(error)) {
        confirming.value = null;
        replaceUnsure.value = link.url;
        reload();
        return;
      }
      const errors = apiErrors(error);
      const finalUrl = errors.find((e) => e.name === 'final_url')?.description;
      if (errors[0]?.description === 'the link now leads to another address' && finalUrl) {
        // another page than the one shown: replaced by it once the moderator confirms it, having seen it
        const shown = links.value.find((l) => l.url === link.url);
        if (shown) {
          shown.final_url = finalUrl;
        }
        movedAgain.add(link.url);
        return;
      }
      confirming.value = null;
      replaceErrors.set(link.url, replaceError(error));
    }
  );
}

function skippedDocument(link: ExternalLink, skipped: ReplaceSkipped) {
  return link.documents.find((doc) => doc.document_id === skipped.document_id);
}

function skippedRoute(link: ExternalLink, skipped: ReplaceSkipped) {
  const doc = skippedDocument(link, skipped);
  return documentRoute(doc?.document_type ?? 'w', skipped.document_id, skipped.lang);
}

function skippedTitle(link: ExternalLink, skipped: ReplaceSkipped): string {
  const doc = skippedDocument(link, skipped);
  return doc ? titleOf(doc) : String(skipped.document_id);
}

type ArchiveDecision = { url: string; archive: Archive | null; documents: number[]; skipped: ReplaceSkipped[] };

/** A decision on the archived copy of a link: the row updated, or taken off the list */
function onArchive(link: ExternalLink, decision: ArchiveDecision, action: LinkArchiveAction) {
  const shown = links.value.find((l) => l.url === link.url);
  if (!shown) {
    return;
  }
  const copy = shown.archive?.url;
  shown.archive = decision.archive;
  if (decision.documents.length && copy) {
    replaced.value =
      action === 'cancel'
        ? { url: decision.archive?.url ?? copy, new_url: link.url, documents: decision.documents.length }
        : { url: link.url, new_url: decision.archive?.url ?? copy, documents: decision.documents.length };
  }
  if (decision.skipped.length) {
    // still linked by these texts: the row stays
    skippedBy.set(link.url, decision.skipped);
  } else {
    skippedBy.delete(link.url);
  }
  if (action === 'use' && !decision.skipped.length && !archivedOnly.value) {
    // no text links the address any more: in the Archived list now
    drop(new Set([link.url]));
    return;
  }
  settle([shown]);
}

function recheck(link: ExternalLink) {
  act(
    'recheck:' + link.url,
    () => c2c.moderator.recheckExternalLink(link.url),
    () => rechecked.set(link.url, link.last_checked_at ?? null)
  );
}
</script>

<style scoped>
.action-help {
  margin-top: -0.25rem;
  margin-bottom: 0.5rem;
  max-width: 14rem;
}

.url {
  overflow-wrap: anywhere;
}

.link-body {
  min-width: 0;
}

.documents {
  list-style: none;
}

/* a label as long as the text writes it */
.link-label {
  overflow-wrap: anywhere;
}

.host-header {
  border-bottom: 1px solid var(--c2c-grey-lightest);
  padding-bottom: 0.25rem;
}

/* a status not shown: plain, its color a dot */
.status-filter.is-unselected {
  color: var(--c2c-grey);
}

.status-dot {
  font-size: 0.6em;
}

/* buttons that look like the links */
.link-button,
.host-name {
  padding: 0;
  border: 0;
  background: none;
  color: var(--c2c-link-text);
  font: inherit;
  cursor: pointer;
}
</style>
