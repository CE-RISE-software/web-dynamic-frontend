<script setup>
import { isAuthenticated, username, keycloakLogout } from "../helpers/useKeycloak";
import IconUser from "~icons/material-symbols/logout-sharp";
</script>

<template>
  <!-- The white logo on the brand gradient is an approved pairing (guidelines p. 10). Blue ends up
       under the username so white text keeps 8.6:1; on the orange end it would be 2.3:1. -->
  <div class="px-1 py-2 flex bg-linear-to-r from-sunrise via-secondary via-45% to-primary text-white justify-between select-none overflow-hidden">
    <div class="ml-1"><img src="../assets/ce-rise-logo.svg" alt="" class="h-8" /></div>
    <div v-if="isAuthenticated" class="self-center flex gap-2 mr-1 text-sm">
      <div class="self-center flex gap-1">
        {{ username }}
      </div>
      <IconUser class="self-center text-lg cursor-pointer hover:opacity-75" @click="keycloakLogout" />
    </div>
  </div>
</template>

<style></style>
