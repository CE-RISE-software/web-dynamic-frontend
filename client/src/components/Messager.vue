<script setup>
import { ref, watch, onUnmounted, computed } from "vue";
import IconError from "~icons/uil/times-circle";
import IconSuccess from "~icons/uil/check-circle";
import IconLoading from "~icons/uil/spinner-alt";

const props = defineProps({
  status: {
    type: Object,
    required: false, // Now not required
    default: null
  }
});

defineOptions({ inheritAttrs: false });

const visible = ref(false);
const timer = ref(null);

const showStatus = computed(() => {
  if (!props.status) return false;
  if (props.status.silent) return false;
  return ["error", "success", "loading"].includes(props.status.type) && props.status.message;
});

function getDuration(type) {
  return type === "error" ? 6000 : 500;
}

watch(
  () => (props.status ? props.status.type + props.status.message : null),
  (val) => {
    if (!showStatus.value) return (visible.value = false);
    visible.value = true;
    if (props.status && props.status.type !== "loading") {
      if (timer.value) clearTimeout(timer.value);
      const duration = getDuration(props.status.type);
      timer.value = setTimeout(() => {
        visible.value = false;
        timer.value = null;
      }, duration);
    } else {
      if (timer.value) clearTimeout(timer.value);
      timer.value = null;
    }
  },
  { immediate: true }
);

onUnmounted(() => {
  if (timer.value) clearTimeout(timer.value);
});

const typeClass = (type) => {
  switch (type) {
    case "error":
      return "text-danger";
    case "success":
      return "text-success";
    case "loading":
      return "animate-spin text-secondary";
    default:
      return "";
  }
};

const iconComponent = (type) => {
  switch (type) {
    case "error":
      return IconError;
    case "success":
      return IconSuccess;
    case "loading":
      return IconLoading;
    default:
      return null;
  }
};
</script>

<template>
  <transition name="fade">
    <div class="flex gap-1 self-center" v-if="visible && showStatus" v-bind="$attrs">
      <div class="self-center text-center">{{ props.status.message }}</div>
      <div class="self-center">
        <component :is="iconComponent(props.status.type)" :style="{ width: '1.5em', height: '1.5em' }" class="self-center" v-if="iconComponent(props.status.type)" :class="[`${typeClass(props.status.type)}`]" />
      </div>
    </div>
  </transition>
</template>

<style scoped>
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
