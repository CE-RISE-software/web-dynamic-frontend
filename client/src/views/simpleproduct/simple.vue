<script setup>
import { useRoute } from "vue-router";
import { useRouter } from "vue-router";

const route = useRoute();
const router = useRouter();
const dppId = route.query.dpp;
</script>

<template>
  <div class="w-full h-full flex flex-col justify-center items-center gap-6 p-8">
    <div v-if="dppId" class="text-center">
      <div class="text-body text-sm mb-2">Digital Product Passport</div>
      <div class="text-2xl font-mono font-bold text-ink border border-line bg-gray-50 rounded px-6 py-3">
        {{ dppId }}
      </div>
      <div class="text-body text-sm mt-4">DPP lookup coming soon — Circularise integration pending</div>
    </div>
    <div v-else class="text-body">No DPP ID provided.</div>
    <button class="button text-sm" @click="router.push('/')">← Back</button>
  </div>
</template>
