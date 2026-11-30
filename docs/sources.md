# Sources and contributors

## Frontend authors

The software authors, in citation order, are:

1. Christoffer Stoll, NILU.
2. Miguel Las Heras Hern&aacute;ndez, NILU.
3. Francesco Barilli, Empa.
4. Riccardo Boero, NILU.

The environmental dataset editor incorporates code developed by Francesco Barilli and adapted into this frontend. This software contribution is distinct from the wider conceptual and methodological assessment work acknowledged below.

## PEF and environmental assessment work

The PEF-related interface and example calculations build on the CE-RISE PEF/SEE work of Riccardo Boero (NILU), Berend Mintjes and Stefano Merciai (Leiden University), and Francesco Barilli and Roland Hischier (Empa).

The [SEE Impacts Calculation Service](https://codeberg.org/CE-RISE-software/see-impacts-calculation-service) is a separate software component. Its [citation metadata](https://codeberg.org/CE-RISE-software/see-impacts-calculation-service/src/branch/main/CITATION.cff) record the contributors to that service. Crediting this work does not imply that the frontend invokes the service or reproduces all its results.

## RE criteria and calculation work

The questionnaires and example RE score handling implement concepts from the [CE-RISE RE Indicators Specification](https://codeberg.org/CE-RISE-models/re-indicators-specification). Its [citation metadata](https://codeberg.org/CE-RISE-models/re-indicators-specification/src/branch/main/CITATION.cff) credit Riccardo Boero (NILU), Joana F. Morgado, Setenay Saglam, and Smriti Anand Jha (Empa).

The example fetches the published questionnaire and calculation definitions during database seeding. Its API computes scores locally; it does not call the separate [RE Indicators Calculation Service](https://codeberg.org/CE-RISE-software/re-indicators-calculation-service).

## Data and presentation definitions

The bundled environmental references include a BONSAI catalogue, elementary flows, study options, and EF 3.1 climate factors. Their source URLs, retrieval details, and available source identifiers are recorded in `db-seed/see-reference/PROVENANCE.json`, with further metadata in the reference files. Retain that provenance when redistributing or updating the references, and consult the originating distributions for their data terms.

The files in `db-seed/models/` are UI presentation definitions linked to CE-RISE model topics. They are not the published validation artifacts. The [CE-RISE model repositories](https://codeberg.org/CE-RISE-models) provide the source models and their own contributor and citation information.

Synthetic products and illustrative compositions are generated for interface evaluation. They are not measured product inventories or supplier declarations.
