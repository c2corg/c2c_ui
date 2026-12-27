<template>
  <a class="petzl-logo" href="https://fondation.petzl.com">
    <picture>
      <source srcset="@/assets/img/yeti/logo-fondation-petzl.webp" type="image/webp" />
      <source srcset="@/assets/img/yeti/logo-fondation-petzl.avif" type="image/avif" />
      <img
        src="@/assets/img/yeti/logo-fondation-petzl.jpg"
        alt="Fondation Petzl"
        width="90"
        height="73"
        loading="lazy"
      />
    </picture>
  </a>
</template>

<style scoped>
/* the logo is a black picture on white: its background disappears once multiplied, or inverted then screened on a dark
   box */
.petzl-logo {
  mix-blend-mode: multiply;
}

@media screen {
  html[data-theme='dark'] .petzl-logo {
    mix-blend-mode: screen;

    img {
      filter: invert(1);
    }
  }
}
</style>
