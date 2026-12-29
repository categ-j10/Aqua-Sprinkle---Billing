/* Aqua Sprinkle Billing — Single-Page A4 HTML Renderer (Pending & Paid) */
(function (global) {
  'use strict';

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Renders strictly single-page A4 markup for either 'pending' or 'paid' version.
   * @param {Object} invoice - Raw invoice state
   * @param {Object} calc - Output from AquaMath.calculateInvoice
   * @param {Object} settings - Business settings
   * @param {'pending'|'paid'} version - Output PDF variant
   */
  function renderInvoiceHTML(invoice, calc, settings, version) {
    const M = global.AquaMath;
    const isPaid = version === 'paid';
    const logoSrc = settings.logoDataUrl || global.AQUA_DEFAULT_LOGO || 'assets/aqua-sprinkle-logo.png';
    const qrSrc = settings.paytmQrDataUrl || '';
    const sigSrc = settings.signatureDataUrl || '';

    const itemCount = calc.items.length;
    const densityClass = itemCount >= 10 ? 'is-compact is-very-compact' : itemCount >= 6 ? 'is-compact' : '';

    // Header Document Title
    let docTitle = 'BILL OF SUPPLY';
    let docSubtitle = 'Non-GST / 0% Inclusive Invoice';
    if (calc.gstEnabled) {
      docTitle = 'TAX INVOICE';
      docSubtitle = isPaid ? 'Original Receipt • Paid Copy' : 'Original for Recipient';
    } else if (isPaid) {
      docTitle = 'PAYMENT RECEIPT';
      docSubtitle = 'Non-GST / 0% Inclusive • Settled Copy';
    }

    // Status Pill
    let statusHtml = '';
    if (isPaid) {
      statusHtml = `
        <span class="inv-status-pill is-success">
          <span class="inv-status-dot"></span> PAYMENT SUCCESS
        </span>
      `;
    } else if (calc.amountReceived > 0 && calc.balanceDue > 0) {
      statusHtml = `
        <span class="inv-status-pill is-partial">
          <span class="inv-status-dot"></span> PARTIAL • PAYMENT DUE
        </span>
      `;
    } else {
      statusHtml = `
        <span class="inv-status-pill is-due">
          <span class="inv-status-dot"></span> PAYMENT DUE
        </span>
      `;
    }

    const modeBadge = calc.gstEnabled
      ? (calc.useIGST ? 'GST Invoice • IGST' : 'GST Invoice • CGST + SGST')
      : 'Non-GST • 0% Tax Incl.';

    // Paid Success Banner (only in PAID version)
    const paidDateText = M.formatDisplayDate(invoice.paidDate || invoice.date);
    const successBanner = isPaid
      ? `
        <div class="inv-success-banner">
          <div class="inv-success-banner-left">
            <span class="inv-success-icon" aria-hidden="true">✓</span>
            <div>
              <div class="inv-success-title">Payment Success — Thank You!</div>
              <div class="inv-success-sub">
                Received via ${esc(invoice.paymentMode || 'UPI / Paytm')}
                ${invoice.paymentRef ? ` • Ref: ${esc(invoice.paymentRef)}` : ''}
                • Paid on ${esc(paidDateText)}
              </div>
            </div>
          </div>
          <div class="inv-success-amount">
            Settled: ${esc(M.formatINR(calc.grandTotal))}
            <div style="font-size:8.5px;font-weight:600;color:#047857;">Balance Due: ₹0.00</div>
          </div>
        </div>
      `
      : '';

    // Customer details
    const custName = (invoice.billTo && invoice.billTo.name) ? invoice.billTo.name.trim() : 'Walk-in / Valued Customer';
    const custAddr = (invoice.billTo && invoice.billTo.address) ? invoice.billTo.address.trim() : '—';
    const custMobile = (invoice.billTo && invoice.billTo.mobile) ? invoice.billTo.mobile.trim() : '—';
    const custState = (invoice.billTo && invoice.billTo.state) ? invoice.billTo.state.trim() : 'Kerala - 32';
    const custGstin = (invoice.billTo && invoice.billTo.gstin) ? invoice.billTo.gstin.trim() : '';

    // Line-item rows
    const rowsHtml = calc.items.map((item) => {
      const extras = [];
      if (item.serialNo && item.serialNo.trim()) {
        extras.push(`<span class="inv-item-tag">S/N: ${esc(item.serialNo.trim())}</span>`);
      }
      if (item.warranty && item.warranty.trim()) {
        extras.push(`<span class="inv-item-tag">Warranty: ${esc(item.warranty.trim())}</span>`);
      }
      if (item.note && item.note.trim()) {
        extras.push(`<span>${esc(item.note.trim())}</span>`);
      }

      const qtyText = item.unit ? `${M.formatQty(item.qty)} ${esc(item.unit)}` : M.formatQty(item.qty);

      return `
        <tr>
          <td class="col-idx">${item.index}</td>
          <td class="col-item">
            <div class="inv-item-name">${esc(item.name || 'Custom Item / Service')}</div>
            ${extras.length ? `<div class="inv-item-sub">${extras.join('')}</div>` : ''}
          </td>
          <td class="col-hsn">${esc(item.hsn || '—')}</td>
          <td class="col-qty">${qtyText}</td>
          <td class="col-rate">${esc(M.formatINR(item.rate, false))}</td>
          ${calc.gstEnabled ? `<td class="col-gst">${M.formatQty(item.gstRate)}%<span class="inv-gst-sub">${esc(M.formatINR(item.itemTax, false))}</span></td>` : ''}
          <td class="col-amt">${esc(M.formatINR(item.lineAmount, false))}</td>
        </tr>
      `;
    }).join('');

    // Tax rows with exact per-slab GST percentages
    let taxRowsHtml = '';
    if (calc.gstEnabled) {
      if (calc.taxSlabs && calc.taxSlabs.length > 0) {
        taxRowsHtml = calc.taxSlabs.map((slab) => {
          if (calc.useIGST) {
            return `
              <tr class="is-tax-row">
                <td>IGST (${M.formatQty(slab.rate)}%)</td>
                <td>${esc(M.formatINR(slab.tax))}</td>
              </tr>
            `;
          }
          const halfLbl = M.formatQty(slab.rate / 2);
          const cgst = M.round2(slab.tax / 2);
          const sgst = M.round2(slab.tax - cgst);
          return `
            <tr class="is-tax-row">
              <td>CGST (${halfLbl}%)</td>
              <td>${esc(M.formatINR(cgst))}</td>
            </tr>
            <tr class="is-tax-row">
              <td>SGST (${halfLbl}%)</td>
              <td>${esc(M.formatINR(sgst))}</td>
            </tr>
          `;
        }).join('');
      } else {
        taxRowsHtml = `
          <tr class="is-tax-row">
            <td>GST (0%)</td>
            <td>₹0.00</td>
          </tr>
        `;
      }
    } else {
      taxRowsHtml = `
        <tr class="is-tax-row">
          <td>GST (Non-GST / 0% Incl.)</td>
          <td>₹0.00</td>
        </tr>
      `;
    }

    // Discount row with exact percentage
    const discountRowHtml = calc.discountAmount > 0
      ? `
        <tr class="is-discount">
          <td>Discount (${M.formatPercent(calc.discountPercentExact)})</td>
          <td>- ${esc(M.formatINR(calc.discountAmount))}</td>
        </tr>
      `
      : '';

    const roundOffRowHtml = calc.roundOff !== 0
      ? `
        <tr>
          <td>Round Off</td>
          <td>${calc.roundOff > 0 ? '+' : ''}${esc(M.formatINR(calc.roundOff))}</td>
        </tr>
      `
      : '';

    // Balance & Received display differ intentionally between Pending & Paid
    const shownReceived = isPaid ? calc.grandTotal : calc.amountReceived;
    const shownBalance = isPaid ? 0 : calc.balanceDue;
    const payableForQr = calc.balanceDue > 0 ? calc.balanceDue : calc.grandTotal;

    // Bank / UPI text
    const bankLines = [];
    if (settings.bankName) bankLines.push(`<div>Bank: <strong>${esc(settings.bankName)}</strong></div>`);
    if (settings.bankAccountName) bankLines.push(`<div>A/C Name: <strong>${esc(settings.bankAccountName)}</strong></div>`);
    if (settings.bankAccountNo) bankLines.push(`<div>A/C No: <strong>${esc(settings.bankAccountNo)}</strong></div>`);
    if (settings.bankIfsc) bankLines.push(`<div>IFSC: <strong>${esc(settings.bankIfsc)}</strong>${settings.bankBranch ? ` • ${esc(settings.bankBranch)}` : ''}</div>`);
    else if (settings.bankBranch) bankLines.push(`<div>Branch: <strong>${esc(settings.bankBranch)}</strong></div>`);
    if (settings.upiId) bankLines.push(`<div class="inv-upi-pill">UPI: ${esc(settings.upiId)}</div>`);

    // Left payment block: Paytm QR box in PENDING vs confirmation card + angled PAID stamp in PAID
    const paidStampHtml = isPaid
      ? `
        <div class="inv-paid-stamp" aria-label="Paid Stamp">
          <div class="inv-paid-stamp-inner">
            <div class="inv-paid-stamp-word">PAID</div>
            <div class="inv-paid-stamp-sub">${esc(paidDateText)}</div>
            <div class="inv-paid-stamp-sub">${esc(invoice.invoiceNo || '')}</div>
          </div>
        </div>
      `
      : '';

    const paymentBlockHtml = isPaid
      ? `
        <div class="inv-pay-box is-paid-box">
          ${paidStampHtml}
          <div class="inv-paid-confirm-body">
            <div class="inv-paid-confirm-head">
              <span class="inv-success-icon" style="width:18px;height:18px;font-size:11px;" aria-hidden="true">✓</span>
              <span class="inv-paid-confirm-title">Payment Received in Full</span>
            </div>
            <div class="inv-paid-confirm-grid" style="grid-template-columns:1fr;gap:2.5px;">
              <div>Mode: <strong>${esc(invoice.paymentMode || 'UPI / Paytm')}</strong></div>
              <div>Paid Date: <strong>${esc(paidDateText)}</strong></div>
              <div>Amount Paid: <strong>${esc(M.formatINR(calc.grandTotal))}</strong></div>
              <div>Balance Due: <strong>₹0.00</strong></div>
              ${invoice.paymentRef ? `<div>Ref: <strong>${esc(invoice.paymentRef)}</strong></div>` : ''}
            </div>
            <div class="inv-paid-confirm-muted">
              Pay-now prompt closed • Official paid receipt.
            </div>
          </div>
        </div>
      `
      : `
        <div class="inv-pay-box">
          <div class="inv-qr-card">
            <div class="inv-qr-brand-bar">Paytm • UPI QR</div>
            <div class="inv-qr-slot">
              ${qrSrc
                ? `<img src="${qrSrc}" alt="Paytm / UPI QR Code" />`
                : `
                  <div class="inv-qr-placeholder-grid" aria-hidden="true">
                    <div class="inv-qr-ph-cell filled"></div>
                    <div class="inv-qr-ph-cell"></div>
                    <div class="inv-qr-ph-cell filled"></div>
                    <div class="inv-qr-ph-cell"></div>
                    <div class="inv-qr-ph-cell cyan"></div>
                    <div class="inv-qr-ph-cell"></div>
                    <div class="inv-qr-ph-cell filled"></div>
                    <div class="inv-qr-ph-cell"></div>
                    <div class="inv-qr-ph-cell filled"></div>
                  </div>
                  <div class="inv-qr-slot-label">Insert QR Here</div>
                `}
            </div>
            <div class="inv-qr-caption">Scan with Paytm / UPI to Pay</div>
            <div class="inv-qr-amt">Due: ${esc(M.formatINR(payableForQr))}</div>
          </div>
          <div class="inv-bank-details">
            <div class="inv-small-label" style="margin-bottom:3px;">Bank / UPI Payment Details</div>
            ${bankLines.join('')}
            <div style="margin-top:5px;font-size:8.4px;color:#64748b;">
              Please share payment screenshot on <strong>${esc(settings.phone)}</strong> for instant paid receipt.
            </div>
          </div>
        </div>
      `;

    const nextServiceText = invoice.nextServiceDate
      ? `Next Service Due: ${esc(M.formatDisplayDate(invoice.nextServiceDate))}`
      : '';

    const sellerGstinHtml = settings.sellerGstin
      ? `<div><strong>GSTIN:</strong> ${esc(settings.sellerGstin)}</div>`
      : '';

    return `
      <article class="a4-sheet ${isPaid ? 'is-paid' : 'is-pending'} ${densityClass}" data-version="${version}">
        <div class="inv-accent-bar"></div>
        <div class="inv-body">
          <!-- Header -->
          <header class="inv-header">
            <div class="inv-brand">
              <img class="inv-logo-img" src="${logoSrc}" alt="Aqua Sprinkle logo" />
              <div class="inv-business-name">${esc(settings.businessName)}</div>
              <div class="inv-business-meta">
                <div>${esc(settings.address)}</div>
                <div>
                  <strong>Ph:</strong> ${esc(settings.phone)} &nbsp;|&nbsp;
                  <strong>Email:</strong> ${esc(settings.email)} &nbsp;|&nbsp;
                  <strong>Web:</strong> ${esc(settings.website)}
                </div>
                ${sellerGstinHtml}
              </div>
            </div>
            <div class="inv-doc-head">
              <div class="inv-doc-type">${esc(docTitle)}</div>
              <div class="inv-doc-sub">${esc(docSubtitle)}</div>
              ${statusHtml}
              <div class="inv-mode-chip">${esc(modeBadge)}</div>
            </div>
          </header>

          ${successBanner}

          <!-- Bill To & Invoice Metadata -->
          <section class="inv-meta-grid">
            <div class="inv-info-box">
              <div class="inv-box-title">Bill To</div>
              <div class="inv-box-content">
                <div class="inv-cust-name">${esc(custName)}</div>
                <div class="inv-cust-addr">${esc(custAddr)}</div>
                <div class="inv-cust-kv">
                  <div><strong>Mobile:</strong> ${esc(custMobile)}</div>
                  <div><strong>State &amp; Code:</strong> ${esc(custState)}</div>
                  ${custGstin ? `<div><strong>GSTIN:</strong> ${esc(custGstin)}</div>` : ''}
                </div>
              </div>
            </div>
            <div class="inv-info-box">
              <div class="inv-box-title">Invoice Details</div>
              <table class="inv-meta-table">
                <tbody>
                  <tr>
                    <td>Invoice No.</td>
                    <td>${esc(invoice.invoiceNo || '—')}</td>
                  </tr>
                  <tr>
                    <td>Invoice Date</td>
                    <td>${esc(M.formatDisplayDate(invoice.date))}</td>
                  </tr>
                  <tr>
                    <td>${isPaid ? 'Paid Date' : 'Due Date'}</td>
                    <td>${esc(isPaid ? paidDateText : M.formatDisplayDate(invoice.dueDate))}</td>
                  </tr>
                  <tr>
                    <td>Payment Mode</td>
                    <td>${esc(invoice.paymentMode || 'UPI / Paytm')}</td>
                  </tr>
                  <tr>
                    <td>Place of Supply</td>
                    <td>${esc(invoice.placeOfSupply || custState)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <!-- Line Items Table -->
          <section class="inv-items-wrap">
            <table class="inv-table">
              <thead>
                <tr>
                  <th class="col-idx">#</th>
                  <th class="col-item">Item &amp; Description</th>
                  <th class="col-hsn">HSN / SAC</th>
                  <th class="col-qty">Qty</th>
                  <th class="col-rate">Price / Unit (₹)</th>
                  ${calc.gstEnabled ? `<th class="col-gst">GST %</th>` : ''}
                  <th class="col-amt">Amount (₹)</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml || `<tr><td colspan="${calc.gstEnabled ? 7 : 6}" style="text-align:center;color:#94a3b8;padding:18px;">No line items added yet</td></tr>`}
              </tbody>
            </table>
            <div class="inv-item-empty-fill"></div>
            <div class="inv-table-foot-strip">
              <span>Items: <strong>${calc.itemCount}</strong> &nbsp;•&nbsp; Total Quantity: <strong>${M.formatQty(calc.totalQty)}</strong></span>
              <span>Sub Total: <strong>${esc(M.formatINR(calc.subTotal))}</strong></span>
            </div>
          </section>

          <!-- Summary Split Section -->
          <section class="inv-summary-grid">
            <div class="inv-left-stack">
              <div class="inv-words-box">
                <div class="inv-small-label">Invoice Amount in Words</div>
                <div class="inv-words-text">${esc(calc.amountInWords)}</div>
              </div>
              ${paymentBlockHtml}
            </div>

            <div class="inv-totals-card">
              <table class="inv-totals-table">
                <tbody>
                  <tr>
                    <td>Sub Total</td>
                    <td>${esc(M.formatINR(calc.subTotal))}</td>
                  </tr>
                  ${discountRowHtml}
                  <tr class="is-taxable">
                    <td>Taxable Value</td>
                    <td>${esc(M.formatINR(calc.taxableValue))}</td>
                  </tr>
                  ${taxRowsHtml}
                  ${roundOffRowHtml}
                  <tr class="is-grand">
                    <td>Grand Total</td>
                    <td>${esc(M.formatINR(calc.grandTotal))}</td>
                  </tr>
                  <tr class="is-received">
                    <td>${isPaid ? 'Amount Received (Settled)' : 'Amount Received'}</td>
                    <td>${esc(M.formatINR(shownReceived))}</td>
                  </tr>
                  <tr class="is-balance ${isPaid || shownBalance === 0 ? 'is-settled' : 'is-due'}">
                    <td>${isPaid ? 'Balance Due (PAID)' : 'Balance Due'}</td>
                    <td>${esc(M.formatINR(shownBalance))}</td>
                  </tr>
                </tbody>
              </table>
              ${calc.youSaved > 0
                ? `<div class="inv-saved-strip">You Saved ${esc(M.formatINR(calc.youSaved))} (${M.formatPercent(calc.discountPercentExact)} off) on this bill</div>`
                : `<div class="inv-saved-strip" style="color:#64748b;font-weight:500;">All amounts in Indian Rupees (INR)</div>`}
            </div>
          </section>

          <!-- Bottom Band: Service Note, Terms & Conditions, Authorized Signatory -->
          <section class="inv-bottom-grid">
            <div class="inv-notes-stack">
              <div class="inv-note-box">
                <div class="inv-small-label">Service &amp; Warranty Note</div>
                <div class="inv-note-text">${esc(invoice.serviceNote || settings.defaultServiceNote)}</div>
                ${nextServiceText ? `<div class="inv-service-highlight">${nextServiceText}</div>` : ''}
              </div>
              <div class="inv-note-box" style="flex:1;">
                <div class="inv-small-label">Terms &amp; Conditions</div>
                <div class="inv-note-text">${esc(invoice.terms || settings.defaultTerms)}</div>
              </div>
            </div>

            <div class="inv-sign-box">
              <div class="inv-sign-for">${esc(settings.signatoryLabel || ('For ' + settings.businessName))}</div>
              <div class="inv-sign-visual">
                <div class="inv-company-seal" aria-hidden="true">
                  <span>AQUA</span>
                  <span>SPRINKLE</span>
                  <span style="font-size:4.8px;margin-top:1px;">KUNDARA</span>
                  <span style="font-size:4.8px;">KOLLAM</span>
                </div>
                ${sigSrc ? `<img class="inv-sign-img" src="${sigSrc}" alt="Authorized signature" />` : ''}
              </div>
              <div class="inv-sign-line">${esc(settings.signatoryTitle || 'Authorized Signatory')}</div>
            </div>
          </section>
        </div>

        <footer class="inv-footer-strip">
          <span><strong>Aqua Sprinkle</strong> • Pure Water, Healthy Family • ${esc(settings.website)}</span>
          <span>${isPaid ? 'PRE-GENERATED PAID RECEIPT' : 'PRE-PAYMENT TAX / BILL INVOICE'} &nbsp;|&nbsp; ${esc(invoice.invoiceNo || '')} &nbsp;|&nbsp; Page 1 of 1</span>
        </footer>
      </article>
    `;
  }

  /**
   * Scales an .a4-sheet (794x1123) neatly inside its container wrapper without clipping.
   */
  function applyScaleToBox(scaleBox, maxWidth) {
    if (!scaleBox) return;
    const sheet = scaleBox.querySelector('.a4-sheet');
    if (!sheet) return;
    const A4_W = 794;
    const A4_H = 1123;
    const targetW = Math.max(220, Math.min(A4_W, maxWidth));
    const scale = targetW / A4_W;
    scaleBox.style.width = `${Math.round(A4_W * scale)}px`;
    scaleBox.style.height = `${Math.round(A4_H * scale)}px`;
    sheet.style.transform = `scale(${scale})`;
  }

  global.AquaRender = {
    esc,
    renderInvoiceHTML,
    applyScaleToBox,
  };
})(window);
