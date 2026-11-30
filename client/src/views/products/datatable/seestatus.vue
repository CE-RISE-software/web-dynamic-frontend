<script setup>
import { computed } from "vue";
import IconCircle from "~icons/ic/twotone-circle";

const props = defineProps({
  params: Object
});

const statusClasses = computed(() => {
  const status = props.params.value;
  if (status === "No Data") {
    return "bg-danger/65 text-white";
  } else if (status === "In Progress") {
    return "bg-pending text-white";
  } else if (status === "Ready") {
    return "bg-success text-white";
  }
  return "bg-gray-300 text-white";
});
</script>

<template>
  <div class="flex h-full p-1">
    <div class="rounded text-xs px-1 py-1 w-24 text-center flex items-center justify-center" :class="statusClasses">{{ props.params.value }}</div>
  </div>
</template>
