# Interface workflows

The example brings several passport-related tasks into a single interface. The screens can be reused or adapted independently of the example storage and calculation code.

The screenshots show demonstration records and interface states, not a live CE-RISE service integration.

## Browse and maintain products

The product catalogue supports text search, product-group selection, and filters based on the displayed RE scores. Open a product to inspect its passport information and assessment tabs.

![Demonstration product catalogue with filters and RE and environmental assessment statuses](images/screenshots/1-product-catalog.png)

*Product browsing and filtering with synthetic example records.*

The product form creates a record and edits its basic information, including identification, product group, manufacturer, dimensions, weight, and material composition. Changing the product group changes the questionnaires assigned to the record.

The supplied catalogue is generated from synthetic data. Seeded products are shared examples; their basic records cannot be edited or deleted through the product form. User-created records are distinguished by the user identifier received by the example API. The authentication requirements for shared use are described in [Connecting services](integration.md).

The QR scanner reads a passport identifier. The identifier landing page displays that identifier; resolving it to a passport in an external system requires a connector.

## Configure passport views

The Details tab combines built-in sections and configurable sections. A configurable section can contain individual fields, lists of fields, predefined widgets, and custom charts. Sections can be named, ordered, and hidden to suit the information needs of a particular audience.

![Passport Details tab displaying instructions, maintenance information, usage metrics, and maintenance records](images/screenshots/2-passport-dashboard.png)

*Passport information grouped into instructions, maintenance, and usage sections.*

Custom charts use the available field definitions and product values. They support grouping list entries, counting or summing suitable values, and comparing scalar values. The interface also provides widgets for material composition, maintenance, compliance information, circularity, RE scores, and environmental figures.

View configuration is stored in the browser's local storage. Its JSON import/export transfers the layout, not the product database or a validated CE-RISE passport record. Export the layout to reuse it in another browser or evaluation session.

See [Dashboard customization](customization.md) for step-by-step layout instructions and for adding a new widget in Vue.

## Complete RE criteria questionnaires

The R-Strategy Indicators tab presents the questionnaires associated with the selected product group. Users can enter answers, save drafts, and complete an assessment. The example API calculates and stores a score from those answers and the loaded weights.

![Repairability questionnaire with parameter navigation, answer choices, and progress indicators](images/screenshots/3-re-questionnaire.png)

*Example repairability questionnaire showing parameter navigation and answer options.*

The catalogue and questionnaire views distinguish input and computation statuses. The example displays scores on a 0-10 scale; the stored score uses a 0-1 scale. These views illustrate questionnaire navigation, progress feedback, and result presentation.

The conceptual and methodological source is the CE-RISE RE Indicators Specification, whose contributors are acknowledged in [Sources and contributors](sources.md). The example scoring code does not invoke the released RE Indicators Calculation Service.

## Prepare environmental datasets

The Environmental Impacts tab provides four steps:

1. **Dataset:** enter the dataset title and identifiers.
2. **Activities:** describe activities, input and output flows, quantities, units, locations, and background sources.
3. **Goal & scope:** describe the study purpose, functional unit, and system boundary.
4. **Review & export:** inspect the editor's issues and example figures, export the dataset, and save its status.

![Environmental dataset review showing activity inputs and outputs and a partial climate contribution](images/screenshots/4-environmental.png)

*Environmental dataset review with activity flows and an illustrative partial climate result.*

The editor can prefill an initial activity and material flows from the product record. Review the quantities, units, locations, and activity structure: prefilling does not establish a complete inventory.

Inputs can be connected to an activity output, a selected BONSAI reference, or a compatible supplier dataset. A supplier can be another product's ready dataset or an uploaded Turtle/JSON-LD file in the supported inventory structure. Connected supplier activities are copied as a snapshot rather than queried from a live supplier system.

The example reports BONSAI background GWP100 contributions and direct elementary-flow contributions using EF 3.1 climate-change factors as separate figures. It does not combine them into a complete footprint or call the released SEE Impacts Calculation Service. Other impact categories in the scope form describe the study, not additional calculated results.

Turtle and JSON-LD exports use the environmental editor's ontology-based structure. Connecting them to CE-RISE Product System, LCI Dataset, and Integrated LCA records requires explicit transformation and validation, as described in [Connecting services](integration.md).
