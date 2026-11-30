<script setup>
const props = defineProps({
  color: {
    type: String,
    default: 'fill-gray-200'
  },
  text: {
    type: [String, Number],
    default: ''
  }
});
</script>

<template>
  <svg width="20" height="20" viewBox="0 0 20 20">
    <circle cx="10" cy="10" r="10" :class="color" />
    <text 
      v-if="text !== ''"
      x="10" 
      y="10" 
      text-anchor="middle" 
      dominant-baseline="central"
      class="text-[11px] font-bold fill-white"
    >
      {{ text }}
    </text>
  </svg>
</template>
