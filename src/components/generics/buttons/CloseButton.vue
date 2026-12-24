<template>
  <!-- closes what floats over the page: a sheet, a popover, a panel, a modal -->
  <button type="button" class="close-button" :title="$gettext('Close')" :aria-label="$gettext('Close')">
    <fa-icon icon="xmark" />
  </button>
</template>

<style scoped>
/* large enough for a finger: the parent takes back with a negative margin the room it does not want around the cross */
.close-button {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 2.5rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  /* of the text around it, on a coloured surface too */
  color: inherit;
  font-size: 1.1rem;
  opacity: 0.75;
  cursor: pointer;

  &:hover {
    background: var(--app-hover);
    opacity: 1;
  }

  &:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: -2px;
    opacity: 1;
  }
}
</style>
