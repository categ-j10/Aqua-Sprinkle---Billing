/* Aqua Sprinkle Billing — Default Product & Service Catalog */
(function (global) {
  'use strict';

  const DEFAULT_CATALOG = [
    {
      id: 'cat-water-cute',
      name: 'Water Cute Double Filtration System',
      category: 'Purifier System',
      hsn: '84212190',
      price: 45000.00,
      unit: 'Set',
      gstRate: 18,
      warranty: '1 Year Comprehensive Warranty',
      description: 'Dual-stage whole-house/domestic water filtration & purification unit',
    },
    {
      id: 'cat-plumbing',
      name: 'Plumbing Materials & Fittings',
      category: 'Accessories',
      hsn: '3917',
      price: 1550.00,
      unit: 'Lot',
      gstRate: 18,
      warranty: 'Standard Fittings',
      description: 'CPVC/PVC pipes, elbows, ball valves, couplers & teflon kit',
    },
    {
      id: 'cat-installation',
      name: 'Installation Charge',
      category: 'Service',
      hsn: '9987',
      price: 1800.00,
      unit: 'Job',
      gstRate: 18,
      warranty: '30 Days Service Guarantee',
      description: 'On-site mounting, plumbing integration, pressure test & commissioning',
    },
    {
      id: 'cat-sediment',
      name: 'Sediment Filter Cartridge',
      category: 'Spare Filter',
      hsn: '84219900',
      price: 450.00,
      unit: 'Nos',
      gstRate: 18,
      warranty: 'Consumable (Replace every 3–6 mos)',
      description: '5-micron spun polypropylene sediment pre-filter cartridge',
    },
    {
      id: 'cat-carbon',
      name: 'Activated Carbon Filter',
      category: 'Spare Filter',
      hsn: '84219900',
      price: 650.00,
      unit: 'Nos',
      gstRate: 18,
      warranty: 'Consumable (Replace every 6–9 mos)',
      description: 'Granular / CTO activated carbon block for chlorine & odour removal',
    },
    {
      id: 'cat-ro-membrane',
      name: 'RO Membrane',
      category: 'Spare Filter',
      hsn: '84219900',
      price: 2200.00,
      unit: 'Nos',
      gstRate: 18,
      warranty: '6 Months Performance Warranty',
      description: 'High-rejection thin-film composite (TFC) reverse osmosis membrane',
    },
    {
      id: 'cat-uv-lamp',
      name: 'UV Lamp',
      category: 'Spare Filter',
      hsn: '85394900',
      price: 950.00,
      unit: 'Nos',
      gstRate: 18,
      warranty: '6 Months Replacement Warranty',
      description: 'Germicidal UV-C lamp for microbiological sterilization chamber',
    },
    {
      id: 'cat-mineralizer',
      name: 'Mineralizer Cartridge',
      category: 'Spare Filter',
      hsn: '84219900',
      price: 850.00,
      unit: 'Nos',
      gstRate: 18,
      warranty: 'Consumable (Replace every 9–12 mos)',
      description: 'Essential mineral balance & pH enhancer post-filtration cartridge',
    },
    {
      id: 'cat-amc',
      name: 'AMC Service Visit',
      category: 'Service',
      hsn: '9987',
      price: 750.00,
      unit: 'Visit',
      gstRate: 18,
      warranty: 'Annual Maintenance Service',
      description: 'Scheduled inspection, TDS check, housing flush & filter sanitization',
    },
  ];

  function cloneDefaults() {
    return DEFAULT_CATALOG.map((item) => ({ ...item }));
  }

  function makeCatalogId() {
    return 'cat-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  }

  global.AquaCatalog = {
    DEFAULT_CATALOG,
    cloneDefaults,
    makeCatalogId,
  };
})(window);
