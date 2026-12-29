/* Aqua Sprinkle — Single-Page A4 Billing & Dual-PDF Studio Controller */
(function () {
  'use strict';

  const M = window.AquaMath;
  const S = window.AquaStorage;
  const C = window.AquaCatalog;
  const R = window.AquaRender;
  const P = window.AquaPDF;

  let settings = S.getSettings();
  let catalog = S.getCatalog();
  let invoice = S.loadDraft() || S.createBlankInvoice(settings);
  let activeTab = 'pending';
  let catalogDraft = [];
  let previewTimer = null;

  const $ = (id) => document.getElementById(id);

  // ---------------- Toast Notification ----------------
  function showToast(message, type = 'info') {
    const region = $('toast-region');
    if (!region) return;
    const el = document.createElement('div');
    el.className = `toast ${type === 'success' ? 'is-success' : type === 'error' ? 'is-error' : ''}`;
    el.textContent = message;
    region.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }

  // ---------------- Populate Indian States ----------------
  function populateStateSelects() {
    const optionsHtml = M.INDIAN_STATES
      .map((s) => `<option value="${R.esc(s.name + ' - ' + s.code)}">${R.esc(s.name)} - ${R.esc(s.code)}</option>`)
      .join('');
    $('f-cust-state').innerHTML = optionsHtml;
    $('f-place-supply').innerHTML = optionsHtml;
  }

  // ---------------- Sync Topbar Logo & Brand ----------------
  function applyBrandAssetsToChrome() {
    const logoSrc = settings.logoDataUrl || window.AQUA_DEFAULT_LOGO || 'assets/aqua-sprinkle-logo.png';
    $('topbar-logo').src = logoSrc;
    $('saved-count').textContent = String(S.getInvoices().length);
  }

  // ---------------- Form <-> State Sync ----------------
  function writeInvoiceToForm() {
    $('f-inv-no').value = invoice.invoiceNo || '';
    $('f-date').value = invoice.date || '';
    $('f-due-date').value = invoice.dueDate || '';
    $('f-payment-mode').value = invoice.paymentMode || 'UPI / Paytm';
    $('f-place-supply').value = invoice.placeOfSupply || 'Kerala - 32';
    $('f-gst-type').value = invoice.gstTaxType || 'auto';
    $('f-auto-round').checked = invoice.autoRoundOff !== false;

    $('f-cust-name').value = (invoice.billTo && invoice.billTo.name) || '';
    $('f-cust-mobile').value = (invoice.billTo && invoice.billTo.mobile) || '';
    $('f-cust-address').value = (invoice.billTo && invoice.billTo.address) || '';
    $('f-cust-state').value = (invoice.billTo && invoice.billTo.state) || 'Kerala - 32';
    $('f-cust-gstin').value = (invoice.billTo && invoice.billTo.gstin) || '';

    $('f-disc-type').value = invoice.discountType === 'percent' ? 'percent' : 'flat';
    $('f-disc-val').value = invoice.discountValue ? String(invoice.discountValue) : '';
    $('f-amt-received').value = invoice.amountReceived ? String(invoice.amountReceived) : '';
    $('f-paid-date').value = invoice.paidDate || invoice.date || '';
    $('f-pay-ref').value = invoice.paymentRef || '';

    $('f-service-note').value = invoice.serviceNote || '';
    $('f-next-service').value = invoice.nextServiceDate || '';
    $('f-terms').value = invoice.terms || '';

    updateTaxModeUI();
    renderLineItemEditors();
    refreshAllOutputs();
  }

  function updateTaxModeUI() {
    const gstOn = Boolean(invoice.gstEnabled);
    $('btn-tax-gst').setAttribute('aria-pressed', String(gstOn));
    $('btn-tax-nongst').setAttribute('aria-pressed', String(!gstOn));
    $('gst-type-wrap').hidden = !gstOn;
    $('nongst-note-wrap').hidden = gstOn;
  }

  // ---------------- Line Items Editor ----------------
  function buildCatalogOptionsHtml(selectedId) {
    const opts = catalog.map((item) => {
      const sel = item.id === selectedId ? 'selected' : '';
      return `<option value="${R.esc(item.id)}" ${sel}>${R.esc(item.name)} — ₹${M.formatINR(item.price, false)} (HSN: ${R.esc(item.hsn)})</option>`;
    });
    const customSel = !selectedId || selectedId === '__custom__' ? 'selected' : '';
    opts.push(`<option value="__custom__" ${customSel}>✎ Custom / One-Off Item</option>`);
    return opts.join('');
  }

  function renderLineItemEditors() {
    const wrap = $('items-editor-list');
    const head = $('items-sheet-head');
    const headGst = $('items-head-gst');
    const gstOn = Boolean(invoice.gstEnabled);
    const calc = M.calculateInvoice(invoice, settings.stateCode);

    if (head) head.className = `items-sheet-head ${gstOn ? '' : 'no-gst'}`;
    if (headGst) headGst.hidden = !gstOn;

    wrap.innerHTML = invoice.items.map((item, idx) => {
      const enriched = calc.items[idx];
      const lineAmt = M.round2(M.toNumber(item.qty, 0) * M.toNumber(item.rate, 0));
      const lineTax = enriched ? enriched.itemTax : 0;
      const hasMeta = Boolean((item.serialNo && item.serialNo.trim()) || (item.warranty && item.warranty.trim()) || (item.note && item.note.trim()));

      return `
        <div class="item-editor-row" data-uid="${R.esc(item.uid)}">
          <div class="item-grid-line ${gstOn ? '' : 'no-gst'}">
            <span class="item-cell-idx">${idx + 1}</span>
            <div class="item-cell-desc">
              <select class="item-catalog-select" data-action="catalog-pick" aria-label="Choose product from catalog for row ${idx + 1}">
                ${buildCatalogOptionsHtml(item.catalogId)}
              </select>
              <input class="cell-input name-input" type="text" data-field="name" value="${R.esc(item.name)}" placeholder="Item or service name" aria-label="Item name for row ${idx + 1}" />
            </div>
            <div class="item-cell-wrap">
              <span class="m-cell-lbl">HSN / SAC</span>
              <input class="cell-input is-center" type="text" data-field="hsn" value="${R.esc(item.hsn)}" placeholder="HSN" aria-label="HSN or SAC for row ${idx + 1}" />
            </div>
            <div class="item-cell-wrap">
              <span class="m-cell-lbl">Qty</span>
              <input class="cell-input is-num" type="number" min="0" step="any" data-field="qty" value="${R.esc(item.qty)}" aria-label="Quantity for row ${idx + 1}" />
            </div>
            <div class="item-cell-wrap">
              <span class="m-cell-lbl">Unit</span>
              <input class="cell-input is-center" type="text" data-field="unit" value="${R.esc(item.unit || 'Nos')}" placeholder="Unit" aria-label="Unit for row ${idx + 1}" />
            </div>
            <div class="item-cell-wrap">
              <span class="m-cell-lbl">Rate (₹)</span>
              <input class="cell-input is-num" type="number" min="0" step="0.01" data-field="rate" value="${R.esc(item.rate)}" aria-label="Rate for row ${idx + 1}" />
            </div>
            ${gstOn ? `
              <div class="gst-cell-wrap">
                <span class="m-cell-lbl">GST %</span>
                <select class="cell-input is-num" data-field="gstRate" aria-label="GST rate for row ${idx + 1}">
                  ${[0, 5, 12, 18, 28].map((r) => `<option value="${r}" ${Number(item.gstRate) === r ? 'selected' : ''}>${r}%</option>`).join('')}
                </select>
                <span class="gst-cell-amt" data-role="row-tax">+${M.formatINR(lineTax)}</span>
              </div>
            ` : ''}
            <div class="item-cell-wrap is-amt-wrap">
              <span class="m-cell-lbl">Amount</span>
              <span class="item-row-amount" data-role="row-amount">${M.formatINR(lineAmt, false)}</span>
            </div>
            <button type="button" class="btn btn-sm btn-danger-ghost" data-action="remove-row" aria-label="Remove row ${idx + 1}" title="Remove row">✕</button>
          </div>
          <details class="item-meta-details" ${hasMeta ? 'open' : ''}>
            <summary>+ S/N · Warranty · Item Note</summary>
            <div class="item-meta-grid">
              <div class="mini-field">
                <label>Serial Number</label>
                <input type="text" data-field="serialNo" value="${R.esc(item.serialNo || '')}" placeholder="e.g. WC-2026-00921" />
              </div>
              <div class="mini-field">
                <label>Warranty</label>
                <input type="text" data-field="warranty" value="${R.esc(item.warranty || '')}" placeholder="1 Year Comprehensive" />
              </div>
              <div class="mini-field">
                <label>Item Note</label>
                <input type="text" data-field="note" value="${R.esc(item.note || '')}" placeholder="e.g. Kitchen wall mount" />
              </div>
            </div>
          </details>
        </div>
      `;
    }).join('');
  }

  function addItemRow(catalogId) {
    const picked = catalogId === '__custom__'
      ? null
      : (catalog.find((c) => c.id === catalogId) || catalog[0] || null);

    invoice.items.push({
      uid: 'row-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      catalogId: picked ? picked.id : '__custom__',
      name: picked ? picked.name : '',
      hsn: picked ? picked.hsn : '',
      qty: 1,
      unit: picked ? (picked.unit || 'Nos') : 'Nos',
      rate: picked ? Number(picked.price) : 0,
      gstRate: picked ? Number(picked.gstRate ?? 18) : 18,
      serialNo: '',
      warranty: picked ? (picked.warranty || '') : '',
      note: '',
    });
    renderLineItemEditors();
    scheduleRefresh();
  }

  // ---------------- Live Calculation, KPIs & A4 Preview Rendering ----------------
  function refreshAllOutputs() {
    const calc = M.calculateInvoice(invoice, settings.stateCode);

    // Derive display status automatically
    let statusLabel = 'Pending';
    let statusClass = 'pending';
    if (invoice.status === 'paid' || (calc.grandTotal > 0 && calc.balanceDue === 0 && calc.amountReceived >= calc.grandTotal)) {
      statusLabel = 'Paid';
      statusClass = 'paid';
    } else if (calc.amountReceived > 0 && calc.balanceDue > 0) {
      statusLabel = 'Partial';
      statusClass = 'partial';
    }

    $('topbar-inv-no').textContent = invoice.invoiceNo || '—';
    const chip = $('topbar-status-chip');
    chip.textContent = statusLabel;
    chip.className = `status-pill ${statusClass}`;

    // Editor Accounting Ledger + Exact GST % Breakdown
    $('kpi-subtotal').textContent = M.formatINR(calc.subTotal);
    const discRow = $('editor-disc-row');
    if (discRow) {
      discRow.hidden = calc.discountAmount <= 0;
      $('kpi-disc-label').textContent = `Discount (${M.formatPercent(calc.discountPercentExact)})`;
      $('kpi-disc-val').textContent = `- ${M.formatINR(calc.discountAmount)}`;
    }
    if ($('kpi-taxable')) $('kpi-taxable').textContent = M.formatINR(calc.taxableValue);

    const taxWrap = $('editor-tax-breakdown');
    if (taxWrap) {
      if (calc.gstEnabled) {
        if (calc.taxSlabs.length > 0) {
          taxWrap.innerHTML = calc.taxSlabs.map((slab) => {
            if (calc.useIGST) {
              return `<div class="ledger-tax-slab"><span>IGST <span class="tax-rate-tag">${M.formatQty(slab.rate)}%</span></span><span class="val">${M.formatINR(slab.tax)}</span></div>`;
            }
            const halfRate = M.formatQty(slab.rate / 2);
            const cgst = M.round2(slab.tax / 2);
            const sgst = M.round2(slab.tax - cgst);
            return `
              <div class="ledger-tax-slab"><span>CGST <span class="tax-rate-tag">${halfRate}%</span></span><span class="val">${M.formatINR(cgst)}</span></div>
              <div class="ledger-tax-slab"><span>SGST <span class="tax-rate-tag">${halfRate}%</span></span><span class="val">${M.formatINR(sgst)}</span></div>
            `;
          }).join('');
        } else {
          taxWrap.innerHTML = `<div class="ledger-tax-slab"><span>GST <span class="tax-rate-tag">0%</span></span><span class="val">₹0.00</span></div>`;
        }
      } else {
        taxWrap.innerHTML = `<div class="ledger-tax-slab"><span>GST (Non-GST / 0% Incl.)</span><span class="val">₹0.00</span></div>`;
      }
    }

    const roundRow = $('editor-round-row');
    if (roundRow) {
      roundRow.hidden = calc.roundOff === 0;
      $('kpi-round').textContent = `${calc.roundOff > 0 ? '+' : ''}${M.formatINR(calc.roundOff)}`;
    }

    $('kpi-grand').textContent = M.formatINR(calc.grandTotal);
    $('kpi-due').textContent = M.formatINR(calc.balanceDue);
    if ($('m-bar-total')) $('m-bar-total').textContent = M.formatINR(calc.grandTotal);
    if ($('m-end-total')) $('m-end-total').textContent = M.formatINR(calc.grandTotal);
    const dueTile = $('kpi-due-tile');
    dueTile.className = `ledger-row ${calc.balanceDue === 0 && calc.grandTotal > 0 ? 'is-paid' : 'is-due'}`;

    // Refresh inline row tax badges if GST mode is active
    if (calc.gstEnabled) {
      document.querySelectorAll('#items-editor-list .item-editor-row').forEach((row, idx) => {
        const taxEl = row.querySelector('[data-role="row-tax"]');
        if (taxEl && calc.items[idx]) {
          taxEl.textContent = `+${M.formatINR(calc.items[idx].itemTax)}`;
        }
      });
    }

    if (calc.youSaved > 0) {
      $('kpi-saved-wrap').hidden = false;
      $('kpi-saved-badge').textContent = `You Saved ${M.formatINR(calc.youSaved)} (${M.formatPercent(calc.discountPercentExact)} off)`;
    } else {
      $('kpi-saved-wrap').hidden = true;
    }
    $('kpi-words').textContent = calc.amountInWords;

    // Filename chips
    $('chip-pending-name').textContent = P.makeFilename(invoice.invoiceNo, 'pending');
    $('chip-paid-name').textContent = P.makeFilename(invoice.invoiceNo, 'paid');

    // Render A4 sheets into live preview scale boxes
    const pendingHtml = R.renderInvoiceHTML(invoice, calc, settings, 'pending');
    const paidHtml = R.renderInvoiceHTML(invoice, calc, settings, 'paid');

    $('scale-box-pending').innerHTML = pendingHtml;
    $('scale-box-paid').innerHTML = paidHtml;
    $('scale-box-sbs-pending').innerHTML = pendingHtml;
    $('scale-box-sbs-paid').innerHTML = paidHtml;

    rescalePreviewBoxes();
    S.saveDraft(invoice);
  }

  function scheduleRefresh() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(refreshAllOutputs, 60);
  }

  function rescalePreviewBoxes() {
    const stage = $('preview-stage');
    if (!stage) return;
    const availW = Math.max(260, stage.clientWidth - 40);
    if (activeTab === 'pending') {
      R.applyScaleToBox($('scale-box-pending'), Math.min(794, availW));
    } else if (activeTab === 'paid') {
      R.applyScaleToBox($('scale-box-paid'), Math.min(794, availW));
    } else if (activeTab === 'both') {
      const colW = availW < 700 ? availW : Math.floor((availW - 22) / 2);
      R.applyScaleToBox($('scale-box-sbs-pending'), Math.min(794, colW));
      R.applyScaleToBox($('scale-box-sbs-paid'), Math.min(794, colW));
    }
  }

  // ---------------- Accessible Tabs ----------------
  function switchTab(tabKey) {
    activeTab = tabKey;
    const map = {
      pending: { tab: $('tab-pending'), panel: $('panel-pending') },
      paid: { tab: $('tab-paid'), panel: $('panel-paid') },
      both: { tab: $('tab-both'), panel: $('panel-both') },
    };
    Object.entries(map).forEach(([key, pair]) => {
      const isSelected = key === tabKey;
      pair.tab.setAttribute('aria-selected', String(isSelected));
      pair.tab.tabIndex = isSelected ? 0 : -1;
      if (isSelected) {
        pair.panel.removeAttribute('hidden');
      } else {
        pair.panel.setAttribute('hidden', 'until-found');
      }
    });
    requestAnimationFrame(rescalePreviewBoxes);
  }

  // ---------------- Save & Dual PDF Generation ----------------
  function saveCurrentInvoice(showFeedback = true) {
    const calc = M.calculateInvoice(invoice, settings.stateCode);
    if (calc.grandTotal > 0 && calc.balanceDue === 0 && calc.amountReceived >= calc.grandTotal) {
      invoice.status = 'paid';
    } else if (calc.amountReceived > 0 && calc.balanceDue > 0) {
      invoice.status = 'partial';
    } else {
      invoice.status = 'pending';
    }

    S.upsertInvoice(invoice);
    S.advanceSequenceIfMatching(invoice.invoiceNo);
    settings = S.getSettings();
    $('saved-count').textContent = String(S.getInvoices().length);
    refreshAllOutputs();
    if (showFeedback) showToast(`Saved ${invoice.invoiceNo} locally`, 'success');
  }

  async function handleGenerateBoth() {
    const btn = $('btn-generate-both');
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Generating…';

    try {
      saveCurrentInvoice(false);
      const calc = M.calculateInvoice(invoice, settings.stateCode);
      const result = await P.generateBothPdfs(invoice, calc, settings, {
        autoDownload: true,
        onProgress: (msg) => { btn.textContent = msg; },
      });

      $('exp-pending-file').textContent = result.pending.filename;
      $('exp-pending-meta').textContent = `1 Page • A4 • ${P.formatBytes(result.pending.sizeBytes)} • Paytm QR Box`;
      $('exp-paid-file').textContent = result.paid.filename;
      $('exp-paid-meta').textContent = `1 Page • A4 • ${P.formatBytes(result.paid.sizeBytes)} • PAID Stamp`;

      $('dialog-export').showModal();
      showToast('Both Pending & Paid PDFs generated and downloaded!', 'success');
    } catch (err) {
      console.error(err);
      showToast(err.message || 'Could not generate PDFs. Try Print Vector instead.', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }

  async function handleSingleDownload(version) {
    try {
      const calc = M.calculateInvoice(invoice, settings.stateCode);
      const cached = P.getCachedExports();
      if (cached && cached.invoiceNo === invoice.invoiceNo && cached[version]) {
        P.triggerDownload(cached[version].url, cached[version].filename);
        showToast(`Downloaded ${cached[version].filename}`, 'success');
        return;
      }
      showToast(`Rendering ${version.toUpperCase()} PDF…`);
      const pdfObj = await P.generateSinglePdf(invoice, calc, settings, version);
      P.triggerDownload(pdfObj.url, pdfObj.filename);
      setTimeout(() => URL.revokeObjectURL(pdfObj.url), 1500);
      showToast(`Downloaded ${pdfObj.filename}`, 'success');
    } catch (err) {
      console.error(err);
      showToast(err.message || 'PDF export failed.', 'error');
    }
  }

  // ---------------- Catalog Manager Modal ----------------
  function openCatalogModal() {
    catalogDraft = catalog.map((item) => ({ ...item }));
    renderCatalogTable();
  }

  function renderCatalogTable() {
    const tbody = $('catalog-table-body');
    tbody.innerHTML = catalogDraft.map((item, idx) => `
      <tr data-idx="${idx}">
        <td><input type="text" data-cfield="name" value="${R.esc(item.name)}" placeholder="Product or service name" /></td>
        <td><input type="text" data-cfield="hsn" value="${R.esc(item.hsn)}" placeholder="HSN/SAC" /></td>
        <td><input type="number" min="0" step="0.01" data-cfield="price" value="${R.esc(item.price)}" /></td>
        <td><input type="text" data-cfield="unit" value="${R.esc(item.unit || 'Nos')}" /></td>
        <td><input type="number" min="0" max="100" step="1" data-cfield="gstRate" value="${R.esc(item.gstRate ?? 18)}" /></td>
        <td><input type="text" data-cfield="warranty" value="${R.esc(item.warranty || '')}" placeholder="Warranty info" /></td>
        <td style="text-align:center;">
          <button type="button" class="btn btn-sm btn-danger-ghost" data-caction="del" aria-label="Delete catalog item">✕</button>
        </td>
      </tr>
    `).join('');
  }

  // ---------------- History Modal ----------------
  function renderHistoryTable(query = '') {
    const q = query.trim().toLowerCase();
    const list = S.getInvoices().filter((inv) => {
      if (!q) return true;
      const hay = `${inv.invoiceNo} ${(inv.billTo && inv.billTo.name) || ''} ${(inv.billTo && inv.billTo.mobile) || ''}`.toLowerCase();
      return hay.includes(q);
    });

    const tbody = $('history-table-body');
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--slate-500);padding:20px;">No saved invoices found yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = list.map((inv) => {
      const c = M.calculateInvoice(inv, settings.stateCode);
      const st = inv.status === 'paid' ? 'paid' : (inv.status === 'partial' ? 'partial' : 'pending');
      const stLabel = st === 'paid' ? 'Paid' : (st === 'partial' ? 'Partial' : 'Pending');
      return `
        <tr data-id="${R.esc(inv.id)}">
          <td><strong>${R.esc(inv.invoiceNo)}</strong></td>
          <td>${R.esc(M.formatDisplayDate(inv.date))}</td>
          <td>${R.esc((inv.billTo && inv.billTo.name) || 'Walk-in Customer')}<div style="font-size:10.5px;color:var(--slate-500);">${R.esc((inv.billTo && inv.billTo.mobile) || '')}</div></td>
          <td style="font-variant-numeric:tabular-nums;font-weight:700;">${M.formatINR(c.grandTotal)}</td>
          <td><span class="status-pill ${st}">${stLabel}</span></td>
          <td style="white-space:nowrap;">
            <button type="button" class="btn btn-sm" data-haction="load">Open</button>
            <button type="button" class="btn btn-sm" data-haction="markpaid" ${st === 'paid' ? 'disabled' : ''}>Mark Paid</button>
            <button type="button" class="btn btn-sm btn-danger-ghost" data-haction="del">✕</button>
          </td>
        </tr>
      `;
    }).join('');
  }

  // ---------------- Settings Modal ----------------
  function populateSettingsModal() {
    $('s-biz-name').value = settings.businessName || '';
    $('s-gstin').value = settings.sellerGstin || '';
    $('s-address').value = settings.address || '';
    $('s-phone').value = settings.phone || '';
    $('s-email').value = settings.email || '';
    $('s-website').value = settings.website || '';
    $('s-prefix').value = settings.invoicePrefix || 'AS';
    $('s-fy').value = settings.invoiceFY || '2026-27';
    $('s-next-seq').value = String(settings.nextSeq || 381);
    $('s-bank-name').value = settings.bankName || '';
    $('s-bank-accname').value = settings.bankAccountName || '';
    $('s-bank-accno').value = settings.bankAccountNo || '';
    $('s-bank-ifsc').value = settings.bankIfsc || '';
    $('s-upi').value = settings.upiId || '';

    $('thumb-logo').src = settings.logoDataUrl || window.AQUA_DEFAULT_LOGO || 'assets/aqua-sprinkle-logo.png';
    $('thumb-qr-wrap').innerHTML = settings.paytmQrDataUrl
      ? `<img src="${settings.paytmQrDataUrl}" alt="Paytm QR preview" />`
      : `<span>Placeholder</span>`;
    $('thumb-sig-wrap').innerHTML = settings.signatureDataUrl
      ? `<img src="${settings.signatureDataUrl}" alt="Signature preview" />`
      : `<span>Seal Only</span>`;
  }

  function readImageAsDataUrl(file, cb) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => cb(String(reader.result));
    reader.readAsDataURL(file);
  }

  // ---------------- Event Wiring ----------------
  function bindEvents() {
    // Form header & meta
    $('f-inv-no').addEventListener('input', (e) => { invoice.invoiceNo = e.target.value; scheduleRefresh(); });
    $('f-date').addEventListener('change', (e) => { invoice.date = e.target.value; scheduleRefresh(); });
    $('f-due-date').addEventListener('change', (e) => { invoice.dueDate = e.target.value; scheduleRefresh(); });
    $('f-payment-mode').addEventListener('change', (e) => { invoice.paymentMode = e.target.value; scheduleRefresh(); });
    $('f-place-supply').addEventListener('change', (e) => { invoice.placeOfSupply = e.target.value; scheduleRefresh(); });
    $('f-gst-type').addEventListener('change', (e) => { invoice.gstTaxType = e.target.value; scheduleRefresh(); });
    $('f-auto-round').addEventListener('change', (e) => { invoice.autoRoundOff = e.target.checked; scheduleRefresh(); });

    // Tax mode segmented toggle
    $('btn-tax-nongst').addEventListener('click', () => {
      invoice.gstEnabled = false;
      updateTaxModeUI();
      renderLineItemEditors();
      refreshAllOutputs();
    });
    $('btn-tax-gst').addEventListener('click', () => {
      invoice.gstEnabled = true;
      updateTaxModeUI();
      renderLineItemEditors();
      refreshAllOutputs();
    });

    // Bill To
    $('f-cust-name').addEventListener('input', (e) => { invoice.billTo.name = e.target.value; scheduleRefresh(); });
    $('f-cust-mobile').addEventListener('input', (e) => { invoice.billTo.mobile = e.target.value; scheduleRefresh(); });
    $('f-cust-address').addEventListener('input', (e) => { invoice.billTo.address = e.target.value; scheduleRefresh(); });
    $('f-cust-state').addEventListener('change', (e) => {
      invoice.billTo.state = e.target.value;
      invoice.placeOfSupply = e.target.value;
      $('f-place-supply').value = e.target.value;
      scheduleRefresh();
    });
    $('f-cust-gstin').addEventListener('input', (e) => { invoice.billTo.gstin = e.target.value.toUpperCase(); scheduleRefresh(); });

    // Discount & Payments
    $('f-disc-type').addEventListener('change', (e) => { invoice.discountType = e.target.value; scheduleRefresh(); });
    $('f-disc-val').addEventListener('input', (e) => { invoice.discountValue = M.toNumber(e.target.value, 0); scheduleRefresh(); });
    $('f-amt-received').addEventListener('input', (e) => {
      invoice.amountReceived = M.toNumber(e.target.value, 0);
      const c = M.calculateInvoice(invoice, settings.stateCode);
      invoice.status = (c.grandTotal > 0 && c.balanceDue === 0) ? 'paid' : (invoice.amountReceived > 0 ? 'partial' : 'pending');
      scheduleRefresh();
    });
    $('f-paid-date').addEventListener('change', (e) => { invoice.paidDate = e.target.value; scheduleRefresh(); });
    $('f-pay-ref').addEventListener('input', (e) => { invoice.paymentRef = e.target.value; scheduleRefresh(); });

    // Service note & terms
    $('f-service-note').addEventListener('input', (e) => { invoice.serviceNote = e.target.value; scheduleRefresh(); });
    $('f-next-service').addEventListener('change', (e) => { invoice.nextServiceDate = e.target.value; scheduleRefresh(); });
    $('f-terms').addEventListener('input', (e) => { invoice.terms = e.target.value; scheduleRefresh(); });

    // Line-items dynamic delegation
    $('btn-add-row').addEventListener('click', () => addItemRow(catalog[0] ? catalog[0].id : '__custom__'));
    $('btn-add-custom-row').addEventListener('click', () => addItemRow('__custom__'));

    $('items-editor-list').addEventListener('change', (e) => {
      const row = e.target.closest('.item-editor-row');
      if (!row) return;
      const uid = row.dataset.uid;
      const item = invoice.items.find((x) => x.uid === uid);
      if (!item) return;

      if (e.target.dataset.action === 'catalog-pick') {
        const pickedId = e.target.value;
        item.catalogId = pickedId;
        if (pickedId !== '__custom__') {
          const catItem = catalog.find((c) => c.id === pickedId);
          if (catItem) {
            item.name = catItem.name;
            item.hsn = catItem.hsn;
            item.rate = Number(catItem.price);
            item.unit = catItem.unit || 'Nos';
            item.gstRate = Number(catItem.gstRate ?? 18);
            item.warranty = catItem.warranty || '';
          }
        }
        renderLineItemEditors();
        refreshAllOutputs();
      } else if (e.target.dataset.field === 'gstRate') {
        item.gstRate = M.toNumber(e.target.value, 18);
        scheduleRefresh();
      }
    });

    $('items-editor-list').addEventListener('input', (e) => {
      const field = e.target.dataset.field;
      if (!field || field === 'gstRate') return;
      const row = e.target.closest('.item-editor-row');
      if (!row) return;
      const item = invoice.items.find((x) => x.uid === row.dataset.uid);
      if (!item) return;

      if (field === 'qty' || field === 'rate') {
        item[field] = M.toNumber(e.target.value, 0);
        const amtEl = row.querySelector('[data-role="row-amount"]');
        if (amtEl) amtEl.textContent = M.formatINR(M.round2(item.qty * item.rate), false);
      } else {
        item[field] = e.target.value;
      }
      scheduleRefresh();
    });

    $('items-editor-list').addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-action="remove-row"]');
      if (!delBtn) return;
      const row = delBtn.closest('.item-editor-row');
      if (!row) return;
      if (invoice.items.length <= 1) {
        showToast('At least one row is required on an invoice.', 'error');
        return;
      }
      invoice.items = invoice.items.filter((x) => x.uid !== row.dataset.uid);
      renderLineItemEditors();
      refreshAllOutputs();
    });

    // Topbar actions
    $('btn-new-invoice').addEventListener('click', () => {
      settings = S.getSettings();
      invoice = S.createBlankInvoice(settings);
      writeInvoiceToForm();
      if ($('workspace')) {
        $('workspace').dataset.mobileView = 'edit';
        if ($('m-step-edit')) $('m-step-edit').setAttribute('aria-pressed', 'true');
        if ($('m-step-preview')) $('m-step-preview').setAttribute('aria-pressed', 'false');
        if ($('mobile-bar-edit')) $('mobile-bar-edit').hidden = false;
        if ($('mobile-bar-preview')) $('mobile-bar-preview').hidden = true;
      }
      showToast(`Started new bill ${invoice.invoiceNo}`, 'success');
    });
    $('btn-save-invoice').addEventListener('click', () => saveCurrentInvoice(true));
    $('btn-generate-both').addEventListener('click', handleGenerateBoth);

    // Quick open Catalog from line-items card
    $('btn-quick-manage-cat').addEventListener('click', () => {
      openCatalogModal();
      $('dialog-catalog').showModal();
    });

    // Preview Tabs (click + arrow keys)
    const tabButtons = [$('tab-pending'), $('tab-paid'), $('tab-both')];
    tabButtons.forEach((btn, idx) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') {
          const next = tabButtons[(idx + 1) % tabButtons.length];
          next.focus();
          switchTab(next.dataset.tab);
        } else if (e.key === 'ArrowLeft') {
          const prev = tabButtons[(idx - 1 + tabButtons.length) % tabButtons.length];
          prev.focus();
          switchTab(prev.dataset.tab);
        }
      });
    });

    // Preview Toolbar Download & Print buttons
    $('btn-dl-pending').addEventListener('click', () => handleSingleDownload('pending'));
    $('btn-dl-paid').addEventListener('click', () => handleSingleDownload('paid'));
    $('btn-print-active').addEventListener('click', () => {
      const calc = M.calculateInvoice(invoice, settings.stateCode);
      const ver = activeTab === 'paid' ? 'paid' : 'pending';
      P.printVectorVersion(invoice, calc, settings, ver);
    });

    // Export Ready modal actions
    $('btn-exp-dl-pending').addEventListener('click', () => {
      const c = P.getCachedExports();
      if (c.pending) P.triggerDownload(c.pending.url, c.pending.filename);
    });
    $('btn-exp-dl-paid').addEventListener('click', () => {
      const c = P.getCachedExports();
      if (c.paid) P.triggerDownload(c.paid.url, c.paid.filename);
    });
    $('btn-exp-vec-pending').addEventListener('click', () => {
      const calc = M.calculateInvoice(invoice, settings.stateCode);
      P.printVectorVersion(invoice, calc, settings, 'pending');
    });
    $('btn-exp-vec-paid').addEventListener('click', () => {
      const calc = M.calculateInvoice(invoice, settings.stateCode);
      P.printVectorVersion(invoice, calc, settings, 'paid');
    });
    $('btn-exp-mark-paid').addEventListener('click', () => {
      const calc = M.calculateInvoice(invoice, settings.stateCode);
      invoice.amountReceived = calc.grandTotal;
      invoice.status = 'paid';
      invoice.paidDate = M.toLocalISO(new Date());
      writeInvoiceToForm();
      saveCurrentInvoice(false);
      $('dialog-export').close();
      switchTab('paid');
      showToast(`${invoice.invoiceNo} marked as PAID!`, 'success');
    });

    // Modal triggers fallback & sync
    $('btn-open-catalog').addEventListener('click', () => {
      openCatalogModal();
      if (!$('dialog-catalog').open) $('dialog-catalog').showModal();
    });
    $('btn-open-history').addEventListener('click', () => {
      renderHistoryTable($('history-search').value);
      if (!$('dialog-history').open) $('dialog-history').showModal();
    });
    $('btn-open-settings').addEventListener('click', () => {
      populateSettingsModal();
      if (!$('dialog-settings').open) $('dialog-settings').showModal();
    });

    // Fallback for command="close" on older browsers
    document.querySelectorAll('button[command="close"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = $(btn.getAttribute('commandfor'));
        if (target && target.open) target.close();
      });
    });

    // Light-dismiss fallback for browsers without <dialog closedby="any">
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e, dlg) => {
        const r = dlg.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      for (const dlg of document.querySelectorAll('dialog[closedby="any"]')) {
        let downOut = false;
        dlg.addEventListener('pointerdown', (e) => { downOut = outside(e, dlg); });
        dlg.addEventListener('pointerup', (e) => { if (downOut && outside(e, dlg)) dlg.close(); });
      }
    }

    // Catalog CRUD
    $('btn-cat-add').addEventListener('click', () => {
      catalogDraft.push({
        id: C.makeCatalogId(),
        name: '',
        category: 'Custom',
        hsn: '',
        price: 0,
        unit: 'Nos',
        gstRate: 18,
        warranty: '',
      });
      renderCatalogTable();
    });
    $('catalog-table-body').addEventListener('input', (e) => {
      const tr = e.target.closest('tr');
      if (!tr) return;
      const idx = Number(tr.dataset.idx);
      const field = e.target.dataset.cfield;
      if (!field || !catalogDraft[idx]) return;
      catalogDraft[idx][field] = (field === 'price' || field === 'gstRate')
        ? M.toNumber(e.target.value, 0)
        : e.target.value;
    });
    $('catalog-table-body').addEventListener('click', (e) => {
      const del = e.target.closest('[data-caction="del"]');
      if (!del) return;
      const idx = Number(del.closest('tr').dataset.idx);
      catalogDraft.splice(idx, 1);
      renderCatalogTable();
    });
    $('btn-cat-save').addEventListener('click', () => {
      catalog = S.saveCatalog(catalogDraft.filter((i) => i.name && i.name.trim()));
      renderLineItemEditors();
      $('dialog-catalog').close();
      showToast(`Catalog saved (${catalog.length} items)`, 'success');
    });
    $('btn-cat-reset').addEventListener('click', () => {
      catalogDraft = C.cloneDefaults();
      renderCatalogTable();
      showToast('Restored default Aqua Sprinkle catalog. Click Save Catalog to confirm.');
    });
    $('btn-cat-export').addEventListener('click', () => {
      S.downloadJSON(catalog, 'aqua-sprinkle-catalog.json');
      showToast('Catalog exported as JSON', 'success');
    });
    $('input-cat-import').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (!Array.isArray(parsed)) throw new Error('Expected JSON array');
          catalogDraft = parsed.map((x) => ({
            id: x.id || C.makeCatalogId(),
            name: String(x.name || ''),
            category: String(x.category || 'Product'),
            hsn: String(x.hsn || ''),
            price: M.toNumber(x.price, 0),
            unit: String(x.unit || 'Nos'),
            gstRate: M.toNumber(x.gstRate, 18),
            warranty: String(x.warranty || ''),
          }));
          renderCatalogTable();
          showToast(`Imported ${catalogDraft.length} items. Click Save Catalog to apply.`, 'success');
        } catch (_err) {
          showToast('Invalid catalog JSON file.', 'error');
        }
        e.target.value = '';
      };
      reader.readAsText(file);
    });

    // History Search / Actions / Import-Export
    $('history-search').addEventListener('input', (e) => renderHistoryTable(e.target.value));
    $('history-table-body').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-haction]');
      if (!btn) return;
      const id = btn.closest('tr').dataset.id;
      const action = btn.dataset.haction;
      const list = S.getInvoices();
      const target = list.find((i) => i.id === id);
      if (!target) return;

      if (action === 'load') {
        invoice = JSON.parse(JSON.stringify(target));
        writeInvoiceToForm();
        $('dialog-history').close();
        if ($('workspace')) {
          $('workspace').dataset.mobileView = 'edit';
          if ($('m-step-edit')) $('m-step-edit').setAttribute('aria-pressed', 'true');
          if ($('m-step-preview')) $('m-step-preview').setAttribute('aria-pressed', 'false');
          if ($('mobile-bar-edit')) $('mobile-bar-edit').hidden = false;
          if ($('mobile-bar-preview')) $('mobile-bar-preview').hidden = true;
        }
        showToast(`Loaded ${invoice.invoiceNo}`, 'success');
      } else if (action === 'markpaid') {
        const c = M.calculateInvoice(target, settings.stateCode);
        target.amountReceived = c.grandTotal;
        target.status = 'paid';
        target.paidDate = M.toLocalISO(new Date());
        S.upsertInvoice(target);
        if (invoice.id === target.id) {
          invoice = JSON.parse(JSON.stringify(target));
          writeInvoiceToForm();
        }
        renderHistoryTable($('history-search').value);
        showToast(`Marked ${target.invoiceNo} as PAID`, 'success');
      } else if (action === 'del') {
        S.deleteInvoice(id);
        $('saved-count').textContent = String(S.getInvoices().length);
        renderHistoryTable($('history-search').value);
        showToast(`Deleted ${target.invoiceNo}`);
      }
    });
    $('btn-hist-export-all').addEventListener('click', () => {
      S.downloadJSON(S.getInvoices(), `aqua-sprinkle-invoices-${M.toLocalISO(new Date())}.json`);
      showToast('Exported all saved invoices', 'success');
    });
    $('input-hist-import').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          const arr = Array.isArray(parsed) ? parsed : [parsed];
          arr.forEach((inv) => { if (inv && inv.invoiceNo) S.upsertInvoice(inv); });
          $('saved-count').textContent = String(S.getInvoices().length);
          renderHistoryTable($('history-search').value);
          showToast(`Imported ${arr.length} invoice(s)`, 'success');
        } catch (_err) {
          showToast('Invalid invoices JSON file.', 'error');
        }
        e.target.value = '';
      };
      reader.readAsText(file);
    });

    // Settings Save & Asset Uploads
    $('input-logo-upload').addEventListener('change', (e) => {
      readImageAsDataUrl(e.target.files[0], (dataUrl) => {
        settings.logoDataUrl = dataUrl;
        $('thumb-logo').src = dataUrl;
      });
    });
    $('btn-logo-reset').addEventListener('click', () => {
      settings.logoDataUrl = '';
      $('thumb-logo').src = window.AQUA_DEFAULT_LOGO || 'assets/aqua-sprinkle-logo.png';
    });
    $('input-qr-upload').addEventListener('change', (e) => {
      readImageAsDataUrl(e.target.files[0], (dataUrl) => {
        settings.paytmQrDataUrl = dataUrl;
        $('thumb-qr-wrap').innerHTML = `<img src="${dataUrl}" alt="Paytm QR preview" />`;
      });
    });
    $('btn-qr-clear').addEventListener('click', () => {
      settings.paytmQrDataUrl = '';
      $('thumb-qr-wrap').innerHTML = `<span>Placeholder</span>`;
    });
    $('input-sig-upload').addEventListener('change', (e) => {
      readImageAsDataUrl(e.target.files[0], (dataUrl) => {
        settings.signatureDataUrl = dataUrl;
        $('thumb-sig-wrap').innerHTML = `<img src="${dataUrl}" alt="Signature preview" />`;
      });
    });
    $('btn-sig-clear').addEventListener('click', () => {
      settings.signatureDataUrl = '';
      $('thumb-sig-wrap').innerHTML = `<span>Seal Only</span>`;
    });

    $('btn-save-settings').addEventListener('click', () => {
      settings = S.saveSettings({
        ...settings,
        businessName: $('s-biz-name').value.trim() || 'Aqua Sprinkle Water Filter and Purifier',
        sellerGstin: $('s-gstin').value.trim().toUpperCase(),
        address: $('s-address').value.trim(),
        phone: $('s-phone').value.trim(),
        email: $('s-email').value.trim(),
        website: $('s-website').value.trim(),
        invoicePrefix: $('s-prefix').value.trim() || 'AS',
        invoiceFY: $('s-fy').value.trim() || '2026-27',
        nextSeq: Math.max(1, parseInt($('s-next-seq').value, 10) || 381),
        bankName: $('s-bank-name').value.trim(),
        bankAccountName: $('s-bank-accname').value.trim(),
        bankAccountNo: $('s-bank-accno').value.trim(),
        bankIfsc: $('s-bank-ifsc').value.trim().toUpperCase(),
        upiId: $('s-upi').value.trim(),
      });
      applyBrandAssetsToChrome();
      refreshAllOutputs();
      $('dialog-settings').close();
      showToast('Settings saved & applied to live previews', 'success');
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveCurrentInvoice(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        const calc = M.calculateInvoice(invoice, settings.stateCode);
        P.printVectorVersion(invoice, calc, settings, activeTab === 'paid' ? 'paid' : 'pending');
      }
    });

    // Mobile 2-step view switching helper
    function setMobileView(view) {
      const ws = $('workspace');
      if (!ws) return;
      const isPreview = view === 'preview';
      ws.dataset.mobileView = isPreview ? 'preview' : 'edit';
      if ($('m-step-edit')) $('m-step-edit').setAttribute('aria-pressed', String(!isPreview));
      if ($('m-step-preview')) $('m-step-preview').setAttribute('aria-pressed', String(isPreview));
      if ($('mobile-bar-edit')) $('mobile-bar-edit').hidden = isPreview;
      if ($('mobile-bar-preview')) $('mobile-bar-preview').hidden = !isPreview;
      if (isPreview) {
        requestAnimationFrame(() => {
          rescalePreviewBoxes();
          setTimeout(rescalePreviewBoxes, 60);
        });
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    if ($('m-step-edit')) $('m-step-edit').addEventListener('click', () => setMobileView('edit'));
    if ($('m-step-preview')) $('m-step-preview').addEventListener('click', () => setMobileView('preview'));
    if ($('btn-m-preview')) $('btn-m-preview').addEventListener('click', () => setMobileView('preview'));
    if ($('btn-m-end-preview')) $('btn-m-end-preview').addEventListener('click', () => setMobileView('preview'));
    if ($('btn-m-edit')) $('btn-m-edit').addEventListener('click', () => setMobileView('edit'));
    if ($('btn-m-print')) {
      $('btn-m-print').addEventListener('click', () => {
        const calc = M.calculateInvoice(invoice, settings.stateCode);
        P.printVectorVersion(invoice, calc, settings, activeTab === 'paid' ? 'paid' : 'pending');
      });
    }
    if ($('btn-m-both')) $('btn-m-both').addEventListener('click', handleGenerateBoth);

    // Responsive preview scaling
    const ro = new ResizeObserver(() => rescalePreviewBoxes());
    ro.observe($('preview-stage'));
  }

  // ---------------- Boot ----------------
  function init() {
    populateStateSelects();
    applyBrandAssetsToChrome();
    writeInvoiceToForm();
    bindEvents();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
