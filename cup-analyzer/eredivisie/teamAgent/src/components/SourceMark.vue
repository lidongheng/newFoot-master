<script setup>
defineProps({
  source: { type: String, default: '' },
});
</script>

<template>
  <span class="source-mark" tabindex="0" aria-label="数据来源">?
    <span class="source-tip" role="tooltip">{{ source }}</span>
  </span>
</template>

