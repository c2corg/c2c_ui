<template>
  <ul class="password-requirements is-size-7 mb-4" aria-live="polite">
    <li class="is-italic" v-translate>Your password must contain:</li>
    <li v-for="rule of rules" :key="rule.key" :class="{ 'has-text-success': rule.ok, 'has-text-grey': !rule.ok }">
      <fa-icon :icon="rule.ok ? 'check' : ['far', 'circle']" fixed-width />
      {{ rule.label }}
      <span class="is-sr-only">{{ rule.ok ? $gettext('requirement met') : $gettext('requirement not met') }}</span>
    </li>
    <li v-if="pwned" class="pwned-password">
      <fa-icon icon="triangle-exclamation" fixed-width />
      <span v-translate>This password appears in data breaches: better choose another one.</span>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { useGlobalProperties } from '@/js/composables/global-properties';
import checkPasswordRules from '@/js/password-rules';
import isPasswordPwned from '@/js/pwned-password';

const props = defineProps({
  password: {
    type: String,
    default: '',
  },
});

const { $gettext } = useGlobalProperties();

// a warning only: a password of data breaches is accepted. Checked once the rules are met and the typing pauses
const PWNED_CHECK_DELAY_MS = 500;
const pwned = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;

watch(
  () => props.password,
  (password) => {
    clearTimeout(timer);
    pwned.value = false;
    const checks = checkPasswordRules(password);
    if (!Object.values(checks).every(Boolean)) {
      return;
    }
    timer = setTimeout(() => {
      void isPasswordPwned(password).then((result) => {
        // the answer of the password still typed only
        if (password === props.password) {
          pwned.value = result === true;
        }
      });
    }, PWNED_CHECK_DELAY_MS);
  },
  { immediate: true }
);

onBeforeUnmount(() => clearTimeout(timer));

const rules = computed(() => {
  const checks = checkPasswordRules(props.password);

  return [
    // literal string (not built from MINIMUM_PASSWORD_LENGTH) so it can be extracted for translation
    { key: 'length', ok: checks.length, label: $gettext('At least 12 characters') },
    { key: 'lower', ok: checks.lower, label: $gettext('A lowercase letter') },
    { key: 'upper', ok: checks.upper, label: $gettext('An uppercase letter') },
    { key: 'digit', ok: checks.digit, label: $gettext('A digit') },
    { key: 'special', ok: checks.special, label: $gettext('A special character (e.g. ! ? - _ @ #)') },
  ];
});
</script>

<style scoped>
.password-requirements {
  li {
    transition: color 0.15s;
  }

  /* the dark warning colour of Bulma (has-text-warning-dark is not in the vendored CSS): readable on white */
  .pwned-password {
    color: hsl(44deg 100% 29%);
  }
}
</style>
