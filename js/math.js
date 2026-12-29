/* Aqua Sprinkle Billing & Invoice Engine — Precision Financial Math */
(function (global) {
  'use strict';

  const INDIAN_STATES = [
    { code: '32', name: 'Kerala' },
    { code: '33', name: 'Tamil Nadu' },
    { code: '29', name: 'Karnataka' },
    { code: '36', name: 'Telangana' },
    { code: '37', name: 'Andhra Pradesh' },
    { code: '30', name: 'Goa' },
    { code: '27', name: 'Maharashtra' },
    { code: '24', name: 'Gujarat' },
    { code: '07', name: 'Delhi' },
    { code: '09', name: 'Uttar Pradesh' },
    { code: '19', name: 'West Bengal' },
    { code: '08', name: 'Rajasthan' },
    { code: '23', name: 'Madhya Pradesh' },
    { code: '06', name: 'Haryana' },
    { code: '03', name: 'Punjab' },
    { code: '21', name: 'Odisha' },
    { code: '10', name: 'Bihar' },
    { code: '18', name: 'Assam' },
    { code: '34', name: 'Puducherry' },
    { code: '04', name: 'Chandigarh' },
    { code: '31', name: 'Lakshadweep' },
    { code: '01', name: 'Jammu & Kashmir' },
    { code: '02', name: 'Himachal Pradesh' },
    { code: '05', name: 'Uttarakhand' },
    { code: '20', name: 'Jharkhand' },
    { code: '22', name: 'Chhattisgarh' },
    { code: '35', name: 'Andaman & Nicobar Islands' },
    { code: '38', name: 'Ladakh' },
    { code: '11', name: 'Sikkim' },
    { code: '12', name: 'Arunachal Pradesh' },
    { code: '13', name: 'Nagaland' },
    { code: '14', name: 'Manipur' },
    { code: '15', name: 'Mizoram' },
    { code: '16', name: 'Tripura' },
    { code: '17', name: 'Meghalaya' },
    { code: '26', name: 'Dadra & Nagar Haveli and Daman & Diu' },
  ];

  function round2(n) {
    const val = Number(n);
    if (!Number.isFinite(val)) return 0;
    return Math.round((val + Number.EPSILON) * 100) / 100;
  }

  function toNumber(val, fallback = 0) {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function formatINR(amount, includeSymbol = true) {
    const num = round2(amount);
    const sign = num < 0 ? '-' : '';
    const abs = Math.abs(num);
    const formatted = abs.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return includeSymbol ? `${sign}₹${formatted}` : `${sign}${formatted}`;
  }

  function formatQty(qty) {
    const n = toNumber(qty, 0);
    if (Number.isInteger(n)) return String(n);
    return n.toFixed(2).replace(/\.?0+$/, '');
  }

  function formatPercent(pct) {
    const n = round2(pct);
    if (Number.isInteger(n)) return `${n.toFixed(2)}%`;
    return `${n.toFixed(2)}%`;
  }

  // Indian numbering system words converter (Rupees & Paise)
  const ONES = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const TENS = [
    '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety',
  ];

  function twoDigitsToWords(n) {
    if (n === 0) return '';
    if (n < 20) return ONES[n];
    const t = Math.floor(n / 10);
    const o = n % 10;
    return TENS[t] + (o ? ' ' + ONES[o] : '');
  }

  function threeDigitsToWords(n) {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    const parts = [];
    if (h) parts.push(ONES[h] + ' Hundred');
    if (rem) parts.push(twoDigitsToWords(rem));
    return parts.join(' ');
  }

  function integerToIndianWords(num) {
    let n = Math.floor(Math.abs(num));
    if (n === 0) return 'Zero';

    const parts = [];
    const crore = Math.floor(n / 10000000);
    n %= 10000000;
    const lakh = Math.floor(n / 100000);
    n %= 100000;
    const thousand = Math.floor(n / 1000);
    n %= 1000;
    const rest = n;

    if (crore) parts.push(integerToIndianWords(crore) + ' Crore');
    if (lakh) parts.push(twoDigitsToWords(lakh) + ' Lakh');
    if (thousand) parts.push(twoDigitsToWords(thousand) + ' Thousand');
    if (rest) parts.push(threeDigitsToWords(rest));

    return parts.join(' ');
  }

  function amountInIndianWords(amount) {
    const rounded = round2(Math.max(0, toNumber(amount, 0)));
    const rupees = Math.floor(rounded);
    const paise = Math.round((rounded - rupees) * 100);

    const rupeeText = integerToIndianWords(rupees);
    if (paise > 0) {
      const paiseText = twoDigitsToWords(paise);
      return `${rupeeText} Rupees and ${paiseText} Paise Only`;
    }
    return `${rupeeText} Rupees Only`;
  }

  function parseStateCode(stateLabel) {
    if (!stateLabel) return '32';
    const match = String(stateLabel).match(/\b(\d{2})\b/);
    return match ? match[1] : '32';
  }

  /**
   * Computes complete invoice totals with paise-safe arithmetic.
   * Supports:
   * - GST Mode (Intra-state CGST+SGST or Inter-state IGST, per-row tax rates)
   * - Non-GST / 0% Inclusive Mode
   * - Flat ₹ or Percentage % discount (shows exact percentage & You Saved)
   */
  function calculateInvoice(invoice, sellerStateCode = '32') {
    const gstEnabled = Boolean(invoice.gstEnabled);
    const billToCode = parseStateCode(invoice.billTo && invoice.billTo.state);
    const supplyCode = parseStateCode(invoice.placeOfSupply || (invoice.billTo && invoice.billTo.state));
    const sellerCode = String(sellerStateCode || '32').padStart(2, '0');
    const isInterState = gstEnabled && (supplyCode !== sellerCode || (invoice.gstTaxType === 'igst'));
    const forceIntra = gstEnabled && invoice.gstTaxType === 'cgst_sgst';
    const useIGST = gstEnabled && (invoice.gstTaxType === 'igst' || (!forceIntra && isInterState));

    const items = Array.isArray(invoice.items) ? invoice.items : [];
    let subTotal = 0;
    let totalQty = 0;
    let validItemCount = 0;

    const computedItems = items.map((item, idx) => {
      const qty = Math.max(0, toNumber(item.qty, 0));
      const rate = Math.max(0, toNumber(item.rate, 0));
      const gstRate = gstEnabled ? Math.max(0, Math.min(100, toNumber(item.gstRate, 18))) : 0;
      const lineAmount = round2(qty * rate);
      subTotal = round2(subTotal + lineAmount);
      totalQty = round2(totalQty + qty);
      if ((item.name && item.name.trim()) || lineAmount > 0) {
        validItemCount += 1;
      }

      return {
        ...item,
        index: idx + 1,
        qty,
        rate,
        gstRate,
        lineAmount,
      };
    });

    const discountType = invoice.discountType === 'percent' ? 'percent' : 'flat';
    const rawDiscountInput = Math.max(0, toNumber(invoice.discountValue, 0));
    let discountAmount = 0;
    let discountPercentExact = 0;

    if (subTotal > 0 && rawDiscountInput > 0) {
      if (discountType === 'percent') {
        const clampedPct = Math.min(100, rawDiscountInput);
        discountAmount = round2((subTotal * clampedPct) / 100);
        discountPercentExact = round2((discountAmount / subTotal) * 100);
      } else {
        discountAmount = round2(Math.min(subTotal, rawDiscountInput));
        discountPercentExact = round2((discountAmount / subTotal) * 100);
      }
    }

    const taxableValue = round2(Math.max(0, subTotal - discountAmount));

    // Proportional discount distribution across line items for accurate per-row GST
    let totalGst = 0;
    const taxSlabs = new Map();
    const enrichedItems = computedItems.map((item) => {
      const share = subTotal > 0 ? item.lineAmount / subTotal : 0;
      const itemDiscount = round2(discountAmount * share);
      const itemTaxable = round2(Math.max(0, item.lineAmount - itemDiscount));
      const itemTax = gstEnabled ? round2((itemTaxable * item.gstRate) / 100) : 0;
      totalGst = round2(totalGst + itemTax);

      if (gstEnabled && item.gstRate > 0) {
        const prev = taxSlabs.get(item.gstRate) || { rate: item.gstRate, taxable: 0, tax: 0 };
        prev.taxable = round2(prev.taxable + itemTaxable);
        prev.tax = round2(prev.tax + itemTax);
        taxSlabs.set(item.gstRate, prev);
      }

      return {
        ...item,
        itemDiscount,
        itemTaxable,
        itemTax,
        itemTotalWithTax: round2(itemTaxable + itemTax),
      };
    });

    let cgstAmount = 0;
    let sgstAmount = 0;
    let igstAmount = 0;

    if (gstEnabled && totalGst > 0) {
      if (useIGST) {
        igstAmount = totalGst;
      } else {
        cgstAmount = round2(totalGst / 2);
        sgstAmount = round2(totalGst - cgstAmount);
      }
    }

    const rawGrandTotal = round2(taxableValue + totalGst);
    const autoRound = invoice.autoRoundOff !== false;
    const grandTotal = autoRound ? Math.round(rawGrandTotal) : rawGrandTotal;
    const roundOff = round2(grandTotal - rawGrandTotal);

    const amountReceived = round2(Math.max(0, toNumber(invoice.amountReceived, 0)));
    const balanceDue = round2(Math.max(0, grandTotal - amountReceived));
    const overpaid = round2(Math.max(0, amountReceived - grandTotal));
    const youSaved = discountAmount;

    // Effective average GST % label
    const activeRates = Array.from(taxSlabs.keys()).sort((a, b) => a - b);
    const singleGstRate = activeRates.length === 1 ? activeRates[0] : null;

    return {
      gstEnabled,
      useIGST,
      billToCode,
      supplyCode,
      items: enrichedItems,
      itemCount: validItemCount || computedItems.length,
      totalQty,
      subTotal,
      discountType,
      discountValue: rawDiscountInput,
      discountAmount,
      discountPercentExact,
      taxableValue,
      totalGst,
      cgstAmount,
      sgstAmount,
      igstAmount,
      singleGstRate,
      taxSlabs: Array.from(taxSlabs.values()).sort((a, b) => a.rate - b.rate),
      rawGrandTotal,
      roundOff,
      grandTotal,
      amountReceived,
      balanceDue,
      overpaid,
      youSaved,
      amountInWords: amountInIndianWords(grandTotal),
    };
  }

  function sanitizeFilename(name) {
    return String(name || 'INVOICE')
      .trim()
      .replace(/[\/\\:*?"<>|]+/g, '_')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');
  }

  function formatDisplayDate(isoDate) {
    if (!isoDate) return '—';
    const parts = String(isoDate).split('-');
    if (parts.length !== 3) return isoDate;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const mIdx = parseInt(parts[1], 10) - 1;
    const day = parts[2];
    const year = parts[0];
    if (mIdx < 0 || mIdx > 11) return isoDate;
    return `${day} ${months[mIdx]} ${year}`;
  }

  function addDaysISO(isoDate, days) {
    const d = isoDate ? new Date(isoDate + 'T00:00:00') : new Date();
    if (Number.isNaN(d.getTime())) return '';
    d.setDate(d.getDate() + days);
    return toLocalISO(d);
  }

  function addMonthsISO(isoDate, months) {
    const d = isoDate ? new Date(isoDate + 'T00:00:00') : new Date();
    if (Number.isNaN(d.getTime())) return '';
    d.setMonth(d.getMonth() + months);
    return toLocalISO(d);
  }

  function toLocalISO(date) {
    const d = date instanceof Date ? date : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function getFinancialYear(date) {
    const d = date instanceof Date ? date : new Date();
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    if (m >= 4) {
      return `${y}-${String(y + 1).slice(-2)}`;
    }
    return `${y - 1}-${String(y).slice(-2)}`;
  }

  global.AquaMath = {
    INDIAN_STATES,
    round2,
    toNumber,
    formatINR,
    formatQty,
    formatPercent,
    amountInIndianWords,
    parseStateCode,
    calculateInvoice,
    sanitizeFilename,
    formatDisplayDate,
    addDaysISO,
    addMonthsISO,
    toLocalISO,
    getFinancialYear,
  };
})(window);
