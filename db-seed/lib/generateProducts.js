import { faker } from "@faker-js/faker";

const MATERIALS_BY_GROUP = {
  Laptop:   [{ material: "Aluminum", percentage: "45%", country_code: "US" }, { material: "Plastic (ABS)", percentage: "30%", country_code: "CN" }, { material: "Steel", percentage: "20%", country_code: "DE" }, { material: "Copper", percentage: "5%", country_code: "JP" }],
  Printer:  [{ material: "Plastic (ABS)", percentage: "55%", country_code: "CN" }, { material: "Steel", percentage: "30%", country_code: "DE" }, { material: "Copper", percentage: "10%", country_code: "JP" }, { material: "Rubber", percentage: "5%", country_code: "TH" }],
  Battery:  [{ material: "Lithium", percentage: "40%", country_code: "AU" }, { material: "Cobalt", percentage: "25%", country_code: "CD" }, { material: "Nickel", percentage: "20%", country_code: "PH" }, { material: "Steel", percentage: "15%", country_code: "DE" }],
  PV:       [{ material: "Silicon", percentage: "50%", country_code: "CN" }, { material: "Aluminum", percentage: "30%", country_code: "US" }, { material: "Glass", percentage: "15%", country_code: "DE" }, { material: "Copper", percentage: "5%", country_code: "JP" }],
  Heatpump: [{ material: "Steel", percentage: "45%", country_code: "DE" }, { material: "Copper", percentage: "25%", country_code: "JP" }, { material: "Aluminum", percentage: "20%", country_code: "US" }, { material: "Plastic", percentage: "10%", country_code: "CN" }]
};

export function generateProduct(product_group) {
  return {
    product_id: faker.string.uuid(),
    sn: `CE-${faker.date.past().getFullYear()}-${faker.string.alphanumeric(4).toUpperCase()}-${faker.string.alphanumeric(4).toUpperCase()}`,
    name: `CE-RISE_${product_group.toLowerCase()}_dummy`,
    product_group,
    manufacturer_name: faker.company.name(),
    manufacturing_date: faker.date.past().toISOString().split("T")[0],
    dpp_issue_date: faker.date.recent().toISOString().split("T")[0],
    created: faker.date.recent({ days: 365 }).toISOString(),
    // No seeded product has a see_data dataset, so any other status would be a lie.
    // Matches how product_calculators statuses are seeded.
    see_status: "No Data",
    weight: `${faker.number.float({ min: 0.5, max: 15, fractionDigits: 2 })} kg`,
    dimensions: `${faker.number.int({ min: 10, max: 60 })}x${faker.number.int({ min: 10, max: 60 })}x${faker.number.int({ min: 2, max: 30 })} cm`,
    volume: `${faker.number.float({ min: 0.05, max: 0.6, fractionDigits: 3 })} m³`,
    material_identification: MATERIALS_BY_GROUP[product_group],
    gtin14: faker.string.numeric(14)
  };
}
