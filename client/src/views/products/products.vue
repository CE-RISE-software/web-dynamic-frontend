<script setup>
import { ref, onMounted, computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import DataTable from "../../components/DataTable.vue";

import { columns } from "./datatable/datatable.js";
import { useFetcher } from "../../composables/useFetcher.js";
import Scanner from "./scanner.vue";
import Edit from "./edit.vue";
import Product from "./product.vue";

import IconQRScan from "~icons/material-symbols/qr-code";
import IconAdd from "~icons/material-symbols/add-circle-outline";
import IconRefresh from "~icons/material-symbols/refresh";

const { status, get, post } = useFetcher();
const products = ref([]);
const catalogueLoading = ref(false);
const catalogueError = ref(false);
const cols = ref(columns);
const selectedProductGroup = ref("");
const minRepair = ref(0);
const minReuse = ref(0);
const minRemanufacture = ref(0);
const minRefurbish = ref(0);
const minRecycle = ref(0);
const searchText = ref("");
const showQRScanner = ref(false);
const showEditProduct = ref(false);
const editingProduct = ref(null);
// The open popup lives in the query string (?product=…&tab=…&calc=…), so a product, a tab or a
// calculator can be linked to directly. A link to a product the visitor cannot see opens nothing.
const route = useRoute();
const router = useRouter();
const setQuery = (q) => router.replace({ query: { ...route.query, ...q } });
const selectedProduct = computed(() => products.value.find((p) => p.product_id === route.query.product) ?? null);
const showProduct = computed(() => Boolean(selectedProduct.value));
const activeTab = computed({
  get: () => route.query.tab ?? "dpp-view",
  set: (tab) => setQuery({ tab, calc: undefined })
});
const activeCalc = computed({
  get: () => route.query.calc ?? null,
  set: (calc) => setQuery({ calc: calc ?? undefined })
});

const uniqueProductGroups = computed(() => {
  const groups = products.value.map((product) => product.product_group);
  return [...new Set(groups)].sort();
});

const filteredProducts = computed(() => {
  let filtered = products.value;

  if (selectedProductGroup.value) {
    filtered = filtered.filter((product) => product.product_group === selectedProductGroup.value);
  }

  const getScore = (product, label) => {
    const score = product.re_calculators?.find((c) => c.label === label)?.score ?? 0;
    return Math.round(score * 10); // Return as 0-10 integer
  };

  filtered = filtered.filter(
    (product) =>
      getScore(product, "Repairability") >= minRepair.value &&
      getScore(product, "Reusability") >= minReuse.value &&
      getScore(product, "Remanufacturability") >= minRemanufacture.value &&
      getScore(product, "Refurbishability") >= minRefurbish.value &&
      getScore(product, "Recyclability") >= minRecycle.value
  );

  if (searchText.value) {
    const search = searchText.value.toLowerCase();
    filtered = filtered.filter((product) =>
      [product.sn, product.name, product.product_group, product.manufacturer_name, product.product_id]
        .some((value) => String(value ?? "").toLowerCase().includes(search))
    );
  }

  return filtered;
});

onMounted(async () => {
  await loadData();
});

async function loadData() {
  catalogueLoading.value = true;
  try {
    const result = await get("/api/products");
    if (!Array.isArray(result)) {
      catalogueError.value = true;
      return;
    }
    products.value = result;
    catalogueError.value = false;
  } catch {
    catalogueError.value = true;
  } finally {
    catalogueLoading.value = false;
  }
}

function resetFilters() {
  searchText.value = "";
  selectedProductGroup.value = "";
  minRepair.value = 0;
  minReuse.value = 0;
  minRemanufacture.value = 0;
  minRefurbish.value = 0;
  minRecycle.value = 0;
}

const onQRDetect = (dpp) => {
  showQRScanner.value = false;
  searchText.value = dpp;
};

// A new product starts as a near-empty owned record and opens straight into the form. No CSV:
// one product at a time, so values are validated as they are typed rather than rejected in bulk.
const onNewProduct = async () => {
  const created = await post("/api/products/new", undefined);
  if (!created) return;
  await loadData();
  editingProduct.value = created;
  showEditProduct.value = true;
};

const onEditProduct = (product) => {
  editingProduct.value = product;
  showEditProduct.value = true;
};

const onCloseEdit = async () => {
  showEditProduct.value = false;
  editingProduct.value = null;
  // The details popup behind the form follows the reloaded row (or closes if it was deleted),
  // since selectedProduct is looked up from the list.
  await loadData();
};

const onProductDoubleClick = (product) => router.replace({ query: { product: product.product_id } });

const onCloseProduct = async () => {
  await router.replace({ query: {} });
  await loadData();
};
</script>

<template>
  <Scanner :show="showQRScanner" @on-close="showQRScanner = false" @on-detect="onQRDetect" />
  <Edit :show="showEditProduct" :product="editingProduct" @on-close="onCloseEdit" />
  <Product :show="showProduct" :data="selectedProduct" v-model:tab="activeTab" v-model:calc="activeCalc" @on-close="onCloseProduct" @on-edit="onEditProduct" />
  <div class="p-4 flex gap-4 w-full h-full">
    <div class="h-full flex flex-col gap-4">
      <!-- FILTERING -->
      <div class="h-fit max-h-full border border-line bg-gray-50 rounded px-2 pt-2 pb-4 flex flex-col gap-2">
        <h2 class="font-semibold">Products ({{ filteredProducts.length }})</h2>

        <div class="flex flex-col gap-1">
          <label class="text-sm font-medium">Search</label>
          <input v-model="searchText" type="text" placeholder="Search..." class="input text-sm" />
        </div>

        <div class="flex flex-col gap-1">
          <label class="text-sm font-medium">Filter by Product Group</label>
          <select v-model="selectedProductGroup" class="input text-sm">
            <option value="">All Product Groups</option>
            <option v-for="group in uniqueProductGroups" :key="group" :value="group">
              {{ group }}
            </option>
          </select>
        </div>

        <!-- RE Group -->
        <div class="flex flex-col gap-2 mt-2 pt-2 border-t border-line">
          <div class="text-sm font-semibold">R-Strategy Indicators</div>

          <div class="flex flex-col gap-1">
            <div class="flex justify-between text-sm font-medium">
              <span>Recycle</span>
              <b>{{ minRecycle }}</b>
            </div>
            <input v-model.number="minRecycle" type="range" min="0" max="10" step="1" class="w-full accent-primary" />
          </div>

          <div class="flex flex-col gap-1">
            <div class="flex justify-between text-sm font-medium">
              <span>Repair</span>
              <b>{{ minRepair }}</b>
            </div>
            <input v-model.number="minRepair" type="range" min="0" max="10" step="1" class="w-full accent-primary" />
          </div>

          <div class="flex flex-col gap-1">
            <div class="flex justify-between text-sm font-medium">
              <span>Reuse</span>
              <b>{{ minReuse }}</b>
            </div>
            <input v-model.number="minReuse" type="range" min="0" max="10" step="1" class="w-full accent-primary" />
          </div>

          <div class="flex flex-col gap-1">
            <div class="flex justify-between text-sm font-medium">
              <span>Refurbish</span>
              <b>{{ minRefurbish }}</b>
            </div>
            <input v-model.number="minRefurbish" type="range" min="0" max="10" step="1" class="w-full accent-primary" />
          </div>

          <div class="flex flex-col gap-1">
            <div class="flex justify-between text-sm font-medium">
              <span>Remanufacture</span>
              <b>{{ minRemanufacture }}</b>
            </div>
            <input v-model.number="minRemanufacture" type="range" min="0" max="10" step="1" class="w-full accent-primary" />
          </div>
        </div>
        <button @click="resetFilters" class="button text-sm mt-2">Reset Filters</button>
      </div>

      <!-- ACTIONS -->
      <div class="h-fit max-h-full border border-line bg-gray-50 rounded px-2 py-4 flex flex-col gap-4">
        <button @click="showQRScanner = true" class="button text-sm flex justify-center items-center gap-2">
          <!-- <IconQRScan class="text-lg" /> -->
          Scan QR Code
        </button>
        <button @click="onNewProduct" class="button text-sm flex justify-center items-center gap-2">
          New product
        </button>
      </div>

      <!-- STATUS LEGEND -->
      <div class="h-fit border border-line bg-gray-50 rounded px-2 py-4 flex flex-col gap-2">
        <div class="text-sm font-semibold">Status Colors</div>
        <div class="flex items-center gap-2 text-xs">
          <div class="w-3 h-3 rounded-full bg-danger"></div>
          <span>No Data</span>
        </div>
        <div class="flex items-center gap-2 text-xs">
          <div class="w-3 h-3 rounded-full bg-pending"></div>
          <span>In Progress</span>
        </div>
        <div class="flex items-center gap-2 text-xs">
          <div class="w-3 h-3 rounded-full bg-success"></div>
          <span>Ready</span>
        </div>
        <div class="flex items-center gap-2 text-xs">
          <div class="w-3 h-3 rounded-full bg-gray-200"></div>
          <span>Not applicable</span>
        </div>
      </div>
    </div>
    <div class="flex-1 min-w-0 h-full flex flex-col" :aria-busy="catalogueLoading">
      <div v-if="catalogueError" role="alert" class="mb-3 flex items-center justify-between gap-3 border border-danger bg-danger/5 px-3 py-2 text-sm text-danger">
        <span>Unable to load the catalogue.</span>
        <button type="button" class="button flex shrink-0 items-center gap-1 text-sm" :disabled="catalogueLoading" @click="loadData">
          <IconRefresh class="text-base" :class="{ 'animate-spin': catalogueLoading }" />
          Retry
        </button>
      </div>
      <div v-if="catalogueLoading && !products.length" role="status" class="text-sm text-body">Loading catalogue...</div>
      <div v-else-if="products.length || !catalogueError" class="w-full flex-1 min-h-0 text-xs">
        <DataTable :data="filteredProducts" :columns="cols" :filter="false" :responsive="false" :enable-cell-text-selection="false" @on-double-click="onProductDoubleClick" />
      </div>
    </div>
  </div>
</template>
