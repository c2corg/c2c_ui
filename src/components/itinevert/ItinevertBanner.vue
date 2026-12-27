<template>
  <section>
    <div class="banner-container">
      <div class="texts">
        <div class="subtitle" v-translate>
          Welcome to Itinévert, the tool for planning your outing using public transport.
        </div>
        <div class="desc">
          <span v-translate>
            This tool allows you to search for routes or access points accessible by public transport in mainland
            France.
          </span>
          <span v-translate>
            The destination can be a mountain range or a maximum travel time from your starting point.
          </span>
          <span v-translate>The results displayed take into account your departure date and time.</span>
        </div>
        <div class="desc">
          <translated-parts
            :message="
              $gettext(
                'If you see any improvements or missing lines, you can provide feedback via the links provided in %{message}.'
              )
            "
          >
            <template #message>
              <a
                target="_blank"
                href="https://forum.camptocamp.org/t/la-mobilite-douce-clef-en-main-debarque-sur-camptocamp/351137"
                >{{ $gettext('this message') }}</a
              >
            </template>
          </translated-parts>
        </div>
        <div>
          <p class="link-header" v-translate>Other tools can complement Itinévert:</p>
          <ul class="links">
            <li>
              <a
                target="_blank"
                href="https://www.camptocamp.org/articles/219828/fr/mobilite-douce-sur-camptocamp"
                v-translate
                >Sustainable mobility on Camptocamp
              </a>
            </li>
            <li>
              <a target="_blank" href="https://www.camptocamp.org/outings?owpt=true" v-translate
                >Outings using sustainable transportation on Camptocamp
              </a>
            </li>
            <li>
              <a target="_blank" href="https://hometosummit.vercel.app/" v-translate
                >Map of routes accessible by bike-train
              </a>
            </li>
            <!-- more links can be added here -->
          </ul>
        </div>
      </div>
      <div class="logos">
        <router-link :to="{ name: 'itinevert' }" class="menu-brand has-text-centered logo-itinevert">
          <img src="@/assets/img/logo_itinévert_orange.svg" alt="Itinévert" class="logo-itinevert-light" />
          <!-- the style shows one of them, not the script: the page prints in the light theme -->
          <img
            src="@/assets/img/logo_itinévert_orange-dark.svg"
            alt="Itinévert"
            class="logo-itinevert-dark"
            loading="lazy"
          />
        </router-link>
        <p class="petzl-header" v-translate>This device is supported by the Petzl Foundation</p>
        <a href="https://fondation.petzl.com" target="_blank" class="menu-brand has-text-centered logo-fondation-petzl">
          <img src="@/assets/img/yeti/logo-fondation-petzl.jpg" alt="Fondation Petzl" />
        </a>
      </div>
    </div>
  </section>
</template>

<style scoped>
@import '@/assets/css/media.css';

.banner-container {
  display: grid;
  grid-template-columns: 1fr 25%;
  align-items: start;
}

.link-header,
.petzl-header {
  font-weight: 600;
}

.petzl-header {
  padding-top: 16px;
  padding-bottom: 8px;
  text-align: center;
}

.logos {
  height: 100%;
  padding: 0.75rem;
}

.texts {
  padding: 0.75rem;
  padding-left: 0;
}

/* the logo is a black picture on white: its background disappears once multiplied, or inverted then screened on the dark
   box (as in YetiView and SeracView) */
.logo-fondation-petzl {
  display: block;
  position: relative;
  min-height: 35%;
  width: 100%;
  mix-blend-mode: multiply;
}

.logo-fondation-petzl img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.logo-itinevert {
  display: block;
  position: relative;
  min-height: 35%;
  width: 100%;
}

.logo-itinevert img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.desc {
  padding-bottom: 1rem;
}

.links {
  display: flex;
  flex-direction: column;
}

@media screen and (--c2c-max-tablet) {
  .subtitle {
    margin-top: 8px;
  }

  .banner-container {
    display: flex;
    flex-direction: column;
  }

  .logos {
    margin-right: auto;
    margin-left: auto;
  }

  .logo-itinevert {
    height: 50px;
    width: 100%;
  }

  .logo-fondation-petzl {
    height: 50px;
    width: 100%;
  }

  .logo-fondation-petzl img {
    display: block;
  }
}

.logo-itinevert .logo-itinevert-dark {
  display: none;
}

@media screen {
  html[data-theme='dark'] .logo-itinevert .logo-itinevert-light {
    display: none;
  }

  html[data-theme='dark'] .logo-itinevert .logo-itinevert-dark {
    display: block;
  }

  html[data-theme='dark'] .logo-fondation-petzl {
    mix-blend-mode: screen;

    img {
      filter: invert(1);
    }
  }
}
</style>
