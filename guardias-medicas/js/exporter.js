/**
 * Módulo de exportación de cuadrantes a PNG (alta resolución) y PDF (A4 apaisado).
 * Utiliza html2canvas y jsPDF con diseño limpio listo para imprimir o colgar en tablón.
 */
(function (global) {
  'use strict';

  function slugify(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function buildFilename(meta, ext) {
    const monthPart = slugify(meta.monthName || 'mes');
    const yearPart = meta.year || new Date().getFullYear();
    const locPart = slugify(meta.municipality || meta.province || 'espana');
    return 'cuadrante-guardias-' + monthPart + '-' + yearPart + '-' + locPart + '.' + ext;
  }

  async function captureElement(element, scale) {
    if (typeof global.html2canvas !== 'function') {
      throw new Error('La librería html2canvas no se ha cargado correctamente. Compruebe su conexión a internet.');
    }

    element.classList.add('export-capturing');
    // Esperar un frame para que el DOM aplique la clase de exportación limpia
    await new Promise(function (resolve) { requestAnimationFrame(function () { setTimeout(resolve, 60); }); });

    try {
      const canvas = await global.html2canvas(element, {
        scale: scale || 2.2,
        useCORS: true,
        backgroundColor: '#FFFFFF',
        logging: false,
        windowWidth: Math.max(element.scrollWidth, 1240)
      });
      return canvas;
    } finally {
      element.classList.remove('export-capturing');
    }
  }

  /**
   * Exporta el contenedor completo (título + calendario + tabla estadística) como PNG de alta resolución.
   */
  async function exportAsPNG(fullContainerEl, meta) {
    if (!fullContainerEl) throw new Error('Contenedor de exportación no encontrado.');
    const canvas = await captureElement(fullContainerEl, 2.5);
    const dataUrl = canvas.toDataURL('image/png', 1.0);

    const link = document.createElement('a');
    link.download = buildFilename(meta, 'png');
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  /**
   * Exporta el cuadrante en PDF orientación horizontal (A4 landscape).
   * - Si cabe nítidamente en 1 página A4 horizontal, lo ajusta en 1 página.
   * - Si el contenido es más alto (p. ej. muchos médicos en la tabla), divide limpiamente
   *   en 2 páginas: Página 1 = Cabecera + Calendario, Página 2 = Cabecera compacta + Estadísticas.
   */
  async function exportAsPDF(fullContainerEl, calendarSectionEl, statsSectionEl, meta) {
    if (!fullContainerEl) throw new Error('Contenedor de exportación no encontrado.');
    const jspdfLib = global.jspdf && global.jspdf.jsPDF;
    if (!jspdfLib) {
      throw new Error('La librería jsPDF no se ha cargado correctamente. Compruebe su conexión a internet.');
    }

    const pdf = new jspdfLib({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
      compress: true
    });

    const pageWidth = pdf.internal.pageSize.getWidth();   // 297 mm
    const pageHeight = pdf.internal.pageSize.getHeight(); // 210 mm
    const margin = 8;
    const availW = pageWidth - margin * 2;
    const availH = pageHeight - margin * 2;

    // Capturar primero el contenedor completo para comprobar proporción
    const fullCanvas = await captureElement(fullContainerEl, 2.2);
    const fullRatio = fullCanvas.height / fullCanvas.width;
    const fitWidthForHeight = availH / fullRatio;

    // Si en 1 página horizontal el ancho resultante ocupa >= 66% del ancho útil, se lee muy bien en 1 página
    if (fitWidthForHeight >= availW * 0.66) {
      let renderW = availW;
      let renderH = availW * fullRatio;
      if (renderH > availH) {
        renderH = availH;
        renderW = availH / fullRatio;
      }
      const x = margin + (availW - renderW) / 2;
      const y = margin + (availH - renderH) / 2;
      pdf.addImage(fullCanvas.toDataURL('image/png', 1.0), 'PNG', x, y, renderW, renderH, undefined, 'FAST');
    } else if (calendarSectionEl && statsSectionEl) {
      // Diseño limpio en 2 páginas A4 horizontales (Página 1: Calendario, Página 2: Estadísticas)
      const calCanvas = await captureElement(calendarSectionEl, 2.3);
      addCanvasCentered(pdf, calCanvas, margin, availW, availH);

      pdf.addPage('a4', 'landscape');

      // Cabecera sutil en página 2
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(11);
      pdf.setTextColor(15, 23, 42);
      const titleLine = 'Resumen Estadístico de Guardias — ' + (meta.monthName || '') + ' ' + (meta.year || '') +
        ' · ' + (meta.municipality || '') + ' (' + (meta.province || '') + ')';
      pdf.text(titleLine, margin, margin + 4);

      const statsCanvas = await captureElement(statsSectionEl, 2.3);
      addCanvasCentered(pdf, statsCanvas, margin, availW, availH - 9, margin + 8);
    } else {
      addCanvasCentered(pdf, fullCanvas, margin, availW, availH);
    }

    pdf.save(buildFilename(meta, 'pdf'));
  }

  function addCanvasCentered(pdf, canvas, margin, availW, availH, topOverride) {
    const ratio = canvas.height / canvas.width;
    let renderW = availW;
    let renderH = availW * ratio;
    if (renderH > availH) {
      renderH = availH;
      renderW = availH / ratio;
    }
    const x = margin + (availW - renderW) / 2;
    const y = (typeof topOverride === 'number' ? topOverride : margin) + (availH - renderH) / 2;
    pdf.addImage(canvas.toDataURL('image/png', 1.0), 'PNG', x, y, renderW, renderH, undefined, 'FAST');
  }

  global.GuardiasExporter = {
    exportAsPNG: exportAsPNG,
    exportAsPDF: exportAsPDF
  };
})(window);
