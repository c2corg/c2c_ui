<template>
  <div
    ref="rootElement"
    class="c2c-map"
    :data-flights="flightsDrawn ?? undefined"
    :class="{
      'ol-touch': isTouchDevice,
      'c2c-map--flyover': flyover,
      'c2c-map--sync-call': callCard,
      'c2c-map--filter-switch': filterControlShown && !filterControlTarget,
      'c2c-map--editing': !!editorState,
      'c2c-map--narrow': mapSize.width < PHONE_BREAKPOINT,
      'c2c-map--track-times': bigEnoughForTrackTimes || isFullscreen,
      [`c2c-map--cursor-${pointerCursor}`]: !!pointerCursor,
    }"
  >
    <div
      ref="mapElement"
      class="c2c-map-canvas"
      @click="showLayerSwitcher = false"
      @mousedown="onMiddleMouseDown"
      @auxclick="onAuxClick"
    />

    <!-- the map moved away from the position followed: a line from the centre to it, and how far it is -->
    <template v-if="positionLine">
      <svg class="c2c-map-position-line" aria-hidden="true">
        <line :x1="positionLine.x1" :y1="positionLine.y1" :x2="positionLine.x2" :y2="positionLine.y2" />
        <circle :cx="positionLine.x1" :cy="positionLine.y1" r="3" />
      </svg>
      <span
        class="c2c-map-position-distance"
        :style="{
          left: `${positionLine.labelX}px`,
          top: `${positionLine.labelY}px`,
          transform: `translate(-50%, -50%) rotate(${positionLine.angle}deg) translateY(-0.8em)`,
        }"
        >{{ positionLine.distance }}</span
      >
    </template>

    <!-- the buttons of the top left corner, stacked: a hidden one leaves no gap -->
    <div class="c2c-map-controls-top-left">
      <div class="ol-zoom ol-unselectable ol-control">
        <button
          class="ol-zoom-in"
          type="button"
          :title="$gettext('Zoom in', 'Map controls')"
          @click="map?.zoomIn({}, { originalEvent: $event })"
        >
          +
        </button>
        <button
          class="ol-zoom-out"
          type="button"
          :title="$gettext('Zoom out', 'Map controls')"
          @click="map?.zoomOut({}, { originalEvent: $event })"
        >
          –
        </button>
      </div>

      <div class="ol-full-screen ol-unselectable ol-control">
        <button type="button" :title="$gettext('Toggle full-screen', 'Map Controls')" @click="toggleFullscreen">
          <fa-icon :icon="isFullscreen ? 'xmark' : 'expand'" />
        </button>
      </div>

      <div
        v-show="showPinToTopButton && !isFullscreen"
        class="ol-control ol-control-pin-to-top"
        :title="$gettext('Pin the map to a side of the screen')"
      >
        <button :aria-label="$gettext('Pin the map to a side of the screen')" @click.stop="$emit('pin-to-top-clicked')">
          <fa-icon icon="fa-regular fa-window-maximize" />
        </button>
      </div>

      <!-- in 2D, once the map is turned (CampTopo) -->
      <div v-if="is3d || bearing" class="ol-control c2c-map-compass" :title="$gettext('North up', 'Map controls')">
        <button type="button" :aria-label="$gettext('North up', 'Map controls')" @click="resetNorth">
          <!-- its north half red, its south half white: a needle that tells north however it is turned -->
          <svg
            class="c2c-map-compass-needle"
            viewBox="0 0 10 20"
            aria-hidden="true"
            :style="{ transform: `rotate(${-bearing}deg)` }"
          >
            <path class="c2c-map-compass-north" d="M5 1 8 10H2z" />
            <path class="c2c-map-compass-south" d="M5 19 2 10h6z" />
          </svg>
        </button>
      </div>

      <!-- the position: its button -->
      <div v-show="showCenterOnGeolocation && !is3d" class="c2c-map-locate">
        <div :title="$gettext('Recenter on your current position')" class="ol-control ol-control-center-on-geolocation">
          <button
            :aria-label="$gettext('Recenter on your current position')"
            :aria-pressed="followingPosition !== 'off'"
            :class="['c2c-map-position-' + followingPosition, { 'c2c-map-position-blocked': positionBlocked }]"
            @click="centerOnGeolocation"
          >
            <fa-icon icon="bullseye" />
          </button>
        </div>
      </div>

      <!-- the summits seen from the position followed, named over the camera (CameraView.vue, its code fetched once
           following): online, on a device with a camera -->
      <div v-if="cameraOffered" class="c2c-map-camera">
        <div class="ol-control ol-control-camera" :title="$gettext('See the surroundings with the camera')">
          <button :aria-label="$gettext('See the surroundings with the camera')" @click.stop="openCamera">
            <fa-icon icon="camera" />
          </button>
        </div>
      </div>
    </div>

    <div
      v-if="!embeddedPanel"
      class="ol-control ol-control-layer-switcher-button"
      :title="$gettext('Layers', 'Map controls')"
    >
      <!-- the title of the control, also the name of its button for screen readers -->
      <button
        ref="layerSwitcherButton"
        :aria-label="$gettext('Layers', 'Map controls')"
        @click.stop="showLayerSwitcher = !showLayerSwitcher"
      >
        <fa-icon icon="layer-group" />
      </button>
    </div>

    <!-- the edition of a geometry (the edit prop): its buttons -->
    <map-edit-toolbar
      v-if="edit && editorState"
      :state="editorState"
      :lines-editable="edit.linesEditable"
      :point-editable="edit.pointEditable"
      :closable="editClosable"
      :resettable="!!initialEditGeometry"
      :help-target="isFullscreen ? undefined : edit.helpTarget"
      :new-line-shown="edit.newLineShown"
      @action="onEditAction"
    />

    <!-- 3D view: the same map, tilted on the terrain -->
    <!-- the terrain and the imagery of the 3D view are not downloaded with the offline topos -->
    <div v-if="show3d && online" class="ol-control ol-control-3d" :title="is3d ? '2D' : '3D'">
      <button :aria-label="is3d ? '2D' : '3D'" @click.stop="is3d ? close3d() : open3d()">
        <span>{{ is3d ? '2D' : '3D' }}</span>
      </button>
    </div>

    <!-- the panorama seen from the point of the document, or from the centre of the map (MapPanorama.vue, loaded when
         opened): on the map of a waypoint only (showPanorama); the terrain tiles are not downloaded with the offline
         topos -->
    <div
      v-if="showPanorama && show3d && online && !flyover"
      class="c2c-map-panorama"
      :class="{ 'c2c-map-panorama--above-play': canPlay }"
    >
      <div class="ol-control ol-control-panorama" :title="$gettext('Panorama', 'Map controls')">
        <button :aria-label="$gettext('Panorama', 'Map controls')" @click.stop="openPanorama">
          <fa-icon icon="mountain" />
        </button>
      </div>
    </div>
    <map-panorama
      v-if="panoramaFrom"
      ref="panorama"
      :lon="panoramaFrom[0]"
      :lat="panoramaFrom[1]"
      :layer="panoramaLayer"
      :snap="panoramaSnap"
      @close="closePanorama"
      @show="showFromPanorama"
    />

    <camera-view
      v-if="cameraPosition"
      ref="camera"
      :position="cameraPosition"
      :lines="cameraLines"
      :waypoints="cameraWaypoints"
      @close="closeCamera"
      @show="showFromCamera"
      @open="openFromCamera"
    />

    <!-- the flyover of the track of an outing or a route: in 3D, in full screen (MapFlyover.vue, loaded on the first
         play) -->
    <div v-if="canPlay" class="ol-control ol-control-play" :title="$gettext('Play the track', 'Map controls')">
      <button
        :aria-label="$gettext('Play the track', 'Map controls')"
        :disabled="flyoverLoading"
        @click.stop="startFlyover"
        @pointerenter="loadFlyover"
        @focus="loadFlyover"
      >
        <fa-icon :icon="flyoverLoading ? 'circle-notch' : 'play'" :spin="flyoverLoading" />
      </button>
    </div>

    <map-flyover
      v-if="flyover"
      :get-map="() => map!"
      :get-flight-layers="() => flightLayers"
      :parts="flyoverParts"
      :exaggeration="EXAGGERATION"
      :color="DOCUMENT_COLOR"
      @close="stopFlyover"
    />

    <!-- the layer panel: a drawer in a big map, over the page for a small one (layerPanelForm); the backdrop of the
         dialog in a teleport of its own, a v-if under a teleport moved at the same time failing to patch -->
    <teleport to="body">
      <div
        v-if="showLayerSwitcher && layerPanelForm === 'modal'"
        class="ol-control-layer-switcher-backdrop"
        @click="showLayerSwitcher = false"
      />
    </teleport>
    <!-- or in the page (layerPanelTarget), always shown, where the owner of the map has a place for it; defer: the target is
         in the page, which may be mounted in the same pass -->
    <teleport
      :to="embeddedPanel ? layerPanelTarget : 'body'"
      :disabled="!embeddedPanel && (!showLayerSwitcher || layerPanelInMap || isFullscreen)"
      :defer="embeddedPanel"
    >
      <div
        v-show="embeddedPanel || showLayerSwitcher"
        ref="layerSwitcher"
        class="ol-control-layer-switcher"
        :class="[
          `ol-control-layer-switcher--${embeddedPanel ? 'embedded' : layerPanelForm}`,
          { 'ol-control-layer-switcher--low': mapSize.height < 450 },
        ]"
        :style="{ '--map-right': `${mapRight}px` }"
        :role="layerPanelInMap || embeddedPanel ? undefined : 'dialog'"
        :aria-label="$gettext('Layers', 'Map controls')"
        tabindex="-1"
        @click.stop=""
      >
        <header v-if="!layerPanelInMap && !embeddedPanel" class="ol-control-layer-switcher-title">
          {{ $gettext('Layers', 'Map controls') }}
        </header>
        <div class="ol-control-layer-switcher-layers">
          <div v-if="offlineStatus.length" class="c2c-map-offline-status" role="status">
            <header><fa-icon icon="plug" /> {{ $gettext('Offline') }}</header>
            <p v-for="line of offlineStatus" :key="line.title">
              <strong>{{ $gettext(line.title, 'Map layer') }}</strong>: {{ line.status }}
            </p>
          </div>
          <!-- the sections, in the order of layerSections: those of the owner of the map (a header and a .layer-group each),
               then the common ones -->
          <template v-for="section of layerPanelSections" :key="section">
            <template v-if="section === 'owner'"><slot name="layer-sections" /></template>
            <template v-else-if="section === 'basemaps'">
              <header class="grey-map-header">
                <span v-translate>Base layer</span>
                <label class="grey-map-toggle">
                  <input
                    :checked="greyShown"
                    type="checkbox"
                    @change="setGreyMap(($event.target as HTMLInputElement).checked)"
                  />
                  {{ $gettext('Grey map') }}
                </label>
              </header>
              <layer-row>
                <template v-for="layer of shownBases">
                  <camp-topo-tile
                    v-if="layer.title === CAMPTOPO_TITLE"
                    :key="layer.title"
                    :layer="layer"
                    :selected="campTopoSelected"
                    :mode="shownCampTopoMode"
                    :outside="!appliesHere(layer)"
                    :grey="greyShown"
                    @click="chooseBase(layer.title)"
                    @choose="chooseCampTopo"
                  />
                  <layer-button
                    v-else
                    :key="layer.title"
                    :layer="layer"
                    :selected="layer.title === (is3d ? base3d : shownBase)"
                    :outside="!appliesHere(layer)"
                    :grey="greyShown"
                    title-context="Map layer"
                    @click="chooseBase(layer.title)"
                  />
                </template>
                <hidden-layers-tile
                  v-if="outsideBases.length"
                  :count="outsideBases.length"
                  :expanded="showOutsideBases"
                  @click="showOutsideBases = !showOutsideBases"
                />
              </layer-row>
            </template>
            <!-- no tiles without a network for the other layers, nor for the overlays: not offered -->
            <template v-else-if="section === 'slopes' && shownSlopeButtons.length">
              <header v-translate>Slopes</header>
              <layer-row>
                <layer-button
                  v-for="layer of rowSlopes"
                  :key="layer.title"
                  :layer="layer"
                  :selected="slopes.includes(layer.title)"
                  :outside="!appliesHere(layer)"
                  :opacity="slopesOpacity[layer.title]"
                  title-context="Map slopes layer"
                  @click="toggleSlope(layer.title)"
                  @update:opacity="slopesOpacity = { ...slopesOpacity, [layer.title]: $event }"
                />
                <hidden-layers-tile
                  v-if="outsideSlopes.length"
                  :count="outsideSlopes.length"
                  :expanded="showOutsideSlopes"
                  @click="showOutsideSlopes = !showOutsideSlopes"
                />
              </layer-row>
            </template>
            <!-- all that is drawn over the map, in one place -->
            <template v-else-if="section === 'overlays' && online">
              <header v-translate>Overlays</header>
              <!-- $gettext('Outings') $gettext('Routes') $gettext('Waypoints') $gettext('Sensitive areas') -->
              <div class="overlay-group">
                <template v-if="showDensityOverlays && !densityUnavailable">
                  <overlay-chip
                    v-for="type of DENSITY_TYPES"
                    :key="type"
                    @click="toggleDensityOverlay(type)"
                    :selected="densityEnabled[type]"
                    :layer="{
                      title: DENSITY_OVERLAYS[type].title,
                      glyph: lineGlyph(DENSITY_OVERLAYS[type].trackColor),
                    }"
                    :settings-title="$slots['density-settings'] ? densitySettingsTitle : undefined"
                    :badge="densityFilterCount"
                    :panel-shown="embeddedPanel || showLayerSwitcher"
                  >
                    <!-- discreet: behind the gear of the outings overlay -->
                    <!-- the filters of the page (its own, not the search of its documents): behind the gear -->
                    <template v-if="type === 'outing' || $slots['density-settings']" #settings>
                      <input-checkbox v-if="type === 'outing'" v-model="partnerTracksEnabled" class="mt-2">
                        <span v-translate>Include outings from the web</span>
                      </input-checkbox>
                      <slot v-if="$slots['density-settings']" name="density-settings" :type="type" />
                    </template>
                  </overlay-chip>
                  <!-- the filters of the page on the overlays on show, to take off, under their chips -->
                  <div v-if="$slots['density-filters'] && densityOn" class="overlay-group-filters">
                    <slot name="density-filters" />
                  </div>
                </template>
                <overlay-chip
                  v-if="showWaypointsOverlay"
                  @click="toggleWaypointsOverlay"
                  :selected="waypointsEnabled"
                  :layer="{ title: 'Waypoints', glyph: dotGlyph(WAYPOINTS_OVERLAY_COLOR) }"
                />
                <overlay-chip
                  :layer="protectionAreasLayerButton"
                  :selected="protectionAreasVisible"
                  v-model:opacity="protectionAreasOpacity"
                  @click="protectionAreasVisible = !protectionAreasVisible"
                />
                <!-- $gettext('Avalanche bulletins') $gettext('Data-Avalanche') $gettext('Winter hiking routes') $gettext('Weather stations') $gettext('ROMMA stations') $gettext('FlowCapt sensors') $gettext('FFVL beacons') $gettext('Airspaces') -->
                <overlay-chip
                  v-for="overlay of overlayButtons"
                  :key="overlay.name"
                  :layer="overlay.layer"
                  :selected="overlay.isShown()"
                  @click="toggleOverlay(overlay.toggle)"
                >
                  <template v-if="overlay.settings" #settings><component :is="overlay.settings" /></template>
                </overlay-chip>
              </div>
            </template>
            <template v-else-if="section === 'terrain' && is3d">
              <header v-translate>Terrain</header>
              <div class="layer-group">
                <layer-button
                  :layer="shadingButton"
                  :selected="shading"
                  v-model:opacity="shadingStrength"
                  title-context="Map layer"
                  @click="toggleShading"
                />
              </div>
            </template>
          </template>
        </div>
        <!-- at the place of the layers button, in every form -->
        <button
          v-if="!embeddedPanel"
          type="button"
          class="ol-control-layer-switcher-close"
          :title="$gettext('Close')"
          :aria-label="$gettext('Close')"
          @click.stop="showLayerSwitcher = false"
        >
          <fa-icon :icon="layerPanelInMap ? 'chevron-left' : 'xmark'" />
        </button>
      </div>
    </teleport>

    <!-- where the map is hidden (the list of a phone), the page gives a place to show the control in -->
    <!-- defer: the target is looked up once the page is mounted. On a client-side navigation the map is already loaded, so
         it mounts in the same pass as the page, before the target (in the page) is in the document: the switch was then
         lost, and the page stuck on its loading state -->
    <teleport :to="filterTeleportTarget || 'body'" :disabled="!filterTeleportTarget" defer>
      <div
        v-show="filterControlShown && online"
        class="ol-control ol-control-use-map-as-filter"
        :class="{
          'ol-control-use-map-as-filter--in-page': filterTeleportTarget,
          'ol-control-use-map-as-filter--call': callCard,
        }"
      >
        <!-- on a phone, the map shown always filters the results: in their list, the filter is only told, and removed -->
        <button
          v-if="filterTeleportTarget && filterDocumentsWithMap"
          type="button"
          class="button is-small map-extent-label"
          :title="$gettext('Remove the filter')"
          @click="removeFilter"
        >
          {{ $gettext('Map area') }}
          <fa-icon icon="xmark" class="ml-2" />
        </button>
        <template v-else-if="!filterTeleportTarget">
          <input
            id="filter-documents-with-map"
            class="switch is-rtl is-rounded is-info is-small"
            type="checkbox"
            v-model="filterDocumentsWithMap"
            @change="automaticBbox = false"
          />
          <label
            for="filter-documents-with-map"
            :title="filterDocumentsWithMap ? $gettext('Map filter on') : $gettext('Map filter off')"
          >
            <!-- the map was moved while the results were not filtered by it: a click on the switch syncs them -->
            <span v-translate>Filter on map extent</span>
          </label>
        </template>
      </div>
    </teleport>

    <div
      v-show="showRecenterOn && !is3d && online"
      class="ol-control ol-control-recenter-on"
      :class="{ 'ol-control-recenter-on_on-top': !filterControlShown }"
    >
      <input
        type="text"
        ref="recenterOnPropositionsInput"
        :placeholder="$gettext('Recenter on...')"
        @input="searchRecenterOnPropositions"
        @focus="searchRecenterOnPropositions"
        @blur="clearRecenterOnPropositions"
      />
    </div>

    <div
      v-show="showRecenterOnPropositions"
      class="ol-control ol-control-recenter-on-propositions"
      :class="{ 'ol-control-recenter-on-propositions_on-top': !filterControlShown }"
    >
      <ul v-if="recenterPropositions?.data?.features">
        <li v-for="(item, i) of recenterPropositions.data.features" :key="i" @click="recenterOn(item)">
          {{ item.properties.name }},
          <small>
            <template v-if="item.properties.state">{{ item.properties.state }}, </template>{{ item.properties.country }}
          </small>
        </li>
      </ul>
      <loading-animation v-else small />
    </div>

    <!-- without a network: said next to the layer switcher, which tells what each layer shows (offlineStatus) -->
    <div v-if="offlineStatus.length && !showLayerSwitcher" class="ol-control c2c-map-offline-chip" role="status">
      <button type="button" @click.stop="showLayerSwitcher = true">
        <fa-icon icon="plug" />
        {{ $gettext('Offline') }}
      </button>
    </div>

    <!-- the colours of the slopes shown, one bar by layer over one scale: moved by MapLibre into its bottom-right corner
         (above the scale of the map), so that it keeps clear of the other controls whatever the size of the screen -->
    <div
      ref="slopesLegend"
      v-show="legendSlopes.length"
      class="c2c-map-slopes-legend maplibregl-ctrl"
      :title="legendSlopes.map((layer) => $gettext(layer.title, 'Map slopes layer')).join(', ')"
    >
      <div
        v-for="layer of legendSlopes"
        :key="layer.title"
        class="c2c-map-slopes-ramp"
        role="img"
        :aria-label="$gettext(layer.title, 'Map slopes layer')"
        :title="$gettext(layer.title, 'Map slopes layer')"
        :style="{ background: slopeLegendGradient(SLOPE_PALETTES[layer.title]) }"
      />
      <div class="c2c-map-slopes-scale" aria-hidden="true">
        <span
          v-for="degrees of SLOPE_LEGEND_TICKS"
          :key="degrees"
          class="c2c-map-slopes-tick"
          :class="{ 'c2c-map-slopes-tick--major': degrees in SLOPE_LEGEND_LABELS }"
          :style="{ left: `${slopeLegendPercent(degrees)}%` }"
        >
          <span
            v-if="degrees in SLOPE_LEGEND_LABELS"
            class="c2c-map-slopes-label"
            :class="{
              'c2c-map-slopes-label--wide': !SLOPE_LEGEND_LABELS[degrees].narrow,
              'c2c-map-slopes-label--narrow': !SLOPE_LEGEND_LABELS[degrees].wide,
            }"
            >{{ degrees }}°</span
          >
        </span>
      </div>
    </div>

    <!-- above the corner of the scale (and of the legend of the slopes), which is at the bottom right: the credits -->
    <div class="c2c-map-controls-above">
      <!-- the credits of the visible layers, collapsed at first -->
      <div class="ol-attribution ol-unselectable ol-control" :class="{ 'ol-collapsed': attributionCollapsed }">
        <button
          type="button"
          :title="$gettext('Attributions', 'Map controls')"
          :aria-expanded="!attributionCollapsed"
          @click="attributionCollapsed = !attributionCollapsed"
        >
          <fa-icon :icon="attributionCollapsed ? 'info' : 'chevron-right'" />
        </button>
        <ul>
          <!-- eslint-disable-next-line vue/no-v-html: our own constants (map-layers.ts, map-3d-terrain.ts) -->
          <li v-for="attribution of attributions" :key="attribution" v-html="attribution" />
          <!-- on the map of OpenStreetMap, not in 3D: where the map can be improved, in words, not an icon that looks
               like the buttons of the geometry editor -->
          <li v-if="shownBase === 'OpenTopoMap' && !is3d && online" class="c2c-map-edit-link">
            <a :href="editMapLink ?? undefined" target="_blank" rel="noopener">{{
              $gettext('Edit and improve map on Openstreetmap.org')
            }}</a>
          </li>
        </ul>
      </div>
    </div>

    <!-- the "Waypoints" overlay, too far out or with too many waypoints in the view -->
    <div v-if="zoomHint" class="c2c-map-hint" role="status">{{ zoomHint }}</div>

    <div v-if="showDensityOverlays" ref="trackTooltip" class="ol-track-tooltip floating-tooltip" v-show="trackTooltip">
      <template v-if="trackTooltip">
        <strong>{{ trackTooltip.document.title }}</strong>
        <span v-if="trackTooltip.document.date_end" class="track-meta">
          {{ $dateUtils.toLocalizedString(trackTooltip.document.date_end, 'll') }}
        </span>
        <document-rating :document="trackTooltip.document" class="track-meta" />
        <span v-if="isPartnerTrack(trackTooltip.document)" class="track-meta">{{
          partnerCredit(trackTooltip.document)
        }}</span>
        <span v-if="trackTooltip.others" class="track-meta"
          >{{ $gettext('Others here:') }} {{ trackTooltip.others }}</span
        >
      </template>
    </div>

    <!-- the sensitive area under the pointer: its name, its status and its kind; its card on a click -->
    <div
      ref="protectionTooltip"
      v-show="protectionTooltip"
      class="ol-track-tooltip floating-tooltip protection-tooltip"
    >
      <template v-if="protectionTooltip">
        <strong>{{ protectionTooltip.title }}</strong>
        <span class="track-meta">
          <span class="protection-tooltip-color" :style="{ backgroundColor: protectionTooltip.color }" />
          {{ protectionTooltip.meta }}
        </span>
      </template>
    </div>

    <!-- the tracks under a click or a tap, in the sheet of the map: the most recent outings first. Under the
         airspaces when the click is on some too. Kept, hidden, behind the sheet of one of them -->
    <component
      :is="trackPanelAirspaces ? AirspaceInformation : DocumentSheet"
      v-if="showDensityOverlays && trackPanelEntries.length"
      v-show="!sheetFromChooser"
      class="map-document-sheet ol-track-panel"
      :class="sheetClass"
      :style="sheetBelow ? sheetStyle : undefined"
      v-bind="trackPanelAirspaces ? { airspaces: trackPanelAirspaces } : { title: $gettext('Tracks here') }"
      :opening="!trackPanelReady"
      @close="closeTrackPanel"
    >
      <template #icon><fa-icon icon="route" /></template>
      <!-- the airspaces may fill the sheet: the way to the tracks under them -->
      <template v-if="trackPanelAirspaces" #before>
        <button type="button" class="track-panel-link" @click="scrollToTracks">
          {{ $gettext('Tracks here') }} ({{ trackPanelEntries.length }}) <fa-icon icon="chevron-down" />
        </button>
      </template>
      <h3 v-if="trackPanelAirspaces" ref="trackPanelHeading" class="track-panel-heading">
        {{ $gettext('Tracks here') }}
      </h3>
      <p v-if="trackPanelTruncated" class="track-panel-truncated">
        {{ $gettext('Only the most recent ones are listed') }}
        <template v-if="trackPanelCount">({{ trackPanelCount.count }}{{ trackPanelCount.capped ? '+' : '' }})</template>
      </p>
      <ul>
        <li
          v-for="entry of trackPanelEntries"
          :key="`${entry.document.type}-${overlayTrackId(entry.document)}`"
          @mouseenter="highlightTrack(entry)"
          @mouseleave="highlightTrack(null)"
        >
          <span class="track-swatch" :style="trackSwatchStyle(entry.document)" />
          <div class="track-description">
            <!-- an outing of a partner: its page on their site -->
            <a
              v-if="isPartnerTrack(entry.document) && httpUrl(entry.document.url)"
              :href="httpUrl(entry.document.url)"
              target="_blank"
              rel="noopener"
              @click="closeTrackPanel"
              >{{ entry.document.title }}</a
            >
            <span v-else-if="isPartnerTrack(entry.document)">{{ entry.document.title }}</span>
            <router-link
              v-else
              :to="{
                name: $documentUtils.getDocumentType(entry.document.type),
                params: { id: entry.document.document_id },
              }"
              :target="openInNewTab ? '_blank' : undefined"
              @click.capture="onTrackRowClick($event, entry)"
              @click="!$event.defaultPrevented && closeTrackPanel()"
              >{{ entry.document.title }}</router-link
            >
            <div class="track-meta">
              <span v-if="entry.document.date_end">
                {{ $dateUtils.toLocalizedString(entry.document.date_end, 'll') }}
              </span>
              <document-rating :document="entry.document" />
              <activities :activities="entry.document.activities" class="is-size-5" />
              <span v-if="isPartnerTrack(entry.document)">{{ partnerCredit(entry.document) }}</span>
            </div>
          </div>
          <!-- what the page offers for a route or an outing of c2c, without opening its sheet -->
          <slot
            v-if="!isPartnerTrack(entry.document)"
            name="track-actions"
            :document="entry.document"
            :close="() => closeTrackEntry(entry)"
          />
        </li>
      </ul>
    </component>

    <!-- the document clicked or tapped: what it is, its first image, links to its page -->
    <map-document-sheet
      v-if="sheetDocument"
      :key="`${sheetDocument.type}-${sheetDocument.document_id}`"
      :document="sheetDocument"
      :class="sheetClass"
      :style="sheetBelow ? sheetStyle : undefined"
      :open-in-new-tab="openInNewTab"
      :opening="!sheetReady"
      @close="closeSheet"
      @open="closeSheet"
    >
      <!-- what the page offers for a route or an outing, with its full document (its track) -->
      <template v-if="$slots['sheet-actions'] && ['r', 'o'].includes(sheetDocument.type!)" #actions="{ document }">
        <slot name="sheet-actions" :document="document" />
      </template>
      <!-- opened from the "Tracks here" list: the way back to it -->
      <template v-if="sheetFromChooser" #back>
        <button type="button" @click="backToTrackPanel">
          <fa-icon icon="chevron-left" /> {{ $gettext('Tracks here') }} ({{ trackPanelEntries.length }})
        </button>
      </template>
    </map-document-sheet>

    <!-- the ski routes selected, in the place of the sheet of a document -->
    <winter-route-sheet
      v-if="routeSheetShown"
      :routes="selectedRoutes"
      :class="sheetClass"
      :style="sheetBelow ? sheetStyle : undefined"
      @close="closeRouteSheet"
    >
      <template v-if="$slots['route-actions']" #actions="{ routes }">
        <slot name="route-actions" :routes="routes" />
      </template>
    </winter-route-sheet>

    <!-- the sensitive area clicked or tapped, in the place of the sheet of a document -->
    <component
      :is="protectionSheet.component"
      v-if="protectionSheet"
      v-bind="protectionSheet.props"
      :opening="!sheetReady"
      :class="sheetClass"
      :style="sheetBelow ? sheetStyle : undefined"
      @close="dismissProtectionSheet"
    />

    <!-- the bulletin of a region, over the page: what is being edited or read there stays. Over the whole page, but in
         full screen, which only shows what is in its element -->
    <teleport to="body" :disabled="isFullscreen">
      <modal-card
        v-if="openedBulletin"
        ref="bulletinModal"
        :label="$gettext('Avalanche bulletin')"
        @hide="openedBulletin = null"
      >
        <bulletin-detail :selected="openedBulletin" @close="openedBulletin = null" />
      </modal-card>
    </teleport>
  </div>
</template>

<script setup lang="ts">
// THE map of the site, on MapLibre: the documents of a page, the layers of the catalogue (map-layers.ts), and a 3D view
// on the same map (terrain, tilted camera, the paragliding flights in the air).
import type { Feature, FeatureCollection, Geometry, Point, Position } from 'geojson';
import {
  type CameraOptions,
  type ExpressionSpecification,
  type FitBoundsOptions,
  type GeoJSONSource,
  type LayerSpecification,
  Map as MapLibreMap,
  type MapGeoJSONFeature,
  MapMouseEvent,
  Marker,
  type Point as Point2D,
  type RasterTileSource,
  ScaleControl,
  setWorkerUrl,
  type SourceSpecification,
  type VectorTileSource,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  type Component,
  computed,
  defineAsyncComponent,
  nextTick,
  markRaw,
  onBeforeUnmount,
  onMounted,
  type PropType,
  reactive,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue';
import { useRoute, useRouter, type LocationQueryRaw, type RouteLocationRaw } from 'vue-router';

import './map-controls.css';
import AirspaceInformation from './AirspaceInformation.vue';
import BiodivInformation from './BiodivInformation.vue';
import CampTopoFeatureSheet from './CampTopoFeatureSheet.vue';
import CampTopoTile from './CampTopoTile.vue';
import DocumentSheet from './DocumentSheet.vue';
import HiddenLayersTile from './HiddenLayersTile.vue';
import LayerButton from './LayerButton.vue';
import LayerRow from './LayerRow.vue';
import MapDocumentSheet from './MapDocumentSheet.vue';
import MapEditToolbar, { type MapEditAction } from './MapEditToolbar.vue';
import OverlayChip from './OverlayChip.vue';
import SwissProtectionAreaInformation from './SwissProtectionAreaInformation.vue';
import WinterRouteSheet from './WinterRouteSheet.vue';
import type { AirspaceProperties } from './airspaces';
import { airspacesOverlay as newAirspacesOverlay } from './airspaces-overlay';
import {
  BIODIV_STATUSES,
  biodivKind,
  biodivKindOf,
  biodivStatus,
  biodivStatusOf,
  isAerialArea,
  isAerialRule,
  isLargeArea,
  PROTECTION_OUTLINE_COLOR,
  type BiodivRule,
} from './biodiv-areas';
import { useDefaultOverlayButtons, defaultOverlays } from './default-overlays';
import {
  DENSITY_FETCH_DEBOUNCE,
  DENSITY_FILTER_DEBOUNCE,
  DENSITY_OVERLAYS,
  DENSITY_TRACKS_MIN_ZOOM,
  DENSITY_TYPES,
  type DensityFilters,
  type DensityTrack,
  type DensityType,
  type OverlayTrack,
  densityLayers,
  heatmapWeight,
  isPartnerTrack,
  partnerCredit,
  overlayTrackId,
  overlayTracksOf,
  snapExtent,
  sortTracks,
  trackHighlightLayers,
} from './density-overlays';
import {
  addFlightLayers,
  type FlightLayers,
  findFlights,
  hasParaglidingTrack,
  loadFlightLayers,
  withoutParaglidingTracks,
} from './map-3d-flight-layers';
import { orthoLayerAt, orthoLayerOf, registerNoBlankProtocol } from './map-3d-layers';
import { type Marker3d, markerElement } from './map-3d-markers';
import { sampleTerrain, terrainSource } from './map-3d-terrain';
import { fetchStyle, prepareVectorMap, vectorMaps } from './map-3d-vector';
import {
  CAMPTOPO_BACKGROUND,
  CAMPTOPO_RELIEF,
  campTopoChanges,
  campTopoLayer,
  type CampTopoMode,
  fetchCampTopo,
  isCampTopoName,
} from './map-camptopo';
import {
  CAMPTOPO_LINE_NAMES,
  campTopoHitLayerIds,
  campTopoHitLayers,
  campTopoStateTarget,
  type CampTopoHit,
  type CampTopoKind,
  type CampTopoStateTarget,
  type CampTopoTarget,
  describeCampTopoFeature,
  pickCampTopoHit,
} from './map-camptopo-features';
import { withContours } from './map-contours';
import {
  type Diff,
  type DocumentFeature,
  documentFeatures,
  documentLayers,
  featureKey,
  featureStyle,
  type Label,
  LINE_CASING_COLOR,
  LINE_CASING_WIDTH,
  LINE_HIGHLIGHTED_CASING_WIDTH,
  LINE_HIGHLIGHTED_WIDTH,
  LINE_WIDTH,
  labelAnchor,
  loadIcons,
  MARKER_RADIUS,
  markerLook,
  toGeoJson,
  WAYPOINT_MARKER_RADIUS,
  waypointMarkerScale,
} from './map-documents';
import {
  LAYER_PANEL_SECTIONS,
  type LayerPanelSection,
  type MapAnchors,
  type MapContext,
  type MapLoaded,
  type MapPointerHandler,
  type OverlaySheet,
  type SheetOwner,
  NAMES_CEILING,
  NAMES_FLOOR,
  OVER_NAMES,
  OVER_NAMES_CEILING,
  POINTER_PRIORITY,
  layerPanelOrder,
  pointerHandlers,
} from './map-extension';
import {
  baseLayerOf,
  baseLayers,
  CAMPTOPO_TITLE,
  inPanelOrder,
  categoryOf,
  countryOfAreas,
  expertSlopesLayer,
  layerCovers,
  OFFLINE_BASE_LAYER,
  rasterBaseLayers,
  type MapLayer,
  nationalOrthoLayers,
  orthoLayers,
  mapSlopeLayers,
  PROTECTION_AREAS_MIN_ZOOM,
  rasterSource,
  swissExtent,
  swissProtectionLayers,
  worldLayer,
} from './map-layers';
import {
  SLOPE_LEGEND_LABELS,
  SLOPE_LEGEND_TICKS,
  SLOPE_PALETTES,
  registerSlopesProtocol,
  slopeLegendGradient,
  slopeLegendPercent,
} from './map-slopes';
import { MAP_URL_KEYS, withoutDisplaySettings } from './map-url-keys';
import {
  parseMapUrl,
  storedLayerCategory,
  storedMapDisplay,
  storedMapSettings,
  storeMapDisplay,
  storeMapSettings,
  withMapUrl,
} from './map-url-state';
import { isWholeOutingTrack } from './outing-track';
import { dotGlyph, lineGlyph } from './overlay-glyphs';
import type { Waypoint as CameraWaypoint } from './panorama-peaks';
import {
  crossedAreas,
  documentFlights,
  documentPoints,
  documentTrack,
  meetingPoint,
  pointsDistance,
  segmentCrossedAreas,
  trackRelation,
  type AreaRelation,
  type CrossedArea,
} from './protection-crossing';
import { scrollPassthrough } from './scroll-passthrough';
import { dockedSheetHeight, sheetPlacement } from './sheet-placement';
import { barHeight, followSheet, revealMap } from './sheet-scroll';
import { TrackEditor, type TrackEditorState } from './track-editor';
import { trackTimeElement, trackTimePoints } from './track-times';
import { trackpadRotation } from './trackpad-rotation';
import {
  defaultWaypointsOverlay,
  isResultsScope,
  overlayWaypoints,
  storedWaypointsOverlay,
  storeWaypointsOverlay,
  WAYPOINTS_LIMIT,
  waypointsZoomedIn,
  type WaypointsOverlayScope,
} from './waypoints-overlay';

import ModalCard from '@/components/generics/modals/ModalCard.vue';
import type { OverlayHost, YetiOverlay } from '@/components/yeti/maplibre/overlay';
import { useYetixStore } from '@/components/yeti/yetix';
import type { SelectedBulletin } from '@/components/yeti/yetix-types';
import biodivSportsService from '@/js/apis/biodivsports-service';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import photon from '@/js/apis/photon';
import respecterCestProtegerService from '@/js/apis/respectercestproteger-service';
import { isAutomatedBrowser } from '@/js/automated-browser';
import { useEscapeLayer } from '@/js/composables/escape-layer';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { emitMapTrackCursor } from '@/js/composables/map-track-cursor';
import { viewMode } from '@/js/composables/view-mode';
import config from '@/js/config';
import debounce from '@/js/debounce';
import bus from '@/js/event-bus';
import {
  cancelFullscreen,
  enterFullscreen,
  enterFullWindow,
  exitFullscreen,
  fullscreenElement,
  onFullscreenChange as listenFullscreen,
} from '@/js/fullscreen';
import { DEM_ZOOM } from '@/js/geo/elevation';
import { distance, lineCoordinates } from '@/js/geo/geometry';
import {
  type Extent,
  extentFromLonLat,
  extentToLonLat,
  fromLonLat,
  geometryToLonLat,
  toLonLat,
} from '@/js/geo/projection';
import type { EditGeometry } from '@/js/geo/track-edit/track-ops';
import { positionError } from '@/js/geolocation';
import { formatDistance } from '@/js/length-format';
import { canHover } from '@/js/link-preview-loader';
import { opensInNewTab } from '@/js/new-tab';
import { httpUrl, isOtherSite, sourceColor } from '@/js/partner-sources';
import { prefersReducedMotion } from '@/js/reduced-motion';
import { replaceRoute } from '@/js/replace-route';
import { dayIn, formatTimeOfDay, timeZoneOf } from '@/js/time-zone';
import { notify, toast } from '@/js/toast';
import { tracksOverlayEnabled } from '@/js/tracks-overlay';
import { documentLocation, type C2cDocument } from '@/js/vue-plugins/document-utils';
import { useAppSettingsStore } from '@/stores/app-settings';
import { useOfflineStore } from '@/stores/offline';
import { PHONE_BREAKPOINT, TABLET_BREAKPOINT } from '@/stores/screen';
import { useSyncedPreferencesStore } from '@/stores/synced-preferences';

// the detail of an avalanche bulletin and its charts: only loaded when one is opened
const BulletinDetail = defineAsyncComponent(() => import('@/components/yeti/BulletinDetail.vue'));

setWorkerUrl(workerUrl);
registerNoBlankProtocol();
registerSlopesProtocol();

// in EPSG:3857, as the extents given by and to the pages
const DEFAULT_EXTENT: Extent = [-400000, 5200000, 1200000, 6000000];
// the zooms of MapLibre are those of OpenLayers minus one (512 px tiles): the zooms of the OpenLayers map minus one
const MIN_ZOOM_LEVEL = 13;
const MAX_ZOOM = 18;
const TRACKING_INITIAL_ZOOM = 12;

// the lines of the 3D view as on the 2D map: yellow on a dark casing, a little wider for the tilted view
const DOCUMENT_COLOR = '#ffff00';
const EXAGGERATION = 1.2;
// the 3D and 2D cameras: fitBounds ignores the terrain, closer the camera can end up inside a mountain
const FIT_OPTIONS_3D = { padding: 50, maxZoom: 14 };
const FIT_OPTIONS_2D = { padding: 50, maxZoom: 15 };
const PITCH_3D = 60;
const MAX_PITCH_3D = 85;
// metres of EPSG:3857 per pixel at zoom 0 (tiles of 512 px)
const ZOOM_0_RESOLUTION = (2 * Math.PI * 6378137) / 512;

// how far from a line or an icon a pointer still hits it, in pixels: the tracks are thin, a finger is not
const HIT_TOLERANCE = 6;
const TOUCH_HIT_TOLERANCE = 14;
// how far the pointer of a click may move, in pixels (that of MapLibre by default)
const CLICK_TOLERANCE = 3;

// a track of a GPS file dropped on the map, in degrees
export type UserTrack = { id: string; color: string; geometry: Geometry };

// the colour of the BiodivSports areas, by kind (nature reserve, grouse...): those that concern flying are told by
// their thicker dark outline
// the fill of a large area (biodiv-areas.ts), a part of that of the others
const LARGE_AREA_FILL = 0.3;
// the colour of an area, by its status (biodiv-areas.ts): red, a regulation; yellow, a recommendation; as on the Swiss
// map of the tranquillity zones
const PROTECTION_FILL_COLOR: ExpressionSpecification = [
  'match',
  ['get', 'status'],
  'regulated',
  BIODIV_STATUSES.regulated.color,
  BIODIV_STATUSES.recommended.color,
];

// a geometry edited on the map (track-editor.ts), in degrees: the point of a document, its lines or the rings of its
// area; what can be changed. A new `key`: another geometry, its history starts again (else a new geometry given is a
// step of its history: an import, a change of the form)
export type MapEdit = {
  geometry: EditGeometry;
  pointEditable: boolean;
  // the point is placed and moved, never deleted
  pointRequired?: boolean;
  linesEditable: boolean;
  color?: string;
  key?: string | number;
  /** Where the help opens (a selector, for a Teleport): on the left of the map without it */
  helpTarget?: string;
  /**
   * The button of a new line ("Draw another segment") among the main ones, not under "more": for a page of routes in
   * several parts
   */
  newLineShown?: boolean;
};

// an area of BiodivSports
type BiodivResult = {
  id: number;
  name: string;
  description: string;
  info_url: string;
  kml_url: string;
  // who to ask about the area: a fragment of HTML
  contact?: string;
  period: boolean[];
  geometry: Geometry;
  // the ids of the practices concerned (3: Aerial), the height of the area above the ground for flying, in metres,
  // and its regulations
  practices?: number[];
  elevation?: number | null;
  rules?: BiodivRule[];
};

// a place found by Photon, to recenter the map on
type PhotonFeature = {
  geometry: { coordinates: number[] };
  properties: Record<string, string | undefined> & { extent?: number[] };
};

const props = defineProps({
  documents: {
    type: Array as PropType<C2cDocument[]>,
    default: null,
  },
  // on: the waypoints all in the colour of the site, not in the one of their category
  monochromeMarkers: {
    type: Boolean,
    default: false,
  },
  // on: a map of winter, which offers Data-Avalanche, the weather stations, the avalanche bulletins and the ski routes. A
  // layer switched on but not offered is neither drawn, fetched, clickable nor written in the URL; the choice is kept
  snowOverlays: {
    type: Boolean,
    default: false,
  },
  // on: a map of a document, of a list or /map, which offers the airspaces of openAIP (airspaces-overlay.ts), off
  // until the user shows them. Not offered, they are neither drawn, fetched, clickable nor written in the URL
  airspacesOverlay: {
    type: Boolean,
    default: false,
  },
  // on: ski routes can be selected, shown in a sheet (the `route-actions` slot has what the page offers for them)
  skiRoutesSelectable: {
    type: Boolean,
    default: false,
  },
  // on: the owner of the map draws the bulletins and the ski routes itself (Yeti, yeti-overlays.ts): the map does not add
  // them, and has no legend for the routes (Yeti has its own). They are in ?overlays= as on the other maps, with the
  // coverage of Yeti
  ownerDrawsBulletinsAndRoutes: {
    type: Boolean,
    default: false,
  },
  // on: the outings of camptocamp.org as the dots of the other sites, in the colour of their source (/metaskirando)
  sourceDots: {
    type: Boolean,
    default: false,
  },
  showFilterControl: {
    type: Boolean,
    default: false,
  },
  // a selector: the place of the page where the filter control is shown, when the map is hidden
  filterControlTarget: {
    type: String,
    default: '',
  },
  // the results are not shown, only the map: it always filters them, until they are shown again
  forceFilter: {
    type: Boolean,
    default: false,
  },
  showRecenterOn: {
    type: Boolean,
    default: false,
  },
  showCenterOnGeolocation: {
    type: Boolean,
    default: false,
  },
  // the geolocation button follows the position (the document page) instead of centring the map on it once
  followPosition: {
    type: Boolean,
    default: false,
  },
  // the page is told (has-protection-area) about the protection areas in the view, even hidden: the page of a route or of a
  // waypoint warns about them
  checkProtectionAreas: {
    type: Boolean,
    default: false,
  },
  // the protection areas are shown unless the user hid them (/map, a paragliding take-off): elsewhere, hidden unless the
  // user shows them
  protectionAreasByDefault: {
    type: Boolean,
    default: false,
  },
  // the layers of the map are kept on this device, from a document page to the next one (not the overlays), and what the
  // map shows is written in the query of the page (?layer=ign&slopes=ign…), to share it or bookmark it; a link with them
  // shows them on its page. Only for the page of a document, whose query is not used for anything else (a listing's query
  // is its search filters)
  rememberSettings: {
    type: Boolean,
    default: false,
  },
  // with rememberSettings and a settingsKey: the rest of what the map shows is kept too, for a map one comes back to (Yeti):
  // the base layer itself, the overlays of the tracks, the opacities, and its own grey map (MapDisplay, map-url-state.ts)
  rememberDisplay: {
    type: Boolean,
    default: false,
  },
  // the credits of what its owner shows on the map (HTML, as those of the layers), after those of the map's own layers
  extraAttributions: {
    type: Array as PropType<string[]>,
    default: () => [],
  },
  // the sections of the layer panel, top to bottom: 'owner' (what its owner puts in the layer-sections slot), 'basemaps',
  // 'slopes', 'overlays' and, in 3D, 'terrain'. Those left out come after the others, in this order
  layerSections: {
    type: Array as PropType<LayerPanelSection[]>,
    default: () => [...LAYER_PANEL_SECTIONS],
  },
  // a selector: the page has a place for the layer panel, which is shown there for good (no button, no drawer)
  layerPanelTarget: {
    type: String,
    default: '',
  },
  // the prefix of the names the map keeps its settings under on this device (rememberSettings): an owner with settings of
  // its own gives one (map-url-state.ts)
  settingsKey: {
    type: String,
    default: '',
  },
  // the layers and overlays of the map are in the query of the page, next to its other parameters (those of a list of
  // documents: its search filters), to share a list with its map
  syncUrl: {
    type: Boolean,
    default: false,
  },
  // the view of the map is in the query of the page (?bbox=west,south,east,north, in metres of EPSG:3857, as the filter of
  // the lists), to share it: the page replaces its own URL as the map moves, and a link with it frames the map there
  syncView: {
    type: Boolean,
    default: false,
  },
  // the side the page pinned the map on ('top', 'right', 'window'), written in the URL with the settings of the map
  pinnedSide: {
    type: String,
    default: '',
  },
  // search filters (the parameters of the documents listing) of the "Tracks" (outings) and "Routes" overlays, which
  // follow what the map shows. `null` means no filter.
  tracksFilters: {
    type: Object as PropType<DensityFilters>,
    default: null,
  },
  routesFilters: {
    type: Object as PropType<DensityFilters>,
    default: null,
  },
  // the page lets the user filter the two overlays (slots `density-settings`, under a gear on each overlay, and
  // `density-filters`, under them): the title of what the gear opens, and the number of filters on (its badge)
  densitySettingsTitle: {
    type: String,
    default: '',
  },
  densityFilterCount: {
    type: Number,
    default: 0,
  },
  // the type of page the map is on (waypoints-overlay.ts), whose on/off state of the "Waypoints" overlay it shows and
  // keeps; without one, that of a document (off by default). On /map ('map'), the page draws the waypoints itself: the
  // map only says whether they are shown (waypoints-overlay)
  overlayScope: {
    type: String as PropType<WaypointsOverlayScope | null>,
    default: null,
  },
  biodivSportsActivities: {
    type: Array as PropType<string[] | null>,
    default: null,
  },
  // the two versions of a document in the diff view
  oldDocument: {
    type: Object as PropType<C2cDocument | null>,
    default: null,
  },
  newDocument: {
    type: Object as PropType<C2cDocument | null>,
    default: null,
  },
  highlightedDocument: {
    type: Object as PropType<C2cDocument | null>,
    default: null,
  },
  // in EPSG:3857
  initialExtent: {
    type: Array as PropType<number[] | null>,
    default: null,
  },
  // the element that goes full screen: the map and the elevation profile; else the map alone
  fullScreenElementId: {
    type: String as PropType<string | null>,
    default: null,
  },
  showPinToTopButton: {
    type: Boolean,
    default: false,
  },
  openInNewTab: {
    type: Boolean,
    default: false,
  },
  // the 3D button
  show3d: {
    type: Boolean,
    default: false,
  },
  // the button of the panorama (with the 3D view): the map of a waypoint, seen from it
  showPanorama: {
    type: Boolean,
    default: false,
  },
  // the tracks of the GPS files dropped on the map (/map): lines in degrees, each in its colour
  userTracks: {
    type: Array as PropType<UserTrack[] | null>,
    default: null,
  },
  // the ids of those drawn thicker: the one hovered, the ones selected
  highlightedUserTracks: {
    type: Array as PropType<string[]>,
    default: () => [],
  },
  // a geometry to edit on the map: the clicks edit it, they no longer open the documents
  edit: {
    type: Object as PropType<MapEdit | null>,
    default: null,
  },
  // the edition has a Done button (edit-end)
  editClosable: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits<{
  // the geometry edited, changed (EditGeometry)
  edit: [geometry: EditGeometry];
  // the Done button of the edition (editClosable)
  'edit-end': [];
  'has-protection-area': [];
  // the Biodiv'Sports areas that the document crosses (checkProtectionAreas), for the warning of its page
  'protection-areas-crossed': [areas: CrossedArea[]];
  'highlight-document': [document: C2cDocument | null];
  // the protection areas shown or not, at once and after each click
  'protection-areas': [visible: boolean];
  // the id of the GPS file track under the pointer, or null
  'highlight-user-track': [id: string | null];
  // the extent after a move (EPSG:3857, rounded), and whether the user made it
  move: [extent: number[], movedByUser: boolean];
  // the routes and outings drawn by the overlays (from DENSITY_TRACKS_MIN_ZOOM), sorted, or none
  'overlay-tracks': [tracks: DensityTrack[]];
  'pin-to-top-clicked': [];
  'stop-clicked': [documentId: number];
  'user-track-clicked': [id: string];
  'waypoint-clicked': [document: C2cDocument];
  // the "Waypoints" overlay turned on or off (true, false), and its state when the map is created
  'waypoints-overlay': [enabled: boolean];
  // the zoom of the map, when it is loaded and after each move
  zoom: [zoom: number];
  // the style is loaded: the owner adds its sources and layers to the map, at the anchors of the stack (map-extension.ts)
  loaded: [loaded: MapLoaded];
}>();

const route = useRoute();
const router = useRouter();
// the settings of the document maps on this device, and what the link of the page says (it wins, for this page only)
const linkSettings = props.rememberSettings || props.syncUrl ? parseMapUrl(route.query) : {};
const initialDisplay = props.rememberDisplay ? storedMapDisplay(props.settingsKey) : {};
const initialSettings: ReturnType<typeof parseMapUrl> = {
  ...(props.rememberSettings && storedMapSettings(props.settingsKey)),
  ...(initialDisplay.base && { base: initialDisplay.base }),
  ...(initialDisplay.campTopo && { campTopo: initialDisplay.campTopo }),
  // a link with overlays says them all, the partner tracks included
  ...(!linkSettings.overlays && { overlays: initialDisplay.overlays, partnerTracks: initialDisplay.partnerTracks }),
  ...linkSettings,
};
const { $documentUtils, $gettext, $language } = useGlobalProperties();
const trackTooltipEl = useTemplateRef<HTMLElement>('trackTooltip');

const rootElementEl = useTemplateRef<HTMLElement>('rootElement');
const mapElementEl = useTemplateRef<HTMLElement>('mapElement');
const recenterOnPropositionsInputEl = useTemplateRef<HTMLInputElement>('recenterOnPropositionsInput');

// the buttons are bigger on touch screens
const isTouchDevice = 'ontouchstart' in window;

// the layers shown: one base layer (in 2D and in 3D), the slopes, the protection areas, the shading in 3D
// A document map shows the layer of the category chosen on this device, in the country of the document (the layer of an
// old shared link, on its page, also chosen); a list shows the layer of its URL, else OpenTopoMap
const base = ref(
  initialSettings.base ??
    (props.rememberSettings
      ? baseLayerOf(storedLayerCategory(props.settingsKey) ?? 'topo', documentsCountry())
      : baseLayers[0].title)
);
const base3d = ref(worldLayer.title);
// the setting of the CampTopo map (map-camptopo.ts), the user's own: kept on this device and in the URL
const campTopoMode = ref<CampTopoMode>(initialSettings.campTopo ?? 'base');
const slopes = ref<string[]>(initialSettings.slopes ?? []);
const slopesOpacity = ref<Record<string, number>>({
  ...Object.fromEntries(mapSlopeLayers.map((layer) => [layer.title, layer.opacity ?? 1])),
  ...initialDisplay.slopesOpacity,
});
const slopesLegend = ref<HTMLElement>();
// as the user chose (kept on this device for the document maps) or a link says, else the default of the page
const protectionAreasVisible = ref(initialSettings.protection ?? props.protectionAreasByDefault);
watch(protectionAreasVisible, (visible) => emit('protection-areas', visible), { immediate: true });
const protectionAreasOpacity = ref(initialDisplay.protectionOpacity ?? swissProtectionLayers[0].opacity ?? 1);
const shading = ref(false);
// our shading: its strength (hillshade-exaggeration), set by the slider of its button
const shadingStrength = ref(0.4);
// the shading under CampTopo, not the user's to set
const CAMPTOPO_SHADING = 0.35;

const is3d = ref(false);
// where the 3D view drew the flights of its paragliding tracks, once found: in the air, or draped on the ground
// (none found, or deck.gl could not draw on the map). Read by the browser tests (e2e/map-3d.spec.ts)
const flightsDrawn = ref<'air' | 'ground' | null>(null);

// Without a network: the layers downloaded with the offline topos of the map (OpenTopoMap for each, SwissTopo and the
// slopes for some, src/pwa/offline-assets.ts); no protection areas, no 3D.
// The base layer chosen stays, at best effort, when the map had the network: the tiles it already loaded are still in
// its memory (not kept on the device: the licence of the IGN maps forbids it), the downloaded OpenTopoMap under it where
// it has none. A map opened without a network has nothing in memory: the downloaded layer instead. A layer chosen
// offline is not kept: back to the one chosen before when the network comes back
const offline = useOfflineStore();
const appSettings = useAppSettingsStore();
const online = computed(() => offline.online);
const downloadedLayers = computed(() => {
  const titles = new Set<string>();
  for (const document of props.documents ?? []) {
    const type = $documentUtils.getDocumentType(document.type);
    const assets = type && document.document_id ? offline.find(type, document.document_id)?.assets : undefined;
    if (!assets) continue;
    titles.add(OFFLINE_BASE_LAYER);
    Object.keys(assets.layers ?? {}).forEach((title) => titles.add(title));
  }
  return titles;
});
// the map had the network since it was opened: its tiles in memory
const seenOnline = ref(online.value);
const offlineBase = ref<string | null>(null);
// the base layer asked for: the one chosen, or without a network a downloaded one
const wantedBase = computed(() => {
  if (online.value) return base.value;
  if (offlineBase.value) return offlineBase.value;
  const fallback = !seenOnline.value && !downloadedLayers.value.has(base.value);
  return fallback && downloadedLayers.value.has(OFFLINE_BASE_LAYER) ? OFFLINE_BASE_LAYER : base.value;
});
// the CampTopo style did not come: OpenTopoMap is shown instead, `base` unchanged (it is written to the URL). Tried again
// on the next choice, and when the network comes back
const campTopoFailed = ref(false);
const shownBase = computed(() =>
  campTopoFailed.value && wantedBase.value === CAMPTOPO_TITLE ? baseLayers[0].title : wantedBase.value
);
watch(base, () => (campTopoFailed.value = false));
// under a base layer without downloaded tiles: the downloaded OpenTopoMap, seen where the other one has no tile
const underBase = computed(() =>
  !online.value &&
  !is3d.value &&
  !downloadedLayers.value.has(shownBase.value) &&
  downloadedLayers.value.has(OFFLINE_BASE_LAYER)
    ? OFFLINE_BASE_LAYER
    : null
);
// offline, the downloaded layers and the one chosen when the map had the network
// the order of the 2D layer panel: baseLayers[0] stays the default, whatever is listed first
const panelBaseLayers = inPanelOrder(baseLayers);
const offlineBaseLayers = computed(() =>
  panelBaseLayers.filter(
    (layer) =>
      downloadedLayers.value.has(layer.title) ||
      layer.title === shownBase.value ||
      (seenOnline.value && layer.title === base.value)
  )
);
const shownSlopes = computed(() =>
  online.value ? slopes.value : slopes.value.filter((title) => downloadedLayers.value.has(title))
);
// slopes are read on the ski map: while they are shown, CampTopo is that one, or what the user chooses instead; without
// them, the user's own setting is back. Kept nowhere
const slopesMode = ref<CampTopoMode | null>(null);
watch(
  () => shownSlopes.value.length > 0,
  (slopesShown) => (slopesMode.value = slopesShown ? 'ski' : null),
  { immediate: true }
);
const shownCampTopoMode = computed(() => slopesMode.value ?? campTopoMode.value);
// what each base layer offers offline, said in the layer switcher
const offlineStatus = computed(() => {
  if (online.value || is3d.value) return [];
  const shown = shownBase.value;
  const replaced = shown !== base.value && !offlineBase.value;
  const lines: { title: string; status: string }[] = [];
  if (replaced) lines.push({ title: base.value, status: $gettext('not available offline') });
  let status: string;
  if (downloadedLayers.value.has(shown))
    status = replaced ? $gettext('downloaded, shown instead') : $gettext('downloaded');
  else if (seenOnline.value) status = $gettext('only the areas already seen');
  else status = $gettext('not available offline');
  lines.push({ title: shown, status });
  if (underBase.value) lines.push({ title: underBase.value, status: $gettext('downloaded, shown underneath') });
  return lines;
});

const showLayerSwitcher = ref(false);

// the form of the layer panel, from the size of the map (resizeObserver): a drawer in a big map, on its left or at its
// bottom, the layers chosen seen on it; over the page for a small one (a document page), a dialog on the right of the
// map, the whole screen on a phone (c2corg/c2c_ui#5429)
const mapSize = ref({ width: 0, height: 0 });
const layerPanelForm = computed(() => {
  const { width, height } = mapSize.value;
  if (Math.min(width, height) >= 300) return width >= height ? 'drawer-left' : 'drawer-bottom';
  return window.innerWidth < PHONE_BREAKPOINT || window.innerHeight < 500 ? 'fullscreen' : 'modal';
});
const layerPanelInMap = computed(() => layerPanelForm.value.startsWith('drawer'));
// the panel in the page of the owner (layerPanelTarget), outside the full screen: the fullscreen element is the map, so
// there the panel and its button are those of the map, and the embedded one comes back after
const embeddedPanel = computed(() => !!props.layerPanelTarget && !isFullscreen.value);
const layerPanelSections = computed(() => layerPanelOrder(props.layerSections));
// where the dialog goes, on the right of the map
const mapRight = ref(0);
let stopRevealMap: (() => void) | undefined;
const layerSwitcherEl = useTemplateRef<HTMLElement>('layerSwitcher');
const layerSwitcherButtonEl = useTemplateRef<HTMLElement>('layerSwitcherButton');

// closed by a click outside it (the button and the offline chip toggle it themselves) and by Esc
function onPointerDownOutsideLayerSwitcher(event: PointerEvent) {
  const target = event.target as Element;
  if (layerSwitcherEl.value?.contains(target)) return;
  // the popover of the settings of an overlay (MapPopover.vue) is in the body, but it is the panel's
  if (target.closest?.('.ol-control-layer-switcher-button, .c2c-map-offline-chip, .map-popover')) return;
  showLayerSwitcher.value = false;
}
useEscapeLayer(showLayerSwitcher, () => {
  showLayerSwitcher.value = false;
  layerSwitcherButtonEl.value?.focus({ preventScroll: true });
});
watch(
  showLayerSwitcher,
  (open) => {
    document.removeEventListener('pointerdown', onPointerDownOutsideLayerSwitcher, true);
    stopRevealMap?.();
    stopRevealMap = undefined;
    if (open) {
      document.addEventListener('pointerdown', onPointerDownOutsideLayerSwitcher, true);
      mapRight.value = rootElementEl.value!.getBoundingClientRect().right;
      void nextTick(showLayerPanel);
    } else if (layerSwitcherEl.value?.contains(document.activeElement)) {
      // before the panel is hidden: the focus back on the layers button
      layerSwitcherButtonEl.value?.focus({ preventScroll: true });
    }
  },
  { flush: 'pre' }
);

// once the panel opened is shown
function showLayerPanel() {
  const panel = layerSwitcherEl.value;
  if (!panel) return;
  if (layerPanelInMap.value) return;
  // the dialog and the full-screen panel cover the layers button
  panel.focus({ preventScroll: true });
  // on a phone, a panel at the bottom of the window: the page scrolls to show the map above it
  if (layerPanelForm.value === 'fullscreen' && window.innerWidth < PHONE_BREAKPOINT) {
    stopRevealMap = revealMap(panel, rootElementEl.value!);
  }
}

const isFullscreen = ref(false);
const bearing = ref(0);
const attributionCollapsed = ref(true);
const rounded = (extent: number[]) => extent.map(Math.round);
const isFiniteExtent = (extent: number[] | null | undefined): extent is Extent =>
  !!extent && extent.filter(Number.isFinite).length === 4;
// the extent the link of the page filters on (shared, "near" link, back): the map filters on it too, else its first
// move would take it out of the URL and list the whole world
const linkExtent = route.query.bbox ? String(route.query.bbox).replace('%252C', ',').split(',').map(Number) : null;
const filterDocumentsWithMap = ref(
  props.forceFilter || (props.syncUrl && props.showFilterControl && isFiniteExtent(linkExtent))
);
// until the user moves the map or turns the filter on or off, the extent it writes replaces the page: it is not one more
// step of the history (back would come to the page without it, which would write it again)
let automaticBbox = true;
// when the map last wrote its extent, and how long after it a move is a new step of the history (ms)
let lastBboxWrite = 0;
const BBOX_HISTORY_PAUSE = 30_000;
// not in full screen, where the results are not shown
const filterControlShown = computed(() => props.showFilterControl && !isFullscreen.value);
// the user moved the map while its filter was off, the results shown: the switch then asks to sync them
const mapMovedAway = ref(false);
// the map has no size (the list of a phone hides it): its extent is not the one of the results
const mapCollapsed = ref(false);
// the observer of the map has reported a size at least once (until then, the size of the container is not known)
let mapObserved = false;
const mapIsHidden = () => mapCollapsed.value || (mapObserved && map!.getContainer().clientHeight === 0);
// on a phone, the filter is told in the page (filterControlTarget), on a wider layout the map has its switch
const filterTeleportTarget = computed(() => props.filterControlTarget);
// the extent the filter last took from the map, kept while the map is collapsed
let lastFramedExtent: number[] | null = null;
// the extent was the one of the link, kept as it is until the map has a size (the first moveend, of its placing on it,
// comes before: the 300 px fallback of MapLibre would be taken for it)
let framedByLink = false;
// the filter was released, or the results changed, while the map was hidden: it is fitted to the documents when shown
let refitWhenShown = false;
const callToAction = computed(
  () => filterControlShown.value && mapMovedAway.value && !filterDocumentsWithMap.value && !mapCollapsed.value
);
// the call is a card (bigger text, on a plain box) only where its text fits beside the map's controls: on a narrower map
// (a split screen) the switch stays small, with the same text
// measured in the browser: the text of the card, with its border and padding, is 328px wide, beside the 42px of the
// controls on its left and the 8px of its margin: 380px of map fit all of it, without an ellipsis
const CALL_CARD_MIN_MAP_WIDTH = 380;
const callCard = computed(
  () => callToAction.value && !props.filterControlTarget && mapSize.value.width >= CALL_CARD_MIN_MAP_WIDTH
);
function removeFilter() {
  automaticBbox = false;
  filterDocumentsWithMap.value = false;
}
const recenterPropositions = ref<{ data?: { features: PhotonFeature[] } | null } | null>(null);
const showRecenterOnPropositions = ref(false);
const editMapLink = ref<string | null>(null);
// the extent of the view, in longitude, latitude: what the attributions are about
const viewExtent = shallowRef<Extent | null>(null);
// the point of the ground at the center of the view: what the tilted 3D view is about, its extent reaches the horizon
const viewCenter = shallowRef<[number, number] | null>(null);

// CampTopo and its setting (CampTopoTile.vue)
const campTopoSelected = computed(() => (is3d.value ? base3d.value : shownBase.value) === CAMPTOPO_TITLE);
// in 3D, CampTopo is drawn over the whole world layer, which is then hidden
const coversWorld = ref(false);
// the raster map shown while CampTopo comes (its style, its sprite): the last one shown, OpenTopoMap at first
const standIn = ref<string | null>(null);
let lastRaster = baseLayers[0].title;
// an icon of the setting chooses the map too
function chooseCampTopo(mode: CampTopoMode) {
  if (!campTopoSelected.value) chooseBase(CAMPTOPO_TITLE);
  chooseCampTopoMode(mode);
}

// $gettext('Shading', 'Map layer')
const shadingButton = { title: 'Shading', image: 'shading.jpg' };
// the maps drawn from vector tiles in 3D: CampTopo, and the national ones (map-3d-vector.ts) where the 2D map shows
// their raster maps
const vectorLayers = baseLayers.filter((layer) => (layer.vector || layer.title in vectorMaps) && !layer.in3d);
const baseLayers3d = inPanelOrder([...orthoLayers, ...vectorLayers, worldLayer]);

// the button of the protection areas
// the biodiv-sports areas (species and regulatory: nature reserves, biotope orders...) and the Swiss ones
const pointOverlays = useDefaultOverlayButtons({
  snow: () => props.snowOverlays,
  airspaces: () => props.airspacesOverlay,
  onYeti: () => props.ownerDrawsBulletinsAndRoutes,
});
const overlayButtons = pointOverlays.buttons;
// what the link of the page says of them, else what this device shows (the store keeps it)
if (initialSettings.points) pointOverlays.showOnly(initialSettings.points);
const protectionAreasLayerButton = { title: 'Sensitive areas', image: 'fauna.jpg' };

const intersects = (a: Extent, b: Extent) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
// the layers with tiles in the view
const inView = (layer: MapLayer) => !layer.bounds || !viewExtent.value || intersects(layer.bounds, viewExtent.value);
// a national layer far from the view is greyed out in the layer switcher, still a choice (the category it sets serves the
// next documents); the layer shown never is
function appliesHere(layer: MapLayer): boolean {
  const place = is3d.value ? viewCenter.value : viewExtent.value;
  return !place || layerCovers(layer, place);
}

// the layers with no tiles where the map is leave their row for one tile (HiddenLayersTile), the one shown excepted
const showOutsideBases = ref(false);
const showOutsideSlopes = ref(false);
const rowBases = computed(() => (is3d.value ? baseLayers3d : online.value ? panelBaseLayers : offlineBaseLayers.value));
const outsideBases = computed(() =>
  rowBases.value.filter((layer) => {
    const selected =
      layer.title === CAMPTOPO_TITLE
        ? campTopoSelected.value
        : layer.title === (is3d.value ? base3d.value : shownBase.value);
    return !selected && !appliesHere(layer);
  })
);
const shownBases = computed(() =>
  showOutsideBases.value ? rowBases.value : rowBases.value.filter((layer) => !outsideBases.value.includes(layer))
);

// the slope layers the legend has a bar for; none in the flyover, which shows none (showLayers)
const legendSlopes = computed(() =>
  flyover.value ? [] : mapSlopeLayers.filter((layer) => shownSlopes.value.includes(layer.title))
);

// those of the data the overlays of the map show, by overlay (setAttributions of their host)
const overlayCredits = ref<Record<string, string[]>>({});
function setAttributions(owner: string, credits: string[]) {
  const others = Object.entries(overlayCredits.value).filter(([name]) => name !== owner);
  overlayCredits.value = Object.fromEntries(credits.length ? [...others, [owner, credits]] : others);
}

// the credits of what is shown: the base layer (and the world one under the orthophotos in 3D), the slopes, the
// protection areas, the terrain in 3D, the overlays
const attributions = computed(() => {
  const shown = is3d.value
    ? baseLayers3d.filter(
        (layer) =>
          (layer !== worldLayer && layer.title === base3d.value) || (layer === worldLayer && !coversWorld.value)
      )
    : baseLayers.filter((layer) => layer.title === shownBase.value || layer.title === standIn.value);
  // the flyover shows no overlay (showLayers)
  if (!flyover.value) {
    shown.push(...mapSlopeLayers.filter((layer) => shownSlopes.value.includes(layer.title)));
    if (protectionAreasVisible.value && online.value) shown.push(...swissProtectionLayers);
  }
  const credits = shown.filter(inView).map((layer) => layer.attribution);
  // the relief: of the 3D terrain, and shaded under CampTopo
  if (is3d.value || campTopoSelected.value) credits.push(terrainSource.attribution);
  // the tracks of the partner outings drawn
  if (partnerSources.value.length && !flyover.value) {
    credits.push($gettext('%{sources} contributors', { sources: partnerSources.value.join(', ') }));
  }
  credits.push(...Object.values(overlayCredits.value).flat(), ...props.extraAttributions);
  return [...new Set(credits)];
});

// not reactive: Vue proxies break WebGL map objects
let map: MapLibreMap | null = null;
// a promise of the map with its style loaded
let loaded: Promise<void> = Promise.resolve();

const visibility = (visible: boolean) => (visible ? 'visible' : 'none');

// --- the documents ---

// the features of the documents, of their waypoints and images, of the diff
let features: DocumentFeature[] = [];
const featuresByKey = new Map<string, DocumentFeature>();
// the feature under the pointer (or of the list item hovered), and the stop highlighted by the page
const hoveredKey = ref<string | null>(null);
// the feature whose sheet is open (a tap): highlighted until the sheet closes, whatever the hover
const sheetKey = ref<string | null>(null);
const stopKey = ref<string | null>(null);
let labelMarkers: Marker[] = [];

const title = (document: C2cDocument) => $documentUtils.getDocumentTitle(document);
const isNotVirtual = (waypoint: C2cDocument) => waypoint.waypoint_type !== 'virtual';

function collectFeatures() {
  const diff = (document: C2cDocument | null, version: Diff) => documentFeatures(document, 'documents', version);
  features = [...diff(props.oldDocument, 'old'), ...diff(props.newDocument, 'new')];
  for (const document of props.documents ?? []) {
    features.push(...documentFeatures(document, 'documents'));
    // an outing has no waypoint of its own: those of its routes (access, hut, summit)
    const waypoints = [
      ...(document.associations?.waypoints ?? []),
      ...(document.associations?.waypoint_children ?? []),
      ...(document.associations?.route_waypoints ?? []),
    ].filter(isNotVirtual);
    waypoints.forEach((waypoint) => features.push(...documentFeatures(waypoint, 'waypoints')));
    // the images of an outing, where they are not at the place of the outing
    if (document.type === 'o') {
      (document.associations?.images ?? [])
        .filter((image) => !$documentUtils.hasSameGeolocation(image, document))
        .forEach((image) => features.push(...documentFeatures(image, 'images')));
    }
  }
  // the waypoints of the overlay, but those already drawn
  if (waypointsEnabled.value) {
    const drawn = features.map((feature) => feature.document.document_id).filter((id) => id !== undefined);
    overlayWaypoints(nearbyWaypoints.value, drawn).forEach((waypoint) =>
      features.push(...documentFeatures(waypoint, 'nearby'))
    );
  }
  featuresByKey.clear();
  features.forEach((feature) => featuresByKey.set(feature.key, feature));
}

function labelElement({ text, publicTransport }: Label) {
  const element = document.createElement('div');
  element.className = 'c2c-map-label' + (publicTransport ? ' c2c-map-label-large' : '');
  element.textContent = text;
  return element;
}

// draws the documents again: after a change of the documents or of the highlighted one
let renderId = 0;
async function renderDocuments() {
  if (!map) return;
  highlightMarkers3d();
  const marker3dKeys = new Set(shownMarkers.map((marker) => marker.getElement().dataset.key));
  const id = ++renderId;
  const created = map;
  const labels: { label: Label; at: [number, number] }[] = [];
  const geoJson: Feature[] = [];
  for (const feature of features) {
    const highlight =
      feature.key === hoveredKey.value || feature.key === sheetKey.value || feature.key === stopKey.value;
    // a stop is named after its stop area
    const name = feature.key === stopKey.value ? (feature.document.stoparea_name as string) : title(feature.document);
    const { style, label } = featureStyle(feature, name, highlight, {
      monochrome: props.monochromeMarkers,
      sourceDots: props.sourceDots,
    });
    if (style) geoJson.push(toGeoJson(feature, style, highlight));
    // in 3D, a feature with a marker shows its name on it (highlightMarkers3d); a line keeps its label
    if (label && !marker3dKeys.has(feature.key)) labels.push({ label, at: labelAnchor(feature.geometry) });
  }
  await loaded;
  await loadIcons(created, geoJson);
  if (id !== renderId || map !== created) return;
  (created.getSource('documents') as GeoJSONSource).setData({ type: 'FeatureCollection', features: geoJson });
  // the point of the elevation profile in the colour of the track under it: red when highlighted (hovered)
  const lineHighlighted = geoJson.some(
    (feature) => feature.properties?.highlight && feature.geometry.type.endsWith('LineString')
  );
  created.setPaintProperty('profile', 'circle-color', lineHighlighted ? 'red' : 'yellow');
  labelMarkers.forEach((marker) => marker.remove());
  labelMarkers = labels.map(({ label, at }) =>
    new Marker({ element: labelElement(label), anchor: 'left', offset: [20, 0] }).setLngLat(at).addTo(created)
  );
}

function drawDocumentMarkers() {
  collectFeatures();
  renderDocuments();
  void drawTrackTimes();
}

// --- the times of the track of an outing at its main points (track-times.ts) ---

// the labels are shown on a map big enough: on a phone in full screen, not on the small map of a document page
const TRACK_TIMES_MIN_SIZE = 500;
const bigEnoughForTrackTimes = ref(false);
let trackTimeMarkers: Marker[] = [];
// the track and language of the labels drawn: drawn again only when they change
let trackTimesKey = '';

// the outing the map is about, alone on it: its track goes with the elevation profile under the map
function pageOuting(): C2cDocument | null {
  const documents = props.documents ?? [];
  return documents.length === 1 && documents[0].type === 'o' && documents[0].geometry?.geom_detail
    ? documents[0]
    : null;
}

function removeTrackTimes() {
  trackTimeMarkers.forEach((marker) => marker.remove());
  trackTimeMarkers = [];
}

async function drawTrackTimes() {
  const outing = pageOuting();
  const key = outing ? `${outing.geometry!.geom_detail}|${$language.current}` : '';
  if (!map || key === trackTimesKey) return;
  trackTimesKey = key;
  removeTrackTimes();
  if (!outing) return;
  const created = map;
  let lines: number[][][];
  try {
    lines = lineCoordinates(JSON.parse(outing.geometry!.geom_detail!) as Geometry);
  } catch {
    return;
  }
  const points = trackTimePoints(lines);
  if (!points.length) return;
  // the times of day of the place, as the elevation profile
  const timeZone = await timeZoneOf(outing.geometry!.geom);
  if (map !== created || key !== trackTimesKey) return;
  const language = $language.current ?? 'en';
  const start = points[0].visits[0].arrival;
  const startDay = Date.parse(dayIn(new Date(start * 1000), timeZone));
  const texts = {
    // after the first day, the day of the track: +1
    time: (seconds: number) => {
      const date = new Date(seconds * 1000);
      const days = Math.round((Date.parse(dayIn(date, timeZone)) - startDay) / 86400000);
      return formatTimeOfDay(date, language, timeZone) + (days > 0 ? ` +${days}` : '');
    },
    departure: $gettext('Departure').trim(),
    arrival: $gettext('Arrival').trim(),
    high: $gettext('High point', 'Track times'),
    low: $gettext('Low point', 'Track times'),
    elevation: $gettext('Elevation'),
    duration: $gettext('Duration'),
  };
  trackTimeMarkers = points.map((point) => {
    const element = trackTimeElement(point, start, texts);
    const visit = point.visits[0];
    // hovered: the profile shows the point (by its time: a place passed twice has another one)
    element.addEventListener('mouseenter', () =>
      emitMapTrackCursor({ coord: point.coordinate, time: visit.departure })
    );
    element.addEventListener('mouseleave', () => emitMapTrackCursor(null));
    // clicked: its callout stays open, until another click
    element.addEventListener('click', (event) => {
      event.stopPropagation();
      const open = !element.classList.contains('is-open');
      closeTrackTimeCallouts();
      element.classList.toggle('is-open', open);
    });
    // the dot on the point, as the circle of a waypoint
    return new Marker({ element, anchor: 'bottom', offset: [0, 4], subpixelPositioning: true })
      .setLngLat(toLonLat(point.coordinate) as [number, number])
      .addTo(created);
  });
}

function closeTrackTimeCallouts() {
  trackTimeMarkers.forEach((marker) => marker.getElement().classList.remove('is-open'));
}

// the pointer on the track of the outing: the profiles follow it (they show the point under their own cursor)
let trackCursorShown = false;
function moveTrackCursor(lngLat: { lng: number; lat: number } | null) {
  if (lngLat) {
    trackCursorShown = true;
    emitMapTrackCursor({ coord: fromLonLat([lngLat.lng, lngLat.lat]) });
  } else if (trackCursorShown) {
    trackCursorShown = false;
    emitMapTrackCursor(null);
  }
}

// The cursor of the map over what is under it: a crosshair on the track of the outing, whose point under it the map
// shows (a small yellow dot, that the hand of MapLibre would hide); a hand with a finger over what a click opens;
// else the hand of MapLibre, to drag the map
const pointerCursor = ref<'crosshair' | 'pointer' | null>(null);

function setHoveredKey(key: string | null) {
  if (key === hoveredKey.value) return;
  hoveredKey.value = key;
  renderDocuments();
}

// the feature of a document in the list: its point, or its line when it has one
// (or a waypoint of the "Waypoints" overlay, hovered on the map: the page gives it back)
const documentKey = (document: C2cDocument) =>
  [
    featureKey('documents', document, 'point'),
    featureKey('documents', document, 'detail'),
    featureKey('nearby', document, 'point'),
  ].find((key) => featuresByKey.get(key)?.document.type !== 'a' && featuresByKey.has(key)) ?? null;

// --- the view ---

// the extent of the view in EPSG:3857, or in longitude, latitude
function updateViewPlace() {
  viewExtent.value = getExtent('EPSG:4326');
  const { lng, lat } = map!.getCenter();
  viewCenter.value = [lng, lat];
}

function getExtent(projection = 'EPSG:3857'): Extent {
  const bounds = map!.getBounds();
  const lonLat: Extent = [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];
  return projection === 'EPSG:4326' ? lonLat : extentFromLonLat(lonLat);
}

// every fit keeps the map turned and tilted as it is (the default of MapLibre turns it north up)
function fitBounds(bounds: Extent, options: FitBoundsOptions) {
  map!.fitBounds(bounds, { ...options, bearing: map!.getBearing(), pitch: map!.getPitch() });
}

// the one fit of the map, in 2D and in 3D: the center and the zoom go to the extent (EPSG:3857), the pitch and the bearing
// are kept, as only the 2D<->3D toggle sets them. The 3D view frames its documents with more margin, and not as close.
// `northUp`: the extent is a view taken north up, its zoom is found so, else a turned map would zoom out
function fit(extent: number[], northUp = false) {
  const framing = is3d.value ? FIT_OPTIONS_3D : FIT_OPTIONS_2D;
  const bounds = extentToLonLat(extent) as Extent;
  if (northUp) {
    const camera = map!.cameraForBounds(bounds, { ...framing, bearing: 0 });
    if (camera) map!.jumpTo({ center: camera.center, zoom: camera.zoom });
  } else {
    fitBounds(bounds, { ...framing, duration: 0 });
  }
  return rounded(getExtent());
}

// the extent of a geometry in longitude, latitude
function geometryExtent(geometry: Geometry): Extent {
  const extent: Extent = [Infinity, Infinity, -Infinity, -Infinity];
  const visit = (positions: unknown): void => {
    if (Array.isArray(positions) && typeof positions[0] === 'number') {
      const [x, y] = positions as number[];
      extent[0] = Math.min(extent[0], x);
      extent[1] = Math.min(extent[1], y);
      extent[2] = Math.max(extent[2], x);
      extent[3] = Math.max(extent[3], y);
    } else if (Array.isArray(positions)) positions.forEach(visit);
  };
  visit((geometry as { coordinates?: unknown }).coordinates);
  return extent;
}

const extend = (a: Extent, b: Extent): Extent => [
  Math.min(a[0], b[0]),
  Math.min(a[1], b[1]),
  Math.max(a[2], b[2]),
  Math.max(a[3], b[3]),
];
const EMPTY: Extent = [Infinity, Infinity, -Infinity, -Infinity];

// the geometry edited, in longitude, latitude: the map fits it with the documents
function editExtent(): Extent {
  const geometry = props.edit?.geometry;
  if (!geometry) return EMPTY;
  const positions = [...(geometry.point ? [geometry.point] : []), ...geometry.lines.flat()];
  return positions.reduce<Extent>((acc, [x, y]) => extend(acc, [x, y, x, y]), EMPTY);
}

// the page of an outing whose track covers it all: the map fits the track, in 2D and in 3D, and leaves out the waypoints
// of its routes. Not in the editor, where the track is being drawn
const fitsTrackOnly = computed(
  () => props.documents?.length === 1 && !props.edit && isWholeOutingTrack(props.documents[0])
);

// the documents, their waypoints (see fitsTrackOnly) and the geometry edited, not their images nor the waypoints of the
// overlay
function shownExtent(): Extent {
  const extent = features
    .filter(({ group }) => group === 'documents' || (group === 'waypoints' && !fitsTrackOnly.value))
    .map((feature) => geometryExtent(feature.geometry))
    .reduce(extend, editExtent());
  return isFiniteExtent(extent) ? extentFromLonLat(extent) : EMPTY;
}

// the map was shown before the documents of a search: it fits them when they come, if the search is still the same
let fitOnFirstDocuments = false;
// a peak of the panorama shown on the map (showFromPanorama)
let shownPeak: [number, number] | null = null;

const queryIds = (value: unknown) =>
  (Array.isArray(value) ? value.map(String) : String(value).split(',')).map(Number).filter(Boolean);

// the user panned, zoomed or rotated the map since it was last fitted
let userMoved = false;

// the one rule of the fit, in 2D and in 3D. Forced: the documents came or changed, or the 3D view opened. Otherwise, after
// a resize, a pin or a full screen change, the map keeps its view when the user moved it, and when it is the filter of
// the search (its extent is then the results). Otherwise it fits its documents, the tilt and the bearing kept
async function fitMapToDocuments(force?: boolean) {
  // a map without documents whose page keeps the view (syncView, Yeti): the view it was given, nothing to fit
  const ownView = props.syncView && !props.documents?.length;
  if (!force && (userMoved || filterDocumentsWithMap.value || ownView)) {
    return rounded(getExtent());
  }
  // a peak of the panorama shown on the map: there, not back on the documents (the full screen left, the window of a
  // phone resized by it, the side the map is pinned to...)
  if (shownPeak && !force) {
    centreOnPeak(shownPeak);
    return rounded(getExtent());
  }
  userMoved = false;
  // the 3D view fits the documents it was opened on (the view of a list). While editing, the view stays where the user
  // draws, unless the page asks (a track imported, a route associated): then on what there is now
  if (is3d.value) {
    if (!editor) {
      if (frame3d) fit(extentFromLonLat(frame3d.bounds), frame3d.northUp);
    } else if (force) {
      const shown = shownExtent();
      if (isFiniteExtent(shown)) fit(shown);
    }
    return rounded(getExtent());
  }
  drawDocumentMarkers();

  let extent = shownExtent();

  if (!isFiniteExtent(extent)) {
    // the areas and the waypoints of the search
    if (route.query.a) {
      const areas = await Promise.all(queryIds(route.query.a).map((id) => (c2c.area as DocumentService).get(id)));
      extent = areas
        .map((response) => response.data.geometry?.geom_detail)
        .filter((geom): geom is string => !!geom)
        .map((geom) => geometryExtent(JSON.parse(geom)))
        .reduce(extend, EMPTY);
    }
    if (route.query.w) {
      const waypoints = await Promise.all(
        queryIds(route.query.w).map((id) => (c2c.waypoint as DocumentService).get(id))
      );
      extent = waypoints
        .map((response) => response.data.geometry?.geom)
        .filter((geom): geom is string => !!geom)
        .map((geom) => {
          const [x, y] = JSON.parse(geom).coordinates as number[];
          return [x, y, x, y] as Extent;
        })
        .reduce(extend, extent);
    }
    if (!isFiniteExtent(extent)) {
      extent = DEFAULT_EXTENT;
    }
  }
  return fit(extent);
}

/** Center and zoom the map on the lines of the documents */
function recenterOnDocuments() {
  if (!map || !props.documents?.length) {
    return;
  }
  const lines = props.documents
    .map((document) => document.geometry?.geom_detail)
    .filter((geom): geom is string => !!geom)
    .map((geom) => JSON.parse(geom) as Geometry)
    .filter((geometry) => geometry.type === 'LineString');
  // the coordinates may be in longitude, latitude
  const toMercator = ([x, y]: number[]) => (Math.abs(x) <= 180 && Math.abs(y) <= 90 ? fromLonLat([x, y]) : [x, y]);
  const extent = lines
    .flatMap((line) => (line as { coordinates: Position[] }).coordinates.map(toMercator))
    .reduce<Extent>((acc, [x, y]) => extend(acc, [x, y, x, y]), EMPTY);
  if (!isFiniteExtent(extent)) {
    fitBounds(extentToLonLat(DEFAULT_EXTENT), { duration: 0 });
    return;
  }
  const canvas = map.getContainer();
  const ratio = 50 / Math.min(canvas.clientWidth, canvas.clientHeight);
  const [width, height] = [extent[2] - extent[0], extent[3] - extent[1]];
  const padded = [
    extent[0] - width * ratio,
    extent[1] - height * ratio,
    extent[2] + width * ratio,
    extent[3] + height * ratio,
  ];
  fitBounds(extentToLonLat(padded), { duration: 1000, maxZoom: MAX_ZOOM - 1, padding: 0 });
}

// the extent after a move, and whether the user made it (dragged, zoomed): not the map placing itself on the documents.
// It is the view, for the page to give it back (initialExtent); while a geometry is edited, where the page searches (the
// routes of a new outing): what is seen, the box within a turned or tilted map
let movedByUser = false;
function emitMoveEvent() {
  emit('move', rounded(editor ? filterExtent() : northUpExtent()), movedByUser);
}

// in 3D, the top of the box lowered with the tilt: from the top of the screen at the first, to its middle at the second
const FILTER_TILTS_3D = [45, 85];
// and always under the horizon, by this many degrees
const FILTER_DEPRESSION_3D = 5;

// how far from the origin, along the direction, the segment a-b is crossed: Infinity when it is not
function rayToSegment([ox, oy]: number[], [dx, dy]: number[], [ax, ay]: number[], [bx, by]: number[]) {
  const [ex, ey] = [bx - ax, by - ay];
  const det = dx * ey - dy * ex;
  const t = ((ax - ox) * ey - (ay - oy) * ex) / det;
  const u = ((ax - ox) * dy - (ay - oy) * dx) / det;
  return det && t > 0 && u >= 0 && u <= 1 ? t : Infinity;
}

// the extent this view has north up (EPSG:3857): the bounds of a turned map hold more than it shows, and fitting them
// again would zoom out
function northUpExtent(): Extent {
  const { clientWidth, clientHeight } = map!.getContainer();
  if (!map!.getBearing() || !clientWidth || !clientHeight) return getExtent();
  const { lng, lat } = map!.getCenter();
  const [x, y] = fromLonLat([lng, lat]);
  const resolution = ZOOM_0_RESOLUTION / 2 ** map!.getZoom();
  const [dx, dy] = [(clientWidth / 2) * resolution, (clientHeight / 2) * resolution];
  return [x - dx, y - dy, x + dx, y + dy];
}

// the extent the documents are filtered with. The ground seen on a turned or tilted map is a trapezoid (a rectangle
// without tilt) rotated with the map: its box holds much that is not seen. The box within it instead: of the middles of
// its sides, and of how far it goes north, south, east and west of its center. Measured on outings in 3D, 90 to 100 % of
// the results are seen, instead of 30 to 90 %.
function filterExtent(): Extent {
  if (!map!.getPitch() && !map!.getBearing()) return getExtent();
  const { clientWidth: w, clientHeight: h } = map!.getContainer();
  const focal = h / 2 / Math.tan((map!.getVerticalFieldOfView() * Math.PI) / 360);
  const pitch = map!.getPitch();
  const angle = Math.max(0, 90 - pitch - FILTER_DEPRESSION_3D);
  const [from, to] = FILTER_TILTS_3D;
  const lowered = ((h / 2) * (pitch - from)) / (to - from);
  // the top of the screen, lowered with the tilt and under the horizon, at most to the middle
  const top = Math.min(h / 2, Math.max(0, lowered, h / 2 - focal * Math.tan((angle * Math.PI) / 180)));
  const ground = (x: number, y: number) => {
    const { lng, lat } = map!.unproject([x, y]);
    return fromLonLat([lng, lat]);
  };
  const center = ground(w / 2, (top + h) / 2);
  const middles = [ground(w / 2, h), ground(w / 2, top), ground(0, (top + h) / 2), ground(w, (top + h) / 2)];
  const corners = [ground(0, h), ground(w, h), ground(w, top), ground(0, top)];
  const reach = (direction: number[]) =>
    Math.min(...corners.map((corner, i) => rayToSegment(center, direction, corner, corners[(i + 1) % 4])));
  const xs = middles.map(([x]) => x);
  const ys = middles.map(([, y]) => y);
  return [
    Math.max(Math.min(...xs), center[0] - reach([-1, 0])),
    Math.max(Math.min(...ys), center[1] - reach([0, -1])),
    Math.min(Math.max(...xs), center[0] + reach([1, 0])),
    Math.min(Math.max(...ys), center[1] + reach([0, 1])),
  ];
}

// in 3D, and on a turned map beside a list, the outline of the extent the documents are filtered with
function showFilterOutline(extent: number[] | null) {
  const source = map?.getSource('filter-outline') as GeoJSONSource | undefined;
  if (!extent) return source?.setData(EMPTY_COLLECTION);
  const [west, south, east, north] = extentToLonLat(extent) as Extent;
  const ring = [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south],
  ];
  source?.setData({ type: 'Polygon', coordinates: [ring] });
}

// the view of the map in the URL, when its page asks (syncView): the same page, the history is not filled with moves
function writeViewToUrl() {
  if (!map || String(route.name).endsWith('-print') || route.name !== mapView) return;
  // tilted, the bounds of the view; turned in 2D, those of the same view north up, as the link opens it
  const bbox = rounded(is3d.value ? getExtent() : northUpExtent()).join(',');
  if (bbox !== route.query.bbox)
    void replaceRoute(router, { query: { ...route.query, bbox }, hash: route.hash }, writeViewToUrl);
}

// the extent in the URL when the map filters the documents
function sendBoundsToUrl() {
  if (props.syncView && !filterDocumentsWithMap.value) return writeViewToUrl();
  const query: LocationQueryRaw = { ...route.query };
  let extent: number[] | null = null;
  if (filterDocumentsWithMap.value) {
    // the map collapsed (the list of a phone): its extent is nil, so the filter keeps the one it framed last. Without one,
    // the URL is left as it is
    // read live too: a resize of the map (nextTick) can emit its moveend before the observer has set mapCollapsed, and
    // then the 300 px fallback of MapLibre would be taken for the extent of the results
    const collapsed = mapCollapsed.value || (mapObserved && map!.getContainer().clientHeight === 0);
    // the box within a turned map is for the results listed beside it. Without a list, a turned 2D map filters what it
    // draws: with its whole bounds, or parts of the screen would miss it (the link opens a little wider)
    const framed = is3d.value || props.showFilterControl ? filterExtent : getExtent;
    if (!collapsed && !(framedByLink && !mapObserved && !movedByUser)) lastFramedExtent = rounded(framed());
    if (!lastFramedExtent) return;
    extent = lastFramedExtent;
  }
  showFilterOutline(is3d.value || (props.showFilterControl && map!.getBearing()) ? extent : null);
  // on without a bbox in the link: the map is placed on the first results before it filters them
  if (extent && fitOnFirstDocuments) return;
  query.bbox = extent?.join(',');
  if (query.bbox !== route.query.bbox && !String(route.name).endsWith('-print')) {
    // moves close to each other are one step of the history: back goes to where the map was before them
    const now = Date.now();
    if (automaticBbox || now - lastBboxWrite < BBOX_HISTORY_PAUSE) router.replace({ query });
    else router.push({ query });
    lastBboxWrite = now;
  }
}

function updateEditMapLink() {
  const { lng, lat } = map!.getCenter();
  editMapLink.value = `https://www.openstreetmap.org/#map=13/${lat}/${lng}`;
}

// --- the layers ---

const AUTOMATED = isAutomatedBrowser();

// where a tile is missing, or still loading: the colour of the horizon in 3D, else a dark grey on the dark theme
// (--app-dark-surface-raised of App.vue: MapLibre takes no custom property)
const backgroundColor = computed(() => {
  if (is3d.value) return '#e6eef5';
  return appSettings.effectiveTheme === 'dark' ? '#3a3a3a' : 'white';
});

function showLayers() {
  if (!map) return;
  const set = (id: string, visible: boolean) => map!.setLayoutProperty(id, 'visibility', visibility(visible));
  let visibleBase = is3d.value ? base3d.value : shownBase.value;
  const awaited = !is3d.value && visibleBase === CAMPTOPO_TITLE && !vectorShown?.campTopo;
  if (awaited) visibleBase = lastRaster;
  else if (!is3d.value && visibleBase !== CAMPTOPO_TITLE) lastRaster = visibleBase;
  standIn.value = awaited ? visibleBase : null;
  // in 3D, the raster maps not allowed there are drawn from their vector tiles instead (showVectorMap). No base layer
  // for the scrapers (automated-browser.ts): their providers count each tile
  for (const layer of rasterBaseLayers) {
    const shown =
      !AUTOMATED && (layer.title === visibleBase || layer.title === underBase.value) && (!is3d.value || !!layer.in3d);
    set(layer.title, shown && !(is3d.value && layer.detailTiles));
    if (!layer.detailTiles) continue;
    // in 2D, from a zoom on only, over the other tiles
    set(detailLayerId(layer), shown && (is3d.value || layer.detailTilesFrom !== undefined));
    map.setLayerZoomRange(detailLayerId(layer), is3d.value ? 0 : (layer.detailTilesFrom ?? 0), LAST_LAYER_ZOOM);
  }
  const campTopo = campTopoDrawn();
  coversWorld.value = is3d.value && campTopo;
  set('world', is3d.value && !campTopo && !AUTOMATED);
  // without a network, the downloaded OpenTopoMap under CampTopo is seen where it has no tile
  if (map.getLayer(CAMPTOPO_BACKGROUND)) set(CAMPTOPO_BACKGROUND, !underBase.value);
  // the flyover over the orthophoto alone: no shading, slopes, protection areas nor names over it
  const overlays = !flyover.value;
  // and under the slopes of CampTopo in 2D, whose style is flat without a relief: at a strength of its own, the setting
  // is 3D's
  const campTopo2d = campTopo && !is3d.value;
  set('shading', (campTopo2d && !AUTOMATED) || (is3d.value && shading.value && overlays));
  map.setPaintProperty('shading', 'hillshade-exaggeration', campTopo2d ? CAMPTOPO_SHADING : shadingStrength.value);
  for (const layer of mapSlopeLayers) {
    set(layer.title, overlays && shownSlopes.value.includes(layer.title));
    map.setPaintProperty(layer.title, 'raster-opacity', slopesOpacity.value[layer.title]);
  }
  set('grey-map', overlays && greyShown.value);
  // the protection areas: lighter in 3D, multiplied onto the ground, which keeps its texture under their colours
  const protection = overlays && protectionAreasVisible.value && online.value;
  const opacity = protectionAreasOpacity.value;
  for (const layer of swissProtectionLayers) {
    set(layer.title, protection);
    map.setPaintProperty(layer.title, 'raster-opacity', is3d.value ? 0.7 : opacity);
    map.setPaintProperty(layer.title, 'raster-layer-blend', is3d.value ? 'multiply' : 'normal');
  }
  set('protection-fill', protection);
  // the large areas (a nature reserve over a whole massif) lighter, as on cartes.gouv.fr: the map and the small areas
  // over them are read, their outline tells where they are
  const fillOpacity = is3d.value ? 0.4 : opacity * 0.5;
  map.setPaintProperty('protection-fill', 'fill-opacity', [
    'case',
    ['==', ['get', 'large'], true],
    fillOpacity * LARGE_AREA_FILL,
    fillOpacity,
  ]);
  map.setPaintProperty('protection-fill', 'fill-layer-blend', is3d.value ? 'multiply' : 'normal');
  set('protection-line', protection);
  // a dark outline, as on the Swiss map
  map.setPaintProperty('protection-line', 'line-color', is3d.value ? 'rgb(120, 95, 0)' : PROTECTION_OUTLINE_COLOR);
  map.setPaintProperty('protection-line', 'line-opacity', is3d.value ? 0.6 : opacity);
  // the areas that concern flying stand out: a thicker dark outline, as opaque as the setting
  set('protection-line-aerial', protection);
  map.setPaintProperty('protection-line-aerial', 'line-opacity', is3d.value ? 0.9 : opacity);
  // the documents: in 3D, the lines of the 3D view and its markers
  for (const id of documentLayerIds) set(id, !is3d.value);
  // the flyover draws the track itself, as it is played
  set('documents-3d', is3d.value && !flyover.value);
  set('documents-3d-casing', is3d.value && !flyover.value);
  set('flight-shadows', is3d.value && !flyover.value);
  map.setPaintProperty('background', 'background-color', backgroundColor.value);
  arrangeRelief();
  updateRotation();
}

// offline, the slopes downloaded only
const shownSlopeButtons = computed(() =>
  online.value ? mapSlopeLayers : mapSlopeLayers.filter((layer) => downloadedLayers.value.has(layer.title))
);
const outsideSlopes = computed(() =>
  shownSlopeButtons.value.filter((layer) => !slopes.value.includes(layer.title) && !appliesHere(layer))
);
const rowSlopes = computed(() =>
  showOutsideSlopes.value
    ? shownSlopeButtons.value
    : shownSlopeButtons.value.filter((layer) => !outsideSlopes.value.includes(layer))
);

// a flat vector map has no relief drawn: our shading goes on with it, and off when it was put on for it alone
let shadingForVector = false;
function toggleShading() {
  shading.value = !shading.value;
  shadingForVector = false;
}
watch([is3d, base3d], () => {
  const vector = is3d.value && (base3d.value === CAMPTOPO_TITLE || Boolean(vectorMaps[base3d.value]?.flat));
  if (vector && !shading.value) {
    shading.value = true;
    shadingForVector = true;
  } else if (!vector && shadingForVector) {
    shading.value = false;
    shadingForVector = false;
  }
});

// the vector map on the map, one at a time (the glyphs and the default sprite of the map are its own): that of the base
// layer shown: a national map of the 3D view (map-3d-vector.ts), or CampTopo (map-camptopo.ts). Its title and what it
// added
type VectorShown = {
  title: string;
  layers: string[];
  sources: string[];
  sprites: string[];
  // CampTopo: the layers of its style, and as they are drawn (setting, language)
  campTopo?: { style: LayerSpecification[]; drawn: LayerSpecification[] };
};
let vectorShown: VectorShown | null = null;
// sprites still loading when their map is removed come all the same, under their id: the next map waits for them
let spritesLoaded: Promise<unknown> = Promise.resolve();
// but not forever: a request which stalls would hold every next map back
const SPRITE_TIMEOUT = 10000;
const VECTOR_PREFIX = 'vector-';
// their names and icons: over the slopes and the protection areas, under the documents
const LABELS_BEFORE = DENSITY_TYPES.flatMap(densityLayers)[0].id;

// CampTopo, its layers on the map, in 2D or in 3D
const campTopoDrawn = () => (is3d.value ? base3d.value : shownBase.value) === CAMPTOPO_TITLE && !!vectorShown?.campTopo;

// The order of what greys and shades the map. Under CampTopo, the shading and the slopes go inside its style, at its
// anchor (over the land cover, under the water, the paths and the names), and with slopes the grey under them, which then
// greys the land cover only. Else, and without the anchor, over the base layers: the grey, the shading, the slopes. The
// protection areas stay above. Idempotent: from the state of the map alone
let anchorMissed = false;
function arrangeRelief(inStyle = campTopoDrawn()) {
  if (!map) return;
  const above = swissProtectionLayers[0].title;
  let anchor = above;
  if (inStyle) {
    if (map.getLayer(CAMPTOPO_RELIEF)) anchor = CAMPTOPO_RELIEF;
    else if (!anchorMissed) {
      anchorMissed = true;
      console.warn('CampTopo: no anchor for the relief in its style');
    }
  }
  const relief = ['shading', ...mapSlopeLayers.map((layer) => layer.title)];
  // the grey of the whole map stays over everything it greys
  if (anchor === above || slopesVisible.value) moveLayersUnder(['grey-map', ...relief], anchor);
  else {
    moveLayersUnder(relief, anchor);
    moveLayersUnder(['grey-map'], above);
  }
}

// the layers, in this order, just under another one
function moveLayersUnder(ids: string[], before: string) {
  const order = map!.getLayersOrder();
  const start = order.indexOf(before) - ids.length;
  if (ids.every((id, index) => order[start + index] === id)) return;
  ids.forEach((id) => map!.moveLayer(id, before));
}

// Under CampTopo, what its names must not hide goes over them; then back where it was, under the layer it was under
const movedOverNames = new Map<string, string>();
function arrangeOverNames(over: boolean) {
  if (!map) return;
  if (over) {
    const order = map.getLayersOrder();
    order.forEach((id, index) => {
      const metadata = map!.getLayer(id)?.metadata as Record<string, unknown> | undefined;
      if (!metadata?.[OVER_NAMES] || movedOverNames.has(id)) return;
      movedOverNames.set(id, order[index + 1]!);
      map!.moveLayer(id, OVER_NAMES_CEILING);
    });
  } else {
    movedOverNames.forEach((before, id) => map!.moveLayer(id, before));
    movedOverNames.clear();
  }
}

function removeVectorMap(from: MapLibreMap) {
  if (protectionSheet.value?.owner === CAMPTOPO_CARD) closeProtectionSheet();
  unhoverCampTopo();
  setCampTopoState('selected', null);
  if (!vectorShown) return;
  // the default order back before the layers it was arranged in go (only once they are there: before the style is loaded,
  // MapLibre moves no layer)
  if (vectorShown.campTopo) {
    arrangeRelief(false);
    arrangeOverNames(false);
  }
  vectorShown.layers.forEach((id) => from.removeLayer(id));
  vectorShown.sources.forEach((id) => from.removeSource(id));
  vectorShown.sprites.forEach((id) => from.removeSprite(id));
  vectorShown = null;
}

function wantedVectorMap(): string | null {
  // none for the scrapers, whose tiles the providers count (automated-browser.ts)
  if (AUTOMATED) return null;
  // the names of swisstopo over its orthophoto: not in the flyover
  if (is3d.value) {
    const vector = base3d.value === CAMPTOPO_TITLE || base3d.value in vectorMaps;
    return !flyover.value && vector ? base3d.value : null;
  }
  return shownBase.value === CAMPTOPO_TITLE ? CAMPTOPO_TITLE : null;
}

// what a vector map adds: its ground (the whole of CampTopo) under 'grey-map', its names (in 3D) under LABELS_BEFORE
async function vectorContent(title: string) {
  if (title !== CAMPTOPO_TITLE) {
    const vector = vectorMaps[title];
    return prepareVectorMap(vector, await fetchStyle(vector.styleUrl), VECTOR_PREFIX);
  }
  const { layers, ...campTopo } = await withContours(
    await fetchCampTopo(config.urls.campTopoStyle!, config.urls.campTopoTiles)
  );
  return { ...campTopo, ground: layers, labels: [] as LayerSpecification[] };
}

const drawCampTopo = (layer: LayerSpecification) =>
  campTopoLayer(layer, shownCampTopoMode.value, $language.current ?? 'en');

async function showVectorMap() {
  const created = map;
  if (!created) return;
  const title = wantedVectorMap();
  if (vectorShown?.title === title) return;
  removeVectorMap(created);
  if (!title) return;
  // claimed now: another choice while the style loads replaces it
  const shown: VectorShown = { title, layers: [], sources: [], sprites: [] };
  vectorShown = shown;
  let content: Awaited<ReturnType<typeof vectorContent>> | undefined;
  try {
    content = await vectorContent(title);
  } catch (error) {
    console.warn(error);
  }
  // MapLibre takes no change before its style is loaded
  await loaded;
  if (map !== created || vectorShown !== shown) return;
  if (!content) {
    // in 3D, the world layer stays alone under the documents; in 2D, OpenTopoMap instead of CampTopo
    vectorShown = null;
    // in 2D only: in 3D the choice stays, and it is asked again back in 2D
    if (title === CAMPTOPO_TITLE && !is3d.value) campTopoFailed.value = true;
    return;
  }
  await spritesLoaded;
  if (map !== created || vectorShown !== shown) return;
  if (content.glyphs) created.setGlyphs(content.glyphs);
  // the layers wait for their sprites: an icon missing when a tile is laid out stays missing in that tile
  const sprites = content.sprites.map((sprite) => {
    shown.sprites.push(sprite.id);
    return new Promise<void>((resolve) => created.style.addSprite(sprite.id, sprite.url, {}, () => resolve()));
  });
  spritesLoaded = Promise.race([Promise.all(sprites), new Promise((resolve) => setTimeout(resolve, SPRITE_TIMEOUT))]);
  await spritesLoaded;
  if (map !== created || vectorShown !== shown) return;
  for (const [id, source] of Object.entries(content.sources)) {
    created.addSource(id, source);
    shown.sources.push(id);
  }
  const campTopo =
    title === CAMPTOPO_TITLE ? { style: content.ground, drawn: content.ground.map(drawCampTopo) } : undefined;
  for (const layer of campTopo?.drawn ?? content.ground) {
    // its names over the tracks and the markers; the rest under the grey of the slopes (showLayers)
    created.addLayer(layer, campTopo && isCampTopoName(layer) ? NAMES_CEILING : 'grey-map');
    shown.layers.push(layer.id);
  }
  for (const layer of content.labels) {
    created.addLayer(layer, LABELS_BEFORE);
    shown.layers.push(layer.id);
  }
  // what can be clicked on it, above the grey map, under the documents
  for (const layer of campTopo ? campTopoHitLayers(campTopo.drawn) : []) {
    created.addLayer(layer, LABELS_BEFORE);
    shown.layers.push(layer.id);
  }
  shown.campTopo = campTopo;
  if (campTopo) arrangeOverNames(true);
  showLayers();
}

// the setting or the language changed: what differs is set on the layers of CampTopo
function updateCampTopo() {
  const campTopo = vectorShown?.campTopo;
  if (!map || !campTopo) return;
  campTopo.style.forEach((layer, index) => {
    const drawn = drawCampTopo(layer);
    const { layout, paint } = campTopoChanges(campTopo.drawn[index], drawn);
    // values of the style, checked by MapLibre
    layout.forEach(([name, value]) => map!.setLayoutProperty(layer.id, name, value as never));
    paint.forEach(([name, value]) => map!.setPaintProperty(layer.id, name, value as never));
    campTopo.drawn[index] = drawn;
  });
}

function toggleSlope(title: string) {
  // one at a time: they cover the same ground, and their colours do not add up
  slopes.value = slopes.value.includes(title) ? [] : [title];
}

// the base layers with detailed tiles (detailTiles), drawn by a layer of their own: at every zoom in 3D, from
// detailTilesFrom on in 2D
const detailedBaseLayers = baseLayers.filter((layer) => layer.detailTiles);
const detailLayerId = (layer: MapLayer) => `${layer.title} detail`;
// the last zoom of the style layers of MapLibre
const LAST_LAYER_ZOOM = 24;
// the source of a base layer in 2D: under the detailed tiles, it stops at its last tiles before them, already in memory
// when zooming in. They are seen enlarged while the detailed ones load, or without a network
const baseSource = (layer: MapLayer) =>
  rasterSource(layer.detailTilesFrom === undefined ? layer : { ...layer, maxzoom: Math.ceil(layer.detailTilesFrom) });

const raster = (layer: MapLayer, id = layer.title): LayerSpecification => ({
  id,
  type: 'raster',
  source: id,
  layout: { visibility: 'none' },
  paint: {
    'raster-opacity': layer.opacity ?? 1,
    // the expert slopes multiplied onto the map, whose lines and shading stay readable under their colours
    ...(layer === expertSlopesLayer && { 'raster-layer-blend': 'multiply' }),
  },
});

const { documents: documentsLayers, waypoints: waypointsLayers } = documentLayers('documents');
const documentLayerIds = [...documentsLayers, ...waypointsLayers, { id: 'profile' }].map((layer) => layer.id);
// the tracks of the GPS files dropped: in their colour on a dark casing, thicker when highlighted
const userTrackWidth = (normal: number, highlighted: number): ExpressionSpecification => [
  'case',
  ['boolean', ['get', 'highlighted'], false],
  highlighted,
  normal,
];
const userTracksLayers: LayerSpecification[] = [
  {
    id: 'user-tracks-casing',
    type: 'line',
    source: 'user-tracks',
    layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['case', ['get', 'highlighted'], 1, 0] },
    paint: {
      'line-color': LINE_CASING_COLOR,
      'line-width': userTrackWidth(LINE_CASING_WIDTH, LINE_HIGHLIGHTED_CASING_WIDTH),
    },
  },
  {
    id: 'user-tracks-line',
    type: 'line',
    source: 'user-tracks',
    layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['case', ['get', 'highlighted'], 1, 0] },
    paint: { 'line-color': ['get', 'color'], 'line-width': userTrackWidth(LINE_WIDTH, LINE_HIGHLIGHTED_WIDTH) },
  },
];
const userTrackLayerIds = userTracksLayers.map((layer) => layer.id);

const hoverableLayerIds = [...documentsLayers, ...waypointsLayers].map((layer) => layer.id);
const EMPTY_COLLECTION: FeatureCollection = { type: 'FeatureCollection', features: [] };
const WORLD_POLYGON: Feature = {
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [-180, -85.06],
        [180, -85.06],
        [180, 85.06],
        [-180, 85.06],
        [-180, -85.06],
      ],
    ],
  },
};

function style() {
  const sources: Record<string, SourceSpecification> = {
    // a second source for the shading: sharing the terrain one makes MapLibre warn and render it at a lower zoom
    terrain: terrainSource,
    shading: terrainSource,
    world: rasterSource(worldLayer),
    ...Object.fromEntries(
      [...rasterBaseLayers, ...mapSlopeLayers, ...swissProtectionLayers].map((layer) => [
        layer.title,
        baseSource(layer),
      ])
    ),
    ...Object.fromEntries(
      detailedBaseLayers.map((layer) => [detailLayerId(layer), rasterSource({ ...layer, ...layer.detailTiles! })])
    ),
    protection: { type: 'geojson', data: EMPTY_COLLECTION },
    'protection-shown': { type: 'geojson', data: EMPTY_COLLECTION },
    'grey-map': { type: 'geojson', data: WORLD_POLYGON },
    documents: { type: 'geojson', data: EMPTY_COLLECTION },
    profile: { type: 'geojson', data: EMPTY_COLLECTION },
    'documents-3d': { type: 'geojson', data: EMPTY_COLLECTION },
    'flight-shadows': { type: 'geojson', data: EMPTY_COLLECTION },
    'track-highlight': { type: 'geojson', data: EMPTY_COLLECTION },
    'user-tracks': { type: 'geojson', data: EMPTY_COLLECTION },
    'filter-outline': { type: 'geojson', data: EMPTY_COLLECTION },
    ...Object.fromEntries(
      DENSITY_TYPES.flatMap((type) => [
        [`heatmap-${type}`, { type: 'geojson', data: EMPTY_COLLECTION }],
        [`tracks-${type}`, { type: 'geojson', data: EMPTY_COLLECTION }],
      ])
    ),
  };
  const hidden = { visibility: 'none' as const };
  const layers: LayerSpecification[] = [
    { id: 'background', type: 'background', paint: { 'background-color': backgroundColor.value } },
    raster(worldLayer, 'world'),
    ...rasterBaseLayers.map((layer) => raster(layer)),
    ...detailedBaseLayers.map((layer) => raster(layer, detailLayerId(layer))),
    // over the base map (raster or vector, map-3d-vector.ts), white in 'color' blending: its luminosity, no colour
    {
      id: 'grey-map',
      type: 'fill',
      source: 'grey-map',
      layout: { visibility: 'none' },
      paint: { 'fill-color': 'white', 'fill-layer-blend': 'color' },
    },
    {
      id: 'shading',
      type: 'hillshade',
      source: 'shading',
      layout: { visibility: 'none' },
      // igor: the softest method, the closest to the swisstopo relief shading; its strength in showLayers()
      paint: { 'hillshade-method': 'igor' },
    },
    ...mapSlopeLayers.map((layer) => raster(layer)),
    ...swissProtectionLayers.map((layer) => raster(layer)),
    {
      id: 'protection-fill',
      type: 'fill',
      source: 'protection',
      minzoom: PROTECTION_AREAS_MIN_ZOOM,
      layout: { visibility: 'none' },
      paint: { 'fill-color': PROTECTION_FILL_COLOR },
    },
    {
      id: 'protection-line',
      type: 'line',
      source: 'protection',
      minzoom: PROTECTION_AREAS_MIN_ZOOM,
      filter: ['!=', ['get', 'aerial'], true],
      layout: { visibility: 'none' },
      paint: { 'line-width': 1.5 },
    },
    // the areas that concern flying: a thicker dark outline
    {
      id: 'protection-line-aerial',
      type: 'line',
      source: 'protection',
      minzoom: PROTECTION_AREAS_MIN_ZOOM,
      filter: ['==', ['get', 'aerial'], true],
      layout: { visibility: 'none' },
      paint: { 'line-color': 'rgb(30, 30, 30)', 'line-width': 2.5 },
    },
    // the outline of the area that the page asked to show (showProtectionAreas), on a white casing
    {
      id: 'protection-shown-casing',
      type: 'line',
      source: 'protection-shown',
      paint: { 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.8 },
    },
    {
      id: 'protection-shown-line',
      type: 'line',
      source: 'protection-shown',
      paint: { 'line-color': '#0a58ca', 'line-width': 4 },
    },
    {
      id: 'filter-outline',
      type: 'line',
      source: 'filter-outline',
      paint: { 'line-color': '#3e8ed0', 'line-width': 2.5, 'line-dasharray': [3, 2] },
    },
    ...DENSITY_TYPES.flatMap(densityLayers),
    ...documentsLayers,
    ...userTracksLayers,
    // over the lines, under the waypoints
    ...trackHighlightLayers(),
    ...waypointsLayers,
    // the point of the elevation profile under its cursor
    {
      id: 'profile',
      type: 'circle',
      source: 'profile',
      paint: {
        'circle-radius': 4.75,
        'circle-color': 'yellow',
        'circle-stroke-color': LINE_CASING_COLOR,
        'circle-stroke-width': 0.5,
      },
    },
    // the 3D view: the lines of the documents, and the shadow of the flights drawn in the air (paragliding)
    {
      id: 'documents-3d-casing',
      type: 'line',
      source: 'documents-3d',
      filter: ['in', ['geometry-type'], ['literal', ['LineString', 'MultiLineString']]],
      layout: { visibility: 'none', 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': LINE_CASING_COLOR, 'line-width': 7 },
    },
    {
      id: 'documents-3d',
      type: 'line',
      source: 'documents-3d',
      layout: { visibility: 'none', 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': DOCUMENT_COLOR, 'line-width': 4 },
    },
    {
      id: 'flight-shadows',
      type: 'line',
      source: 'flight-shadows',
      layout: { visibility: 'none', 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#222', 'line-opacity': 0.6, 'line-width': 2.5, 'line-dasharray': [2, 2] },
    },
    // the places of the names of CampTopo and of what goes over them (map-extension.ts)
    ...[NAMES_FLOOR, NAMES_CEILING, OVER_NAMES_CEILING].map((id) => ({
      id,
      type: 'background' as const,
      layout: hidden,
    })),
  ];
  return { version: 8 as const, sources, layers };
}

// --- pointer ---

// a pointer that is not a mouse: a finger
const isTouch = (event: MapMouseEvent) => {
  const original = event.originalEvent as (MouseEvent & { pointerType?: string }) | TouchEvent;
  return (
    (typeof TouchEvent !== 'undefined' && original instanceof TouchEvent) ||
    (original as PointerEvent).pointerType === 'touch'
  );
};

// What is under a point, the topmost first, by feature: in the documents (markers, lines, images) to hover; in all
// that is drawn (the protection areas too) to click
function hitsAt(point: { x: number; y: number }, tolerance: number, layers: string[]) {
  const hits = map!.queryRenderedFeatures(
    [
      [point.x - tolerance, point.y - tolerance],
      [point.x + tolerance, point.y + tolerance],
    ],
    { layers: layers.filter((id) => map!.getLayer(id)) }
  );
  const seen = new Set<string>();
  return hits.filter((hit) => {
    const key = (hit.properties?.key ?? `${hit.layer.id}:${hit.id ?? JSON.stringify(hit.properties)}`) as string;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// The marker under the pointer, else the topmost feature of the documents: the hovered track (red) is drawn above
// the markers, but a marker reached along it takes over
function documentHitIn<Hit extends { layer: { id: string }; geometry: { type: string } }>(
  hits: Hit[],
  isDocument: (hit: Hit) => boolean
): Hit | undefined {
  return hits.find((hit) => isDocument(hit) && hit.geometry.type === 'Point') ?? hits.find(isDocument);
}

// the tracks of the overlays among the hits, the most recent outings first, except the document the map is about
function tracksIn(hits: { layer: { id: string }; properties: Record<string, unknown> }[]): TrackEntry[] {
  if (!showDensityOverlays.value) return [];
  const displayed = props.documents?.length === 1 ? props.documents[0] : null;
  const entries = hits
    .map((hit) => tracks.get(hit.properties?.key as string))
    .filter((entry): entry is TrackEntry => !!entry)
    .filter(
      ({ document }) =>
        !(displayed && document.type === displayed.type && document.document_id === displayed.document_id)
    );
  const byDocument = new Map(entries.map((entry) => [entry.document, entry]));
  return sortTracks([...byDocument.keys()]).map((document) => byDocument.get(document)!);
}

const trackLayerIds = DENSITY_TYPES.flatMap((type) => [`tracks-${type}-casing`, `tracks-${type}-line`]);

function onPointerMove(event: MapMouseEvent) {
  // no hit detection while panning, nor in 3D (its markers are HTML)
  if ((event.originalEvent as MouseEvent).buttons || is3d.value) return;
  // over a time label of the track, which tells the profile itself
  if ((event.originalEvent.target as Element | null)?.closest?.('.track-time')) return;
  const userTrack = userTrackAt(event.point, HIT_TOLERANCE);
  if (userTrack !== hoveredUserTrack) {
    hoveredUserTrack = userTrack;
    emit('highlight-user-track', userTrack);
  }
  const hits = hitsAt(event.point, HIT_TOLERANCE, [...hoverableLayerIds, ...trackLayerIds]);
  // the markers come before the tracks
  const documentHit = documentHitIn(hits, (hit) => !trackLayerIds.includes(hit.layer.id));
  const hoveredTracks = documentHit?.geometry.type === 'Point' ? [] : tracksIn(hits);
  const track = hoveredTracks[0] ?? null;
  const key = track ? null : ((documentHit?.properties?.key as string | undefined) ?? null);
  // the pages react to each event (the nearby stops reset all their styles): only tell them about changes
  if (key !== hoveredKey.value || track !== highlightedTrack) {
    setHoveredKey(key);
    highlightTrack(track);
    emit('highlight-document', track?.document ?? (key ? featuresByKey.get(key)!.document : null));
  }
  const outing = pageOuting();
  const onOutingTrack =
    !!key && !!outing && featuresByKey.get(key)?.document === outing && documentHit?.geometry.type !== 'Point';
  moveTrackCursor(onOutingTrack ? event.lngLat : null);
  // a click opens a document, but the one of the page; the tracks of the overlays
  const opens = !!track || (!!key && featuresByKey.get(key)?.document !== pageDocument());
  pointerCursor.value = onOutingTrack ? 'crosshair' : opens || userTrack ? 'pointer' : null;
  // not over the panel of the tracks, which tells it all
  if (track && !trackPanelEntries.value.length) {
    trackTooltip.value = { document: track.document, others: hoveredTracks.length - 1 };
    if (trackTooltipMarker) void placeTooltip(trackTooltipMarker.setLngLat(event.lngLat).addTo(map!), event.point);
  } else {
    hideTrackTooltip();
  }
  // a sensitive area, where there is neither a document nor a track: what it is, its card on a click. Not after a tap
  // (a phone sends a mousemove with it): the tooltip would stay over the map
  const area = !track && !key && !userTrack && canHover() ? protectionAreaAt(event.point) : null;
  if (area && !campTopoAt(event)) {
    protectionTooltip.value = area;
    if (protectionTooltipMarker) {
      void placeTooltip(protectionTooltipMarker.setLngLat(event.lngLat).addTo(map!), event.point);
    }
    pointerCursor.value ??= 'pointer';
  } else {
    hideProtectionTooltip();
  }
}

// a tooltip over the pointer, kept inside the map (which clips it): moved aside near a side, below the pointer near
// the top. Measured once its new content is rendered: before, a tooltip just shown has no size
const TOOLTIP_GAP = 12;
const TOOLTIP_MARGIN = 4;
async function placeTooltip(marker: Marker, point: Point2D) {
  await nextTick();
  if (!map) return;
  const { clientWidth: width } = map.getContainer();
  const { offsetWidth: w, offsetHeight: h } = marker.getElement();
  const right = Math.max(0, w / 2 + TOOLTIP_MARGIN - point.x);
  const left = Math.max(0, point.x + w / 2 + TOOLTIP_MARGIN - width);
  const below = point.y - TOOLTIP_GAP - h < TOOLTIP_MARGIN;
  marker.setOffset([right - left, below ? h + TOOLTIP_GAP : -TOOLTIP_GAP]);
}

// the sensitive area under the pointer, told by its tooltip
const protectionTooltipEl = useTemplateRef<HTMLElement>('protectionTooltip');
const protectionTooltip = ref<{ title: string; meta: string; color: string } | null>(null);
let protectionTooltipMarker: Marker | null = null;
function protectionAreaAt(point: Point2D) {
  if (!protectionAreasVisible.value) return null;
  const hit = hitsAt(point, 0, ['protection-fill'])[0];
  if (!hit) return null;
  const data = JSON.parse(hit.properties.biodivData as string) as { title?: string; kind?: string };
  const status = biodivStatusOf(data);
  const kind = $gettext(biodivKindOf(data.kind).label);
  return { title: data.title || kind, meta: `${$gettext(status.label)} · ${kind}`, color: status.color };
}
function hideProtectionTooltip() {
  protectionTooltip.value = null;
  protectionTooltipMarker?.remove();
}

// the hover of the documents (their highlight, their tooltip), not the cursor: whoever has the pointer sets it
function clearDocumentHover() {
  if (hoveredKey.value !== null || highlightedTrack) {
    setHoveredKey(null);
    highlightTrack(null);
    emit('highlight-document', null);
  }
  if (hoveredUserTrack) {
    hoveredUserTrack = null;
    emit('highlight-user-track', null);
  }
  moveTrackCursor(null);
  hideTrackTooltip();
  hideProtectionTooltip();
}

function onPointerOut() {
  clearOverlayHover();
  setHoveredKey(null);
  if (hoveredUserTrack) {
    hoveredUserTrack = null;
    emit('highlight-user-track', null);
  }
  moveTrackCursor(null);
  pointerCursor.value = null;
  hideTrackTooltip();
  hideProtectionTooltip();
}

function openTab(location: RouteLocationRaw) {
  // against the current URL: the href of a hash router (GitHub Pages) is '#/...', without the path of the site
  window.open(new URL(router.resolve(location).href, window.location.href).href, '_blank');
}

function openDocument(document: C2cDocument, newTab: boolean) {
  // an outing of another site: its page there, in a new tab
  if (isOtherSite(document)) {
    const url = httpUrl(document.url);
    if (url) window.open(url, '_blank', 'noopener');
    return;
  }
  const location = documentLocation(document);
  if (newTab || props.openInNewTab) {
    openTab(location);
  } else {
    router.push(location);
  }
}

// --- the sheet of a document clicked or tapped ---

const sheetDocument = shallowRef<C2cDocument | null>(null);
// a sensitive area clicked or tapped, in its place (openProtectionCard)
const protectionSheet = shallowRef<{
  component: Component;
  props: Record<string, unknown>;
  owner: SheetOwner;
} | null>(null);
// the tracks under a click or a tap, to choose from ("Tracks here")
const trackPanelEntries = shallowRef<TrackEntry[]>([]);
// the airspaces under the same click, in the same sheet: their card was open when the list came
const trackPanelAirspaces = shallowRef<AirspaceProperties[] | null>(null);
const trackPanelHeading = useTemplateRef<HTMLElement>('trackPanelHeading');
const scrollToTracks = () =>
  trackPanelHeading.value?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
// a map too low for the sheet (the box of a document page): it hangs below it, over what follows (the elevation
// profile), and the map stays in sight
const SHEET_BELOW_MAX_HEIGHT = 450;
const sheetBelow = computed(
  () => !isFullscreen.value && mapSize.value.height > 0 && mapSize.value.height < SHEET_BELOW_MAX_HEIGHT
);
// on a page that fills the window (.fills-window, App.vue: /map, the map of a list), nothing scrolls to what is below the
// map: the sheet is docked at the bottom of the window instead, above the tab bar of a phone
const sheetDocked = ref(false);
const pageFillsWindow = () =>
  !!rootElementEl.value?.closest(
    window.innerWidth >= TABLET_BREAKPOINT ? '.fills-window, .fills-window-from-tablet' : '.fills-window'
  );
const sheetClass = computed(() => ({
  'is-below': sheetBelow.value && !sheetDocked.value,
  'is-docked': sheetBelow.value && sheetDocked.value,
}));
// below the map or docked, the sheet is as wide as it needs, centred on the map as far as the window allows
const sheetStyle = shallowRef<Record<string, string> | undefined>();
function placeSheet() {
  const map = rootElementEl.value;
  const open =
    sheetDocument.value || routeSheetShown.value || protectionSheet.value || trackPanelEntries.value.length > 0;
  if (!map || !open || !sheetBelow.value) return;
  // the side menu covers the page at its left: the room it leaves is where the page starts
  const pageLeft = window.document.querySelector('.page-content')?.getBoundingClientRect().left ?? 0;
  const mapBox = map.getBoundingClientRect();
  const { left, width } = sheetPlacement(mapBox.left, map.clientWidth, pageLeft, window.innerWidth);
  sheetStyle.value = { left: `${left}px`, right: 'auto', width: `${width}px`, maxWidth: 'none', margin: '0' };
  sheetDocked.value = pageFillsWindow();
  if (!sheetDocked.value) return;
  const windowBottom = window.innerHeight - barHeight(map, '--c2c-bottom-bar-height');
  sheetStyle.value.left = `${mapBox.left + left}px`;
  sheetStyle.value['--sheet-max-height'] = `${dockedSheetHeight(
    mapBox.bottom,
    barHeight(map, '--c2c-navbar-height'),
    windowBottom,
    window.innerHeight
  )}px`;
}
// the ski routes selected (the store, shared by the maps), where the map selects them and shows them
const Yetix = useYetixStore();
const selectedRoutes = computed(() =>
  props.skiRoutesSelectable && props.snowOverlays && Yetix.showWinterRoute ? Yetix.winterRoutes : []
);
const routeSheetShown = computed(() => selectedRoutes.value.length > 0);
watch([sheetDocument, routeSheetShown, protectionSheet, trackPanelEntries, sheetBelow, mapSize], placeSheet, {
  flush: 'post',
});
// false just after a tap opened the sheet: the click that follows it would land on its links
const sheetReady = ref(true);
let sheetTimeout: ReturnType<typeof setTimeout> | undefined;
let stopFollowSheet: (() => void) | undefined;

// below a low map, or at the bottom of a map that goes under the window (or the tab bar of a phone), the sheet may be
// out of sight: the page follows it as it grows. Nothing moves when it shows whole
function followShownSheet() {
  stopFollowSheet?.();
  stopFollowSheet = undefined;
  nextTick(() => {
    const sheet = rootElementEl.value?.querySelector<HTMLElement>(
      sheetFromChooser.value ? '.map-document-sheet:not(.ol-track-panel)' : '.map-document-sheet'
    );
    // docked: in the window already
    if (sheetBelow.value && sheetDocked.value) return;
    if (sheet && rootElementEl.value) stopFollowSheet = followSheet(sheet, rootElementEl.value);
  });
}

function openSheet(document: C2cDocument, key: string | null, touch: boolean) {
  // no more answer for the ski routes asked before
  resetCount++;
  clearRoutes();
  showSheet(document, key, touch);
}

// the sheet of a document in the place of the one shown
function showSheet(document: C2cDocument, key: string | null, touch: boolean) {
  hideTrackTooltip();
  // one sheet at a time
  closeProtectionSheet();
  sheetDocument.value = document;
  sheetKey.value = key;
  renderDocuments();
  clearTimeout(sheetTimeout);
  sheetReady.value = !touch;
  if (touch) sheetTimeout = setTimeout(() => (sheetReady.value = true), 500);
  followShownSheet();
}

function clearRoutes() {
  if (props.skiRoutesSelectable && Yetix.winterRoutes.length) Yetix.setWinterRoutes([]);
}

// the sheet of the ski routes closed: the selection goes, and what is still asked for it
function closeRouteSheet() {
  resetCount++;
  clearRoutes();
}
useEscapeLayer(routeSheetShown, closeRouteSheet);

// a ski route selected takes the place of what else a click opened, or is still asking for
watch(selectedRoutes, (routes) => {
  if (!routes.length) return;
  protectionClicks++;
  recentRequest?.abort();
  closeTrackPanel();
  closeSheet();
  closeProtectionSheet();
});
// after the one above, which closes the sheet of a document and stops following it
watch(
  routeSheetShown,
  (shown) => {
    if (shown) followShownSheet();
  },
  { flush: 'post' }
);

// Escape closes it, or goes back to the "Tracks here" list it was opened from, as a dialog (unless a menu or the layers
// over it take the key first: escape-layer.ts); below the map, a click anywhere else in the page too (on the map, onClick
// does)
useEscapeLayer(
  () => !!sheetDocument.value,
  () => (sheetFromChooser.value ? backToTrackPanel() : closeSheet())
);
function onSheetOutsideClick(event: MouseEvent) {
  const target = event.target as Node;
  // gone from the page with its own click: a button of a sheet which opens another one. A click of the user is heard here
  // after the page is drawn again
  if (!sheetBelow.value || !target.isConnected || rootElementEl.value?.contains(target)) return;
  if (sheetDocument.value) closeSheet();
  else closeTrackPanel();
  if (routeSheetShown.value) closeRouteSheet();
  dismissProtectionSheet();
}

// the sheet was opened from a row of the "Tracks here" list, which waits behind it
const sheetFromChooser = ref(false);

/** The sheet of a document of the page's lists (the panel of /map): what a click on it on the map would open */
function openDocumentSheet(document: C2cDocument | DensityTrack) {
  closeTrackPanel();
  sheetFromChooser.value = false;
  openSheet(document as C2cDocument, null, false);
}

// a row of the "Tracks here" list: the sheet, with a link back to the list. Ctrl, Cmd, Shift, middle click: its page
function onTrackRowClick(event: MouseEvent, entry: TrackEntry) {
  if (props.openInNewTab || opensInNewTab(event)) return;
  event.preventDefault();
  event.stopPropagation();
  sheetFromChooser.value = true;
  openSheet(entry.document as unknown as C2cDocument, null, false);
}

function backToTrackPanel() {
  sheetFromChooser.value = false;
  closeSheet();
}

function closeSheet() {
  // the list behind the sheet goes with it
  if (sheetFromChooser.value) {
    sheetFromChooser.value = false;
    closeTrackPanel();
  }
  stopFollowSheet?.();
  stopFollowSheet = undefined;
  clearTimeout(sheetTimeout);
  sheetReady.value = true;
  if (!sheetDocument.value) return;
  sheetDocument.value = null;
  sheetKey.value = null;
  renderDocuments();
}

// whether a click on this document goes to its page (not a lookup in the page, a stop, the document shown)
// the document of the page the map is on: a click does not open it
function pageDocument() {
  return props.documents?.length === 1 && !isResultsScope(props.overlayScope) ? props.documents[0] : null;
}

function isNavigable(document: C2cDocument) {
  const properties = document.properties as { nonInteractive?: boolean } | undefined;
  return (
    !properties?.nonInteractive &&
    (document.type as string) !== 'z' &&
    document.type !== 's' &&
    !(pageDocument() && document.document_id === pageDocument()!.document_id)
  );
}

// what is at a point: a marker, else the tracks there (a track is thin: next to it counts), else another layer
function pickAt(point: { x: number; y: number }, tolerance: number, otherLayerIds: string[] = []) {
  const hits = hitsAt(point, tolerance, [...hoverableLayerIds, ...trackLayerIds, ...otherLayerIds]);
  const documentHit = documentHitIn(hits, (hit) => hoverableLayerIds.includes(hit.layer.id));
  const onMarker = documentHit?.geometry.type === 'Point';
  const clickedTracks = onMarker ? [] : tracksIn(hits);
  const hit = onMarker
    ? documentHit
    : clickedTracks.length
      ? null
      : hits.find((h) => !trackLayerIds.includes(h.layer.id));
  // the most recent track, else the marker
  const document =
    (clickedTracks[0]?.document as DensityTrack | undefined) ??
    (hit ? featuresByKey.get(hit.properties?.key as string)?.document : undefined);
  return { clickedTracks, hit, document };
}

// the middle button does not click: it opens the document under it in another tab, as a link
function onMiddleMouseDown(event: MouseEvent) {
  // no scrolling cursor
  if (event.button === 1 && event.target instanceof HTMLCanvasElement) event.preventDefault();
}

function onAuxClick(event: MouseEvent) {
  if (event.button !== 1 || is3d.value || editor || !map || !(event.target instanceof HTMLCanvasElement)) return;
  const rect = event.target.getBoundingClientRect();
  const { document } = pickAt({ x: event.clientX - rect.left, y: event.clientY - rect.top }, HIT_TOLERANCE);
  if (document && isNavigable(document as C2cDocument)) {
    event.preventDefault();
    openDocument(document as C2cDocument, true);
  }
}

// in 3D, the markers have their own clicks (addMarkers): a click elsewhere closes the sheet. The click goes on to the
// handlers after it, those of the overlays of the map and of its owner (their icons and regions are drawn in 3D too)
function onClick3d(event: MapMouseEvent) {
  if (!is3d.value) return false;
  const target = event.originalEvent.target;
  if (!(target instanceof Element && target.closest('.map-3d-marker'))) closeSheet();
  return false;
}

// whether a click on this document does something (onDocumentsClick): not on the document of the page
function isClickable(document: C2cDocument) {
  const properties = document.properties as { nonInteractive?: boolean } | undefined;
  if (properties?.nonInteractive) return document.type === 'w' && document.waypoint_type === 'access';
  return (document.type as string) === 'z' || document.type === 's' || isNavigable(document);
}

// whether a click there is for a document or a track (3D markers and the tracks of GPS files included): it wins over a
// bulletin or a ski route, whose handlers have the click before onDocumentsClick
function hasDocumentAt(event: MapMouseEvent) {
  const tolerance = isTouch(event) ? TOUCH_HIT_TOLERANCE : HIT_TOLERANCE;
  if (is3d.value) {
    const target = event.originalEvent.target;
    if (target instanceof Element && target.closest('.map-3d-marker-link')) return true;
    return tracksIn(hitsAt(event.point, tolerance, trackLayerIds)).length > 0;
  }
  const { clickedTracks, document } = pickAt(event.point, tolerance);
  return (
    clickedTracks.length > 0 ||
    !!userTrackAt(event.point, tolerance) ||
    (!!document && isClickable(document as C2cDocument))
  );
}

// The card of a sensitive area is in the sheet of the documents (one sheet at a time): below a low map, from the bottom
// of a large one, it hides neither the area nor the map, on a phone either. Closed by a click elsewhere, Escape or its
// button. The clicks are counted: an answer of the Swiss federal map that comes after another click is not wanted. The
// airspaces have their card there too (the `sheet` of the overlays)
let protectionClicks = 0;
function openProtectionCard(
  component: Component,
  props: Record<string, unknown>,
  touch = false,
  owner: SheetOwner = component
) {
  closeSheet();
  // a list still looked up for the same click is not dropped: it takes the sheet when it comes
  if (trackPanelEntries.value.length) closeTrackPanel();
  if (routeSheetShown.value) closeRouteSheet();
  // after a tap, the click a phone sends must not follow its links
  sheetReady.value = !touch;
  if (touch) sheetTimeout = setTimeout(() => (sheetReady.value = true), 500);
  hideProtectionTooltip();
  protectionSheet.value = { component: markRaw(component), props, owner };
  followShownSheet();
}
function closeProtectionSheet() {
  if (!protectionSheet.value) return;
  stopFollowSheet?.();
  stopFollowSheet = undefined;
  clearTimeout(sheetTimeout);
  sheetReady.value = true;
  protectionSheet.value = null;
}
// closed by the user. That of CampTopo takes with it what was asked for a ski route under the same click, any of them the
// list of tracks still asked for
function dismissProtectionSheet() {
  if (protectionSheet.value) recentRequest?.abort();
  if (protectionSheet.value?.owner === CAMPTOPO_CARD) resetCount++;
  closeProtectionSheet();
}
useEscapeLayer(() => !!protectionSheet.value, dismissProtectionSheet);
// the highlight of a feature of CampTopo goes with its card
watch(protectionSheet, (shown) => {
  if (shown?.owner !== CAMPTOPO_CARD && campTopoStates.selected) setCampTopoState('selected', null);
});

function onDocumentsClick(event: MapMouseEvent) {
  // in 3D, the documents have their markers (their own clicks) and nothing of the other 2D layers is under the pointer:
  // only the tracks of the overlays, drawn on the terrain, are clicked
  if (is3d.value) {
    const target = event.originalEvent.target;
    if (target instanceof Element && target.closest('.map-3d-marker')) return;
    const tolerance = isTouch(event) ? TOUCH_HIT_TOLERANCE : HIT_TOLERANCE;
    if (!tracksIn(hitsAt(event.point, tolerance, trackLayerIds)).length) return;
  }
  const click = ++protectionClicks;
  // a lookup of the most recent documents, still running, is for an older click
  recentRequest?.abort();
  closeSheet();
  const touch = isTouch(event);
  const { clickedTracks, hit, document } = pickAt(event.point, touch ? TOUCH_HIT_TOLERANCE : HIT_TOLERANCE, [
    'protection-fill',
  ]);
  // a track of a GPS file, unless a marker is over it: the page shows it
  const userTrack = userTrackAt(event.point, touch ? TOUCH_HIT_TOLERANCE : HIT_TOLERANCE);
  if (userTrack && !(document && hit?.geometry.type === 'Point')) {
    closeTrackPanel();
    emit('user-track-clicked', userTrack);
    return;
  }
  // several tracks under the click, or one under a finger: choose one, or see what it is
  if (clickedTracks.length > 1 || (clickedTracks.length === 1 && touch)) {
    openTrackPanel(clickedTracks, touch);
    return;
  }
  closeTrackPanel();

  if (document) {
    const properties = document.properties as { nonInteractive?: boolean } | undefined;
    if (properties?.nonInteractive && document.type === 'w' && document.waypoint_type === 'access') {
      emit('waypoint-clicked', document);
    } else if (properties?.nonInteractive) {
      return;
    } else if ((document.type as string) === 'z') {
      emit('waypoint-clicked', document);
    } else if (document.type === 's') {
      emit('stop-clicked', document.document_id as number);
    } else if (isNavigable(document as C2cDocument)) {
      // Ctrl, Cmd, Shift: another tab, as a link. Otherwise a sheet of what the page answers first, with links to it
      // (on a canvas, a finger can neither open another tab nor ask for the menu of the system)
      // an outing of another site has no sheet: its page there
      if (isOtherSite(document as C2cDocument) || (!touch && opensInNewTab(event.originalEvent as MouseEvent)))
        openDocument(document as C2cDocument, true);
      else openSheet(document as C2cDocument, (hit?.properties?.key as string | undefined) ?? null, touch);
    }
  } else if (hit?.layer.id === 'protection-fill') {
    // the areas give way to a feature of CampTopo (campTopoAt)
    if (!campTopoAt(event)) {
      openProtectionCard(BiodivInformation, { data: JSON.parse(hit.properties.biodivData as string) }, touch);
    }
  } else if (!hit && !campTopoAt(event)) {
    // a click on the density of an overlay: the most recent documents there
    // (the identification of the protection areas goes on: they may be at the same place)
    if (showDensityOverlays.value) listRecentTracks(event, touch);
    if (!protectionAreasVisible.value) return;
    // asked already by the handler of the protection areas, that has the answer wait for this click
    if (earlyIdentify?.event === event) earlyIdentify.state.click = click;
    else identifySwissProtection(event, { click });
  }
}

// the Swiss federal map is asked for the areas under a click; a click since then (the state is the click it is for) has
// it drop the answer
function identifySwissProtection(event: MapMouseEvent, state: { click: number }) {
  // the extent and the size give the scale of the click
  const extent = northUpExtent();
  if (!intersects(extent, swissExtent)) return;
  const canvas = map!.getContainer();
  respecterCestProtegerService
    .identify(
      fromLonLat([event.lngLat.lng, event.lngLat.lat]) as [number, number],
      extent,
      canvas.clientWidth,
      canvas.clientHeight,
      $language.current!
    )
    .then(({ data }) => {
      if (data.results?.length) {
        // if there are several results, then there must be an area and an allowed path. select area
        // the tracks listed under the same click keep the sheet
        if (state.click !== protectionClicks || trackPanelEntries.value.length) return;
        openProtectionCard(
          SwissProtectionAreaInformation,
          {
            data:
              data.results.find((result: { geometry: { type: string } }) => result.geometry.type === 'MultiPolygon') ??
              data.results[0],
          },
          // after a tap, the click a phone sends must not follow its links either
          isTouch(event)
        );
      }
    });
}

// The protection areas over the avalanche bulletins (which have the click before the documents): the card of a sensitive
// area replaces that of the region, as the answer of the Swiss federal map does when it comes. The click goes on to the
// other handlers, but for an area of the map itself, with no document or track under the pointer
let earlyIdentify: { event: MapMouseEvent; state: { click: number } } | null = null;
function onProtectionClick(event: MapMouseEvent) {
  earlyIdentify = null;
  if (is3d.value || !protectionAreasVisible.value) return false;
  const touch = isTouch(event);
  const { clickedTracks, hit, document } = pickAt(event.point, touch ? TOUCH_HIT_TOLERANCE : HIT_TOLERANCE, [
    'protection-fill',
  ]);
  if (document || clickedTracks.length) return false;
  // a feature of CampTopo under the pointer wins over the areas, which cover large surfaces
  if (campTopoAt(event)) return false;
  const click = ++protectionClicks;
  if (hit?.layer.id === 'protection-fill') {
    openProtectionCard(BiodivInformation, { data: JSON.parse(hit.properties.biodivData as string) }, touch);
    return true;
  }
  if (hit) return false;
  earlyIdentify = { event, state: { click } };
  identifySwissProtection(event, earlyIdentify.state);
  return false;
}

// --- the features of CampTopo clicked or hovered (map-camptopo-features.ts) ---

// the owner of their card in the sheet
const CAMPTOPO_CARD = Symbol('camptopo');

// none while the editor of the map, or a handler of its owner (the point of the forecast), takes every click
const shownHitLayers = (target: CampTopoTarget) =>
  map && campTopoDrawn() && !editor && !handlers.list().some((handler) => handler.takesAllClicks?.())
    ? campTopoHitLayerIds(target).filter((id) => map!.getLayer(id))
    : [];

function pickCampTopo(event: MapMouseEvent, target: CampTopoTarget, hits: MapGeoJSONFeature[]) {
  // the lines under the pointer itself before those only within reach
  const under = target === 'lines' && hits.length > 1 ? hitsAt(event.point, 1, shownHitLayers(target)) : [];
  return pickCampTopoHit((under.length ? under : hits) as unknown as CampTopoHit[], target, (lonLat) => {
    const { x, y } = map!.project(lonLat);
    return Math.hypot(x - event.point.x, y - event.point.y);
  });
}

// What has a click before CampTopo: a document or a track (not the document of the page, which a click does nothing on),
// but, before its lines, the track of the outing of the page, a tap on which shows the point on the elevation profile. And,
// with Shift while ski routes are selected, the selection of more of them
function keptFromCampTopo(event: MapMouseEvent, tolerance: number, target: CampTopoTarget) {
  // in 3D, the markers have their own clicks
  if (is3d.value && (event.originalEvent.target as Element | null)?.closest?.('.map-3d-marker')) return true;
  if (hasDocumentAt(event)) return true;
  if (routeSheetShown.value && (event.originalEvent as MouseEvent).shiftKey) return true;
  const outing = target === 'lines' ? pageOuting() : undefined;
  if (!outing) return false;
  const { hit, document } = pickAt(event.point, tolerance);
  return document === outing && hit?.geometry.type !== 'Point';
}

// whether a click there is for a feature of CampTopo, which the protection areas then leave to its handlers
function campTopoAt(event: MapMouseEvent) {
  const tolerance = isTouch(event) ? TOUCH_HIT_TOLERANCE : HIT_TOLERANCE;
  return (['points', 'lines'] as const).some((target) => {
    const layers = shownHitLayers(target);
    if (!layers.length || keptFromCampTopo(event, tolerance, target)) return false;
    return !!pickCampTopo(event, target, hitsAt(event.point, tolerance, layers));
  });
}

// the feature highlighted under the pointer, and the one whose card is open
const campTopoStates: Partial<Record<'hover' | 'selected', CampTopoStateTarget>> = {};
function setCampTopoState(state: 'hover' | 'selected', target: CampTopoStateTarget | null) {
  const previous = campTopoStates[state];
  // the pointer moving over the same feature: the map is not drawn again
  if (
    previous?.source === target?.source &&
    previous?.sourceLayer === target?.sourceLayer &&
    previous?.id === target?.id
  ) {
    return;
  }
  if (previous && map!.getSource(previous.source)) map!.removeFeatureState(previous, state);
  if (target) map!.setFeatureState(target, { [state]: true });
  campTopoStates[state] = target ?? undefined;
}

function openCampTopoCard(event: MapMouseEvent, { hit, kind }: { hit: CampTopoHit; kind: CampTopoKind }) {
  // the line of a path, a track or a lift has no name: it is in the tiles apart, under the same id (that of a point may
  // be the same as that of a road)
  const named =
    hit.geometry.type !== 'Point' && !hit.properties.name && typeof hit.id === 'number'
      ? map!.querySourceFeatures(hit.source, { sourceLayer: CAMPTOPO_LINE_NAMES, filter: ['==', ['id'], hit.id] })[0]
      : undefined;
  // only the selection of ski routes goes: a route under this click may still answer, and takes the place of the card
  if (routeSheetShown.value) clearRoutes();
  openProtectionCard(
    CampTopoFeatureSheet,
    {
      feature: describeCampTopoFeature(hit, kind, named?.properties),
      openInNewTab: props.openInNewTab,
      // the waypoint of the point takes the place of the card. Not a click: a ski route still asked for under the one
      // which opened the card comes all the same
      onWaypointFound: (waypoint: C2cDocument) => showSheet(waypoint, null, false),
      onOpenWaypoint: openDocumentSheet,
    },
    isTouch(event),
    CAMPTOPO_CARD
  );
  setCampTopoState('selected', campTopoStateTarget(hit));
}

function onCampTopoClick(target: CampTopoTarget, event: MapMouseEvent, hits: MapGeoJSONFeature[]) {
  const found = pickCampTopo(event, target, hits);
  if (!found || keptFromCampTopo(event, isTouch(event) ? TOUCH_HIT_TOLERANCE : HIT_TOLERANCE, target)) return false;
  openCampTopoCard(event, found);
  return true;
}

// whose feature is hovered: the handler of the points and that of the lines each take away their own only
let campTopoHovered: CampTopoTarget | null = null;
function unhoverCampTopo(target?: CampTopoTarget) {
  if (!campTopoHovered || (target && campTopoHovered !== target)) return;
  campTopoHovered = null;
  setCampTopoState('hover', null);
  map!.getCanvas().style.cursor = '';
}

function onCampTopoHover(target: CampTopoTarget, event: MapMouseEvent, hits: MapGeoJSONFeature[]) {
  const originalEvent = event.originalEvent as MouseEvent;
  // what would keep a click there has the pointer too, and so do the time labels of a track
  const found =
    hits.length &&
    canHover() &&
    !originalEvent.buttons &&
    !(originalEvent.target as Element | null)?.closest?.('.track-time') &&
    !keptFromCampTopo(event, HIT_TOLERANCE, target)
      ? pickCampTopo(event, target, hits)
      : null;
  if (!found) {
    unhoverCampTopo(target);
    return false;
  }
  campTopoHovered = target;
  setCampTopoState('hover', campTopoStateTarget(found.hit));
  map!.getCanvas().style.cursor = 'pointer';
  return true;
}

const campTopoHandler = (priority: number, target: CampTopoTarget): MapPointerHandler => ({
  priority,
  // no layer (and no query) without CampTopo
  get layers() {
    return shownHitLayers(target);
  },
  onClick: (event, hits) => onCampTopoClick(target, event, hits),
  onHover: (event, hits) => onCampTopoHover(target, event, hits),
});

// The owner of the map adds its layers when the style is loaded, once: the style is made once and then changed in place.
// The base layer, 2D and 3D, the slopes and the overlays show and hide layers, and the vector map of the 3D view adds its
// own under the names (showVectorMap): the layers of the owner stay, in their place
function anchors(): MapAnchors {
  return {
    overlays: 'filter-outline',
    lines: documentsLayers[0].id,
    points: waypointsLayers[0].id,
    top: NAMES_FLOOR,
  };
}

// --- the overlays of the map (default-overlays.ts), removed with it ---

const mapOverlays: YetiOverlay[] = [...defaultOverlays($gettext), newAirspacesOverlay()];
onBeforeUnmount(() => mapOverlays.forEach((overlay) => overlay.remove()));

// the clicks of the map, counted for the answers that come after them (MapContext)
let resetCount = 0;
// whether the last one was with Shift
let shiftClick = false;
const mapContext: MapContext = {
  snowOverlays: () => props.snowOverlays,
  // hidden while the flyover plays (the choice is kept: they are back after it)
  airspacesOverlay: () => props.airspacesOverlay && !flyover.value,
  skiRoutesSelectable: () => props.skiRoutesSelectable,
  resetCount: () => resetCount,
  hasDocumentAt,
};

// the detail of a bulletin, opened from its card, over the map
const openedBulletin = shallowRef<SelectedBulletin | null>(null);
const bulletinModal = useTemplateRef<InstanceType<typeof ModalCard>>('bulletinModal');
watch(openedBulletin, (bulletin) => bulletin && bulletinModal.value?.show(), { flush: 'post' });

// what the overlays of the map are added with, once its style is loaded
let overlayTarget: { map: MapLibreMap; anchors: MapAnchors; host: OverlayHost } | null = null;
let snowOverlaysAdded = false;

// The bulletins and the ski routes: their modules (and turf) are loaded the first time the map offers them, but on Yeti,
// which adds them itself
async function addSnowOverlays() {
  const target = overlayTarget;
  if (!target || snowOverlaysAdded || !props.snowOverlays || props.ownerDrawsBulletinsAndRoutes) return;
  snowOverlaysAdded = true;
  try {
    const [{ bulletinsOverlay }, { winterRoutesOverlay }] = await Promise.all([
      import('@/components/yeti/maplibre/bulletins-overlay'),
      import('@/components/yeti/maplibre/winter-routes-overlay'),
    ]);
    // the map gone with its page meanwhile
    if (map !== target.map) return;
    for (const overlay of [bulletinsOverlay($gettext), winterRoutesOverlay($gettext)]) {
      mapOverlays.push(overlay);
      overlay.add(target.map, target.anchors, target.host);
    }
    // added with CampTopo already drawn
    if (vectorShown?.campTopo) arrangeOverNames(true);
  } catch (error) {
    // no network, or the chunk of a former version of the app: asked again the next time they are offered or clicked
    snowOverlaysAdded = false;
    console.warn(error);
  }
}
// a click on a chip also asks again for what could not be loaded
function toggleOverlay(toggle: () => void) {
  toggle();
  void addSnowOverlays();
}
watch(
  () => props.snowOverlays,
  (snow) => {
    if (snow) void addSnowOverlays();
    else openedBulletin.value = null;
  }
);

function notifyLoaded(created: MapLibreMap) {
  const sheet: OverlaySheet = {
    open(component, cardProps, event, { owner, underRoutes = false } = {}) {
      const shown = protectionSheet.value;
      // not a click, but newer data for the card shown: it keeps its place and, just after a tap, its links off
      if (!event && shown && shown.owner === (owner ?? component)) {
        protectionSheet.value = { component: markRaw(component), props: cardProps, owner: shown.owner };
        return;
      }
      if (routeSheetShown.value) {
        // the click with Shift is for the selection of the ski routes, whose sheet stays
        if (event && shiftClick) return;
        // without: only the selection goes, the answer for a route under this click is still wanted
        if (underRoutes) clearRoutes();
      }
      openProtectionCard(component, cardProps, !!event && isTouch(event), owner);
    },
    close: (owner) => {
      if (protectionSheet.value?.owner === owner) closeProtectionSheet();
      // the airspaces are hidden: the tracks listed with them stay
      if (owner === AirspaceInformation) trackPanelAirspaces.value = null;
    },
    isOpen: (owner) => protectionSheet.value?.owner === owner,
  };
  const loaded: MapLoaded = { map: created, anchors: anchors(), sheet, context: mapContext };
  const host: OverlayHost = {
    ...mapContext,
    addPointerHandler,
    sheet,
    setAttributions,
    openBulletin: (bulletin) => (openedBulletin.value = bulletin),
  };
  mapOverlays.forEach((overlay) => overlay.add(loaded.map, loaded.anchors, host));
  overlayTarget = { map: created, anchors: loaded.anchors, host };
  void addSnowOverlays();
  emit('loaded', loaded);
}

// The clicks and hovers go through the handlers of the map, in the order of their priority (map-extension.ts): the first
// that returns true has the event. The map's own, then those its owner adds (addPointerHandler)
const handlers = pointerHandlers();
// the editor has the clicks
handlers.add({ priority: POINTER_PRIORITY.editor, onClick: () => !!editor });
handlers.add({ priority: POINTER_PRIORITY.view3d, onClick: onClick3d });
// after the icons of the overlays, before their regions (the bulletins)
handlers.add({ priority: 48, onClick: onProtectionClick });
// CampTopo: its points after the diamonds of the bulletins and the point of the forecast (the areas give way to them,
// onProtectionClick); its lines after the documents, before the airspaces
handlers.add(campTopoHandler(POINTER_PRIORITY.campTopoPoints, 'points'));
handlers.add({ priority: POINTER_PRIORITY.documents, onClick: onDocumentsClick, onHover: onPointerMove });
handlers.add(campTopoHandler(POINTER_PRIORITY.campTopoLines, 'lines'));

// the features of the layers a handler asks for, under the pointer
function hitsFor(handler: MapPointerHandler, event: MapMouseEvent) {
  return handler.layers?.length
    ? hitsAt(event.point, isTouch(event) ? TOUCH_HIT_TOLERANCE : HIT_TOLERANCE, handler.layers)
    : [];
}

function dispatchClick(event: MapMouseEvent) {
  // an answer still asked for a sensitive area, or for the tracks to list, is for an older click, whichever handler has
  // this one
  protectionClicks++;
  recentRequest?.abort();
  shiftClick = !!(event.originalEvent as MouseEvent | undefined)?.shiftKey;
  if (!shiftClick) resetCount++;
  // the card of a sensitive area goes with any click in the map, even one a handler before the documents takes (a
  // station, a blank click in 3D); the click on another area opens its own after
  closeProtectionSheet();
  for (const handler of handlers.list()) {
    if (handler.onClick && handler.onClick(event, hitsFor(handler, event)) === true) return;
  }
}

// the handler that has the pointer: what another one that takes it over must not leave behind
let hoverOwner: { handler: MapPointerHandler; event: MapMouseEvent } | null = null;

function clearOverlayHover(event?: MapMouseEvent) {
  const previous = hoverOwner;
  hoverOwner = null;
  if (previous) previous.handler.onHover?.(event ?? previous.event, []);
}

function addPointerHandler(handler: MapPointerHandler) {
  const remove = handlers.add(handler);
  return () => {
    remove();
    if (hoverOwner?.handler === handler) clearOverlayHover();
  };
}

function dispatchHover(event: MapMouseEvent) {
  let owner: MapPointerHandler | null = null;
  for (const handler of handlers.list()) {
    if (handler.onHover && handler.onHover(event, hitsFor(handler, event)) === true) {
      owner = handler;
      break;
    }
  }
  if (owner && hoverOwner && hoverOwner.handler !== owner) {
    // the handler that had the pointer, with nothing under it: it takes its hover effects away, the cursor too. The one
    // that has it now asks for its own again
    clearOverlayHover(event);
    owner.onHover?.(event, hitsFor(owner, event));
  } else if (owner && !hoverOwner) {
    // the documents of the map, which no handler takes the pointer from by returning true
    clearDocumentHover();
  }
  hoverOwner = owner ? { handler: owner, event } : null;
}

// with a finger, the second tap of a double tap zooms: wait for it
let tapTimeout: ReturnType<typeof setTimeout> | undefined;
function onMapClick(event: MapMouseEvent) {
  clearTimeout(tapTimeout);
  closeTrackTimeCallouts();
  if (isTouch(event)) {
    tapTimeout = setTimeout(() => dispatchClick(event), 250);
  } else {
    dispatchClick(event);
  }
}

// Shift+press is a box zoom for MapLibre, which suppresses the click that follows it even when the pointer did not move: a
// press without a drag is a click of the map (and of a 3D marker), a drag the usual zoom to the box
function onShiftClick(originalEvent: MouseEvent) {
  if (!map) return;
  showLayerSwitcher.value = false;
  const marker = originalEvent.target instanceof Element && originalEvent.target.closest('.map-3d-marker-link');
  const clicked = marker && markerClicks.get(marker);
  if (clicked) clicked(originalEvent);
  // on the map itself, not onMapClick alone: the editor of a track listens to it too (Shift+click deletes a point)
  map.fire(new MapMouseEvent('click', map, originalEvent));
}

function onBoxZoomEnd(zoomed: MapLibreMap, start: Point2D, end: Point2D, originalEvent: MouseEvent) {
  if (Math.hypot(end.x - start.x, end.y - start.y) < CLICK_TOLERANCE) onShiftClick(originalEvent);
  else zoomed.fitScreenCoordinates(start, end, zoomed.getBearing(), { linear: true }, { originalEvent });
}

// --- the "Waypoints" overlay (waypoints-overlay.ts) ---

// green, as the summits
const WAYPOINTS_OVERLAY_COLOR = '#008000';
// offered with a type of page, but when comparing two versions of a document
// offered by every map, as the protection areas, but the comparison of two versions of a document
const showWaypointsOverlay = computed(() => !props.oldDocument && !props.newDocument);
const waypointsScope: WaypointsOverlayScope = props.overlayScope ?? 'document';
// on /map, the waypoints are those of the page: the map fetches none
const pageWaypoints = props.overlayScope === 'map';

// the state asked for by the link of the page, else the one kept on this device for this type of page
function initialWaypointsOverlay(linked: boolean | undefined) {
  if (!showWaypointsOverlay.value) return false;
  if (linked !== undefined && (props.syncUrl || props.rememberSettings)) return linked;
  return storedWaypointsOverlay(waypointsScope);
}
const waypointsEnabled = ref(initialWaypointsOverlay(initialSettings.waypoints));
watch(waypointsEnabled, (enabled) => emit('waypoints-overlay', enabled), { immediate: true });
// the waypoints of the view, and how many there are in all (the API gives at most WAYPOINTS_LIMIT)
const nearbyWaypoints = shallowRef<C2cDocument[]>([]);
const nearbyTotal = ref(0);
// the zoom of the map (MapLibre), after each move
const mapZoom = ref<number | null>(null);

// The base map in grey, which the slopes read better on. The setting of the account, "grey whenever slopes are shown"
// (on unless turned off), applies while slopes are visible: the expert ones only from their minimum zoom, where their
// tiles start. Ticking the box when none are visible greys this page only (greyOverride, not kept), until the box is
// touched again with slopes shown. A map with rememberDisplay has both of its own, kept on this device
const syncedPreferences = useSyncedPreferencesStore();
const FORCE_GREY_KEY = 'map.force_grey_with_slopes';
const ownForceGrey = ref(initialDisplay.greyWithSlopes ?? true);
const forceGrey = computed(() =>
  props.rememberDisplay ? ownForceGrey.value : (syncedPreferences.get<boolean>(FORCE_GREY_KEY) ?? true)
);
const greyOverride = ref<boolean | null>(initialDisplay.grey || null);
const slopesVisible = computed(() =>
  shownSlopes.value.some(
    (title) =>
      title !== expertSlopesLayer.title || (mapZoom.value !== null && mapZoom.value >= (expertSlopesLayer.minzoom ?? 0))
  )
);
const greyShown = computed(() => greyOverride.value ?? (forceGrey.value && slopesVisible.value));
function setGreyMap(grey: boolean) {
  // the live zoom, not that of the last move: a zoom animation may be crossing the minimum zoom of the expert slopes
  if (map) mapZoom.value = map.getZoom();
  if (slopesVisible.value) {
    if (props.rememberDisplay) ownForceGrey.value = grey;
    else syncedPreferences.set(FORCE_GREY_KEY, grey);
    greyOverride.value = null;
  } else {
    greyOverride.value = grey;
  }
  // unticked without slopes, it is back to the default: not kept, or the next slopes would never be greyed
  storeDisplay({ grey: greyOverride.value === true, greyWithSlopes: forceGrey.value });
}
// the box of the waypoints shown, and the request that runs and its box: only the answer to the latest one is displayed
let shownWaypoints: string | null = null;
let waypointsRequest: AbortController | null = null;
let requestedWaypoints: string | null = null;

// the waypoints and the protection areas need a closer view: one hint for both. /map shows its own (it lists the waypoints)
const zoomHint = computed(() => {
  if (pageWaypoints || !online.value || is3d.value || flyover.value || mapZoom.value === null) return null;
  const waypoints = waypointsEnabled.value;
  if (
    (waypoints && !waypointsZoomedIn(mapZoom.value)) ||
    (protectionAreasVisible.value && mapZoom.value < PROTECTION_AREAS_MIN_ZOOM)
  ) {
    return $gettext('Zoom in to show more data');
  }
  if (waypoints && nearbyTotal.value > nearbyWaypoints.value.length) {
    return `${$gettext('Zoom in to see all the waypoints')} (${nearbyWaypoints.value.length} / ${nearbyTotal.value})`;
  }
  return null;
});

// no waypoint of the overlay on the map (turned off, too far out, the flyover)
function clearWaypointsOverlay() {
  waypointsRequest?.abort();
  waypointsRequest = null;
  requestedWaypoints = null;
  shownWaypoints = null;
  nearbyTotal.value = 0;
  if (!nearbyWaypoints.value.length) return;
  nearbyWaypoints.value = [];
  collectFeatures();
  renderDocuments();
}

// the waypoints of the snapped box of the view, once zoomed in enough. Those shown stay until the next ones come: the
// map does not blink at each move
async function updateWaypointsOverlay() {
  // the flyover moves the camera at each frame, the 3D view has its own markers: read again when they close
  if (pageWaypoints || !waypointsEnabled.value || !map || flyoverFrom || is3d.value || !online.value) return;
  if (!waypointsZoomedIn(map.getZoom())) {
    clearWaypointsOverlay();
    return;
  }
  const bbox = snapExtent(getExtent()).join(',');
  const key = `${bbox}|${$language.current}`;
  // shown, or on its way
  if (key === shownWaypoints || (waypointsRequest && key === requestedWaypoints)) return;
  waypointsRequest?.abort();
  const request = (waypointsRequest = new AbortController());
  requestedWaypoints = key;
  try {
    const { data } = await (c2c.waypoint as DocumentService).getAll(
      { bbox, limit: WAYPOINTS_LIMIT, pl: $language.current },
      request.signal
    );
    if (request !== waypointsRequest || !waypointsEnabled.value || !map) return;
    waypointsRequest = null;
    shownWaypoints = key;
    nearbyWaypoints.value = data.documents as C2cDocument[];
    nearbyTotal.value = data.total;
    collectFeatures();
    renderDocuments();
  } catch {
    // cancelled by a newer one, or failed: the overlay is not critical, the map stays usable (the next move asks again)
    if (request === waypointsRequest) waypointsRequest = null;
  }
}

function setWaypointsOverlay(enabled: boolean) {
  if (waypointsEnabled.value === enabled) return;
  waypointsEnabled.value = enabled;
  if (enabled) updateWaypointsOverlay();
  else clearWaypointsOverlay();
}

// a click on the button: kept for this type of page only, and written in the URL when not the default of the page
function toggleWaypointsOverlay() {
  setWaypointsOverlay(!waypointsEnabled.value);
  storeWaypointsOverlay(waypointsScope, waypointsEnabled.value);
  writeSettingsToUrl();
}
// back online: the waypoints of the view
watch(online, (value) => value && updateWaypointsOverlay());

// --- the "Tracks" and "Routes" overlays ---

type TrackEntry = { document: OverlayTrack; type: DensityType; geometry: Geometry };

// the overlays are on every map, except when comparing two versions of a document
const showDensityOverlays = computed(() => tracksOverlayEnabled && !props.oldDocument && !props.newDocument);
// off by default: they are an opt-in addition, not a change to the look of the map
const densityEnabled = reactive<Record<DensityType, boolean>>({
  outing: showDensityOverlays.value && !!initialSettings.overlays?.includes('outing'),
  route: showDensityOverlays.value && !!initialSettings.overlays?.includes('route'),
});
// the tracks of the partner outings (skitour, gulliver...) in the outings overlay: an option behind its gear, off by default
const partnerTracksEnabled = ref(showDensityOverlays.value && !!initialSettings.partnerTracks);
// the sources of the partner tracks drawn, for the attributions
const partnerSources = ref<string[]>([]);
// set when the API answers that the overlays are turned off: they are no longer offered
const densityUnavailable = ref(false);
const densityOn = computed(() => DENSITY_TYPES.some((type) => densityEnabled[type]));
// the tracks drawn, by key, with the ones of the panel
const tracks = new Map<string, TrackEntry>();
// only the most recent tracks are in the list (a place too busy to draw its tracks)
const trackPanelTruncated = ref(false);
// how many documents there are in all, when the API knows, and whether there are even more
const trackPanelCount = ref<{ count: number; capped: boolean } | null>(null);
// false just after a tap opened the panel: the click that follows it would land on the panel
const trackPanelReady = ref(true);
// the track under the pointer, and how many others are there
const trackTooltip = ref<{ document: OverlayTrack; others: number } | null>(null);
let trackTooltipMarker: Marker | null = null;
let highlightedTrack: TrackEntry | null = null;

// the tracks of the GPS files dropped
let hoveredUserTrack: string | null = null;

function userTrackAt(point: { x: number; y: number }, tolerance: number): string | null {
  if (!props.userTracks?.length || is3d.value) return null;
  const hit = hitsAt(point, tolerance, userTrackLayerIds)[0];
  return (hit?.properties?.id as string | undefined) ?? null;
}

function drawUserTracks() {
  (map?.getSource('user-tracks') as GeoJSONSource | undefined)?.setData({
    type: 'FeatureCollection',
    features: (props.userTracks ?? []).map((track) => ({
      type: 'Feature',
      geometry: track.geometry,
      properties: { id: track.id, color: track.color, highlighted: props.highlightedUserTracks.includes(track.id) },
    })),
  });
}

// --- the edition of a geometry (the edit prop, track-editor.ts) ---

// not reactive, as the map
let editor: TrackEditor | null = null;
const editorState = shallowRef<TrackEditorState | null>(null);
// the geometry given first (for a key): the reset button goes back to it
const initialEditGeometry = shallowRef<EditGeometry | null>(null);
let editKey: unknown = undefined;

// the elevations of the positions drawn or moved, from the terrain model (online only: the tiles are not downloaded)
async function editElevations(lngLats: [number, number][]): Promise<ArrayLike<number>> {
  if (!online.value) return lngLats.map(() => NaN);
  return sampleTerrain(lngLats, DEM_ZOOM);
}

function updateEditor() {
  const edit = props.edit;
  if (!map) return;
  if (!edit) {
    editor?.destroy();
    editor = null;
    editorState.value = null;
    initialEditGeometry.value = null;
    editKey = undefined;
    return;
  }
  const options = {
    pointEditable: edit.pointEditable,
    pointRequired: edit.pointRequired,
    linesEditable: edit.linesEditable,
    color: edit.color,
  };
  if (!editor) {
    editor = new TrackEditor(map, {
      ...options,
      linesBefore: NAMES_FLOOR,
      elevations: editElevations,
      language: $language.current ?? undefined,
      onChange: (geometry) => {
        // the line drawn is not a document the map fits once it comes
        fitOnFirstDocuments = false;
        emit('edit', geometry);
      },
      onState: (state) => (editorState.value = state),
      texts: {
        drawHere: $gettext('Draw here'),
        tooManyPositions: $gettext('Too many points: select a shorter part, or use a wider spacing'),
      },
      onNotice: (message) => notify(message, 'is-warning'),
    });
  } else {
    editor.setOptions(options);
  }
  // the page gives back the geometry the editor gave: nothing new
  const sameGeometry = editKey === edit.key && initialEditGeometry.value !== null;
  if (sameGeometry && edit.geometry === editor.getGeometry()) return;
  if (!sameGeometry) {
    editKey = edit.key;
    initialEditGeometry.value = edit.geometry;
  }
  editor.setGeometry(edit.geometry, { undoable: sameGeometry });
}

function onEditAction(action: MapEditAction) {
  const state = editorState.value;
  if (!editor || !state) return;
  switch (action) {
    case 'draw':
      editor.setDrawing(!state.drawing);
      break;
    case 'rectangle':
      editor.setRectangleMode(!state.rectangle);
      break;
    case 'undo':
      editor.undo();
      break;
    case 'redo':
      editor.redo();
      break;
    case 'new-line':
      editor.newLine();
      break;
    case 'simplify':
      editor.simplifySelection();
      break;
    case 'densify':
      editor.densifySelection();
      break;
    case 'merge':
      editor.mergeLines();
      break;
    case 'remove-times':
      editor.removeTimes();
      break;
    case 'touch':
      editor.setTouchMode(!state.touch);
      break;
    case 'reset':
      if (initialEditGeometry.value) {
        editor.setGeometry(initialEditGeometry.value, { undoable: true });
        emit('edit', initialEditGeometry.value);
      }
      break;
    case 'clear':
      editor.clear();
      break;
    case 'done':
      emit('edit-end');
      break;
    case 'split':
      editor.splitSelection();
      break;
    case 'delete':
      editor.deleteSelection();
      break;
  }
}

// the routes and outings drawn by each overlay, for the page to list them
const overlayTracks: Record<DensityType, DensityTrack[]> = { outing: [], route: [] };

function setOverlayTracks(type: DensityType, tracks: OverlayTrack[]) {
  if (type === 'outing') {
    // plain ids: they go to the attributions, which are HTML
    partnerSources.value = [...new Set(tracks.filter(isPartnerTrack).map((track) => track.source))]
      .filter((source) => /^[\w-]+$/.test(source))
      .sort();
  }
  // the lists of the pages are of the documents of c2c: the partner tracks are on the map only
  const documents = tracks.filter((track): track is DensityTrack => !isPartnerTrack(track));
  if (!overlayTracks[type].length && !documents.length) return;
  overlayTracks[type] = documents;
  emit('overlay-tracks', sortTracks([...overlayTracks.outing, ...overlayTracks.route]));
}

/** The track of an overlay drawn thicker, as when hovered: `type` is the one of the document ('o' or 'r') */
function highlightOverlayTrack(type: string | null, documentId: number | null) {
  const entry =
    type && documentId !== null ? tracks.get(`track:${type === 'o' ? 'outing' : 'route'}:${documentId}`) : undefined;
  highlightTrack(entry ?? null);
}

/** The view fits this extent, in degrees ([west, south, east, north]) */
function fitLonLat(extent: number[]) {
  if (!map || !isFiniteExtent(extent)) return;
  fitBounds(extent as Extent, { padding: 40, maxZoom: 15 });
}
// what each overlay shows (as a heatmap or as its tracks), its request, and the request that runs
const shownDensity: Partial<Record<DensityType, string>> = {};
const densityRequests: Partial<Record<DensityType, AbortController>> = {};
// only the answer to the latest request of an overlay is displayed: they can arrive out of order
const densityRequestIds: Record<DensityType, number> = { outing: 0, route: 0 };

const densityFilters = (type: DensityType) => (type === 'outing' ? props.tracksFilters : props.routesFilters) ?? {};

function trackSwatchStyle(document: OverlayTrack) {
  const { trackColor, casingColor } = DENSITY_OVERLAYS[document.type === 'o' ? 'outing' : 'route'];
  return isPartnerTrack(document)
    ? { background: sourceColor(document.source), borderColor: '#ffffff' }
    : { background: trackColor, borderColor: casingColor };
}

// the track drawn again on top, thicker
function highlightTrack(entry: TrackEntry | null) {
  highlightedTrack = entry;
  (map?.getSource('track-highlight') as GeoJSONSource | undefined)?.setData(
    entry
      ? { type: 'Feature', geometry: entry.geometry, properties: { type: entry.type, ...trackSource(entry) } }
      : EMPTY_COLLECTION
  );
}

function hideTrackTooltip() {
  trackTooltip.value = null;
  trackTooltipMarker?.remove();
}

// the entries of the tracks of an answer of the API, in longitude, latitude
const trackEntries = (type: DensityType, documents: OverlayTrack[]) =>
  documents.map((document) => ({
    document,
    type,
    geometry: geometryToLonLat(JSON.parse(document.geometry.geom_detail) as Geometry & { coordinates: Position[] }),
  }));

const trackKey = (entry: TrackEntry) => `track:${entry.type}:${overlayTrackId(entry.document)}`;
// the property of the features of a partner track that has its color (density-overlays.ts)
const trackSource = (entry: TrackEntry) => (isPartnerTrack(entry.document) ? { source: entry.document.source } : {});

function showDensity(type: DensityType, heatmap: boolean) {
  map?.setLayoutProperty(`heatmap-${type}`, 'visibility', visibility(heatmap));
  for (const part of ['casing', 'line']) {
    map?.setLayoutProperty(`tracks-${type}-${part}`, 'visibility', visibility(!heatmap));
  }
}

function hideDensity(type: DensityType) {
  setOverlayTracks(type, []);
  map?.setLayoutProperty(`heatmap-${type}`, 'visibility', 'none');
  for (const part of ['casing', 'line']) map?.setLayoutProperty(`tracks-${type}-${part}`, 'visibility', 'none');
}

function cancelDensityRequest(type: DensityType) {
  delete shownDensity[type];
  densityRequests[type]?.abort();
  delete densityRequests[type];
}

function setDensityOverlay(type: DensityType, enabled: boolean) {
  if (densityEnabled[type] === enabled) return;
  densityEnabled[type] = enabled;
  if (enabled) {
    updateDensityOverlay(type);
  } else {
    cancelDensityRequest(type);
    hideDensity(type);
    closeTrackPanel();
  }
}

function toggleDensityOverlay(type: DensityType) {
  setDensityOverlay(type, !densityEnabled[type]);
  // this one only: the other may be shown by the link of the page
  const kept = props.rememberDisplay ? (storedMapDisplay(props.settingsKey).overlays ?? []) : [];
  storeDisplay({ overlays: DENSITY_TYPES.filter((t) => (t === type ? densityEnabled[t] : kept.includes(t))) });
  writeSettingsToUrl();
}

async function updateDensityOverlay(type: DensityType) {
  // the flyover moves the camera at each frame: its overlays hidden, read again on close
  if (!densityEnabled[type] || !map || flyoverFrom) return;
  const overlay = DENSITY_OVERLAYS[type];
  // the zooms of OpenLayers, which the API knows
  const tracksShown = Math.round(map.getZoom() + 1) >= DENSITY_TRACKS_MIN_ZOOM;
  // a box on a grid, so that small moves of the map ask for the same thing: the answer is already there (and the
  // browser keeps it, the API lets it)
  const params = { ...densityFilters(type), bbox: snapExtent(getExtent()).join(',') };
  // the partner tracks are drawn with the tracks only: the density and the lists of the most recent ones are of c2c
  const trackParams = type === 'outing' && partnerTracksEnabled.value ? { ...params, partners: 1 } : params;
  const key = JSON.stringify([tracksShown ? trackParams : params, $language.current, tracksShown]);
  if (key === shownDensity[type]) return;
  const requestId = ++densityRequestIds[type];
  const isCurrent = () => requestId === densityRequestIds[type] && densityEnabled[type] && !!map;

  cancelDensityRequest(type);
  const { signal } = (densityRequests[type] = new AbortController());
  try {
    if (tracksShown) {
      const { data } = await overlay.getTracks({ ...trackParams, pl: $language.current }, signal);
      if (!isCurrent()) return;
      if (!data.truncated) {
        closeTrackPanel();
        [...tracks.keys()].filter((k) => k.startsWith(`track:${type}:`)).forEach((k) => tracks.delete(k));
        const drawn = overlayTracksOf(data.documents);
        const entries = trackEntries(type, drawn);
        entries.forEach((entry) => tracks.set(trackKey(entry), entry));
        (map!.getSource(`tracks-${type}`) as GeoJSONSource).setData({
          type: 'FeatureCollection',
          features: entries.map((entry) => ({
            type: 'Feature',
            geometry: entry.geometry,
            properties: { key: trackKey(entry), ...trackSource(entry) },
          })),
        });
        showDensity(type, false);
        setOverlayTracks(type, drawn);
        shownDensity[type] = key;
        return;
      }
      // too many tracks to draw them: their density, as when zoomed out
    }
    // the size of the cells comes from the box, on the server
    const { data } = await overlay.getHeatmap(params, signal);
    if (!isCurrent()) return;
    closeTrackPanel();
    const maxCount = Math.max(1, ...data.buckets.map((bucket) => bucket.count));
    (map!.getSource(`heatmap-${type}`) as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: data.buckets.map((bucket) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: toLonLat([bucket.x, bucket.y]) },
        properties: { weight: heatmapWeight(bucket.count, maxCount) },
      })),
    });
    showDensity(type, true);
    setOverlayTracks(type, []);
    shownDensity[type] = key;
  } catch (error) {
    // a request replaced by a newer one, or given up: nothing to tell
    if (signal.aborted) return;
    // the API turns the overlays off when they load the servers too much (TRACKS_OVERLAY_ENABLED): so does the map
    if ((error as { response?: { status?: number } } | null)?.response?.status === 503) {
      densityUnavailable.value = true;
      turnOffDensityOverlays();
    }
    // any other error: the overlays are non-critical, leave the map usable
  }
}

const updateDensityOverlays = () => DENSITY_TYPES.forEach(updateDensityOverlay);

function turnOffDensityOverlays() {
  const wereOn = DENSITY_TYPES.some((type) => densityEnabled[type]);
  for (const type of DENSITY_TYPES) {
    densityEnabled[type] = false;
    cancelDensityRequest(type);
    hideDensity(type);
  }
  closeTrackPanel();
  if (wereOn) {
    toast({ message: $gettext('The Outings and Routes overlays are temporarily unavailable'), type: 'is-warning' });
  }
}

let trackPanelTimeout: ReturnType<typeof setTimeout> | undefined;
let recentRequest: AbortController | undefined;

function openTrackPanel(entries: TrackEntry[], touch: boolean) {
  const card = protectionSheet.value;
  trackPanelAirspaces.value =
    card?.owner === AirspaceInformation ? (card.props.airspaces as AirspaceProperties[]) : null;
  // one of them at a time, and no more answer for the ski routes asked before
  closeRouteSheet();
  closeSheet();
  closeProtectionSheet();
  trackPanelEntries.value = entries;
  trackPanelTruncated.value = false;
  trackPanelCount.value = null;
  hideTrackTooltip();
  // a touch screen sends a click after the tap, where the panel now is: it must not open the first track
  clearTimeout(trackPanelTimeout);
  trackPanelReady.value = !touch;
  if (touch) trackPanelTimeout = setTimeout(() => (trackPanelReady.value = true), 500);
  followShownSheet();
}

function closeTrackPanel() {
  recentRequest?.abort();
  // the list behind a sheet is gone: the sheet has no way back to it
  sheetFromChooser.value = false;
  trackPanelEntries.value = [];
  trackPanelAirspaces.value = null;
  trackPanelTruncated.value = false;
  trackPanelCount.value = null;
  highlightTrack(null);
}
// the list behind a sheet has the key after the sheet
useEscapeLayer(() => trackPanelEntries.value.length > 0 && !sheetFromChooser.value, closeTrackPanel);

// The page is done with a track of the list, maybe after a request: the list goes, or the sheet of this track, but not
// what was opened since
function closeTrackEntry(entry: TrackEntry) {
  const shown = sheetDocument.value;
  if (shown ? shown.document_id !== entry.document.document_id : !trackPanelEntries.value.includes(entry)) return;
  closeSheet();
  closeTrackPanel();
}

// How far from a click, in pixels, the documents are listed when the overlay is a heatmap, and how many (the most
// recent ones; the API says when there are more)
const RECENT_CLICK_RADIUS = 20;
const RECENT_TOUCH_CLICK_RADIUS = 32;
const RECENT_COUNT = 30;

// A click on the density of an overlay (too many tracks to draw them): the most recent documents there, in the panel
// of the tracks. Returns whether there is a density under the click.
function listRecentTracks(event: MapMouseEvent, touch: boolean) {
  const types = DENSITY_TYPES.filter(
    (type) => densityEnabled[type] && map!.getLayoutProperty(`heatmap-${type}`, 'visibility') === 'visible'
  );
  if (!types.length) return false;

  const radius = touch ? RECENT_TOUCH_CLICK_RADIUS : RECENT_CLICK_RADIUS;
  const { x, y } = event.point;
  // the four corners of the square around the click: the map may be turned
  const corners = [
    [x - radius, y - radius],
    [x + radius, y - radius],
    [x + radius, y + radius],
    [x - radius, y + radius],
  ].map(([cx, cy]) => {
    const { lng, lat } = map!.unproject([cx!, cy!]);
    return fromLonLat([lng, lat]);
  });
  const xs = corners.map(([cx]) => cx!);
  const ys = corners.map(([, cy]) => cy!);
  const bbox = rounded([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]).join(',');

  recentRequest?.abort();
  const { signal } = (recentRequest = new AbortController());
  Promise.all(
    types.map(async (type) => {
      const { data } = await DENSITY_OVERLAYS[type].getTracks(
        { ...densityFilters(type), bbox, pl: $language.current, recent: RECENT_COUNT },
        signal
      );
      return {
        entries: trackEntries(type, overlayTracksOf(data.documents)),
        truncated: data.truncated,
        count: data.count,
        capped: data.count_capped ?? false,
      };
    })
  )
    .then((answers) => {
      const entries = answers.flatMap((answer) => answer.entries);
      if (signal.aborted || !entries.length) return;
      entries.forEach((entry) => tracks.set(trackKey(entry), entry));
      openTrackPanel(
        tracksIn(entries.map((entry) => ({ layer: { id: '' }, properties: { key: trackKey(entry) } }))),
        touch
      );
      const truncated = answers.filter((answer) => answer.truncated);
      trackPanelTruncated.value = truncated.length > 0;
      // the total of the types that have more, if the API knows all of them
      trackPanelCount.value = truncated.every((answer) => answer.count !== undefined)
        ? {
            count: truncated.reduce((sum, answer) => sum + (answer.count ?? 0), 0),
            capped: truncated.some((answer) => answer.capped),
          }
        : null;
    })
    // the overlays are not critical: the click does nothing
    .catch(() => undefined);
  return true;
}

// --- geolocation and places ---

// the button follows the position: the map shows it (a dot, its accuracy around it, the direction the device points
// to) and keeps it in the middle, until the map is moved by hand; then the button centres it again, and a tap on a
// centred position stops following it
const followingPosition = ref<'off' | 'waiting' | 'centred' | 'moved'>('off');
// the location refused to the site: the icon is crossed out, a tap says how to allow it (and tries again)
const positionBlocked = ref(false);
// in pixels of the map, from its centre to the position, and the distance between them: when the map was moved away
const positionLine = ref<{
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  angle: number;
  // where the distance is written
  labelX: number;
  labelY: number;
  distance: string;
} | null>(null);
// closer, the line is under the dot
const POSITION_LINE_MIN_PIXELS = 30;
// the dot is 16 px wide, its border and shadow around it: the line stops just before
const POSITION_DOT_RADIUS = 13;
// the distance stays this far inside the edges of the map (pixels), its text turned along the line, else this far from
// the centre
const POSITION_LABEL_MARGIN = 30;
const POSITION_LABEL_NEAR_CENTRE = 40;
let positionWatch: number | null = null;
let positionMarker: Marker | null = null;
let lastPosition: GeolocationCoordinates | null = null;
// the direction of the compass, when the device has one, else that of the movement
let compassHeading: number | null = null;
let compassTime = 0;
let headingFrame = 0;
const COMPASS_TIMEOUT = 2000;
// slower, the direction of the movement given by the GPS is noise (m/s)
const HEADING_MIN_SPEED = 1;

async function watchPositionPermission() {
  try {
    const status = await navigator.permissions.query({ name: 'geolocation' });
    positionBlocked.value = status.state === 'denied';
    status.addEventListener('change', () => (positionBlocked.value = status.state === 'denied'));
  } catch {
    // no Permissions API (or no geolocation in it): the icon is crossed out after a refusal only
  }
}

function centerOnGeolocation() {
  if (!props.followPosition) {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        fitOnFirstDocuments = false;
        map?.jumpTo({ center: [coords.longitude, coords.latitude], zoom: TRACKING_INITIAL_ZOOM });
      },
      () => undefined,
      { enableHighAccuracy: true }
    );
  } else if (followingPosition.value === 'moved' && lastPosition) {
    followingPosition.value = 'centred';
    positionLine.value = null;
    centreOnPosition(lastPosition);
  } else if (followingPosition.value === 'off') {
    followingPosition.value = 'waiting';
    positionWatch = navigator.geolocation.watchPosition(onPosition, onPositionError, { enableHighAccuracy: true });
    startCompass();
  } else {
    stopFollowingPosition();
  }
}

function onPosition({ coords }: GeolocationPosition) {
  if (!map) return;
  const first = followingPosition.value === 'waiting';
  positionBlocked.value = false;
  lastPosition = coords;
  if (cameraPosition.value) cameraPosition.value = [coords.longitude, coords.latitude];
  positionMarker ??= new Marker({ element: positionMarkerElement(), rotationAlignment: 'map', pitchAlignment: 'map' });
  positionMarker.setLngLat([coords.longitude, coords.latitude]).addTo(map);
  sizePositionAccuracy();
  showHeading();
  if (first) followingPosition.value = 'centred';
  if (followingPosition.value === 'centred') centreOnPosition(coords, first);
  else drawPositionLine();
}

function drawPositionLine() {
  if (!map || !lastPosition || followingPosition.value !== 'moved') {
    positionLine.value = null;
    return;
  }
  const { lng, lat } = map.getCenter();
  const position: [number, number] = [lastPosition.longitude, lastPosition.latitude];
  const centre = map.project([lng, lat]);
  const dot = map.project(position);
  const pixels = Math.hypot(dot.x - centre.x, dot.y - centre.y);
  // the line stops at the edge of the dot
  const end = (pixels - POSITION_DOT_RADIUS) / pixels;
  // the distance written along the line, never upside down
  let angle = (Math.atan2(dot.y - centre.y, dot.x - centre.x) * 180) / Math.PI;
  if (angle > 90) angle -= 180;
  else if (angle < -90) angle += 180;
  // the distance in the middle of the line, else (the middle out of the map) near the centre, along the line
  const { clientWidth: width, clientHeight: height } = map.getContainer();
  const dx = dot.x - centre.x;
  const dy = dot.y - centre.y;
  const middle = { x: centre.x + (dx * end) / 2, y: centre.y + (dy * end) / 2 };
  const inside = ({ x, y }: { x: number; y: number }) =>
    x >= POSITION_LABEL_MARGIN &&
    x <= width - POSITION_LABEL_MARGIN &&
    y >= POSITION_LABEL_MARGIN &&
    y <= height - POSITION_LABEL_MARGIN;
  const label = inside(middle)
    ? middle
    : {
        x: centre.x + (dx * POSITION_LABEL_NEAR_CENTRE) / pixels,
        y: centre.y + (dy * POSITION_LABEL_NEAR_CENTRE) / pixels,
      };
  positionLine.value =
    pixels < POSITION_LINE_MIN_PIXELS
      ? null
      : {
          x1: centre.x,
          y1: centre.y,
          x2: centre.x + (dot.x - centre.x) * end,
          y2: centre.y + (dot.y - centre.y) * end,
          angle,
          labelX: label.x,
          labelY: label.y,
          distance: formatDistance(distance([lng, lat], position), $language.current),
        };
}

// a weak signal for a while, once the position is known, does not stop following it
function onPositionError(error: GeolocationPositionError) {
  if (error.code === error.PERMISSION_DENIED) positionBlocked.value = true;
  else if (lastPosition) return;
  stopFollowingPosition();
  notify(positionError(error, $gettext), 'is-warning');
}

function centreOnPosition(coords: GeolocationCoordinates, first = false) {
  fitOnFirstDocuments = false;
  const center: [number, number] = [coords.longitude, coords.latitude];
  // the first time, not farther than the usual zoom of a place, nor closer than what is shown
  if (first) map?.jumpTo({ center, zoom: Math.max(map.getZoom(), TRACKING_INITIAL_ZOOM) });
  else map?.easeTo({ center, duration: 300 });
}

function positionMarkerElement(): HTMLElement {
  const element = document.createElement('div');
  element.className = 'c2c-map-position';
  element.innerHTML =
    '<div class="c2c-map-position-accuracy"></div><div class="c2c-map-position-dot"></div>' +
    // an arrowhead in front of the dot, pointing up (the marker turns it), its base an arc around the dot
    '<svg class="c2c-map-position-heading" width="40" height="40" viewBox="0 0 40 40">' +
    '<path d="M20 1 L27.1 11.6 A11 11 0 0 0 12.9 11.6 Z"/></svg>';
  return element;
}

// the accuracy circle, in pixels at the zoom of the map (MapLibre tiles are 512 px)
function sizePositionAccuracy() {
  if (!map || !lastPosition || !positionMarker) return;
  const metresPerPixel =
    (40075016.686 * Math.cos((lastPosition.latitude * Math.PI) / 180)) / (512 * Math.pow(2, map.getZoom()));
  const diameter = Math.min((2 * lastPosition.accuracy) / metresPerPixel, 4000);
  const circle = positionMarker.getElement().firstElementChild as HTMLElement;
  circle.style.width = circle.style.height = `${diameter}px`;
}

// --- the direction: the compass of the device, else the direction of the movement ---

// the events come on Android and desktops without a prompt; iOS sends them only once the motion sensors are allowed,
// which it asks within the tap that starts following (recent Chromium has requestPermission too, and answers alone)
function startCompass() {
  window.addEventListener('deviceorientationabsolute', onOrientation);
  window.addEventListener('deviceorientation', onOrientation);
  const orientation = (globalThis as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } })
    .DeviceOrientationEvent;
  orientation?.requestPermission?.().catch(() => undefined);
}

function stopCompass() {
  window.removeEventListener('deviceorientationabsolute', onOrientation);
  window.removeEventListener('deviceorientation', onOrientation);
  cancelAnimationFrame(headingFrame);
  compassHeading = null;
}

function onOrientation(event: DeviceOrientationEvent) {
  const ios = (event as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading;
  let heading: number | null = null;
  if (typeof ios === 'number') heading = ios;
  // the relative one (alpha from where the page opened) says nothing of the north
  else if (event.absolute && event.alpha !== null) heading = 360 - event.alpha;
  if (heading === null) return;
  // the screen turned (landscape): the top of the screen is no longer the top of the device
  compassHeading = (heading + (screen.orientation?.angle ?? 0)) % 360;
  compassTime = Date.now();
  cancelAnimationFrame(headingFrame);
  headingFrame = requestAnimationFrame(showHeading);
}

// the cone is turned with the map (rotationAlignment 'map'): a heading from the north, whatever the bearing
function showHeading() {
  if (!positionMarker) return;
  let heading: number | null = null;
  if (compassHeading !== null && Date.now() - compassTime < COMPASS_TIMEOUT) heading = compassHeading;
  else if (
    typeof lastPosition?.heading === 'number' &&
    !isNaN(lastPosition.heading) &&
    (lastPosition.speed ?? 0) >= HEADING_MIN_SPEED
  )
    heading = lastPosition.heading;
  positionMarker.getElement().classList.toggle('with-heading', heading !== null);
  if (heading !== null) positionMarker.setRotation(heading);
}

function stopFollowingPosition() {
  if (positionWatch !== null) navigator.geolocation.clearWatch(positionWatch);
  positionWatch = null;
  stopCompass();
  positionMarker?.remove();
  positionMarker = null;
  lastPosition = null;
  positionLine.value = null;
  followingPosition.value = 'off';
}

function searchRecenterOnPropositions(event: Event) {
  const query = (event.target as HTMLInputElement).value;
  if (query?.length >= 3) {
    const { lng, lat } = map!.getCenter();
    recenterPropositions.value = photon.getPropositions(query, $language.current!, [lng, lat]);
    showRecenterOnPropositions.value = true;
  } else {
    showRecenterOnPropositions.value = false;
  }
}

function clearRecenterOnPropositions() {
  setTimeout(() => {
    showRecenterOnPropositions.value = false;
    recenterOnPropositionsInputEl.value!.value = '';
  }, 200);
}

// https://github.com/c2corg/v6_ui/blob/c9962a6c3bac0670eab732d563f9f480379f84d1/c2corg_ui/static/js/map/search.js#L194
function recenterOn(item: PhotonFeature) {
  fitOnFirstDocuments = false;
  const extent = item.properties.extent;
  if (extent) {
    // from W N E S to W S E N
    const bounds: Extent = [extent[0], Math.min(extent[1], extent[3]), extent[2], Math.max(extent[1], extent[3])];
    fitBounds(bounds, { maxZoom: MIN_ZOOM_LEVEL, padding: 0, duration: 0 });
  } else {
    map!.jumpTo({ center: item.geometry.coordinates as [number, number], zoom: 15 });
  }
  showRecenterOnPropositions.value = false;
}

// --- the stops of the public transport (NearbyStopsSection) ---

// the stop: a document or a waypoint of the map
const findStop = (stopId: number) =>
  features.find(
    (feature) => feature.part === 'point' && feature.group !== 'images' && feature.document.document_id === stopId
  ) ?? null;

/** Highlights a stop, with its name */
function highlightStop(stopId: number) {
  stopKey.value = findStop(stopId)?.key ?? null;
  renderDocuments();
}

/** Back to the normal style of the stops */
function resetStopStyles() {
  stopKey.value = null;
  renderDocuments();
}

/** Zoom and move the map to a stop */
function goAndZoomOnStop(stopId: number) {
  const stop = findStop(stopId);
  if (stop && map) {
    map.stop();
    map.easeTo({
      center: (stop.geometry as Point).coordinates as [number, number],
      zoom: Math.max(map.getZoom(), MIN_ZOOM_LEVEL),
      duration: 300,
    });
  }
}

// --- the protection areas ---

// the page is told once about protection areas in the view: by the Swiss check of the first view, or by the first
// biodiv-sports load that answers (after a failed load, the view of the next one is checked)
let protectionAreasNotified = false;
let swissProtectionAreasChecked = false;
let biodivSportsAreasChecked = false;
// the extents (EPSG:3857) of the biodiv-sports areas loaded, or being loaded, and the areas, by id
const protectionAreasExtents: Extent[] = [];
const biodivAreas = new Map<number, Feature>();

function notifyProtectionAreas() {
  if (!protectionAreasNotified) {
    protectionAreasNotified = true;
    emit('has-protection-area');
  }
}

const contains = (outer: Extent, inner: Extent) =>
  outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3];

// the extent (EPSG:3857) of points in longitude and latitude, widened by about 300 m
function pointsExtent(points: number[][]): Extent {
  const lons = points.map(([lon]) => lon!);
  const lats = points.map(([, lat]) => lat!);
  const [west, south] = fromLonLat([Math.min(...lons) - 0.004, Math.min(...lats) - 0.003]);
  const [east, north] = fromLonLat([Math.max(...lons) + 0.004, Math.max(...lats) + 0.003]);
  return [west!, south!, east!, north!];
}

// the areas of the view and half a view around it: small moves and zooming in reuse them
function loadProtectionAreas() {
  // offline, the request fails, and its extent would never be asked again
  if (!map || !online.value) return;
  // hidden, they are loaded only for the page to be told about those of its first view
  const checking = !!props.checkProtectionAreas && !biodivSportsAreasChecked;
  if (!protectionAreasVisible.value && !checking) return;
  const view = getExtent();

  if (!swissProtectionAreasChecked) {
    swissProtectionAreasChecked = true;
    if (intersects(view, swissExtent)) {
      respecterCestProtegerService.hasArea(view).then(
        (hasArea) => hasArea && notifyProtectionAreas(),
        () => {}
      );
    }
  }

  // the page of a located document is told about the areas it crosses whatever the zoom: a long route is first seen
  // zoomed out, where the areas are hidden. Those around its points are asked, not those of the view
  const points = checking ? documentPoints(props.documents?.[0]) : [];
  let extent: Extent;
  if (map.getZoom() >= PROTECTION_AREAS_MIN_ZOOM) {
    if (protectionAreasExtents.some((loaded) => contains(loaded, view))) return;
    const margin = (view[2] - view[0]) / 2;
    extent = [view[0] - margin, view[1] - margin, view[2] + margin, view[3] + margin];
  } else if (points.length) {
    extent = pointsExtent(points);
    // asked already: the map loads and moves at once
    if (protectionAreasExtents.some((loaded) => contains(loaded, extent))) return;
  } else {
    // zoomed out, the areas are hidden: nothing to load
    return;
  }
  protectionAreasExtents.push(extent);

  const areas = biodivSportsService
    .fetchData(extentToLonLat(extent), props.biodivSportsActivities ?? undefined, $language.current!)
    .then((response) => {
      const results = (response as { data?: { results?: BiodivResult[] } } | undefined)?.data?.results ?? [];
      for (const result of results) {
        const kind = biodivKind(result.name);
        const status = biodivStatus(kind, result.rules);
        biodivAreas.set(result.id, {
          type: 'Feature',
          geometry: result.geometry,
          properties: {
            // drawn with a thicker dark outline
            aerial: isAerialArea(result.practices),
            // a lighter fill: it would cover the whole massif
            large: isLargeArea(result.geometry),
            // its colour: regulated or recommended
            status,
            biodivData: JSON.stringify({
              source: 'biodivsports',
              title: result.name,
              kind,
              status,
              description: result.description,
              infoUrl: result.info_url,
              kmlUrl: result.kml_url,
              contact: result.contact,
              period: result.period,
              practices: result.practices ?? [],
              elevation: result.elevation ?? null,
              rules: result.rules ?? [],
            }),
          },
        });
      }
      (map?.getSource('protection') as GeoJSONSource | undefined)?.setData({
        type: 'FeatureCollection',
        features: [...biodivAreas.values()],
      });
      return results;
    })
    .catch((error) => {
      // loaded again on the next move
      map?.once('moveend', () => protectionAreasExtents.splice(protectionAreasExtents.indexOf(extent), 1));
      throw error;
    });

  if (!biodivSportsAreasChecked) {
    const viewLonLat = extentToLonLat(view);
    areas.then(
      (results) => {
        biodivSportsAreasChecked = true;
        // the areas that the document really crosses (its track, or its points); without a located document, those of
        // the view
        const located = props.documents?.[0];
        const points = documentPoints(located);
        const flying = !!props.biodivSportsActivities?.includes('paragliding');
        const aerial = (result: BiodivResult) =>
          isAerialArea(result.practices) || !!result.rules?.some((rule) => isAerialRule(rule));
        const track = documentTrack(located);
        // the point of a waypoint, an image or an incident tells how far the area is, not those around a route
        const place = !!located && !['r', 'o'].includes(located.type as string);
        const relations = new Map<BiodivResult, AreaRelation>();
        if (track) {
          for (const result of results) {
            const relation = trackRelation(result.geometry, track);
            if (relation) relations.set(result, relation);
          }
        }
        let crossed = track
          ? [...relations.keys()]
          : points.length
            ? crossedAreas(results, points)
            : results.filter((result) => intersects(geometryExtent(result.geometry), viewLonLat));
        // the areas for flights that a flight without track passes over, between its take-off and its landing
        if (flying && points.length) {
          const flown = segmentCrossedAreas(results.filter(aerial), documentFlights(located));
          crossed = results.filter((result) => crossed.includes(result) || flown.includes(result));
        }
        if (crossed.length) {
          notifyProtectionAreas();
          emit(
            'protection-areas-crossed',
            crossed.map((result) => ({
              id: result.id,
              title: result.name,
              kind: biodivKind(result.name),
              infoUrl: result.info_url || null,
              description: result.description || null,
              period: result.period ?? null,
              rules: result.rules ?? [],
              aerial: flying && aerial(result),
              ...(relations.get(result) ?? {
                crossed: null,
                distance: place && points.length ? pointsDistance(result.geometry, points) : null,
              }),
            }))
          );
        }
      },
      () => {}
    );
  }
}

// the areas drawn by showProtectionAreas go with the card they came with
let shownAreaCard: unknown = null;
watch(protectionSheet, (shown) => {
  if (!shownAreaCard || shown === shownAreaCard) return;
  shownAreaCard = null;
  (map?.getSource('protection-shown') as GeoJSONSource | undefined)?.setData(EMPTY_COLLECTION);
});

// is a place (longitude, latitude) on the screen? The extent alone holds, on a tilted or turned map, places beside it;
// the screen alone, the ones behind the camera
function isInView([lon, lat]: [number, number]): boolean {
  const [west, south, east, north] = getExtent('EPSG:4326');
  if (lon < west || lon > east || lat < south || lat > north) return false;
  if (!is3d.value && !map!.getBearing()) return true;
  const { x, y } = map!.project([lon, lat]);
  const { clientWidth, clientHeight } = map!.getContainer();
  return x >= 0 && x <= clientWidth && y >= 0 && y <= clientHeight;
}

// no closer to a tiny area: what is around it still tells where it is
const AREA_MAX_ZOOM = 15;

/**
 * Shows these areas of the page's notice (one, or the parts of one): their outline and their card, as after a click on
 * the first. The view stays as it is when it holds the place where the document meets them (the first view does), or
 * else moves there, without a change of zoom; but it moves closer to an area too small to be seen in it.
 */
function showProtectionAreas(ids: number[]) {
  const areas = ids.flatMap((id) => biodivAreas.get(id) ?? []);
  if (!map || !areas.length) return;
  protectionAreasVisible.value = true;
  const extent = areas.map((area) => geometryExtent(area.geometry)).reduce(extend, EMPTY);
  const shownDocument = props.documents?.[0];
  const [lon, lat] = meetingPoint(
    areas.map((area) => area.geometry),
    documentTrack(shownDocument) ?? documentPoints(shownDocument).map((point) => [point])
  ) ?? [(extent[0] + extent[2]) / 2, (extent[1] + extent[3]) / 2];
  const fitted = map.cameraForBounds(extent as [number, number, number, number], { bearing: map.getBearing() });
  const closer = Math.min((fitted?.zoom ?? 0) - Math.log2(3), AREA_MAX_ZOOM);
  if (fitted && 2 ** (map.getZoom() - fitted.zoom!) < 1 / 5 && closer > map.getZoom()) {
    map.easeTo({ center: fitted.center, zoom: closer }); // a third of the view
  } else if (!isInView([lon!, lat!])) {
    map.easeTo({ center: [lon!, lat!] });
  }
  openProtectionCard(BiodivInformation, { data: JSON.parse(areas[0]!.properties!.biodivData as string) });
  shownAreaCard = protectionSheet.value;
  (map.getSource('protection-shown') as GeoJSONSource | undefined)?.setData({
    type: 'FeatureCollection',
    features: areas,
  });
}

// --- full screen ---

let stopListenFullscreen: (() => void) | null = null;
const fullScreenElement = () =>
  (props.fullScreenElementId && document.getElementById(props.fullScreenElementId)) || rootElementEl.value!;

function toggleFullscreen() {
  if (fullscreenElement()) {
    void exitFullscreen();
  } else {
    void enterFullscreen(fullScreenElement());
  }
}

function onFullscreenChange() {
  // the full screen of the panorama left (Esc, the system), its own or that of the map before it: the panorama with it
  const root = rootElementEl.value;
  if ((panoramaFullscreen || panoramaKeptFullscreen) && !(root && fullscreenElement()?.contains(root))) {
    // one step back at a time: the sheet of a summit, the picker of a point first, the view then stays over the whole window
    if (panoramaEl.value?.stepBack?.() || cameraEl.value?.stepBack?.()) {
      panoramaFullscreen = false;
      panoramaKeptFullscreen = false;
      enterFullWindow(root!, { escape: false });
      panoramaFullscreen = true;
    } else {
      panoramaFullscreen = false;
      closePanorama();
      closeCamera();
    }
  }
  // the full screen of the flyover left (Esc, the system), or that the map was in: the flyover with it
  if (
    (flyoverFrom?.fullscreen && fullscreenElement() !== root) ||
    (flyoverFrom?.keptFullscreen && !(root && fullscreenElement()?.contains(root)))
  ) {
    void stopFlyover();
  }
  const fullscreen = !!fullscreenElement() && fullscreenElement() === fullScreenElement();
  if (fullscreen === isFullscreen.value) return;
  isFullscreen.value = fullscreen;
  showLayerSwitcher.value = false;
  // the size of the map changed: the same rule as a resize (see fitMapToDocuments); the flyover has its own camera
  if (!flyoverFrom) setTimeout(() => map && fitMapToDocuments(), 0);
}

// --- the elevation profile ---

// the point under the cursor of the elevation profile (ElevationProfile.vue): a yellow point in 2D; on the terrain,
// one of the colour of the track, or in the air on a flight
let profileMarker: Marker | null = null;
// the last cursor event: an older one that waited for the terrain is dropped
let cursorEvent = 0;

function profileMarkerElement(): HTMLElement {
  const element = document.createElement('div');
  element.style.cssText = `width: 10px; height: 10px; border-radius: 50%; background: ${DOCUMENT_COLOR};
    border: 1px solid ${LINE_CASING_COLOR}; pointer-events: none`;
  return element;
}

function hideProfileCursor() {
  flightLayers?.cursor(null);
  profileMarker?.remove();
  profileMarker = null;
  (map?.getSource('profile') as GeoJSONSource | undefined)?.setData(EMPTY_COLLECTION);
}

async function onElevationProfile(event: unknown) {
  const { action, coord } = event as { action: string; coord?: number[] };
  if (!map) return;
  // the profile is not seen during the flyover, which has its own playhead
  if (flyoverFrom) return;
  const asked = ++cursorEvent;
  if (action === 'cursor_end') {
    hideProfileCursor();
  } else if (action === 'cursor_move' && coord) {
    // the profile gives EPSG:3857 coordinates
    const lngLat = toLonLat([coord[0], coord[1]]) as [number, number];
    if (is3d.value) {
      const inFlight = flightLayers ? await flightLayers.cursor(lngLat) : false;
      if (asked !== cursorEvent || !map) return;
      if (inFlight) {
        profileMarker?.remove();
        profileMarker = null;
      } else {
        profileMarker ??= new Marker({ element: profileMarkerElement() });
        profileMarker.setLngLat(lngLat).addTo(map);
      }
    } else {
      (map.getSource('profile') as GeoJSONSource).setData({ type: 'Point', coordinates: lngLat });
    }
    if (!isInView(lngLat)) map.easeTo({ center: lngLat, duration: 300 });
  }
}

// --- 3D ---

let shownMarkers: Marker[] = [];
let flightLayers: FlightLayers | null = null;
// changes with the documents of the 3D view: what is still being read for the previous ones is dropped
let documents3dVersion = 0;
// where the 3D view opened (what it fits), and the 2D view to go back to, with whether the user had moved it: the 3D
// camera is the map's own, so the 2D one is kept here. The rest (center, zoom, pitch) is MapLibre's.
// The frame is in longitude, latitude; `northUp` when it is a view, taken north up (see fit)
type Frame3d = { bounds: Extent; northUp?: boolean };
let frame3d: Frame3d | null = null;
// the flights of the 3D view found (or given up): the flyover of a paragliding track waits for them
let flightsReady: Promise<void> = Promise.resolve();
let view2d: { center: [number, number]; zoom: number; bearing: number; moved: boolean } | null = null;

// the country of the documents, by their areas: that of the first one in a country (or a region) we have layers for
function documentsCountry(): string | undefined {
  for (const document of props.documents ?? []) {
    const country = countryOfAreas((document.areas ?? []).map((area) => area.document_id!));
    if (country) return country;
  }
  return undefined;
}

const isPoint = (feature: DocumentFeature) => feature.geometry.type === 'Point';

// as the 2D marker of the feature (featureStyle): its colours (monochrome or not), its size, which grows with the zoom
// for a waypoint
function marker3d(feature: DocumentFeature, interactive: boolean): Marker3d | null {
  const { document } = feature;
  const look = markerLook(document, props.monochromeMarkers);
  if (!look) return null;
  const isWaypoint = document.type === 'w';
  return {
    lonLat: (feature.geometry as Point).coordinates as [number, number],
    title: title(document),
    ...look,
    size: 2 * (isWaypoint ? WAYPOINT_MARKER_RADIUS : MARKER_RADIUS),
    zoomScaled: isWaypoint,
    key: feature.key,
    document: interactive && isNavigable(document) ? document : null,
  };
}

// the 3D markers of the features highlighted in 2D: hovered in the list, or with their sheet open
function highlightMarkers3d() {
  for (const marker of shownMarkers) {
    const { key } = marker.getElement().dataset;
    marker
      .getElement()
      .classList.toggle('is-highlighted', !!key && (key === hoveredKey.value || key === sheetKey.value));
  }
}

// the waypoint markers smaller zoomed out, as in 2D: a scale read by their styles
function scaleMarkers3d() {
  if (map) map.getContainer().style.setProperty('--waypoint-marker-scale', String(waypointMarkerScale(map.getZoom())));
}

// a click on a 3D marker: what a click on its 2D one does (onClick)
function onMarker3dClick(document: C2cDocument, key: string, event: MouseEvent, touch: boolean) {
  if (editor) return;
  recentRequest?.abort();
  closeTrackPanel();
  // Ctrl, Cmd, Shift: another tab, as a link; an outing of another site has no sheet: its page there
  if (isOtherSite(document) || (!touch && opensInNewTab(event))) {
    closeSheet();
    openDocument(document, true);
  } else {
    openSheet(document, key, touch);
  }
}

const isList = computed(() => (props.documents?.length ?? 0) > 1);

// the lines of the documents, and the markers: the waypoints, and the point of the document itself, a waypoint always
// (among its child waypoints), another document only when there is nothing else to show (no track, no waypoint). In a
// list, each document has its marker, which opens it: a result without a track must not disappear because another has one.
function documents3d() {
  const documentFeatures3d = features.filter((feature) => feature.group === 'documents');
  const lines: FeatureCollection = {
    type: 'FeatureCollection',
    features: documentFeatures3d
      .filter((feature) => !isPoint(feature))
      .map((feature) => ({
        type: 'Feature',
        // paragliding tracks: their flights are drawn in the air
        properties: { paragliding: !!feature.document.activities?.includes('paragliding') },
        geometry: feature.geometry,
      })),
  };
  const waypointMarkers = features
    .filter((feature) => feature.group === 'waypoints' && isPoint(feature))
    .map((feature) => marker3d(feature, true));
  const points = documentFeatures3d.filter(isPoint);
  const markers = [
    ...points
      .filter(
        (feature) => isList.value || feature.document.type === 'w' || !(lines.features.length || waypointMarkers.length)
      )
      .map((feature) => marker3d(feature, isList.value)),
    ...waypointMarkers,
  ].filter((marker): marker is Marker3d => !!marker);
  return { lines, markers };
}

// what a click on a 3D marker does, for the Shift+click that MapLibre keeps from it (onShiftClick)
const markerClicks = new WeakMap<Element, (event: MouseEvent) => void>();

function addMarkers(created: MapLibreMap, markers: Marker3d[]) {
  shownMarkers.push(
    ...markers.map((marker) => {
      const element = markerElement(marker);
      if (marker.document) {
        const document = marker.document;
        // a tap opens the sheet, but no other tab (as on the 2D canvas)
        let touch = false;
        element.addEventListener('pointerdown', (event) => (touch = event.pointerType === 'touch'));
        element.addEventListener('click', (event) => onMarker3dClick(document, marker.key, event, touch));
        markerClicks.set(element, (event) => onMarker3dClick(document, marker.key, event, false));
        // the middle button: a new tab, not the scrolling cursor
        element.addEventListener('mousedown', (event) => {
          if (event.button === 1) event.preventDefault();
        });
        element.addEventListener('auxclick', (event) => {
          if (event.button !== 1) return;
          event.preventDefault();
          openDocument(document, true);
        });
      }
      return new Marker({ element, anchor: 'bottom', subpixelPositioning: true })
        .setLngLat(marker.lonLat)
        .addTo(created);
    })
  );
  highlightMarkers3d();
}

// paragliding: the flights in the air, the walk on the ground. The search (terrain tiles) and deck.gl start as soon as
// the view opens; the track is only drawn once split, so that it does not first lie on the ground then jump into the
// air. If the search itself takes too long, the track is drawn on the ground meanwhile.
const FLIGHTS_WAIT = 5000;
async function showFlights(created: MapLibreMap, lines: FeatureCollection) {
  const source = () => created.getSource('documents-3d') as GeoJSONSource | undefined;
  const version = documents3dVersion;
  const opened = () => map === created && is3d.value && version === documents3dVersion;
  flightsDrawn.value = null;
  if (!hasParaglidingTrack(lines)) {
    source()?.setData(lines);
    return;
  }
  source()?.setData(withoutParaglidingTracks(lines));
  loadFlightLayers().catch(() => undefined);
  const fallback = setTimeout(() => opened() && source()?.setData(lines), FLIGHTS_WAIT);
  const flights = await findFlights(lines, EXAGGERATION).catch(() => null);
  clearTimeout(fallback);
  if (!opened()) return;
  // deck.gl may fail (no WebGL feature it needs, a MapLibre it does not know): the track then stays draped
  const added = flights && (await addFlightLayers(created, flights).catch(() => null));
  if (!opened()) {
    added?.remove();
    return;
  }
  if (!flights || !added) {
    source()?.setData(lines);
    flightsDrawn.value = 'ground';
    return;
  }
  flightLayers = added;
  flightsDrawn.value = 'air';
  source()?.setData(flights.documents);
  (created.getSource('flight-shadows') as GeoJSONSource).setData(flights.shadows);
}

// the view, for the 3D view to open on. That of a turned 2D map is taken north up: its bounds hold more than it shows
const viewFrame = (): Frame3d =>
  is3d.value
    ? { bounds: getExtent('EPSG:4326') }
    : { bounds: extentToLonLat(northUpExtent()) as Extent, northUp: true };

// the extent of the documents (or of the view), so that the 3D view opens close to them
function frame3dOf(markers: Marker3d[], lines: FeatureCollection): Frame3d {
  let extent = [...lines.features.map((feature) => geometryExtent(feature.geometry))].reduce(extend, EMPTY);
  markers.forEach(({ lonLat: [x, y] }) => (extent = extend(extent, [x, y, x, y])));
  if (!isFiniteExtent(extent)) return viewFrame();
  // a single point: about 2 km around it
  const margin = extent[0] === extent[2] && extent[1] === extent[3] ? 0.02 : 0;
  return { bounds: [extent[0] - margin, extent[1] - margin, extent[2] + margin, extent[3] + margin] };
}

// the box of the scale and of the legend of the slopes grows and shrinks (the legend comes and goes), and so does that of
// the credits above it (open or not): what is over or beside them follows, measured. On the root of the map, for the
// credits and for the buttons of the geometry editor (MapEditToolbar.vue)
function keepClearOfCorner(created: MapLibreMap) {
  const root = created.getContainer().closest<HTMLElement>('.c2c-map');
  const corner = root?.querySelector<HTMLElement>('.maplibregl-ctrl-bottom-right');
  const above = root?.querySelector<HTMLElement>('.c2c-map-controls-above');
  if (!root || !corner || !above || typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(() => {
    root.style.setProperty('--map-corner-height', `${corner.offsetHeight}px`);
    root.style.setProperty('--map-credits-height', `${above.offsetHeight}px`);
  });
  observer.observe(corner);
  observer.observe(above);
  created.once('remove', () => observer.disconnect());
}

// The map turns in 3D, and in 2D while CampTopo is drawn: its names are upright however the map is turned, those of the
// raster maps are in their images. It tilts in 3D only
const canRotate = () => is3d.value || campTopoDrawn();

// what was last applied: showLayers asks at each change of the layers, and disabling a handler stops its gesture
let rotationApplied = '';
function updateRotation() {
  if (!map) return;
  // back north when CampTopo leaves the 2D map, not while its style is only on its way
  if (!is3d.value && shownBase.value !== CAMPTOPO_TITLE && map.getBearing()) map.setBearing(0);
  const enabled = canRotate();
  const applied = `${enabled} ${is3d.value}`;
  if (applied === rotationApplied) return;
  rotationApplied = applied;
  // no tilt in 2D, whatever the gesture or the key
  map.setMaxPitch(is3d.value ? MAX_PITCH_3D : 0);
  if (is3d.value) map.touchPitch.enable();
  else map.touchPitch.disable();
  if (enabled) {
    map.dragRotate.enable();
    map.touchZoomRotate.enableRotation();
    map.keyboard.enable();
    map.keyboard.enableRotation();
  } else {
    map.dragRotate.disable();
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
  }
}

// the documents of a list that changed (another page of the results), while the 3D view is open
function redraw3d() {
  if (!map) return;
  // the flyover plays the layers it was given: redrawn once it is closed
  if (flyoverFrom) {
    redraw3dPending = true;
    return;
  }
  redraw3dPending = false;
  const { lines, markers } = documents3d();
  documents3dVersion++;
  shownMarkers.forEach((marker) => marker.remove());
  shownMarkers = [];
  flightLayers?.remove();
  flightLayers = null;
  (map.getSource('flight-shadows') as GeoJSONSource).setData(EMPTY_COLLECTION);
  addMarkers(map, markers);
  flightsReady = showFlights(map, lines);
}

function open3d() {
  if (!map) return;
  const created = map;
  const { lng, lat } = map.getCenter();
  view2d = { center: [lng, lat], zoom: map.getZoom(), bearing: map.getBearing(), moved: userMoved };
  const { lines, markers } = documents3d();
  documents3dVersion++;
  // a list of documents (search results) can be anywhere: the 3D view tilts the view of the map, it does not fit them.
  // Nor while editing
  frame3d = isList.value || editor ? viewFrame() : frame3dOf(fitsTrackOnly.value ? [] : markers, lines);
  const [west, south, east, north] = frame3d.bounds;
  const country = baseLayers.find((layer) => layer.title === base.value)?.country ?? documentsCountry();
  // the same layer in 3D when it has one there, else the orthophoto of its country
  base3d.value = (
    baseLayers3d.find((layer) => layer.title === base.value) ??
    nationalOrthoLayers.find((layer) => layer.country === country) ??
    orthoLayerAt((west + east) / 2, (south + north) / 2) ??
    worldLayer
  ).title;
  closeSheet();
  is3d.value = true;
  setHoveredKey(null);
  closeTrackPanel();
  hideTrackTooltip();
  hideProfileCursor();
  map.setTerrain({ source: 'terrain', exaggeration: EXAGGERATION });
  map.setSky({ 'sky-color': '#9cc9f0', 'horizon-color': '#e6eef5', 'horizon-fog-blend': 0.6 });
  // allows the tilt and the rotation
  showLayers();
  scaleMarkers3d();
  created.on('zoom', scaleMarkers3d);
  addMarkers(created, markers);
  flightsReady = showFlights(created, lines);
  // the tilt of the 3D view, then its documents, whatever the 2D view was; turned as the 2D map
  created.jumpTo({ pitch: PITCH_3D });
  if (!editor) void fitMapToDocuments(true);
}

function close3d() {
  if (!map) return;
  void stopFlyover();
  closeSheet();
  map.off('zoom', scaleMarkers3d);
  is3d.value = false;
  redraw3dPending = false;
  flightsDrawn.value = null;
  // a resize still waiting is for the 3D view: the 2D view is the one left
  clearTimeout(resizeTimer);
  // back in 2D, the layer shown before 3D, or that of the category chosen in 3D (chooseBase)
  shownMarkers.forEach((marker) => marker.remove());
  shownMarkers = [];
  flightLayers?.remove();
  flightLayers = null;
  hideProfileCursor();
  (map.getSource('documents-3d') as GeoJSONSource).setData(EMPTY_COLLECTION);
  (map.getSource('flight-shadows') as GeoJSONSource).setData(EMPTY_COLLECTION);
  map.setTerrain(null);
  // the 2D<->3D toggle sets the tilt: a list stays where it is (its box filters the results), as a map being edited,
  // where the user draws; a document goes back to its 2D view, as the user left it. Turned only over CampTopo
  const { moved, ...view } = view2d!;
  const stay = isList.value || !!editor;
  const turned = shownBase.value === CAMPTOPO_TITLE ? (stay ? map.getBearing() : view.bearing) : 0;
  map.jumpTo({ ...(stay ? {} : view), bearing: turned, pitch: 0 });
  // after the jump: it takes the tilt away
  showLayers();
  // an edited map stays there after a resize too
  userMoved = editor ? true : moved;
  frame3d = null;
  // a feature still highlighted gets its 2D label back, which its 3D marker replaced
  renderDocuments();
  updateDensityOverlays();
  updateWaypointsOverlay();
}

// --- the flyover of the track (MapFlyover.vue) ---

// the flyover: shown, and its component and the flights it may follow being loaded
const flyover = ref(false);
const flyoverLoading = ref(false);
const flyoverParts = shallowRef<number[][][]>([]);
// what to go back to: the 3D view or not, its camera and its layer, the full screen entered by the flyover (left when it
// closes), or the full screen the map was already in (kept)
let flyoverFrom: {
  was3d: boolean;
  camera: CameraOptions | null;
  base3d: string;
  fullscreen: boolean;
  keptFullscreen: boolean;
} | null = null;
// the documents changed during the flyover (an image located on the track): the 3D view redrawn after it
let redraw3dPending = false;
// the map back to its size after the flyover: its camera restored, not reset to the documents (resizeObserver)
let flyoverClosedAt = -Infinity;

// in a chunk of its own, asked as soon as the play button is hovered or focused
let flyoverModule: Promise<typeof import('./MapFlyover.vue')> | null = null;
// a chunk that failed to load (network): asked again the next time
const loadFlyover = () =>
  (flyoverModule ??= import('./MapFlyover.vue').catch((error: unknown) => {
    flyoverModule = null;
    throw error;
  }));
const MapFlyover = defineAsyncComponent(loadFlyover);

// --- the panorama (MapPanorama.vue) ---

// the views loaded when opened: stepBack() closes what is open over them (the sheet of a summit), true if there was
type SummitView = { stepBack?: () => boolean };
const panoramaEl = useTemplateRef<SummitView>('panorama');
const cameraEl = useTemplateRef<SummitView>('camera');

// where it is seen from, null when closed
const panoramaFrom = ref<[number, number] | null>(null);
// from a summit: from the highest terrain next to its point, often a little off the top
const panoramaSnap = ref(false);
// its chunk not loaded (network): the map as it was, out of the full screen or the window; asked again on the next click
const MapPanorama = defineAsyncComponent({
  loader: () => import('./MapPanorama.vue'),
  onError: (_error, _retry, fail) => {
    fail();
    closePanorama();
  },
});
// the map under the panorama: the base layer shown (the 2D one in 3D), OpenTopoMap where there is none or it is a vector
// one (PanoramaMiniMap.vue draws raster tiles)
const panoramaLayer = computed(
  () => rasterBaseLayers.find((layer) => layer.title === shownBase.value) ?? baseLayers[0]
);

// from the point of a single document (a summit, a hut...), else from the centre of the map
function openPanorama() {
  if (!map) return;
  shownPeak = null;
  const single = !isList.value ? props.documents?.[0] : undefined;
  const geom = single?.geometry?.geom;
  const point = geom ? (JSON.parse(geom) as Geometry) : null;
  panoramaSnap.value = point?.type === 'Point' && single?.waypoint_type === 'summit';
  if (point?.type === 'Point') panoramaFrom.value = toLonLat(point.coordinates) as [number, number];
  else {
    const { lng, lat } = map.getCenter();
    panoramaFrom.value = [lng, lat];
  }
  enterPanoramaScreen();
}

// a peak of the panorama on the map: the panorama closed, the map centred on it, now and after the changes of size that
// follow (the full screen or the window of the panorama left, a phone getting its size back in several steps), which
// would otherwise bring it back to its documents (fitMapToDocuments): until the map is moved by the user
// or the panorama opened again
function showFromPanorama(lonLat: [number, number]) {
  shownPeak = lonLat;
  // the position followed would move the map back to it
  if (followingPosition.value === 'centred') followingPosition.value = 'moved';
  closePanorama();
  centreOnPeak(lonLat);
}

function centreOnPeak(lonLat: [number, number]) {
  map?.easeTo({ center: lonLat, zoom: Math.max(map.getZoom(), 14), duration: 500 });
}

// The panorama over the whole screen: the map in full screen, asked on the click (a browser only allows it then),
// else over the whole window (an iPhone has no full screen for a page). Left with the panorama, and the panorama with
// it (Esc).
// in full screen for the panorama, or already before it (the button of the map, kept when the panorama is closed)
let panoramaFullscreen = false;
let panoramaKeptFullscreen = false;

function enterPanoramaScreen() {
  const root = rootElementEl.value!;
  // the map in full screen already (its button): it stays so
  panoramaKeptFullscreen = !!fullscreenElement()?.contains(root);
  if (panoramaKeptFullscreen) return;
  void enterFullscreen(root, { escape: false }).then((current) => {
    if (!current || fullscreenElement() !== root) return;
    // granted after the panorama was closed: left at once
    if (overScreenOpen()) panoramaFullscreen = true;
    else void exitFullscreen();
  });
}

function closePanorama() {
  panoramaFrom.value = null;
  // the camera view still open over the same screen: kept so
  if (!cameraPosition.value) leaveOverScreen();
}

// the panorama or the camera view open: over the whole screen
const overScreenOpen = () => !!panoramaFrom.value || !!cameraPosition.value;

function leaveOverScreen() {
  const root = rootElementEl.value!;
  if (!panoramaKeptFullscreen) cancelFullscreen(root);
  const own = !panoramaKeptFullscreen && panoramaFullscreen && fullscreenElement() === root;
  // forgotten first: over the window, the exit is told at once, and would step back in the view being closed
  panoramaFullscreen = false;
  panoramaKeptFullscreen = false;
  if (own) void exitFullscreen();
}

// --- the camera view (CameraView.vue): the summits and the passes seen from the position followed, named over the
// camera, the lines of the document drawn on the terrain ---

const cameraDevice = isTouchDevice && !!navigator.mediaDevices?.getUserMedia;
// on a route or an outing: its line on the terrain
const cameraRoute = computed(() => !isList.value && ['r', 'o'].includes(props.documents?.[0]?.type ?? ''));
// the terrain tiles and the names come from the network (not downloaded with the offline topos); not in 3D (no
// position followed there)
const cameraOffered = computed(
  () =>
    cameraDevice &&
    cameraRoute.value &&
    props.followPosition &&
    props.show3d &&
    online.value &&
    !is3d.value &&
    !flyover.value &&
    (followingPosition.value === 'centred' || followingPosition.value === 'moved')
);
// a chunk of its own, fetched once offered (a tap opens it at once), again after a failure (network)
let cameraModule: Promise<typeof import('./CameraView.vue')> | null = null;
const loadCamera = () =>
  (cameraModule ??= import('./CameraView.vue').catch((error: unknown) => {
    cameraModule = null;
    throw error;
  }));
const CameraView = defineAsyncComponent({
  loader: loadCamera,
  onError: (_error, _retry, fail) => {
    fail();
    closeCamera();
  },
});
watch(cameraOffered, (offered) => offered && void loadCamera().catch(() => undefined), { immediate: true });
// the position no longer followed (refused, stopped), the 3D view or the flyover opened: the camera view closed. Not
// offline: the terrain read stays good, the network comes and goes in the mountains
watch(
  () => followingPosition.value === 'off' || is3d.value || flyover.value,
  (closed) => closed && closeCamera()
);

// open: the position followed, given as it moves
const cameraPosition = shallowRef<[number, number] | null>(null);
// the lines of the route or of the outing, [lon, lat]
const cameraLines = computed<[number, number][][]>(() => {
  const geom = cameraRoute.value ? props.documents?.[0]?.geometry?.geom_detail : null;
  if (!geom) return [];
  return lineCoordinates(geometryToLonLat(JSON.parse(geom) as Geometry)).map((line) =>
    line.map(([lon, lat]): [number, number] => [lon, lat])
  );
});

// the waypoints of the route (its summits, passes, huts, accesses), or of the routes of an outing, each once: marked
// on the terrain
const cameraWaypoints = computed<CameraWaypoint[]>(() => {
  const associations = cameraRoute.value ? props.documents?.[0]?.associations : undefined;
  const all = [...(associations?.waypoints ?? []), ...(associations?.route_waypoints ?? [])] as CameraWaypoint[];
  return all.filter((waypoint, i) => all.findIndex(({ document_id }) => document_id === waypoint.document_id) === i);
});

function openCamera() {
  if (!lastPosition) return;
  // in the tap: iOS asks for the sensors there only (allowed already when the position is followed with its compass)
  (
    globalThis as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }
  ).DeviceOrientationEvent?.requestPermission?.().catch(() => undefined);
  shownPeak = null;
  cameraPosition.value = [lastPosition.longitude, lastPosition.latitude];
  enterPanoramaScreen();
}

function closeCamera() {
  if (!cameraPosition.value) return;
  cameraPosition.value = null;
  if (!panoramaFrom.value) leaveOverScreen();
}

// a peak of the camera view on the map, as one of the panorama (showFromPanorama): the camera view closed, the map
// centred on it, now and after the changes of size that follow (shownPeak), and no longer following the position
function showFromCamera(lonLat: [number, number]) {
  shownPeak = lonLat;
  if (followingPosition.value === 'centred') followingPosition.value = 'moved';
  closeCamera();
  centreOnPeak(lonLat);
}

// the page of a peak of the camera view
function openFromCamera(id: number) {
  closeCamera();
  void router.push({ name: 'waypoint', params: { id } });
}

// the track of an outing or a route (a single document), with the 3D view; not while a geometry is edited (the route of
// the outing edited)
const canPlay = computed(
  () =>
    props.show3d &&
    online.value &&
    !props.edit &&
    !isList.value &&
    ['r', 'o'].includes(props.documents?.[0]?.type ?? '') &&
    !!props.documents![0].geometry?.geom_detail
);

function currentCamera(): CameraOptions | null {
  if (!map) return null;
  const { lng, lat } = map.getCenter();
  return {
    center: [lng, lat],
    zoom: map.getZoom(),
    bearing: map.getBearing(),
    pitch: map.getPitch(),
    elevation: map.getCenterElevation(),
  };
}

async function startFlyover() {
  if (!map || flyoverFrom) return;
  const line = documents3d().lines.features.find(
    (feature) => feature.geometry.type === 'LineString' || feature.geometry.type === 'MultiLineString'
  );
  if (!line) return;
  const from = {
    was3d: is3d.value,
    camera: is3d.value ? currentCamera() : null,
    base3d: base3d.value,
    fullscreen: false,
    // the map in full screen already (its button): the flyover plays in it, and leaves it as it was
    keptFullscreen: !!fullscreenElement()?.contains(rootElementEl.value!),
  };
  flyoverFrom = from;
  flyoverLoading.value = true;
  showLayerSwitcher.value = false;
  // the flyover moves the camera itself: the position no longer followed (its button, hidden then, to follow it again)
  stopFollowingPosition();
  // nor the outings and routes overlays, the filter outline and the cursor of the elevation profile (a cursor still
  // waiting for the terrain dropped), over the track as it is played
  DENSITY_TYPES.forEach((type) => {
    cancelDensityRequest(type);
    hideDensity(type);
  });
  clearWaypointsOverlay();
  closeTrackPanel();
  showFilterOutline(null);
  cursorEvent++;
  hideProfileCursor();
  // asked first: the browser only allows it on the click itself
  const root = rootElementEl.value!;
  const fullscreen = from.keptFullscreen
    ? Promise.resolve()
    : enterFullscreen(root, { escape: false }).then((current) => {
        if (!current || fullscreenElement() !== root) return;
        // granted after the flyover was closed: left at once, unless another flyover plays in it
        if (flyoverFrom === from) from.fullscreen = true;
        else if (!flyoverFrom) void exitFullscreen();
      });
  if (!is3d.value) open3d();
  // over the ground as it is, whatever map the 3D view showed: the orthophoto of the country of the document (its
  // areas: the boxes of the countries overlap, Chamonix is in that of Switzerland), else of the place of its track, else
  // the world one
  const parts = lineCoordinates(line.geometry);
  const points = parts.flat();
  const country = documentsCountry();
  base3d.value = (
    (country && nationalOrthoLayers.find((layer) => layer.country === country)) ||
    orthoLayerOf(points) ||
    worldLayer
  ).title;
  const [, loaded] = await Promise.all([
    fullscreen,
    loadFlyover().then(
      () => true,
      () => false
    ),
    flightsReady.catch(() => null),
  ]);
  if (flyoverFrom !== from || !map || !is3d.value) return;
  // no player (its chunk did not load): the map as it was
  if (!loaded) {
    await stopFlyover();
    return;
  }
  flyoverLoading.value = false;
  flyoverParts.value = parts;
  flyover.value = true;
  showLayers();
}

async function stopFlyover() {
  const from = flyoverFrom;
  if (!from) return;
  flyoverFrom = null;
  flyoverClosedAt = performance.now();
  flyover.value = false;
  flyoverLoading.value = false;
  const root = rootElementEl.value!;
  // also one the browser has still to answer
  if (!from.keptFullscreen) cancelFullscreen(root);
  if (from.fullscreen && fullscreenElement() === root) void exitFullscreen();
  // MapFlyover removed its layers
  await nextTick();
  if (!map) return;
  showLayers();
  restoreView(from);
  // the overlays read again, over the view restored
  updateDensityOverlays();
  updateWaypointsOverlay();
}

function restoreView(from: NonNullable<typeof flyoverFrom>) {
  if (!map || !is3d.value) return;
  if (!from.was3d) {
    close3d();
    return;
  }
  base3d.value = from.base3d;
  if (redraw3dPending) redraw3d();
  if (from.camera) {
    map.stop();
    map.jumpTo(from.camera);
  }
}

function resetNorth() {
  map?.easeTo({ bearing: 0, pitch: is3d.value ? PITCH_3D : 0 });
}

// after the map changed size (window, full screen, map pinned to a side or unpinned), it fits its documents again, unless
// the user moved it (see fitMapToDocuments)
let resizeTimer: ReturnType<typeof setTimeout> | undefined;
let stopScrollPassthrough: (() => void) | null = null;
let stopTrackpadRotation: (() => void) | null = null;
let lastSize = '';
const resizeObserver = new ResizeObserver(([entry]) => {
  const size = `${Math.round(entry.contentRect.width)}x${Math.round(entry.contentRect.height)}`;
  bigEnoughForTrackTimes.value = Math.max(entry.contentRect.width, entry.contentRect.height) >= TRACK_TIMES_MIN_SIZE;
  mapSize.value = { width: entry.contentRect.width, height: entry.contentRect.height };
  mapObserved = true;
  mapCollapsed.value = entry.contentRect.width === 0 || entry.contentRect.height === 0;
  mapRight.value = entry.target.getBoundingClientRect().right;
  // the flyover has its own camera, and the one from before it is restored when it closes
  const flyoverResize = flyoverFrom || performance.now() - flyoverClosedAt < 1000;
  if (lastSize && size !== lastSize && !flyoverResize) {
    clearTimeout(resizeTimer);
    // the same rule as a pin or a full screen change, checked when it runs (the user may have moved the map meanwhile);
    // a peak shown from the panorama stays centred (see fitMapToDocuments)
    // also when the page turned the filter on at the same time (the map alone): it is the fitted extent that filters
    // the flag is consumed by the timer that survives (a later resize replaces this one)
    resizeTimer = setTimeout(() => {
      const force = refitWhenShown && !mapCollapsed.value;
      if (force) refitWhenShown = false;
      void fitMapToDocuments(force).then(() => {
        if (force) mapMovedAway.value = false;
      });
    }, 200);
  }
  lastSize = size;
});

// --- lifecycle ---

watch(
  [
    base,
    base3d,
    slopes,
    slopesOpacity,
    greyShown,
    slopesVisible,
    protectionAreasVisible,
    protectionAreasOpacity,
    shading,
    online,
    shownBase,
    underBase,
    shownSlopes,
    shadingStrength,
  ],
  () => {
    showLayers();
    loadProtectionAreas();
  }
);
watch([is3d, base3d, flyover, shownBase, online], () => showVectorMap());
watch([shownCampTopoMode, () => $language.current], updateCampTopo);
// the background follows the theme, once the style is loaded: the system may change it at any time
watch(
  () => appSettings.effectiveTheme,
  () => void loaded.then(showLayers)
);

// the network lost in 3D: back to the 2D map, whose tiles may be downloaded
watch(online, (isOnline) => {
  if (!isOnline && is3d.value) close3d();
});

// the network back: the layer chosen before, its tiles that failed without the network asked again
watch(online, (isOnline) => {
  if (!isOnline) return;
  seenOnline.value = true;
  offlineBase.value = null;
  campTopoFailed.value = false;
  // the tiles of the vector map that failed, asked again as the raster ones
  vectorShown?.sources.forEach((id) => {
    const source = map?.getSource(id) as VectorTileSource | undefined;
    if (source?.tiles) source.setTiles(source.tiles);
  });
  const layer = rasterBaseLayers.find((item) => item.title === base.value);
  if (!layer) return;
  const reloadTiles = (id: string, tiles: string[]) =>
    (map?.getSource(id) as RasterTileSource | undefined)?.setTiles?.(tiles);
  reloadTiles(layer.title, layer.tiles);
  if (layer.detailTiles) reloadTiles(detailLayerId(layer), layer.detailTiles.tiles);
});

// which documents are on the map, whatever their array, their order or their lines
const documentSet = (documents: C2cDocument[] | undefined) =>
  [...new Set((documents ?? []).map((document) => featureKey('documents', document, 'point')))].sort().join('|');
let shownDocuments = documentSet(props.documents);

// deep 1: also when documents are added to or removed from the array, as Vue 2 array watchers did
watch(
  () => props.documents,
  (documents) => {
    drawDocumentMarkers();
    // the same documents again (the track of one added, the filters read from the URL once more): the view stays
    const set = documentSet(documents);
    const sameDocuments = set === shownDocuments;
    shownDocuments = set;
    if (is3d.value) redraw3d();
    // the results of the search came after the map: it fits them, unless the user moved it meanwhile or changed the
    // search
    if (fitOnFirstDocuments && documents?.length) {
      fitOnFirstDocuments = false;
      if (is3d.value) {
        // the 3D view opened while the search was loading: on the results, not on the view it opened on
        const { lines, markers } = documents3d();
        frame3d = frame3dOf(markers, lines);
      }
      // results that come while the user edits in 3D do not move the view
      if (!(is3d.value && editor)) fitMapToDocuments(true);
    } else if (
      !sameDocuments &&
      !filterDocumentsWithMap.value &&
      props.showFilterControl &&
      documents?.length &&
      !editor
    ) {
      // the map does not filter the results: it encloses the new ones each time the search changes, in 2D and in 3D (the
      // fit differs, the trigger does). Hidden (the list of a phone), it has no size to fit: it fits when it is shown
      userMoved = false;
      if (is3d.value) {
        const { lines, markers } = documents3d();
        frame3d = frame3dOf(markers, lines);
      }
      if (mapIsHidden()) refitWhenShown = true;
      else if (map) void fitMapToDocuments(true).then(() => (mapMovedAway.value = false));
    }
  },
  { deep: 1 }
);

// the images of an outing added or located (on its GPS track) after the map was drawn
watch(
  () =>
    (props.documents ?? [])
      .flatMap((document) => (document.type === 'o' ? (document.associations?.images ?? []) : []))
      .map((image) => image.geometry?.geom)
      .join('|'),
  () => {
    drawDocumentMarkers();
    if (is3d.value) redraw3d();
  }
);

// another search (other filters, another page), even one that comes back to the first: its results do not move the map,
// how the map is shown (its layers) excepted
watch(
  () => JSON.stringify([route.path, withoutDisplaySettings(route.query)]),
  () => (fitOnFirstDocuments = false)
);

// another control (the filter of "near me") or the history took the bbox out of the link: the results are not filtered
// anymore, the switch follows. Forced, the map filters them again by its next move
watch(
  () => route.query.bbox,
  (bbox) => {
    if (!bbox && props.syncUrl && !props.forceFilter) filterDocumentsWithMap.value = false;
  }
);

watch(filterDocumentsWithMap, (on) => {
  if (on) mapMovedAway.value = false;
  // released while the map is hidden: the extent it kept is forgotten, the map fits its documents when it is shown again
  else if (mapCollapsed.value) {
    lastFramedExtent = null;
    userMoved = false;
    refitWhenShown = true;
  }
  sendBoundsToUrl();
});
watch(
  () => props.monochromeMarkers,
  () => {
    renderDocuments();
    if (is3d.value) redraw3d();
  }
);
watch(() => props.sourceDots, renderDocuments);
// the results are hidden: the map filters them. When they are shown again the filter stays on: the list is the one of the
// area the user just framed (on a phone the map is then hidden, with its checkbox: releasing the filter would list the
// whole country), and the checkbox, where it is visible, lets the user release it
watch(
  () => props.forceFilter,
  (force) => {
    if (force) filterDocumentsWithMap.value = true;
  }
);

// what the user changes is kept on this device, for the next document pages: only that setting, not the others the page
// shows (those of its link: a link someone shared does not change the settings of who opens it). The base layer (its
// category), the slopes and the protection areas change only by a click. The overlays are not kept: they are turned on to
// explore an area (the "Waypoints" one is kept for each type of page, toggleWaypointsOverlay). The layers the map shows by
// itself (in 3D, without a network, in the country of a document) are not stored
function storeSetting(change: Parameters<typeof storeMapSettings>[0]) {
  if (props.rememberSettings) storeMapSettings(change, baseLayers[0].title, props.settingsKey);
}

// the same for the rest of what the map shows, on the maps that keep it (rememberDisplay)
function storeDisplay(change: Parameters<typeof storeMapDisplay>[0]) {
  if (props.rememberDisplay) storeMapDisplay(change, props.settingsKey);
}
// the layer whose slider moved only: another tab may have changed the others
watch(slopesOpacity, (value, previous) =>
  storeDisplay({
    slopesOpacity: Object.fromEntries(Object.entries(value).filter(([title, opacity]) => opacity !== previous[title])),
  })
);
watch(protectionAreasOpacity, (value) => storeDisplay({ protectionOpacity: value }));

// a click on a base layer, in 2D or in 3D: its category is kept. A layer chosen in 3D that 2D has not (Sentinel-2) gives
// 2D the layer of its category
function chooseBase(title: string) {
  // a CampTopo whose style did not come is tried again
  campTopoFailed.value = false;
  // offline: for now only (offlineBase)
  if (!online.value && !is3d.value) {
    offlineBase.value = title;
    return;
  }
  const category = categoryOf(title);
  if (is3d.value) base3d.value = title;
  if (baseLayers.some((layer) => layer.title === title)) base.value = title;
  else if (category) base.value = baseLayerOf(category, documentsCountry());
  storeSetting({ category });
  storeDisplay({ base: base.value, campTopo: campTopoMode.value });
}

function chooseCampTopoMode(mode: CampTopoMode) {
  // over the slopes, for as long as they are shown
  if (slopesMode.value) {
    slopesMode.value = mode;
    return;
  }
  campTopoMode.value = mode;
  storeSetting({ campTopo: mode });
  // with the layer on the maps which keep it, only where CampTopo is that one: not the CampTopo of a link
  if (storedMapDisplay(props.settingsKey).base === CAMPTOPO_TITLE)
    storeDisplay({ base: CAMPTOPO_TITLE, campTopo: mode });
}

// the document whose link asked for a base layer (?layer=ign): the layer stays on its page, even in the URL the map writes
const linkedDocument = linkSettings.base ? route.params.id : undefined;
// another document in the same map (the page of a document followed by another one): the layer of its country
watch(documentsCountry, (country) => {
  if (props.rememberSettings && (linkedDocument === undefined || route.params.id !== linkedDocument)) {
    base.value = baseLayerOf(storedLayerCategory(props.settingsKey) ?? 'topo', country);
    campTopoMode.value = storedMapSettings(props.settingsKey).campTopo ?? 'base';
  }
});
watch(slopes, (value) => storeSetting({ slopes: value }));
watch(protectionAreasVisible, (value) => storeSetting({ protection: value }));

// What the map shows is in the query of the page, for a link to share or bookmark it (the other parameters are kept); only
// what differs from the default. The page is replaced, not added to the history: it is still the same page. The printed page
// is left as it is, and so is the form of a document in preview: a change of its URL loads the form again, empty
const settingsInUrl = () => JSON.stringify(MAP_URL_KEYS.map((key) => route.query[key] ?? null));
// the view of the map: leaving it for another one (a list, a document of another type), the map is still there for a moment
const mapView = route.name;
function writeSettingsToUrl() {
  if (!props.syncUrl && !props.rememberSettings) return;
  const { isDraftView, isPrintingView } = viewMode(String(route.name));
  if (route.name !== mapView || isDraftView || isPrintingView) return;
  const query = withMapUrl(
    route.query,
    {
      base: base.value,
      campTopo: campTopoMode.value,
      slopes: slopes.value,
      overlays: DENSITY_TYPES.filter((type) => densityEnabled[type]),
      partnerTracks: partnerTracksEnabled.value,
      points: pointOverlays.shownIds(),
      // only when it differs from the default of the page: no noise in the URLs of /map
      ...(showWaypointsOverlay.value &&
        waypointsEnabled.value !== defaultWaypointsOverlay(waypointsScope) && {
          waypoints: waypointsEnabled.value,
        }),
      protection: protectionAreasVisible.value,
      pin: props.pinnedSide,
    },
    baseLayers[0].title,
    props.protectionAreasByDefault
  );
  if (JSON.stringify(MAP_URL_KEYS.map((key) => query[key] ?? null)) !== settingsInUrl())
    // the document view may write the title of the document in the path at the same time
    replaceRoute(router, { query, hash: route.hash }, writeSettingsToUrl);
}
watch(
  [
    base,
    campTopoMode,
    slopes,
    protectionAreasVisible,
    partnerTracksEnabled,
    () => props.pinnedSide,
    () => pointOverlays.shownIds().join(),
  ],
  writeSettingsToUrl
);
watch(partnerTracksEnabled, (partnerTracks) => {
  updateDensityOverlay('outing');
  storeDisplay({ partnerTracks });
});
// a document page shows the settings kept on this device: they are written at once, and again on the page of the next
// document (a link to it has none)
if (props.rememberSettings) {
  onMounted(writeSettingsToUrl);
  watch(() => route.path, writeSettingsToUrl);
}

// the settings of the query changed (back, a link to another list...): the map follows
watch(settingsInUrl, () => {
  if (!props.syncUrl) return;
  const settings = {
    base: baseLayers[0].title,
    slopes: [],
    overlays: [],
    partnerTracks: false,
    protection: props.protectionAreasByDefault,
    ...parseMapUrl(route.query),
  };
  base.value = settings.base;
  if (settings.campTopo) campTopoMode.value = settings.campTopo;
  partnerTracksEnabled.value = showDensityOverlays.value && settings.partnerTracks;
  if (settings.slopes.join() !== slopes.value.join()) slopes.value = settings.slopes;
  protectionAreasVisible.value = settings.protection;
  for (const type of DENSITY_TYPES)
    setDensityOverlay(type, showDensityOverlays.value && settings.overlays.includes(type));
  setWaypointsOverlay(initialWaypointsOverlay(parseMapUrl(route.query).waypoints));
  pointOverlays.showOnly(settings.points ?? []);
});

// the filters are compared by content: the parent may give a new (but identical) object each time the route changes
// and a burst of changes (activities toggled one after the other) asks the API once
const refreshDensity = Object.fromEntries(
  DENSITY_TYPES.map((type) => [type, debounce(() => updateDensityOverlay(type), DENSITY_FILTER_DEBOUNCE)])
);
watch(() => JSON.stringify(props.tracksFilters), refreshDensity.outing);
watch(() => JSON.stringify(props.routesFilters), refreshDensity.route);

watch([() => props.userTracks, () => props.highlightedUserTracks], () => void loaded.then(drawUserTracks), {
  deep: true,
});

watch(
  () => props.edit,
  () => void loaded.then(updateEditor)
);
// at once: what the editor is doing ends before the camera moves, to 3D or back
watch(is3d, () => editor?.interrupt(), { flush: 'sync' });

watch(
  () => props.highlightedDocument,
  (document) => setHoveredKey(document ? documentKey(document) : null)
);

onMounted(() => {
  let created: MapLibreMap;
  try {
    created = new MapLibreMap({
      container: mapElementEl.value!,
      // at most 2 device pixels per CSS pixel: the 3x screens of phones would ask 2.25 times the tiles and fill rate
      pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      style: style(),
      minZoom: -1,
      maxZoom: MAX_ZOOM,
      // the markers are shown at once, as the rest
      fadeDuration: 0,
      attributionControl: false,
      // see updateRotation; in 3D, the right button or Ctrl + drag also tilts the view, as the 3D view did before it moved
      // into this map
      dragRotate: false,
      touchPitch: false,
      clickTolerance: CLICK_TOLERANCE,
      boxZoom: { boxZoomEnd: onBoxZoomEnd },
    });
  } catch {
    // no WebGL 2: no map
    return;
  }
  map = created;
  vectorShown = null;
  loaded = new Promise((resolve) => created.once('load', () => resolve()));
  updateRotation();
  // a CampTopo asked for by the URL or kept on this device: its style fetched while the map loads
  showVectorMap();

  // a bottom corner of MapLibre stacks its controls upwards, in the order they are added: the legend of the slopes at the
  // bottom, then the scale
  const legend = slopesLegend.value;
  if (legend) created.addControl({ onAdd: () => legend, onRemove: () => undefined }, 'bottom-right');
  created.addControl(new ScaleControl(), 'bottom-right');
  keepClearOfCorner(created);
  created.on('rotate', () => (bearing.value = created.getBearing()));
  created.on('load', () => {
    showLayers();
    drawUserTracks();
    updateEditor();
    loadProtectionAreas();
    // the overlays asked for by the URL
    updateDensityOverlays();
    updateWaypointsOverlay();
    mapZoom.value = created.getZoom();
    emit('zoom', created.getZoom());
    notifyLoaded(created);
  });
  created.on('moveend', (event) => {
    // a turn of the trackpad during a zoom, which ends the move itself (trackpad-rotation.ts)
    if ((event as { duringZoom?: boolean }).duringZoom) return;
    updateViewPlace();
    // in 3D, the box of what is seen, not too far from the center; not that of the flyover, which moves at each frame
    if (!flyoverFrom) sendBoundsToUrl();
    mapZoom.value = created.getZoom();
    emit('zoom', created.getZoom());
    if (is3d.value) {
      // the page that edits the geometry follows the view
      if (editor) emitMoveEvent();
      return;
    }
    updateEditMapLink();
    emitMoveEvent();
    loadProtectionAreas();
  });
  created.on('mousemove', dispatchHover);
  created.on('mouseout', onPointerOut);
  // it must not catch the pointer either
  protectionTooltipMarker = new Marker({ element: protectionTooltipEl.value!, anchor: 'bottom', offset: [0, -12] });
  if (showDensityOverlays.value) {
    // it must not catch the pointer, or hovering the track would hide it
    trackTooltipMarker = new Marker({ element: trackTooltipEl.value!, anchor: 'bottom', offset: [0, -12] });
    created.on('moveend', debounce(updateDensityOverlays, DENSITY_FETCH_DEBOUNCE));
  }
  if (showWaypointsOverlay.value && !pageWaypoints)
    created.on('moveend', debounce(updateWaypointsOverlay, DENSITY_FETCH_DEBOUNCE));
  // moved by the user (a move by code has no original event, the place search and the geolocation say it themselves):
  // the results that come later do not move it back
  created.on('movestart', (event) => {
    movedByUser = !!event.originalEvent;
    if (event.originalEvent) {
      shownPeak = null;
      fitOnFirstDocuments = false;
      automaticBbox = false;
      if (!filterDocumentsWithMap.value && filterControlShown.value) mapMovedAway.value = true;
      if (followingPosition.value === 'centred') followingPosition.value = 'moved';
      userMoved = true;
    }
  });
  created.on('zoom', sizePositionAccuracy);
  created.on('move', () => followingPosition.value === 'moved' && drawPositionLine());
  created.on('click', onMapClick);
  // the pointer did not move at all (also fired by Escape during a drag, which cancels it)
  created.on('boxzoomcancel', ({ originalEvent }) => {
    if (originalEvent instanceof MouseEvent) onShiftClick(originalEvent);
  });
  created.on('dblclick', () => clearTimeout(tapTimeout));

  drawDocumentMarkers();
  if (isFiniteExtent(linkExtent)) {
    if (filterDocumentsWithMap.value) {
      lastFramedExtent = rounded(linkExtent);
      framedByLink = true;
    }
    const camera = created.cameraForBounds(extentToLonLat(linkExtent), { padding: 0 });
    if (camera) created.jumpTo(camera);
  } else if (props.initialExtent) {
    fit(props.initialExtent);
  } else {
    // no document yet (a search still loading): the map fits its first results, the areas and waypoints of the search
    // excepted, which the map already fits
    fitOnFirstDocuments = !props.documents?.length && !route.query.a && !route.query.w;
    fitMapToDocuments(true);
  }
  updateViewPlace();
  updateEditMapLink();

  stopListenFullscreen = listenFullscreen(onFullscreenChange);
  document.addEventListener('click', onSheetOutsideClick);
  window.addEventListener('resize', placeSheet);
  // scrolling the page past the map does not zoom or pan it; nothing to scroll in full screen
  stopScrollPassthrough = scrollPassthrough(
    mapElementEl.value!,
    rootElementEl.value!,
    () => !isFullscreen.value && !flyover.value
  );
  // the flyover has its own camera
  stopTrackpadRotation = trackpadRotation(created, () => canRotate() && !flyover.value);
  bus.on('elevation_profile', onElevationProfile);
  if (props.followPosition && props.showCenterOnGeolocation) void watchPositionPermission();
  resizeObserver.observe(rootElementEl.value!);
});

onBeforeUnmount(() => {
  // the page left while the map was in full screen (a peak of the panorama clicked); not listened to: no map to fit
  stopListenFullscreen?.();
  const inFullscreen = fullscreenElement();
  cancelFullscreen(rootElementEl.value!);
  if (inFullscreen?.contains(rootElementEl.value!)) void exitFullscreen();
  flyoverFrom = null;
  DENSITY_TYPES.forEach(cancelDensityRequest);
  waypointsRequest?.abort();
  resizeObserver.disconnect();
  clearTimeout(resizeTimer);
  clearTimeout(tapTimeout);
  stopFollowSheet?.();
  stopRevealMap?.();
  clearTimeout(sheetTimeout);
  document.removeEventListener('click', onSheetOutsideClick);
  window.removeEventListener('resize', placeSheet);
  showLayerSwitcher.value = false;
  stopScrollPassthrough?.();
  stopScrollPassthrough = null;
  stopTrackpadRotation?.();
  stopTrackpadRotation = null;
  bus.off('elevation_profile', onElevationProfile);
  removeTrackTimes();
  stopFollowingPosition();
  flightLayers?.remove();
  flightLayers = null;
  editor?.destroy();
  editor = null;
  map?.remove();
  map = null;
});

// what the pages use
defineExpose({
  fitLonLat,
  fitMapToDocuments,
  isMovedByUser: () => userMoved,
  highlightOverlayTrack,
  showProtectionAreas,
  // the sheet of a route, an outing or a waypoint of the page's lists
  openSheet: openDocumentSheet,
  closeSheet,
  getExtent,
  highlightStop,
  goAndZoomOnStop,
  recenterOnDocuments,
  resetStopStyles,
  // after the size of the map changed
  resize: () => map?.resize(),
  // for the owner of the map (map-extension.ts): the map, once loaded (the `loaded` event), and its handlers of the clicks
  // and hovers, before the map's own documents ones if it has a lower priority; it returns the function that removes it
  getMap: () => map,
  addPointerHandler,
});
</script>

<style scoped>
@import '@/assets/css/media.css';

.c2c-map {
  position: relative;
  width: 100%;
  height: 100%;
}

.c2c-map-canvas {
  width: 100%;
  height: 100%;
  /* MapLibre sets a 12px font on its map: the page's one, so that the controls placed in em (the scale) are where
     they are with the others */
  font: inherit;
}

/* the cursor over what is under the pointer (pointerCursor), not while dragging the map */
.c2c-map--cursor-crosshair :deep(.maplibregl-canvas-container.maplibregl-interactive:not(:active)) {
  cursor: crosshair;
}

.c2c-map--cursor-pointer :deep(.maplibregl-canvas-container.maplibregl-interactive:not(:active)) {
  cursor: pointer;
}

/* while the page scrolls, a touch on the map scrolls the page (see scroll-passthrough.ts): MapLibre's own touch-action
   (none) is on its canvas and its container */
.c2c-map.page-scrolling :deep(.maplibregl-canvas-container),
.c2c-map.page-scrolling :deep(.maplibregl-canvas) {
  touch-action: pan-x pan-y !important;
}

/* without a network: just above the layer switcher button, which it opens, where the 3D button is (not offered
   offline); the bottom row has the scale, which a narrow map widens to its left */
.c2c-map-offline-chip {
  bottom: calc(1em + var(--map-button-size) + var(--map-inset-bottom));
  left: 0.5em;

  button {
    width: auto;
    padding: 0 0.6em;
    gap: 0.35em;
    background: var(--c2c-yellow);
    color: var(--c2c-black);
    font-size: 0.8rem;
    white-space: nowrap;
  }
}

/* at the top of the layer switcher: what each base layer shows without a network */
.c2c-map-offline-status {
  margin-bottom: 0.5em;
  padding: 0.4em 0.5em;
  border-radius: 4px;
  background: var(--c2c-yellow);
  color: var(--c2c-black);
  font-size: 0.8rem;

  /* its bold names too, in the dark theme */
  strong {
    color: inherit;
  }

  p {
    margin: 0;
  }
}

.c2c-map-compass-needle {
  display: block;
  width: 0.55em;
  height: 1.1em;
  margin: auto;
  /* the tips of a turned needle are not cut */
  overflow: visible;
}

.c2c-map-compass-north {
  fill: var(--c2c-red);
  /* a white edge: red alone hardly shows on the blue of the button */
  stroke: var(--ol-subtle-foreground-color);
  stroke-width: 1;
  stroke-linejoin: round;
}

.c2c-map-compass-south {
  fill: var(--ol-subtle-foreground-color);
}

/* following the position: a white border, dashed once the map was moved by hand; no focus outline after a tap, which
   would thicken it (the keyboard keeps it) */
.ol-control-center-on-geolocation button:is(.c2c-map-position-centred, .c2c-map-position-waiting) {
  border: 2px solid white;
}

.ol-control-center-on-geolocation button.c2c-map-position-moved {
  border: 2px dashed white;
}

.ol-control-center-on-geolocation button:focus:not(:focus-visible) {
  outline: none;
}

/* the position, and the camera view under it */
.c2c-map-locate,
.c2c-map-camera {
  position: relative;
  pointer-events: auto;

  > .ol-control {
    position: relative;
  }
}

/* above the map, under the buttons; it catches no pointer */
.c2c-map-position-line {
  position: absolute;
  inset: 0;
  overflow: hidden;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 1;

  line {
    stroke: rgba(0, 60, 136, 0.8);
    stroke-width: 1.5px;
    stroke-dasharray: 4 3;
  }

  circle {
    fill: rgba(0, 60, 136, 0.8);
  }
}

/* written like the scale, a white halo around it */
.c2c-map-position-distance {
  position: absolute;
  z-index: 1;
  color: #333333;
  font-family: 'Helvetica Neue', Arial, Helvetica, sans-serif;
  font-size: 10px;
  line-height: 1.3;
  white-space: nowrap;
  text-shadow:
    0 0 2px white,
    0 0 2px white,
    0 0 3px white;
  pointer-events: none;
}

/* the location refused: the icon crossed out */
.ol-control-center-on-geolocation button.c2c-map-position-blocked {
  position: relative;

  &::after {
    content: '';
    position: absolute;
    top: 50%;
    left: 15%;
    width: 70%;
    height: 2px;
    background: white;
    box-shadow: 0 0 0 1px rgba(0, 60, 136, 0.9);
    transform: rotate(-45deg);
  }
}

.ol-control-center-on-geolocation button.c2c-map-position-waiting svg {
  animation: c2c-map-position-blink 1s ease-in-out infinite alternate;
}

@keyframes c2c-map-position-blink {
  to {
    opacity: 0.3;
  }
}

/* waiting for the position, without blinking for a user who asked for less motion */
@media (prefers-reduced-motion: reduce) {
  .ol-control-center-on-geolocation button.c2c-map-position-waiting svg {
    animation: none;
    opacity: 0.5;
  }
}

/* the markers are outside the template: not scoped */
:global(.c2c-map-position) {
  display: grid;
  place-items: center;
  pointer-events: none;
}

:global(.c2c-map-position > *) {
  grid-area: 1 / 1;
  border-radius: 50%;
}

:global(.c2c-map-position-accuracy) {
  background: rgba(0, 60, 136, 0.15);
  border: 1px solid rgba(0, 60, 136, 0.4);
}

:global(.c2c-map-position-heading) {
  display: none;
  overflow: visible;
  fill: rgba(0, 60, 136, 0.6);
  stroke: white;
  stroke-width: 1px;
  stroke-linejoin: round;
  filter: drop-shadow(0 0 1px rgba(0, 0, 0, 0.5));
}

:global(.c2c-map-position.with-heading .c2c-map-position-heading) {
  display: block;
}

:global(.c2c-map-position-dot) {
  width: 16px;
  height: 16px;
  /* the blue of the map buttons */
  background: rgba(0, 60, 136, 0.6);
  border: 1.5px solid white;
  box-shadow: 0 0 3px rgba(0, 0, 0, 0.5);
}

/* the layer panel (layerPanelForm): sections of tiles wrapped in rows, as wide as --layer-columns tiles at most, as
   high as its tiles, scrolled when there is less room. Room for a scrollbar is added with some to spare, so that it
   takes no column: at the exact width, Safari wraps and unwraps the last tile of each row as the pointer moves (less
   than a tile to spare never adds a column); teleported over the page, where the styles of the map don't apply */
.ol-control-layer-switcher {
  --layer-columns: 4;
  /* n tiles of 78px, n - 1 gaps of 8px, 2 paddings of 10px, and 17px for the scrollbar (the widest of the desktops) */
  --layer-panel-width: calc(var(--layer-columns) * 86px - 8px + 20px + 17px);
  --layer-panel-background: rgb(0, 59, 136, 0.8);
  /* the fills of the chips (OverlayChip) and of the tiles (CampTopoTile, HiddenLayersTile): white veils on the blue of
     the panel, the same on both themes; the embedded panel sets its own */
  --overlay-chip-background: rgba(255, 255, 255, 0.1);
  --overlay-chip-background-hover: rgba(255, 255, 255, 0.2);
  --overlay-chip-background-selected: rgba(255, 255, 255, 0.22);
  --layer-tile-background: rgba(255, 255, 255, 0.18);
  --layer-tile-background-hover: rgba(255, 255, 255, 0.3);

  position: absolute;
  z-index: 5;
  display: flex;
  flex-direction: column;
  max-height: 100%;
  color: white;
  background-color: var(--layer-panel-background);

  &:focus {
    outline: none;
  }
}

.ol-control-layer-switcher--drawer-left {
  left: 0;
  bottom: 0;
  width: max-content;
  max-width: var(--layer-panel-width);

  /* wider rather than scrolled in a low map (a phone on its side) */
  &.ol-control-layer-switcher--low {
    max-width: 70%;
  }
}

.ol-control-layer-switcher--drawer-bottom {
  left: 0;
  right: 0;
  bottom: 0;

  /* on a phone, part of the map left in sight above it */
  @media (--c2c-phone) {
    max-height: 75%;
  }
}

/* the page not dimmed: the layers chosen seen on the map */
.ol-control-layer-switcher-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1500;
}

/* on the right of the map, in the window: over the map when there is no room for it */
.ol-control-layer-switcher--modal {
  --layer-panel-background: rgb(0, 59, 136);

  position: fixed;
  z-index: 1500;
  top: 50%;
  left: clamp(1rem, var(--map-right) + 1rem, 100% - 1rem - var(--layer-panel-width));
  transform: translateY(-50%);
  width: var(--layer-panel-width);
  max-width: calc(100% - 2rem);
  max-height: calc(100% - 2rem);
  border-radius: var(--c2c-floating-radius);
  box-shadow: var(--c2c-floating-shadow);

  /* wider rather than scrolled in a low window */
  @media (max-height: 760px) {
    --layer-columns: 7;
  }
}

/* translucent, the map seen under it; on a phone a panel at the bottom of the window, the map above it (revealMap) */
.ol-control-layer-switcher--fullscreen {
  --layer-panel-background: rgb(0, 59, 136, 0.55);

  position: fixed;
  z-index: 1500;
  inset: 0;

  @media (--c2c-phone) {
    top: auto;
    max-height: 75%;
  }

  .ol-control-layer-switcher-title,
  header {
    backdrop-filter: blur(6px);
  }

  .ol-control-layer-switcher-layers :deep(.layer-group) {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
    justify-items: center;
  }

  /* the tile of CampTopo is as wide as two */
  .ol-control-layer-switcher-layers .camptopo-tile {
    grid-column: span 2;
  }
}

/* in the page of its owner (layerPanelTarget): its colours and its width, no drawer; the page scrolls it */
.ol-control-layer-switcher--embedded {
  --layer-panel-background: transparent;
  --layer-button-selected-color: var(--c2c-primary);
  /* darkened as over the map, a tile would stand out on the page instead of receding */
  --layer-button-outside-filter: grayscale(100%) contrast(45%) brightness(115%);
  --overlay-chip-background: var(--c2c-hover-background);
  --overlay-chip-background-hover: var(--c2c-grey-lighter);
  --overlay-chip-background-selected: var(--c2c-primary-light);
  --layer-tile-background: var(--c2c-hover-background);
  --layer-tile-background-hover: var(--c2c-grey-lighter);

  position: static;
  max-height: none;
  color: var(--c2c-text);

  .ol-control-layer-switcher-layers {
    overflow-y: visible;
    padding: 0;
  }
}

.ol-control-layer-switcher-title {
  padding: 0.6em 10px;
  font-size: 1.1em;
  font-weight: bold;
  border-bottom: 1px solid rgba(255, 255, 255, 0.3);
}

.ol-control-layer-switcher-layers {
  min-height: 0;
  overflow-y: auto;
  scrollbar-gutter: stable;
  /* room under the tiles for the close button */
  padding: 0 10px 60px;

  header {
    padding: 0.5em 0 0.3em;
    font-weight: bold;
  }

  :deep(.layer-group) {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  :deep(.layer-button) {
    margin: 0;
  }
}

/* the sections of the owner of the map (the layer-sections slot) look like the map's own */
.ol-control-layer-switcher-layers :slotted(header) {
  padding: 0.5em 0 0.3em;
  font-weight: bold;
}

.overlay-group {
  /* as many chips per row as fit, sharing the width: two in the narrow panel, one when it is narrower than two chips,
     three or more in the wide one (the drawer over the width of a small window). The columns are counted from their
     smallest width: with a largest width in the range, auto-fill counts those and leaves a single column */
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 120px), 1fr));
  gap: 8px;
  /* room for the check badges */
  padding: 4px 4px 0 0;

  /* the legend of the ski routes, a text: across the panel, once opened behind the gear of its chip */
  :deep(.overlay-chip:has(.winter-route-legend)) {
    grid-column: 1 / -1;
  }
}

.overlay-group-filters {
  grid-column: 1 / -1;
}

.ol-control-layer-switcher-layers :slotted(.layer-group) {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

/* in one column (a phone), the base maps and the slopes each in a row scrolled sideways: less height, more map. Not in
   a drawer on the left, which is as narrow as its tiles */
@media (--c2c-phone) {
  :is(
      .ol-control-layer-switcher--drawer-bottom,
      .ol-control-layer-switcher--fullscreen,
      .ol-control-layer-switcher--embedded
    )
    .ol-control-layer-switcher-layers
    :deep(.layer-group--row) {
    display: flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-snap-type: x proximity;
    /* the arrows of LayerRow tell there is more */
    scrollbar-width: none;
  }

  :is(
      .ol-control-layer-switcher--drawer-bottom,
      .ol-control-layer-switcher--fullscreen,
      .ol-control-layer-switcher--embedded
    )
    .ol-control-layer-switcher-layers
    :deep(.layer-group--row::-webkit-scrollbar) {
    display: none;
  }

  :is(
      .ol-control-layer-switcher--drawer-bottom,
      .ol-control-layer-switcher--fullscreen,
      .ol-control-layer-switcher--embedded
    )
    .ol-control-layer-switcher-layers
    :deep(.layer-group--row > *) {
    flex: none;
    scroll-snap-align: start;
  }
}

/* the headings in sight while scrolling */
.ol-control-layer-switcher--modal header,
.ol-control-layer-switcher--fullscreen header {
  position: sticky;
  top: 0;
  z-index: 1;
  background-color: var(--layer-panel-background);
}

/* but that of the offline status: on its yellow, not on the blue of the panel */
.c2c-map-offline-status header {
  position: static;
  background: none;
  font-weight: bold;
}

/* at the place of the layers button, big enough for a finger */
button.ol-control-layer-switcher-close {
  position: absolute;
  left: 0.5em;
  bottom: calc(0.5em + var(--map-inset-bottom, 0px));
  z-index: 2;
  width: 44px;
  height: 44px;
  padding: 0;
  font-size: 1.2em;
  color: white;
  background-color: rgb(0, 59, 136);
  border: 2px solid white;
  border-radius: 50%;
  cursor: pointer;
}

/* the grey map toggle at the right of the Base layer heading */
.grey-map-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.3em;

  .grey-map-toggle {
    font-weight: normal;
    font-size: 0.85em;
    white-space: nowrap;
    cursor: pointer;
  }
}

/* in the bottom-right corner of MapLibre, above the scale (map-controls.css): the width follows the screen */
.c2c-map-slopes-legend.maplibregl-ctrl {
  box-sizing: content-box;
  width: 200px;
  /* the bar and the scale over it end at the same place; some room above, none under it (the corner box has its own
     padding) */
  margin: 5px 1px 0;
  padding: 0;
  float: right;
  font-size: 10px;
  line-height: 1;
  color: #333333;
}

/* a narrow map (the phone breakpoint, whatever the page): a shorter bar, and 30°, 45° and 60° only */
.c2c-map--narrow .c2c-map-slopes-legend.maplibregl-ctrl {
  width: 150px;
}

.c2c-map-slopes-ramp {
  height: 8px;
  /* outside the bar, so that the gradient spans the same width as the scale under it */
  box-shadow: 0 0 0 1px #666666;
}

.c2c-map-slopes-scale {
  position: relative;
  height: 16px;
}

.c2c-map-slopes-tick {
  position: absolute;
  top: 1px;
  height: 3px;
  margin-left: -0.5px;
  border-left: 1px solid #666666;

  &.c2c-map-slopes-tick--major {
    height: 5px;
  }
}

/* centered under its tick, the first and the last kept inside the bar */
.c2c-map-slopes-label {
  position: absolute;
  top: 6px;
  left: 0;
  transform: translateX(-50%);
  white-space: nowrap;
}

/* every 10° on a wide map, 30°, 45° and 60° on a narrow one */
.c2c-map-slopes-label--narrow,
.c2c-map--narrow .c2c-map-slopes-label--wide {
  display: none;
}

.c2c-map--narrow .c2c-map-slopes-label--narrow {
  display: block;
}

.c2c-map-slopes-tick:first-child .c2c-map-slopes-label {
  transform: none;
}

.c2c-map-slopes-tick:last-child .c2c-map-slopes-label {
  transform: translateX(-100%);
}

/* the layer thumbnails are cropped to the button */
:deep(.layer-button) {
  background-size: cover;
}

.ol-control-layer-switcher-button {
  bottom: calc(0.5em + var(--map-inset-bottom));
  left: 0.5em;
}

/* above the 3D button, and above the play button when there is one */
.c2c-map-panorama {
  position: absolute;
  bottom: calc(1.5em + 2 * var(--map-button-size) + var(--map-inset-bottom));
  left: 0.5em;

  > .ol-control {
    position: relative;
  }
}

.c2c-map-panorama--above-play {
  bottom: calc(2em + 3 * var(--map-button-size) + var(--map-inset-bottom));
}

.ol-control-3d {
  bottom: calc(1em + var(--map-button-size) + var(--map-inset-bottom));
  left: 0.5em;

  /* a button of the same size as the others, with a smaller text so that two letters fit */
  span {
    font-size: 0.7em;
    font-weight: bold;
  }
}

/* above the 3D button, as far from the bottom in full screen on a phone */
.ol-control-play {
  bottom: calc(1.5em + 2 * var(--map-button-size) + var(--map-inset-bottom));
  left: 0.5em;

  /* the triangle drawn in outline, not filled (the regular icons have no play) */
  :deep(.fa-play) {
    overflow: visible;

    path {
      fill: none;
      stroke: currentColor;
      stroke-width: 48;
      stroke-linejoin: round;
    }
  }
}

/* the flyover: its own controls only, the credits kept (the scale with its box: else a dot of its padding is left); no
   marker (waypoints, images) */
.c2c-map--flyover > .ol-control:not(.ol-attribution),
.c2c-map--flyover > .c2c-map-controls-top-left,
.c2c-map--flyover :deep(.maplibregl-ctrl-bottom-right),
.c2c-map--flyover :deep(.maplibregl-marker) {
  display: none !important;
}

.ol-control-use-map-as-filter {
  top: calc(0.5em + var(--map-inset-top));
  left: calc(1em + var(--map-button-size));
  /* one line, as tall as the switch of the map, its text cut short rather than wrapped over the controls below it */
  display: flex;
  align-items: center;
  box-sizing: border-box;
  height: var(--map-filter-switch-height);
  max-width: calc(100% - 1em - var(--map-button-size) - 0.5em);
  padding: 0 2px;
  background: rgba(255, 255, 255, 0.8);
  label {
    min-width: 0;
    white-space: nowrap;

    /* the text shrinks and is cut, not the label: its ::before is the toggle */
    > span {
      display: block;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  .is-info:checked + label::before {
    background-color: rgba(0, 60, 136, 0.6);
  }
}

/* on a phone, the filter is told under the filters of the page (DocumentsView.vue): in the flow, plain, no card. Declared after
   the base rule, with a higher specificity: the base one would keep its white background. The call keeps its card */
.ol-control-use-map-as-filter.ol-control-use-map-as-filter--in-page {
  position: static;
  display: inline-flex;
  max-width: 100%;
  height: auto;
  padding: 0;
  background: none;
}

.map-extent-label {
  margin-top: 0.4rem;
}

/* the map moved while its filter was off: the switch asks for a click, in a bigger text on a plain card */
.ol-control-use-map-as-filter.ol-control-use-map-as-filter--call {
  padding: 0.3em 0.7em 0.3em 0.4em;
  border: 2px solid #f93;
  border-radius: var(--c2c-floating-radius);
  background: #fff;
  box-shadow: var(--c2c-floating-shadow);
  height: var(--map-filter-switch-height);
  box-sizing: border-box;
  display: flex;
  align-items: center;

  label {
    min-width: 0;
    font-size: 1rem;
    font-weight: 700;
    color: #b85c00;
    white-space: nowrap;
  }

  .is-info:checked + label::before {
    background-color: #f93;
  }
}

/* the dark theme: the card and the control are dark, the text a light orange (the dark one of the light theme is too dim) */
@media screen {
  html[data-theme='dark'] .ol-control-use-map-as-filter {
    background: rgba(34, 34, 34, 0.85);
  }

  /* the checked track is a translucent navy (rgba(0, 60, 136, 0.6)): lost on the dark card. The info blue, as on the other switches */
  html[data-theme='dark']
    .ol-control-use-map-as-filter:not(.ol-control-use-map-as-filter--call)
    .is-info:checked
    + label::before {
    background-color: var(--c2c-info);
  }

  html[data-theme='dark'] .ol-control-use-map-as-filter.ol-control-use-map-as-filter--call {
    border-color: #f93;
    background: rgb(34, 34, 34);

    label {
      color: #ffb366;
    }
  }
}

/* the switch is one line, as tall as --map-filter-switch-height (the card of the sync call is taller): the search of the
   place and its propositions go under it, whichever of the two is shown */
.c2c-map--sync-call {
  --map-filter-switch-height: 2.5rem;
}

.c2c-map--filter-switch .ol-control-recenter-on {
  top: calc(0.5em + var(--map-filter-switch-height) + 0.5em + var(--map-inset-top));
}

.c2c-map--filter-switch .ol-control-recenter-on-propositions {
  top: calc(0.5em + var(--map-filter-switch-height) + 0.5em + 22px + var(--map-inset-top));
}

.ol-control-recenter-on {
  top: calc(35px + var(--map-inset-top));
  left: calc(1em + var(--map-button-size));
  width: var(--map-search-width);
  opacity: 0.8;

  input {
    width: 100%;
    border-radius: 4px;
    border-style: none;
  }
}

.ol-control-recenter-on_on-top {
  top: calc(0.5em + var(--map-inset-top));
}

.ol-control-recenter-on-propositions {
  top: calc(57px + var(--map-inset-top));
  left: calc(1em + var(--map-button-size));
  background: var(--app-surface);
  color: var(--c2c-text);
  padding: 5px;

  li:hover {
    background: var(--c2c-hover-background);
    cursor: pointer;
  }
}

.ol-control-recenter-on-propositions_on-top {
  top: calc(27px + var(--map-inset-top));
}

/* the hint of the "Waypoints" overlay (zoom in), at the bottom, out of the way of the controls; the map stays usable
   under it */
.c2c-map-hint {
  position: absolute;
  bottom: calc(0.5em + var(--map-inset-bottom));
  left: 50%;
  transform: translateX(-50%);
  z-index: 2;
  max-width: calc(100% - 2 * var(--map-button-size) - 3em);
  padding: 0.25rem 0.75rem;
  border-radius: 4px;
  background: var(--app-surface);
  color: var(--c2c-text);
  box-shadow: var(--c2c-tooltip-shadow);
  font-size: 0.9rem;
  text-align: center;
  pointer-events: none;
}

/* the credits, right over the corner of the scale and of the legend */
.c2c-map-controls-above {
  position: absolute;
  right: 0.5em;
  bottom: calc(1em + 1px + var(--map-corner-height, 0px) + var(--map-inset-bottom));
  max-width: calc(100% - 1em);
  display: flex;
  justify-content: flex-end;
  /* the map beside it stays the map */
  pointer-events: none;

  > .ol-control {
    position: relative;
    inset: auto;
    pointer-events: auto;
  }
}

.ol-track-tooltip {
  /* over the controls of the map */
  z-index: 3;
  display: flex;
  flex-direction: column;
  width: max-content;
  max-width: 320px;

  .track-meta {
    color: var(--app-text-muted);
    font-size: 0.85em;
  }
}

.protection-tooltip-color {
  display: inline-block;
  width: 0.7em;
  height: 0.7em;
  margin-right: 0.25em;
  border: 1px solid rgb(128, 42, 66);
  border-radius: 2px;
  opacity: 0.8;
}

.ol-track-panel {
  .track-panel-link {
    align-self: flex-start;
    padding: 0;
    border: 0;
    background: none;
    color: var(--c2c-primary-text);
    font: inherit;
    font-size: 0.9rem;
    cursor: pointer;

    &:hover {
      text-decoration: underline;
    }
  }

  .track-panel-heading {
    margin: 0;
    padding-top: 0.75rem;
    border-top: 1px solid var(--c2c-grey-lighter);
    font-size: 1.1rem;
    font-weight: 700;
  }

  /* below a low map, the page scrolls: not under the navigation */
  &.is-below .track-panel-heading {
    scroll-margin-top: var(--c2c-navbar-height);
  }

  .track-panel-truncated {
    margin: 0;
    color: var(--c2c-grey-darker);
    font-size: 0.9rem;
  }

  ul {
    margin: 0 -1rem;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.6em;
    padding: 6px 1rem;

    &:hover {
      background: var(--c2c-hover-background);
    }

    & + li {
      border-top: 1px solid var(--c2c-grey-lightest);
    }
  }

  .track-swatch {
    flex: none;
    width: 1.4em;
    height: 0.7em;
    border: 2px solid;
    border-radius: 4px;
  }

  .track-description {
    flex: 1;
    min-width: 0;
  }

  .track-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 0.7em;
    color: var(--app-text-muted);
    font-size: 0.85em;
  }
}

@media (pointer: coarse) {
  .ol-track-panel li {
    min-height: 44px;
  }
}

.c2c-map > .map-document-sheet {
  z-index: 3;
  /* more than the 30rem of a sheet on a large map */
  max-width: 37.5rem;
}

/* hanging below a low map, over what follows it: no handle, the corners and the shadow below. As high as its content:
   the page scrolls to the whole sheet, on a phone too, rather than the sheet scrolling in it (and keeping the page) */
.c2c-map > .map-document-sheet.is-below {
  top: 100%;
  bottom: auto;
  max-height: none;
  --sheet-padding-bottom: 0.9rem;
  border-radius: 0 0 var(--c2c-floating-radius) var(--c2c-floating-radius);
  box-shadow: var(--c2c-floating-shadow);

  :deep(.document-sheet-handle) {
    display: none;
  }

  :deep(.document-sheet-body) {
    overflow: visible;
  }

  :deep(.document-sheet-top) {
    touch-action: auto;
  }
}

/* docked at the bottom of the window, on a page that fills it: its height (placeSheet) leaves the map in sight */
.c2c-map > .map-document-sheet.is-docked {
  position: fixed;
  bottom: var(--c2c-bottom-bar-height);
  /* the tab bar of a phone has the safe area already */
  --sheet-padding-bottom: calc(max(0px, var(--c2c-safe-area-bottom) - var(--c2c-bottom-bar-height)) + 0.9rem);
}

/* the name of a highlighted document, on its right, as the labels of the map before (black with a 3px white halo),
   in the font of the site */
:deep(.c2c-map-label) {
  width: max-content;
  white-space: pre;
  color: black;
  font-size: 12px;
  pointer-events: none;
  text-shadow:
    -1.5px -1.5px 0 white,
    0 -1.5px 0 white,
    1.5px -1.5px 0 white,
    1.5px 0 0 white,
    1.5px 1.5px 0 white,
    0 1.5px 0 white,
    -1.5px 1.5px 0 white,
    -1.5px 0 0 white;

  &.c2c-map-label-large {
    font-size: 17px;
  }
}

/* the times of the track of an outing at its main points (track-times.ts): its times in black on a white halo, as the
   names of the documents, over a dot on the point; a callout over them on hover, or after a click (is-open). Hidden on
   a small map, where they would cover the track. HTML markers created outside the template: :deep */
:deep(.track-time) {
  display: none;
  /* over the markers of the waypoints, the pins of the 3D view: a summit or a car park is often at the same place */
  z-index: 1;
  flex-direction: column;
  align-items: center;
  cursor: pointer;

  .track-time-label {
    white-space: nowrap;
    color: black;
    font-size: 12px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
    text-shadow:
      -1.5px -1.5px 0 white,
      0 -1.5px 0 white,
      1.5px -1.5px 0 white,
      1.5px 0 0 white,
      1.5px 1.5px 0 white,
      0 1.5px 0 white,
      -1.5px 1.5px 0 white,
      -1.5px 0 0 white;
  }

  .track-time-dot {
    width: 8px;
    height: 8px;
    margin-top: 1px;
    border: 1.5px solid #404040;
    border-radius: 50%;
    background: white;
  }

  .track-time-callout {
    display: none;
    position: absolute;
    bottom: calc(100% + 6px);
    white-space: nowrap;
    pointer-events: auto;
    cursor: auto;

    &::after {
      content: '';
      position: absolute;
      left: 50%;
      bottom: -5px;
      margin-left: -5px;
      border: 5px solid transparent;
      border-bottom: 0;
      border-top-color: var(--app-surface, white);
    }
  }

  &:hover,
  &.is-open {
    z-index: 2;

    .track-time-callout {
      display: block;
    }

    .track-time-dot {
      border-color: red;
    }
  }
}

.c2c-map--track-times :deep(.track-time) {
  display: flex;
}

/* the document markers of the 3D view (map-3d-markers.ts): the look of the 2D ones, a translucent disc of their colour
   (set on the element) with a white icon of 60% of its diameter (--marker-size, --marker-icon-ratio), no ring; a
   waypoint smaller zoomed out (--waypoint-marker-scale, set on the map by C2cMap); bigger by a third with the name when
   hovered or highlighted. On a pin whose tip is the place (the marker is anchored at its bottom): in a tilted view a
   disc does not show which spot it marks. Created by MapLibre outside the template: :deep */
:deep(.map-3d-marker) {
  --marker-scale: 1;
  --marker-diameter: calc(var(--marker-size) * var(--marker-scale));

  display: flex;
  flex-direction: column;
  align-items: center;

  &.map-3d-marker-zoom-scaled {
    --marker-scale: var(--waypoint-marker-scale, 1);
  }

  .map-3d-marker-body {
    display: flex;
    align-items: center;
    justify-content: center;
    width: var(--marker-diameter);
    height: var(--marker-diameter);
    margin-bottom: calc(var(--marker-diameter) / 5);
    border-radius: 50% 50% 50% 0;
    transform: rotate(-45deg);
  }

  .map-3d-marker-icon {
    width: calc(var(--marker-diameter) * var(--marker-icon-ratio));
    height: calc(var(--marker-diameter) * var(--marker-icon-ratio));
    transform: rotate(45deg);
  }

  /* as the 2D label: 12px, black with a 3px white halo, no background, starting 20px right of the marker centre,
     wrapped around 30 characters */
  .map-3d-marker-label {
    display: none;
    position: absolute;
    top: calc((100% - var(--marker-diameter) / 5) / 2);
    left: calc(50% + 20px);
    width: max-content;
    max-width: 30ch;
    transform: translateY(-50%);
    color: black;
    font-size: 12px;
    text-shadow:
      -1.5px -1.5px 0 white,
      0 -1.5px 0 white,
      1.5px -1.5px 0 white,
      1.5px 0 0 white,
      1.5px 1.5px 0 white,
      0 1.5px 0 white,
      -1.5px 1.5px 0 white,
      -1.5px 0 0 white;
  }

  &:hover,
  &.is-highlighted {
    --marker-diameter: calc(var(--marker-size) * var(--marker-scale) * 4 / 3);

    z-index: 1;

    .map-3d-marker-label {
      display: block;
    }
  }
}

/* while editing, a marker does not leave the page: the clicks go to the map */
.c2c-map--editing :deep(.map-3d-marker) {
  pointer-events: none;
}

:deep(.map-3d-marker-link) {
  cursor: pointer;
}
</style>
