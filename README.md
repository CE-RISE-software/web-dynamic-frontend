# CE-RISE Dynamic Web Frontend

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25004154.svg)](https://doi.org/10.5281/zenodo.25004154)

An example dynamic web frontend supporting CE-RISE Digital Product Passport use cases, aligned with the [CE-RISE solution](https://solution.ce-rise.eu/).

The interface brings together product browsing, configurable passport views, RE criteria questionnaires, and environmental dataset editing. It provides a reusable starting point for exploring user experience and adapting passport workflows to different applications.

The project is distributed as source code, including an example API and synthetic-data setup. Connecting it to live CE-RISE services, including in a testing environment, requires adapting its interfaces, data representations, and authentication. It is not already integrated with HEX Core or the released calculation services.

[Documentation](https://ce-rise-software.codeberg.page/web-dynamic-frontend/) · [Interface workflows](https://ce-rise-software.codeberg.page/web-dynamic-frontend/interface.html) · [Source setup](https://ce-rise-software.codeberg.page/web-dynamic-frontend/setup.html) · [Connecting services](https://ce-rise-software.codeberg.page/web-dynamic-frontend/integration.html)

![Example product catalogue with search, filters, and assessment status indicators](docs/images/screenshots/1-product-catalog.png)

*Demonstration product catalogue with synthetic passport records.*

## Interface features

- Browse and filter a product catalogue, create product records, and edit their basic information.
- Arrange passport sections, select fields, and build charts and dashboard views.
- Complete RE criteria questionnaires, save drafts, and display example scores.
- Prepare environmental datasets through activity, flow, goal, and scope forms, with supplier connections and Turtle/JSON-LD exchange.

The PEF-related and RE-related functions are example implementations of the contributing assessment work, not direct calls to the released CE-RISE calculators. Their calculations and data contracts need verification when adapting the interface to a connected application.

## Using the example

Evaluation requires Node.js, the supplied example API and database seeder, and a user-configured Keycloak instance. The repository does not include NILU's authentication or deployment settings. See [Source setup](https://ce-rise-software.codeberg.page/web-dynamic-frontend/setup.html) for configuration and commands.

The companion API does not verify bearer-token signatures. Browser login alone therefore does not protect the API. Keep evaluation in an isolated environment and implement API authentication and authorization before a shared deployment.

## What this repository contains

| Path | Contents |
| --- | --- |
| `client/` | Vue interface, dashboard widgets, questionnaires, and environmental dataset editor |
| `api/` | Example HTTP API and SQLite access |
| `db-seed/` | Synthetic product generation, UI field definitions, and assessment reference data |
| `csv/` | Example product imports and validation examples |
| `docs/` | Interface, setup, architecture, and integration documentation |

## Contributors and assessment work

Developed by Christoffer Stoll and Miguel Las Heras Hernández (NILU), Francesco Barilli (Empa), and Riccardo Boero (NILU). The environmental editor incorporates code developed by Francesco Barilli.

The interface builds on the wider CE-RISE PEF/SEE work and the [RE Indicators Specification](https://codeberg.org/CE-RISE-models/re-indicators-specification). See [Sources and contributors](https://ce-rise-software.codeberg.page/web-dynamic-frontend/sources.html) for the conceptual, methodological, and software credits, separately from the frontend authorship.

## Citation

Use the [Zenodo concept DOI 10.5281/zenodo.25004154](https://doi.org/10.5281/zenodo.25004154) to cite this software across all versions.

## License

Licensed under the [European Union Public Licence v1.2 (EUPL-1.2)](LICENSE).

## Contributing

This repository is maintained on [Codeberg](https://codeberg.org/CE-RISE-software/web-dynamic-frontend) — the canonical source of truth. The GitHub repository is a read mirror used for release archival and Zenodo integration. Issues and pull requests should be opened on Codeberg.

---

<a href="https://europa.eu" target="_blank" rel="noopener noreferrer">
  <img src="https://ce-rise.eu/wp-content/uploads/2023/01/EN-Funded-by-the-EU-PANTONE-e1663585234561-1-1.png" alt="EU emblem" width="200"/>
</a>

Funded by the European Union under Grant Agreement No. 101092281 — CE-RISE.  
Views and opinions expressed are those of the author(s) only and do not necessarily reflect those of the European Union or the granting authority (HADEA).
Neither the European Union nor the granting authority can be held responsible for them.

© 2026 CE-RISE consortium.  
Licensed under the [European Union Public Licence v1.2 (EUPL-1.2)](LICENSE).  
Attribution: CE-RISE project (Grant Agreement No. 101092281) and the individual authors/partners as indicated.

<a href="https://www.nilu.com" target="_blank" rel="noopener noreferrer">
  <img src="https://nilu.no/wp-content/uploads/2023/12/nilu-logo-seagreen-rgb-300px.png" alt="NILU logo" height="20"/>
</a>

Developed within the CE-RISE project by [Christoffer Stoll](mailto:cst@nilu.no) (NILU), [Miguel Las Heras Hernández](mailto:mher@nilu.no) (NILU), [Francesco Barilli](mailto:francesco.barilli@empa.ch) (Empa), and [Riccardo Boero](mailto:ribo@nilu.no) (NILU).
