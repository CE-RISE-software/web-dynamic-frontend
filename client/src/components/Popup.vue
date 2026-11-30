<script setup>
import { computed, onMounted, onUnmounted } from "vue";
import IconClose from "~icons/uil/times";
import Messager from "../components/Messager.vue";

const emit = defineEmits(["on-close"]);

const props = defineProps({
  show: Boolean,
  title: String,
  status: Object,
  // Stacking order for a popup opened on top of another. Set explicitly rather than relying on
  // DOM order, which is invisible and easy to break.
  layer: { type: Number, default: 0 }
});

const backdropZ = computed(() => 100 + props.layer * 20);
const panelZ = computed(() => 110 + props.layer * 20);

const onClose = () => {
  emit("on-close");
};

const handleKeydown = (event) => {
  if (event.key === "Escape") {
    emit("on-close"); // Emit the event when ESC is pressed
  }
};

onMounted(() => {
  window.addEventListener("keydown", handleKeydown);
});

onUnmounted(() => {
  window.removeEventListener("keydown", handleKeydown);
});
</script>

<script>
export default {
  inheritAttrs: false
};
</script>

<template>
  <div class="absolute top-0 bottom-0 left-0 right-0 bg-black/30" :style="{ zIndex: backdropZ }" @click.self="onClose" v-if="show">
    <div class="absolute top-1/2 left-1/2 p-4 border border-line rounded-xl flex flex-col gap-2 bg-gray-50 shadow -translate-x-1/2 -translate-y-1/2 min-w-96 text-base" :style="{ zIndex: panelZ }" v-bind="$attrs">
      <div class="select-none font-bold flex justify-between">
        <h2>{{ title }}</h2>
        <div class="flex items-center gap-2">
          <Messager class="font-normal" :status="status" />
          <icon-close class="self-center text-body hover:cursor-pointer hover:text-ink" @click="onClose" />
        </div>
      </div>
      <div class="border border-gray-300"></div>
      <div class="flex-1 min-h-0 overflow-hidden flex flex-col"><slot></slot></div>
    </div>
  </div>
</template>
