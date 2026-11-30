import { faker } from "@faker-js/faker";

export function generateDppData(product) {
  const year = new Date(product.manufacturing_date).getFullYear() || 2024;

  return {
    "general-information": {
      general_product_information: {
        lot_batch_number: `BATCH-${year}-${faker.string.alphanumeric(4).toUpperCase()}`,
        gtin14: product.gtin14,
        serial_number: product.sn,
        product_type: product.product_group,
        unique_product_identifier: product.product_id
      },
      manufacturers_information: {
        name: product.manufacturer_name,
        manufacturing_date: product.manufacturing_date,
        postal_address: `${faker.location.streetAddress()}, ${faker.location.city()}, ${faker.location.country()}`,
        registered_trade_name: faker.company.name(),
        website: faker.internet.url(),
        unique_facility_identifier: `GLN-${faker.string.numeric(13)}`,
        unique_operator_identifier: `LEI-${faker.string.alphanumeric(20).toUpperCase()}`
      },
      importer_information: {
        eori_number: `GB${faker.string.numeric(12)}`,
        importer_jurisdiction: faker.helpers.arrayElement(["DEU", "FRA", "NLD", "SWE", "NOR"]),
        tariff_classification: `${faker.string.numeric(4)}.${faker.string.numeric(2)}.${faker.string.numeric(2)}`,
        aeo_status: faker.helpers.arrayElement(["AEOC", "AEOS", "AEOF", "Not certified"])
      },
      product_specification: {
        weight: product.weight,
        dimensions: product.dimensions,
        volume: product.volume,
        product_category: "Electronics",
        safety_classification: faker.helpers.arrayElement(["Class I", "Class II", "Class III"])
      }
    },
    "material-composition": {
      material_identification: product.material_identification ?? [],
      hazardous_substances: faker.helpers.arrayElement([
        [],
        [{ substance_name: "Lead (Pb)", cas_number: "7439-92-1", concentration: "< 0.1%" }],
        [
          { substance_name: "Mercury (Hg)", cas_number: "7439-97-6", concentration: "< 0.01%" },
          { substance_name: "Cadmium (Cd)", cas_number: "7440-43-9", concentration: "< 0.01%" }
        ]
      ]),
      material_origin: {
        recycled_content_percentage: faker.number.int({ min: 5, max: 40 }),
        renewable_content_percentage: faker.number.int({ min: 0, max: 20 }),
        critical_raw_materials: faker.helpers.arrayElement([
          "Cobalt, Lithium",
          "Cobalt, Rare Earth Elements",
          "None identified",
          "Silicon, Gallium"
        ])
      }
    },
    "instructions-maintenance": {
      use_instructions: {
        operating_manual_url: `https://docs.${faker.internet.domainName()}/manual`,
        quick_start_guide: `https://docs.${faker.internet.domainName()}/quickstart`,
        safety_precautions: "Ensure adequate ventilation. Do not expose to extreme temperatures or moisture. Disconnect power before servicing.",
        optimal_operating_parameters: `Temperature: 0–40°C, Humidity: 20–80% RH, Altitude: up to 2000 m`,
        prohibited_uses: "Do not use in explosive atmospheres. Not suitable for outdoor installation without protective enclosure.",
        training_requirements: faker.helpers.arrayElement(["No formal training required", "Basic electrical safety training required", "Certified technician required for installation"]),
        troubleshooting_guide: `https://docs.${faker.internet.domainName()}/troubleshooting`
      },
      maintenance_instructions: {
        maintenance_manual_url: `https://docs.${faker.internet.domainName()}/maintenance`,
        routine_maintenance_procedures: "Inspect connections every 12 months. Clean dust filters every 6 months.",
        cleaning_instructions: "Use dry, lint-free cloth. Do not use solvents or abrasive cleaners.",
        storage_instructions: "Store in dry conditions between -20°C and 60°C. Protect from direct sunlight.",
        decommissioning_procedures: "Discharge fully before disposal. Remove and separately dispose of batteries per local regulations.",
        special_tools_required: faker.helpers.arrayElement(["None", "T10 Torx screwdriver", "Calibration kit (model-specific)"])
      },
      usage_metrics: {
        total_operating_hours: faker.number.int({ min: 100, max: 8000 }),
        power_on_cycles: faker.number.int({ min: 50, max: 3000 }),
        energy_consumption: parseFloat(faker.number.float({ min: 10, max: 500, fractionDigits: 1 })),
        load_cycles: faker.number.int({ min: 0, max: 1000 }),
        average_daily_usage: `${faker.number.int({ min: 2, max: 12 })} hours/day`
      },
      maintenance_records: faker.helpers.multiple(() => ({
        date: faker.date.past({ years: 2 }).toISOString().split("T")[0],
        action_type: faker.helpers.arrayElement(["Preventive", "Corrective", "Inspection", "Calibration"]),
        description: faker.helpers.arrayElement([
          "Annual inspection — no issues found",
          "Replaced worn connector",
          "Firmware update applied",
          "Dust filter cleaned",
          "Calibration verified within tolerance"
        ]),
        performed_by: faker.company.name(),
        next_scheduled: faker.date.future({ years: 1 }).toISOString().split("T")[0]
      }), { count: { min: 1, max: 3 } })
    },
    "compliance": {
      entity_commitments: [
        {
          commitment_identifier: `COMMIT-${faker.string.alphanumeric(6).toUpperCase()}`,
          commitment_statement: "Complies with EU Ecodesign Regulation (2019/2021)",
          commitment_description: "Product meets all applicable ecodesign requirements for energy-related products."
        },
        {
          commitment_identifier: `COMMIT-${faker.string.alphanumeric(6).toUpperCase()}`,
          commitment_statement: "RoHS Directive 2011/65/EU compliance",
          commitment_description: "Restriction of hazardous substances confirmed by laboratory testing."
        }
      ],
      documentary_evidence: [
        {
          document_type: "Declaration of Conformity (DoC)",
          document_id: `DOC-${year}-${faker.string.alphanumeric(6).toUpperCase()}`,
          issuing_body: product.manufacturer_name,
          issue_date: product.manufacturing_date,
          expiry_date: `${year + 5}-${product.manufacturing_date?.slice(5)}`,
          document_url: `https://certs.${faker.internet.domainName()}/doc`
        },
        {
          document_type: faker.helpers.arrayElement(["CE Marking", "ISO 9001 Certificate", "UL Certification"]),
          document_id: `CERT-${faker.string.alphanumeric(8).toUpperCase()}`,
          issuing_body: faker.helpers.arrayElement(["TÜV SÜD", "Bureau Veritas", "SGS", "DNV GL"]),
          issue_date: faker.date.past({ years: 1 }).toISOString().split("T")[0],
          expiry_date: faker.date.future({ years: 2 }).toISOString().split("T")[0],
          document_url: `https://certs.${faker.internet.domainName()}/cert`
        }
      ],
      regulatory_information: {
        applicable_regulation: faker.helpers.arrayElement([
          "EU Ecodesign Regulation 2019/2021",
          "WEEE Directive 2012/19/EU",
          "Battery Regulation (EU) 2023/1542"
        ]),
        market_jurisdiction: faker.helpers.arrayElement(["European Union", "European Economic Area", "Norway, Iceland, Liechtenstein"]),
        eu_responsible_person: `${faker.person.fullName()}, ${faker.company.name()}`,
        emc_statement: "Complies with EN 55032:2015 and EN 55035:2017.",
        safety_warnings: "WARNING: Risk of electric shock. Do not open. No user-serviceable parts inside.",
        legally_required_instructions: "Dispose of this product according to local regulations. Do not dispose of in household waste."
      },
      applicable_standards: [
        { standard_id: "EN 55032:2015", standard_version: "2015", status: "Compliant" },
        { standard_id: "IEC 62133:2017", standard_version: "2nd ed. 2017", status: "Compliant" },
        { standard_id: "EN ISO 9001:2015", standard_version: "2015", status: faker.helpers.arrayElement(["Compliant", "In assessment"]) }
      ]
    },
    "circularity": {
      design_for_circularity: {
        recyclability_score: faker.number.int({ min: 40, max: 90 }),
        repairability_index: parseFloat(faker.number.float({ min: 3, max: 9, fractionDigits: 1 })),
        disassembly_instructions_available: faker.datatype.boolean(),
        number_of_components: faker.number.int({ min: 10, max: 200 }),
        reused_components_percentage: faker.number.int({ min: 0, max: 30 }),
        design_lifetime_years: faker.number.int({ min: 3, max: 15 })
      },
      end_of_life_pathways: {
        preferred_eol_pathway: faker.helpers.arrayElement(["Recycling", "Refurbishment", "Remanufacturing", "Energy Recovery"]),
        recycling_instructions: "Disassemble product per service manual. Separate battery, PCBs, plastics, and metals. Deliver to certified WEEE recycler.",
        take_back_program: faker.helpers.arrayElement(["Manufacturer take-back scheme available", "Retailer return programme", "Not available"]),
        waste_classification: faker.helpers.arrayElement(["16 02 13*", "20 01 35*", "20 01 36"])
      },
      eol_treatment_options: [
        { treatment_type: "Mechanical recycling", recovery_rate: faker.number.int({ min: 60, max: 85 }), facility_type: "WEEE recycler" },
        { treatment_type: "Component recovery", recovery_rate: faker.number.int({ min: 20, max: 50 }), facility_type: "Certified repair centre" }
      ],
      crm_recovery: {
        crm_identified: faker.helpers.arrayElement(["Cobalt, Lithium", "Rare Earth Elements", "None identified", "Silicon, Gallium"]),
        crm_recovery_rate: faker.number.int({ min: 10, max: 70 }),
        crm_recovery_technology: faker.helpers.arrayElement(["Hydrometallurgy", "Pyrometallurgy", "Direct recycling", "N/A"])
      }
    }
  };
}
