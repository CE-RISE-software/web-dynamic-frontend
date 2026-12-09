# CE-RISE Dynamic Web Frontend

An example dynamic web frontend supporting CE-RISE Digital Product Passport use cases, aligned with the [CE-RISE solution](https://solution.ce-rise.eu/).

The interface brings product browsing, configurable passport views, RE criteria questionnaires, and environmental dataset editing into one browser application. It provides a starting point for exploring how people find, understand, enter, and use passport information.

The project is distributed as source code. Teams can reuse the screens and interaction patterns, adapt the supplied example API, and connect the interface to their own combination of services. The [Interface workflows](interface.md) describe the available interactions.

## Relationship to the CE-RISE solution

This is an example aligned with the solution, not a frontend already connected to HEX Core and the released calculation services. The supplied API stores example product records and assessment data in SQLite. Questionnaires and environmental forms use their own application data structures.

Using the interface with live services requires adapters, validation, and deployment-specific authentication, even in a testing environment. [Connecting services](integration.md) identifies those integration requirements. A connected application can combine CE-RISE and external components; the example does not prescribe a complete CE-RISE stack.

## Explore the documentation

- [Interface workflows](interface.md): product browsing, passport presentation, questionnaires, and environmental dataset preparation.
- [Architecture](architecture.md): the client, companion API, storage, and reference data.
- [Source setup](setup.md): prerequisites, Keycloak configuration, installation, and source commands.
- [Connecting services](integration.md): adapting the example to live records, validation, calculation services, and access controls.
- [Sources and contributors](sources.md): frontend authorship and the PEF/SEE and RE work represented by the interface.

## Citation

Use the [Zenodo concept DOI 10.5281/zenodo.25004154](https://doi.org/10.5281/zenodo.25004154) to cite this software across all versions.

[Source repository](https://codeberg.org/CE-RISE-software/web-dynamic-frontend)

---

Funded by the European Union under Grant Agreement No. 101092281 — CE-RISE.  
Views and opinions expressed are those of the author(s) only and do not necessarily reflect those of the European Union or the granting authority (HADEA).
Neither the European Union nor the granting authority can be held responsible for them.

<a href="https://ce-rise.eu/" target="_blank" rel="noopener noreferrer">
  <img src="images/CE-RISE_logo.png" alt="CE-RISE logo" width="200"/>
</a>

© 2026 CE-RISE consortium.  
Licensed under the [European Union Public Licence v1.2 (EUPL-1.2)](https://joinup.ec.europa.eu/collection/eupl/eupl-text-eupl-12).  
Attribution: CE-RISE project (Grant Agreement No. 101092281) and the individual authors/partners as indicated.

<a href="https://www.nilu.com" target="_blank" rel="noopener noreferrer">
  <img src="https://nilu.no/wp-content/uploads/2023/12/nilu-logo-seagreen-rgb-300px.png" alt="NILU logo" height="20"/>
</a>

Developed within the CE-RISE project by [Christoffer Stoll](mailto:cst@nilu.no) (NILU), [Miguel Las Heras Hernández](mailto:mher@nilu.no) (NILU), [Francesco Barilli](mailto:francesco.barilli@empa.ch) (Empa), and [Riccardo Boero](mailto:ribo@nilu.no) (NILU).
