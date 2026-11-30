<script setup>
import { ref, computed, watch, onMounted } from "vue";
import { QrcodeStream } from "vue-qrcode-reader";
import { useRouter } from "vue-router";
import Popup from "../../components/Popup.vue";
import IconLoading from "~icons/streamline-ultimate/loading-bold";

const props = defineProps({
  show: Boolean,
  data: {}
});

const router = useRouter();
const paused = ref(false);
const loading = ref(true);

const onCameraOn = () => {
  loading.value = false;
};

const onDetect = (result) => {
  paused.value = true;
  console.log("onDetect", result[0].rawValue);
  router.push({
    path: "/simpleproduct",
    query: { dpp: result[0].rawValue }
  });
};
</script>

<template>
  <Popup title="Scan QR code" :show="show" @on-close="$emit('on-close', false)">
    <div class=" ">
      <qrcode-stream :paused="paused" @detect="onDetect" @camera-on="onCameraOn" class=" ">
        <div v-if="loading" class="flex! justify-center items-center w-full h-full">
          <IconLoading class="animate-spin text-2xl" />
        </div>
      </qrcode-stream>
    </div>
  </Popup>
</template>
