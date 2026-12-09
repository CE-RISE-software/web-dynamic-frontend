# Customize the Details dashboard

The **Details** tab presents a product's passport information in sections. You can change the layout and choose existing content in the interface. To add a new kind of display, such as a chart with its own calculations, create a Vue widget and make it available in the widget picker.

## Change the layout without writing code

1. Open a product, select **Details**, and click **Configure**.
2. Select an existing custom section, or enter a name under **New custom section** and click **Add**. Custom sections have a **custom** badge in the section list.
3. Choose the content to include:
   - **Field cards:** individual passport fields.
   - **List cards:** selected fields from a list of records, such as maintenance records.
   - **Widgets:** ready-made displays, including material composition and RE scores.
   - **Charts:** charts configured from the product's available fields, without writing a component.
4. Use the section controls to rename, show, or hide custom sections. Drag sections to change their order, then click **Done** to return to the dashboard. Cards can also be reordered by dragging them in the dashboard.

Built-in sections display their passport fields automatically. They can be shown, hidden, and reordered; add a custom section to choose individual cards or widgets.

The layout is saved in the browser, not in the product record. Under **Share setup**, use **Export** to download the layout and **Import** to load it in another browser. Import replaces the current layout. The file contains layout choices only: it does not include product data or the source code of custom widgets.

## Add a widget in code

A widget is a Vue component displayed inside a dashboard card. It receives the current product's data and decides how to display it. Adding a widget requires a component file and an entry in the list of available widgets.

The paths below are relative to the repository root. See [Source setup](setup.md) for running the application from source.

### 1. Copy an existing widget

Create your component in:

```text
client/src/views/products/tabs/widgets/
```

Copy `ContentOriginWidget.vue` in that directory to a new file, for example `MyWidget.vue`. It is a Vue 3 single-file component: `<script setup>` contains its data and chart logic, and `<template>` defines what appears in the card.

Replace the copied widget's title, data selection, and display with your own. The existing component already demonstrates chart setup, card sizing, colours, and a message for missing data.

### 2. Read the product data

The dashboard passes one property, or Vue *prop*, to the component: `productDetails`. It is the complete product record currently open in the interface. Keep this declaration in `<script setup>`:

```js
const props = defineProps({ productDetails: Object });
```

The main data sources are:

| Property | Contents |
| --- | --- |
| `productDetails.dpp` | Passport fields displayed in Details, organised into sections and groups. |
| `productDetails.re_calculators` | RE assessment entries. Each entry includes an indicator, label, score, and assessment statuses. Scores are stored from 0 to 1; an unassessed score can be `null`. |
| `productDetails.see_data` | The saved Environmental Impacts dataset, when available. It is stored as JSON text; see `SeeResultWidget.vue` for parsing it safely before reading its contents. |
| `productDetails.name`, `productDetails.product_group`, `productDetails.weight` | Basic product information. A weight can contain its unit, for example `"1.85 kg"`, rather than being a number. |

For a field within a passport section, the general path is:

```js
productDetails.dpp[sectionId][groupId][fieldId]
```

Use the `id` values in `db-seed/models/*.json`, not the labels displayed in the interface. For example, `material-composition.json` defines the section `material-composition`, the group `material_origin`, and the field `recycled_content_percentage`.

The copied widget reads that group as follows:

```js
const origin = computed(() =>
  props.productDetails?.dpp?.["material-composition"]?.material_origin ?? {}
);
```

The `?.` checks allow a section or group to be absent; `?? {}` supplies an empty object in that case. Use `computed` from Vue, as the template component does, so the display follows changes to the supplied product data.

Some groups are lists rather than single objects. For example, `material_identification` contains material records, so read the list and then access the fields of each record:

```js
const materials = computed(() =>
  props.productDetails?.dpp?.["material-composition"]?.material_identification ?? []
);
```

These JSON definitions describe this interface's fields. They are not CE-RISE validation schemas; connections to CE-RISE records are covered in [Connecting services](integration.md).

### 3. Set up the display and handle missing data

For charts, use Chart.js through `vue-chartjs`. Import the chart type and register the Chart.js elements and plugins that it needs. The copied doughnut widget uses:

```js
import { Doughnut } from "vue-chartjs";
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from "chart.js";

ChartJS.register(ArcElement, Tooltip, Legend);
```

Keep these chart options so the chart adapts to its dashboard card rather than imposing a fixed aspect ratio:

```js
const options = {
  responsive: true,
  maintainAspectRatio: false
};
```

The template component also has legend and tooltip settings, which you can retain or adjust. Keep its flexible chart container (`flex-1 min-h-0`) so the chart can use the available card space.

Use the shared colours from `widgets/customChart.js`:

- `CHART_COLORS`: assign these in order to categories. Do not repeat the palette when there are more categories than colours; the file's `foldToSlots` helper groups excess categories into **Other**.
- `OTHER_COLOR`: use for a remainder or an **Other** category.
- `STATUS_COLORS`: reserve these for statuses, not ordinary chart categories.

Each widget must handle missing data itself. Show a short message such as **No data** instead of an empty or broken chart. Check the fields your widget actually needs: having a product record does not mean every section is populated. Where zero is a valid result, distinguish it from missing data.

### 4. Add the widget to the picker

Open:

```text
client/src/views/products/tabs/widgets/chartWidgets.js
```

Add an object to the existing `CHART_WIDGETS` array. For the example filename `MyWidget.vue`, the entry could be:

```js
{
  id: "my-widget",
  label: "My widget",
  description: "A custom view of this product's passport data",
  colSpan: 1,
  component: defineAsyncComponent(() => import("./MyWidget.vue"))
}
```

`defineAsyncComponent` is already imported in this file. It loads the widget component when needed.

| Setting | What to choose |
| --- | --- |
| `id` | A unique identifier. Keep it unchanged after use: saved layouts refer to this identifier. |
| `label` | The name users see in the widget picker. |
| `description` | A short explanation shown below the name in the picker. |
| `colSpan` | `1` for a compact, one-column card; `2` for a wider, two-column card. The dashboard has two columns, or three on wide screens, so `2` does not always mean full width. |
| `component` | The import of your component file. The filename must match the file you created. |

No change to the dashboard component is needed. The new widget becomes available under **Details > Configure > a custom section > Widgets**. Select it, then click **Done** to see it in the dashboard.

A shared layout can refer to the widget only by its `id`. To use that layout in another copy of the application, that copy must also contain the widget component and its `CHART_WIDGETS` entry.

### 5. Check the widget

Open a product with the required data and confirm that the widget displays the expected values, units, and labels. Then open a product without that data and confirm that it shows the missing-data message without an error. Check a valid zero value separately if the widget can display one.

Also check that the chart fits its card at different window sizes and that the widget remains in the layout after reloading the page.
