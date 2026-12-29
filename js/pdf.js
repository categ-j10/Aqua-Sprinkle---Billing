/* Aqua Sprinkle Billing — Dual Single-Page A4 PDF Export Engine */
(function (global) {
  'use strict';

  const cachedExports = {
    invoiceNo: '',
    pending: null, // { filename, blob, url, sizeBytes }
    paid: null,    // { filename, blob, url, sizeBytes }
    generatedAt: null,
  };

  function revokeOldCache() {
    if (cachedExports.pending && cachedExports.pending.url) {
      URL.revokeObjectURL(cachedExports.pending.url);
    }
    if (cachedExports.paid && cachedExports.paid.url) {
      URL.revokeObjectURL(cachedExports.paid.url);
    }
    cachedExports.pending = null;
    cachedExports.paid = null;
  }

  function makeFilename(invoiceNo, version) {
    const clean = global.AquaMath.sanitizeFilename(invoiceNo || 'AQUA_INVOICE');
    return `${clean}_${version === 'paid' ? 'PAID' : 'PENDING'}.pdf`;
  }

  function waitImagesLoaded(container) {
    const imgs = Array.from(container.querySelectorAll('img'));
    return Promise.all(
      imgs.map((img) => {
        if (img.complete && img.naturalWidth > 0) return Promise.resolve();
        return new Promise((resolve) => {
          img.addEventListener('load', resolve, { once: true });
          img.addEventListener('error', resolve, { once: true });
        });
      })
    );
  }

  /**
   * Renders one single-page A4 PDF blob at high DPI (scale 2.8 => ~269 DPI)
   * using local vendored html2canvas + jsPDF so Indian Rupee `₹`, exact stamps,
   * QR placeholder and custom logos render pixel-accurately offline.
   */
  async function generateSinglePdf(invoice, calc, settings, version) {
    if (typeof global.html2canvas !== 'function' || !global.jspdf || !global.jspdf.jsPDF) {
      throw new Error('PDF engine libraries not loaded. Use "Print / Vector PDF" instead.');
    }

    const sandbox = document.createElement('div');
    sandbox.className = 'pdf-render-sandbox';
    sandbox.innerHTML = global.AquaRender.renderInvoiceHTML(invoice, calc, settings, version);
    document.body.appendChild(sandbox);

    try {
      const sheet = sandbox.querySelector('.a4-sheet');
      await waitImagesLoaded(sheet);

      // Give layout a frame to settle cleanly
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      const canvas = await global.html2canvas(sheet, {
        scale: 2.5,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
        width: 794,
        height: 1123,
        windowWidth: 794,
        windowHeight: 1123,
        logging: false,
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.94);
      const { jsPDF } = global.jspdf;
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });

      pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
      const filename = makeFilename(invoice.invoiceNo, version);
      const blob = pdf.output('blob');
      const url = URL.createObjectURL(blob);

      return {
        version,
        filename,
        blob,
        url,
        sizeBytes: blob.size,
      };
    } finally {
      sandbox.remove();
    }
  }

  function triggerDownload(url, filename) {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  /**
   * Generates BOTH single-page A4 PDFs (PENDING + PAID) together,
   * caches their blobs for instant re-download when payment arrives,
   * and optionally downloads both immediately.
   */
  async function generateBothPdfs(invoice, calc, settings, options = {}) {
    const { autoDownload = true, onProgress } = options;
    revokeOldCache();

    if (onProgress) onProgress('Rendering Pre-Payment Invoice PDF…');
    const pendingPdf = await generateSinglePdf(invoice, calc, settings, 'pending');

    if (onProgress) onProgress('Rendering Paid Receipt PDF (with PAID stamp)…');
    const paidPdf = await generateSinglePdf(invoice, calc, settings, 'paid');

    cachedExports.invoiceNo = invoice.invoiceNo;
    cachedExports.pending = pendingPdf;
    cachedExports.paid = paidPdf;
    cachedExports.generatedAt = new Date().toISOString();

    if (autoDownload) {
      triggerDownload(pendingPdf.url, pendingPdf.filename);
      await new Promise((r) => setTimeout(r, 450));
      triggerDownload(paidPdf.url, paidPdf.filename);
    }

    return { pending: pendingPdf, paid: paidPdf };
  }

  function getCachedExports() {
    return cachedExports;
  }

  /**
   * Native @media print 100% vector PDF export (sets document.title temporarily
   * so Chrome/Edge "Save as PDF" suggests the exact filename).
   */
  function printVectorVersion(invoice, calc, settings, version) {
    const stage = document.getElementById('print-stage');
    if (!stage) return;
    stage.innerHTML = global.AquaRender.renderInvoiceHTML(invoice, calc, settings, version);

    const prevTitle = document.title;
    const targetName = makeFilename(invoice.invoiceNo, version).replace(/\.pdf$/i, '');
    document.title = targetName;

    const cleanup = () => {
      document.title = prevTitle;
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);

    setTimeout(() => {
      window.print();
      // Safety restore in case afterprint doesn't fire in some browsers
      setTimeout(cleanup, 1200);
    }, 120);
  }

  function formatBytes(bytes) {
    if (!bytes) return '0 KB';
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  global.AquaPDF = {
    makeFilename,
    generateSinglePdf,
    generateBothPdfs,
    triggerDownload,
    getCachedExports,
    printVectorVersion,
    formatBytes,
  };
})(window);
