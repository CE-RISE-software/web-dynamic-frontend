import restatus from "./restatus.vue";
import seestatus from "./seestatus.vue";

class CustomTooltip {
  eGui;
  init(params) {
    const eGui = (this.eGui = document.createElement("div"));
    eGui.classList.add("border", "border-line", "bg-gray-50", "text-ink", "p-2", "rounded", "shadow-lg");
    eGui.innerHTML = params.value;
  }

  getGui() {
    return this.eGui;
  }
}

export const columns = [
  // The two identifiers get a floor: an even split cut every CE-RISE_<group>_dummy name short,
  // and the serials with them. Everything else can wrap or ellipsize.
  { field: "sn", headerName: "Serial Number", flex: 1, minWidth: 150 },
  { field: "name", headerName: "Product Name", flex: 1, minWidth: 180 },
  { field: "product_group", headerName: "Product Group", flex: 1 },
  { field: "manufacturer_name", headerName: "Manufacturer", flex: 1 },
  { field: "manufacturing_date", headerName: "Manufacturing Date", flex: 1 },
  { field: "dpp_issue_date", headerName: "DPP Issue Date", flex: 1 },
  {
    field: "re",
    headerName: "R-Strategy Indicators",
    flex: 1,
    cellRenderer: restatus,
    tooltipComponent: CustomTooltip,
    tooltipValueGetter: (params) => {
      const calcs = params.data?.re_calculators || [];
      const getStatus = (label) => {
        const calc = calcs.find((c) => c.label === label);
        return calc ? calc.data_inputs_status : "Not applicable";
      };

      return `
        <table class="text-xs">
          <tr><td class="pr-4 font-medium">Recyclability:</td><td>${getStatus("Recyclability")}</td></tr>
          <tr><td class="pr-4 font-medium">Repairability:</td><td>${getStatus("Repairability")}</td></tr>
          <tr><td class="pr-4 font-medium">Reusability:</td><td>${getStatus("Reusability")}</td></tr>
          <tr><td class="pr-4 font-medium">Refurbishability:</td><td>${getStatus("Refurbishability")}</td></tr>
          <tr><td class="pr-4 font-medium">Remanufacturability:</td><td>${getStatus("Remanufacturability")}</td></tr>
        </table>
      `;
    }
  },
  {
    field: "see_status",
    headerName: "Environmental Impacts",
    flex: 1,
    cellRenderer: seestatus,
    // width: 150,
    tooltipValueGetter: (params) => {
      const value = params.value;
      if (value === 1) return "No Data";
      if (value === 2 || value === 3) return "In Progress";
      if (value === 4 || value === 5) return "Ready";
      return null;
    }
  }
];
