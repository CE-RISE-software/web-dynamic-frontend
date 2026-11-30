<script setup>
import { ref } from "vue";
import { useRouter } from "vue-router";
import { isAuthenticated, authError, keycloakLogin } from "../../helpers/useKeycloak";
import IconQRScan from "~icons/material-symbols/qr-code";
import IconKeyboard from "~icons/material-symbols/keyboard-outline-rounded";
import Scanner from "./scanner.vue";

const router = useRouter();
const showQRScanner = ref(false);
const manualDppInput = ref("");

function onLogin() {
  if (isAuthenticated.value) {
    router.push({ path: "/products" });
  } else {
    keycloakLogin(window.location.origin + "/products");
  }
}

function onManualDppEnter() {
  if (!manualDppInput.value.trim()) return;
  const dpp = encodeURIComponent(manualDppInput.value.trim());
  if (isAuthenticated.value) {
    router.push({ path: "/simpleproduct", query: { dpp: manualDppInput.value.trim() } });
  } else {
    keycloakLogin(window.location.origin + "/simpleproduct?dpp=" + dpp);
  }
}
</script>

<template>
  <Scanner v-if="showQRScanner" :show="showQRScanner" @on-close="showQRScanner = false" />
  <div class="w-full h-full justify-center items-center flex flex-col gap-4">
    <!-- Auth error banner — shown when token exchange fails (e.g. CORS misconfiguration) -->
    <div v-if="authError" class="max-w-md w-full mx-4 bg-red-50 border border-red-300 text-red-800 rounded p-3 text-sm text-center">
      {{ authError }}
    </div>

    <div class="border border-line bg-gray-50 rounded p-4 flex gap-4 md:flex-row flex-col">
      <!--  SCAN -->
      <div class="flex flex-col gap-4 border-b md:border-r md:border-b-0 border-line md:pr-4 md:pb-0 pb-4">
        <div class="flex gap-1">
          <IconQRScan class="self-center text-xl" />
          <div class="hover:text-ink cursor-pointer" @click="showQRScanner = true">Scan QR code</div>
        </div>
        <div class="flex gap-1 flex-col">
          <div class="flex gap-1">
            <IconKeyboard class="self-center text-xl" />
            <div>Input DPP manually</div>
          </div>
          <div class="flex flex-col gap-1">
            <input v-model="manualDppInput" class="input text-sm" placeholder="864ASDF554SDFG62" @keyup.enter="onManualDppEnter" />
            <button class="button" @click="onManualDppEnter" :disabled="!manualDppInput.trim()">Scan</button>
          </div>
        </div>
      </div>

      <!-- LOGIN -->
      <div class="flex justify-center items-center"><button class="button" @click="onLogin">Login or register</button></div>
    </div>
  </div>
</template>
