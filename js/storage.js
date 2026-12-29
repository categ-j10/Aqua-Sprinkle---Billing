/* Aqua Sprinkle Billing — Local Persistence, Settings & Auto-Increment */
(function (global) {
  'use strict';

  const KEYS = {
    settings: 'aqua_sprinkle_settings_v1',
    catalog: 'aqua_sprinkle_catalog_v1',
    invoices: 'aqua_sprinkle_invoices_v1',
    counter: 'aqua_sprinkle_counter_v1',
    draft: 'aqua_sprinkle_draft_v1',
  };

  function getDefaultSettings() {
    return {
      businessName: 'Aqua Sprinkle Water Filter and Purifier',
      shortName: 'Aqua Sprinkle',
      address: 'Hospital Junction, Kundara, Kollam, Kerala - 691501',
      phone: '+91 9995073152',
      email: 'info@aquaspinkle.com',
      website: 'www.aquaspinkle.com',
      state: 'Kerala - 32',
      stateCode: '32',
      sellerGstin: '',
      invoicePrefix: 'AS',
      invoiceFY: '2026-27',
      nextSeq: 381,
      bankName: 'State Bank of India',
      bankAccountName: 'Aqua Sprinkle Water Filter and Purifier',
      bankAccountNo: '',
      bankIfsc: '',
      bankBranch: 'Kundara Branch, Kollam',
      upiId: '9995073152@paytm',
      defaultTerms:
        '1. Goods once sold will not be taken back or exchanged without prior inspection.\n' +
        '2. Warranty covers manufacturing defects only; consumables (filters/membranes/UV lamps) are excluded.\n' +
        '3. Periodic filter replacement as per water TDS level is required to retain purifier warranty.\n' +
        '4. Subject to Kollam jurisdiction only.',
      defaultServiceNote:
        '1 Year Comprehensive Warranty on Water Filtration System from the date of installation. Complimentary TDS check during first scheduled service visit.',
      signatoryLabel: 'For Aqua Sprinkle Water Filter and Purifier',
      signatoryTitle: 'Authorized Signatory',
      logoDataUrl: '', // Empty => uses bundled window.AQUA_DEFAULT_LOGO
      paytmQrDataUrl: '', // Empty => uses crisp Paytm/UPI placeholder box
      signatureDataUrl: '', // Optional uploaded signature image
    };
  }

  function safeRead(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch (_err) {
      return fallback;
    }
  }

  function safeWrite(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      console.warn('localStorage write failed:', err);
      return false;
    }
  }

  function getSettings() {
    const defaults = getDefaultSettings();
    const saved = safeRead(KEYS.settings, {});
    return { ...defaults, ...saved };
  }

  function saveSettings(settings) {
    const merged = { ...getDefaultSettings(), ...settings };
    safeWrite(KEYS.settings, merged);
    return merged;
  }

  function getCatalog() {
    const saved = safeRead(KEYS.catalog, null);
    if (Array.isArray(saved) && saved.length > 0) return saved;
    const defaults = global.AquaCatalog.cloneDefaults();
    safeWrite(KEYS.catalog, defaults);
    return defaults;
  }

  function saveCatalog(items) {
    const clean = Array.isArray(items) ? items : [];
    safeWrite(KEYS.catalog, clean);
    return clean;
  }

  function resetCatalog() {
    const defaults = global.AquaCatalog.cloneDefaults();
    safeWrite(KEYS.catalog, defaults);
    return defaults;
  }

  function getInvoices() {
    const list = safeRead(KEYS.invoices, []);
    return Array.isArray(list) ? list : [];
  }

  function saveInvoicesList(list) {
    safeWrite(KEYS.invoices, list);
  }

  function upsertInvoice(invoice) {
    const list = getInvoices();
    const now = new Date().toISOString();
    const idx = list.findIndex((i) => i.id === invoice.id);
    const record = {
      ...invoice,
      updatedAt: now,
      createdAt: invoice.createdAt || now,
    };
    if (idx >= 0) {
      list[idx] = record;
    } else {
      list.unshift(record);
    }
    saveInvoicesList(list);
    return record;
  }

  function deleteInvoice(id) {
    const list = getInvoices().filter((i) => i.id !== id);
    saveInvoicesList(list);
    return list;
  }

  function formatInvoiceNumber(settings, seqOverride) {
    const prefix = (settings.invoicePrefix || 'AS').trim();
    const fy = (settings.invoiceFY || global.AquaMath.getFinancialYear()).trim();
    const seq = Number.isFinite(Number(seqOverride)) ? Number(seqOverride) : Number(settings.nextSeq || 381);
    const padded = String(Math.max(1, Math.floor(seq))).padStart(4, '0');
    return `${prefix}/${fy}/${padded}`;
  }

  function peekNextInvoiceNumber() {
    return formatInvoiceNumber(getSettings());
  }

  function advanceSequenceIfMatching(invoiceNo) {
    const settings = getSettings();
    const currentFormatted = formatInvoiceNumber(settings, settings.nextSeq);
    if (invoiceNo && invoiceNo.trim() === currentFormatted) {
      settings.nextSeq = Number(settings.nextSeq || 381) + 1;
      saveSettings(settings);
      return settings.nextSeq;
    }
    // Also advance if user manually entered a higher seq number with same prefix/fy
    const m = String(invoiceNo || '').match(/(\d+)\s*$/);
    if (m) {
      const num = parseInt(m[1], 10);
      if (num >= Number(settings.nextSeq || 381)) {
        settings.nextSeq = num + 1;
        saveSettings(settings);
        return settings.nextSeq;
      }
    }
    return settings.nextSeq;
  }

  function saveDraft(invoice) {
    safeWrite(KEYS.draft, invoice);
  }

  function loadDraft() {
    return safeRead(KEYS.draft, null);
  }

  function clearDraft() {
    try {
      localStorage.removeItem(KEYS.draft);
    } catch (_err) {
      // ignore
    }
  }

  function createBlankInvoice(settingsOverride) {
    const settings = settingsOverride || getSettings();
    const today = global.AquaMath.toLocalISO(new Date());
    const due = global.AquaMath.addDaysISO(today, 7);
    const nextService = global.AquaMath.addMonthsISO(today, 6);
    const invNo = formatInvoiceNumber(settings);

    const cat = getCatalog();
    const defaultItem1 = cat[0] || {
      id: 'cat-water-cute',
      name: 'Water Cute Double Filtration System',
      hsn: '84212190',
      price: 45000.00,
      unit: 'Set',
      gstRate: 18,
      warranty: '1 Year Comprehensive Warranty',
    };
    const defaultItem2 = cat[1];
    const defaultItem3 = cat[2];

    const items = [
      {
        uid: 'row-' + Date.now() + '-1',
        catalogId: defaultItem1.id,
        name: defaultItem1.name,
        hsn: defaultItem1.hsn,
        qty: 1,
        unit: defaultItem1.unit || 'Set',
        rate: Number(defaultItem1.price),
        gstRate: Number(defaultItem1.gstRate ?? 18),
        serialNo: '',
        warranty: defaultItem1.warranty || '1 Year Comprehensive',
        note: '',
      },
    ];
    if (defaultItem2) {
      items.push({
        uid: 'row-' + Date.now() + '-2',
        catalogId: defaultItem2.id,
        name: defaultItem2.name,
        hsn: defaultItem2.hsn,
        qty: 1,
        unit: defaultItem2.unit || 'Lot',
        rate: Number(defaultItem2.price),
        gstRate: Number(defaultItem2.gstRate ?? 18),
        serialNo: '',
        warranty: '',
        note: '',
      });
    }
    if (defaultItem3) {
      items.push({
        uid: 'row-' + Date.now() + '-3',
        catalogId: defaultItem3.id,
        name: defaultItem3.name,
        hsn: defaultItem3.hsn,
        qty: 1,
        unit: defaultItem3.unit || 'Job',
        rate: Number(defaultItem3.price),
        gstRate: Number(defaultItem3.gstRate ?? 18),
        serialNo: '',
        warranty: '',
        note: '',
      });
    }

    return {
      id: 'inv-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      invoiceNo: invNo,
      date: today,
      dueDate: due,
      paymentMode: 'UPI / Paytm',
      placeOfSupply: settings.state || 'Kerala - 32',
      gstEnabled: false, // Default Non-GST / 0% Incl. or easily toggle to GST Tax Invoice
      gstTaxType: 'auto', // 'auto' | 'cgst_sgst' | 'igst'
      autoRoundOff: true,
      billTo: {
        name: '',
        address: '',
        mobile: '',
        state: 'Kerala - 32',
        gstin: '',
      },
      items,
      discountType: 'flat', // 'flat' | 'percent'
      discountValue: 0,
      amountReceived: 0,
      paymentRef: '',
      paidDate: today,
      status: 'pending', // 'pending' | 'partial' | 'paid'
      serviceNote: settings.defaultServiceNote,
      nextServiceDate: nextService,
      terms: settings.defaultTerms,
    };
  }

  function downloadJSON(data, filename) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  global.AquaStorage = {
    KEYS,
    getDefaultSettings,
    getSettings,
    saveSettings,
    getCatalog,
    saveCatalog,
    resetCatalog,
    getInvoices,
    upsertInvoice,
    deleteInvoice,
    formatInvoiceNumber,
    peekNextInvoiceNumber,
    advanceSequenceIfMatching,
    saveDraft,
    loadDraft,
    clearDraft,
    createBlankInvoice,
    downloadJSON,
  };
})(window);
