/* Sekme 02 Ek Modlar — Görüntü Bozma, Efektler, Sansür & Fotoğraf Stüdyosu */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  // ---------------- Alt mod geçişi (Dönüştür / Bozma / Filigran & Araçlar) ----------------
  const imgModeBtns = document.querySelectorAll('[data-img-mode]');
  const imgModes = document.querySelectorAll('.img-mode');
  imgModeBtns.forEach((btn) => btn.addEventListener('click', () => {
    imgModeBtns.forEach((b) => b.classList.toggle('active', b === btn));
    imgModes.forEach((p) => p.classList.toggle('active', p.id === `img-mode-${btn.dataset.imgMode}`));
  }));

  // ---------------- Mod 2: Görüntü Bozma & Efekt Stüdyosu ----------------
  const distDrop = $('distDrop');
  const distInput = $('distInput');
  const distCanvas = $('distCanvas');
  const distEmpty = $('distEmpty');
  const distInfo = $('distInfo');
  const distDownloadBtn = $('distDownload');
  const distResetBtn = $('distReset');
  const distFormat = $('distFormat');

  const controls = {
    pixelate: $('distPixelate'),
    blur: $('distBlur'),
    glitch: $('distGlitch'),
    scanlines: $('distScanlines'),
    noise: $('distNoise'),
    posterize: $('distPosterize'),
    filter: $('distFilter'),
    redactMode: $('distRedactMode'),
  };

  let srcImg = null;
  let srcName = 'gorsel';
  let redactBoxes = []; // {x, y, w, h, kind} in natural image coordinates
  let dragStart = null;
  let dragCurrent = null;

  function loadImageFile(file, onLoad) {
    if (!file || !file.type.startsWith('image/')) {
      window.showToast?.('Lütfen geçerli bir görsel seçin.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const im = new Image();
      im.onload = () => onLoad(im, file.name.replace(/\.[^.]+$/, '') || 'gorsel');
      im.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function updateSliderLabels() {
    if ($('distPixelateVal')) $('distPixelateVal').textContent = controls.pixelate.value + ' px';
    if ($('distBlurVal')) $('distBlurVal').textContent = controls.blur.value + ' px';
    if ($('distGlitchVal')) $('distGlitchVal').textContent = controls.glitch.value + '%';
    if ($('distScanlinesVal')) $('distScanlinesVal').textContent = controls.scanlines.value + '%';
    if ($('distNoiseVal')) $('distNoiseVal').textContent = controls.noise.value + '%';
    if ($('distPosterizeVal')) {
      const pv = Number(controls.posterize.value);
      $('distPosterizeVal').textContent = pv >= 32 ? 'Kapalı' : `${pv} ton`;
    }
  }

  function applyColorMatrix(d, kind) {
    for (let i = 0; i < d.length; i += 4) {
      let r = d[i], g = d[i + 1], b = d[i + 2];
      if (kind === 'grayscale') {
        const y = 0.299 * r + 0.587 * g + 0.114 * b;
        r = g = b = y;
      } else if (kind === 'sepia') {
        const nr = r * 0.393 + g * 0.769 + b * 0.189;
        const ng = r * 0.349 + g * 0.686 + b * 0.168;
        const nb = r * 0.272 + g * 0.534 + b * 0.131;
        r = nr; g = ng; b = nb;
      } else if (kind === 'invert') {
        r = 255 - r; g = 255 - g; b = 255 - b;
      } else if (kind === 'threshold') {
        const y = (0.299 * r + 0.587 * g + 0.114 * b) >= 128 ? 255 : 0;
        r = g = b = y;
      } else if (kind === 'solarize') {
        r = r > 128 ? 255 - r : r;
        g = g > 128 ? 255 - g : g;
        b = b > 128 ? 255 - b : b;
      } else if (kind === 'sketch') {
        const y = 0.299 * r + 0.587 * g + 0.114 * b;
        const v = y > 170 ? 248 : y > 110 ? 150 : 35;
        r = g = b = v;
      } else if (kind === 'protanopia') {
        r = 0.567 * r + 0.433 * g;
        g = 0.558 * r + 0.442 * g;
        b = 0.242 * g + 0.758 * b;
      } else if (kind === 'deuteranopia') {
        r = 0.625 * r + 0.375 * g;
        g = 0.700 * r + 0.300 * g;
        b = 0.300 * g + 0.700 * b;
      }
      d[i] = Math.min(255, Math.max(0, r));
      d[i + 1] = Math.min(255, Math.max(0, g));
      d[i + 2] = Math.min(255, Math.max(0, b));
    }
  }

  function applyConvolution(ctx, w, h, kernel, divisor, offset) {
    const src = ctx.getImageData(0, 0, w, h);
    const dst = ctx.createImageData(w, h);
    const s = src.data;
    const d = dst.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let r = 0, g = 0, b = 0;
        for (let ky = -1; ky <= 1; ky++) {
          const sy = Math.min(h - 1, Math.max(0, y + ky));
          for (let kx = -1; kx <= 1; kx++) {
            const sx = Math.min(w - 1, Math.max(0, x + kx));
            const idx = (sy * w + sx) * 4;
            const wt = kernel[(ky + 1) * 3 + (kx + 1)];
            r += s[idx] * wt;
            g += s[idx + 1] * wt;
            b += s[idx + 2] * wt;
          }
        }
        const di = (y * w + x) * 4;
        d[di] = Math.min(255, Math.max(0, r / divisor + offset));
        d[di + 1] = Math.min(255, Math.max(0, g / divisor + offset));
        d[di + 2] = Math.min(255, Math.max(0, b / divisor + offset));
        d[di + 3] = s[di + 3];
      }
    }
    ctx.putImageData(dst, 0, 0);
  }

  function renderDistort() {
    if (!srcImg || !distCanvas) return;
    const w = srcImg.naturalWidth;
    const h = srcImg.naturalHeight;
    distCanvas.width = w;
    distCanvas.height = h;
    const ctx = distCanvas.getContext('2d', { willReadFrequently: true });

    const blurPx = Number(controls.blur.value || 0);
    ctx.save();
    ctx.filter = blurPx > 0 ? `blur(${blurPx}px)` : 'none';
    ctx.drawImage(srcImg, 0, 0, w, h);
    ctx.restore();

    // Pikselleştirme
    const px = Number(controls.pixelate.value || 1);
    if (px > 1) {
      const sw = Math.max(1, Math.floor(w / px));
      const sh = Math.max(1, Math.floor(h / px));
      const tmp = document.createElement('canvas');
      tmp.width = sw;
      tmp.height = sh;
      tmp.getContext('2d').drawImage(distCanvas, 0, 0, sw, sh);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(tmp, 0, 0, sw, sh, 0, 0, w, h);
      ctx.restore();
    }

    // Glitch (RGB kanal kaydırma + yatay dilim kayması)
    const glitch = Number(controls.glitch.value || 0);
    if (glitch > 0) {
      const imgData = ctx.getImageData(0, 0, w, h);
      const srcData = new Uint8ClampedArray(imgData.data);
      const d = imgData.data;
      const shift = Math.max(2, Math.round((glitch / 100) * Math.min(60, w * 0.08)));
      for (let y = 0; y < h; y++) {
        const sliceShift = (Math.sin(y * 0.08) > 0.88) ? Math.round(Math.sin(y * 0.37) * shift * 1.6) : 0;
        for (let x = 0; x < w; x++) {
          const rx = Math.min(w - 1, Math.max(0, x + shift + sliceShift));
          const bx = Math.min(w - 1, Math.max(0, x - shift + sliceShift));
          const gx = Math.min(w - 1, Math.max(0, x + sliceShift));
          const di = (y * w + x) * 4;
          d[di] = srcData[(y * w + rx) * 4];
          d[di + 1] = srcData[(y * w + gx) * 4 + 1];
          d[di + 2] = srcData[(y * w + bx) * 4 + 2];
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }

    // Renk efektleri, Posterize & Gürültü
    const filter = controls.filter.value;
    const posterize = Number(controls.posterize.value || 32);
    const noise = Number(controls.noise.value || 0);

    if (filter !== 'none' || posterize < 32 || noise > 0) {
      if (filter === 'emboss') {
        applyConvolution(ctx, w, h, [-2, -1, 0, -1, 1, 1, 0, 1, 2], 1, 128);
      } else if (filter === 'sharpen') {
        applyConvolution(ctx, w, h, [0, -1, 0, -1, 5, -1, 0, -1, 0], 1, 0);
      }

      const imgData = ctx.getImageData(0, 0, w, h);
      const d = imgData.data;

      if (filter !== 'none' && filter !== 'emboss' && filter !== 'sharpen') {
        applyColorMatrix(d, filter);
      }

      if (posterize < 32) {
        const step = 255 / (posterize - 1);
        for (let i = 0; i < d.length; i += 4) {
          d[i] = Math.round(d[i] / step) * step;
          d[i + 1] = Math.round(d[i + 1] / step) * step;
          d[i + 2] = Math.round(d[i + 2] / step) * step;
        }
      }

      if (noise > 0) {
        const amp = (noise / 100) * 110;
        for (let i = 0; i < d.length; i += 4) {
          const n = (Math.random() - 0.5) * amp;
          d[i] = Math.min(255, Math.max(0, d[i] + n));
          d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + n));
          d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + n));
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }

    // Tarama çizgileri (CRT Scanlines)
    const scan = Number(controls.scanlines.value || 0);
    if (scan > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(0, 0, 0, ${(scan / 100) * 0.65})`;
      const step = Math.max(3, Math.round(h / 180));
      for (let y = 0; y < h; y += step * 2) {
        ctx.fillRect(0, y, w, step);
      }
      ctx.restore();
    }

    // Bölge sansür kutuları (Redact / Pixelate Box)
    const boxes = dragCurrent && dragStart
      ? [...redactBoxes, normalizeBox(dragStart, dragCurrent, controls.redactMode.value)]
      : redactBoxes;
    boxes.forEach((box) => {
      if (box.w < 4 || box.h < 4) return;
      if (box.kind === 'black') {
        ctx.fillStyle = '#09090b';
        ctx.fillRect(box.x, box.y, box.w, box.h);
      } else {
        const block = Math.max(8, Math.round(Math.min(box.w, box.h) / 6));
        const sw = Math.max(1, Math.floor(box.w / block));
        const sh = Math.max(1, Math.floor(box.h / block));
        const tmp = document.createElement('canvas');
        tmp.width = sw;
        tmp.height = sh;
        tmp.getContext('2d').drawImage(distCanvas, box.x, box.y, box.w, box.h, 0, 0, sw, sh);
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(tmp, 0, 0, sw, sh, box.x, box.y, box.w, box.h);
        ctx.restore();
      }
    });
  }

  function normalizeBox(a, b, kind) {
    return {
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      w: Math.abs(b.x - a.x),
      h: Math.abs(b.y - a.y),
      kind,
    };
  }

  function canvasPoint(e) {
    const rect = distCanvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * distCanvas.width,
      y: ((e.clientY - rect.top) / rect.height) * distCanvas.height,
    };
  }

  distCanvas?.addEventListener('pointerdown', (e) => {
    if (!srcImg || controls.redactMode.value === 'off') return;
    distCanvas.setPointerCapture(e.pointerId);
    dragStart = canvasPoint(e);
    dragCurrent = dragStart;
  });
  distCanvas?.addEventListener('pointermove', (e) => {
    if (!dragStart) return;
    dragCurrent = canvasPoint(e);
    renderDistort();
  });
  distCanvas?.addEventListener('pointerup', () => {
    if (!dragStart) return;
    if (dragCurrent) {
      const box = normalizeBox(dragStart, dragCurrent, controls.redactMode.value);
      if (box.w >= 6 && box.h >= 6) redactBoxes.push(box);
    }
    dragStart = null;
    dragCurrent = null;
    renderDistort();
  });

  if (distDrop && distInput) {
    window.bindDropZone?.(distDrop, distInput, (files) => {
      loadImageFile(files[0], (im, name) => {
        srcImg = im;
        srcName = name;
        redactBoxes = [];
        if (distEmpty) distEmpty.hidden = true;
        if (distCanvas) distCanvas.hidden = false;
        if (distDownloadBtn) distDownloadBtn.disabled = false;
        if (distInfo) distInfo.textContent = `${im.naturalWidth} × ${im.naturalHeight} px`;
        renderDistort();
      });
    });
  }

  Object.values(controls).forEach((el) => {
    el?.addEventListener('input', () => {
      updateSliderLabels();
      renderDistort();
    });
    el?.addEventListener('change', () => {
      updateSliderLabels();
      if (distCanvas) {
        distCanvas.style.cursor = controls.redactMode.value === 'off' ? 'default' : 'crosshair';
      }
      renderDistort();
    });
  });

  $('distUndoRedact')?.addEventListener('click', () => {
    redactBoxes.pop();
    renderDistort();
  });

  distResetBtn?.addEventListener('click', () => {
    controls.pixelate.value = 1;
    controls.blur.value = 0;
    controls.glitch.value = 0;
    controls.scanlines.value = 0;
    controls.noise.value = 0;
    controls.posterize.value = 32;
    controls.filter.value = 'none';
    controls.redactMode.value = 'off';
    redactBoxes = [];
    if (distCanvas) distCanvas.style.cursor = 'default';
    updateSliderLabels();
    renderDistort();
  });

  distDownloadBtn?.addEventListener('click', () => {
    if (!srcImg) return;
    const fmt = distFormat.value || 'image/png';
    const ext = fmt === 'image/jpeg' ? 'jpg' : fmt === 'image/webp' ? 'webp' : 'png';
    distCanvas.toBlob((blob) => {
      if (blob) window.downloadBlob?.(blob, `${srcName}_efekt.${ext}`);
    }, fmt, 0.92);
  });

  updateSliderLabels();

  // ---------------- Mod 3: Filigran, Çerçeve, Sosyal Boyut, EXIF & Palet ----------------
  const stDrop = $('stDrop');
  const stInput = $('stInput');
  const stCanvas = $('stCanvas');
  const stEmpty = $('stEmpty');
  const stDownloadBtn = $('stDownload');
  const stMetaBox = $('stMetaBox');
  const stPaletteBox = $('stPaletteBox');

  let stImg = null;
  let stName = 'studyo';

  function extractPalette(canvas) {
    if (!stPaletteBox) return;
    const tmp = document.createElement('canvas');
    tmp.width = 48;
    tmp.height = 48;
    const tctx = tmp.getContext('2d');
    tctx.drawImage(canvas, 0, 0, 48, 48);
    const data = tctx.getImageData(0, 0, 48, 48).data;
    const counts = new Map();
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      const r = Math.round(data[i] / 24) * 24;
      const g = Math.round(data[i + 1] / 24) * 24;
      const b = Math.round(data[i + 2] / 24) * 24;
      const hex = '#' + [r, g, b].map((v) => Math.min(255, v).toString(16).padStart(2, '0')).join('').toUpperCase();
      counts.set(hex, (counts.get(hex) || 0) + 1);
    }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([hex]) => hex);
    stPaletteBox.innerHTML = '';
    top.forEach((hex) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.innerHTML = `<span style="width:12px;height:12px;border-radius:50%;background:${hex};border:1px solid rgba(128,128,128,.35)"></span>${hex}`;
      chip.addEventListener('click', () => {
        navigator.clipboard?.writeText(hex);
        window.showToast?.(`${hex} panoya kopyalandı`, 'success');
      });
      stPaletteBox.appendChild(chip);
    });
  }

  function renderStudio() {
    if (!stImg || !stCanvas) return;
    const preset = $('stPreset').value;
    let targetW = stImg.naturalWidth;
    let targetH = stImg.naturalHeight;
    if (preset === 'ig-post') { targetW = 1080; targetH = 1080; }
    else if (preset === 'ig-story') { targetW = 1080; targetH = 1920; }
    else if (preset === 'yt-thumb') { targetW = 1280; targetH = 720; }
    else if (preset === 'x-post') { targetW = 1200; targetH = 675; }

    const border = Number($('stBorder').value || 0);
    const borderColor = $('stBorderColor').value || '#ffffff';
    const wmText = ($('stWmText').value || '').trim();
    const wmPos = $('stWmPos').value || 'br';
    const wmOpacity = Number($('stWmOpacity').value || 65) / 100;

    stCanvas.width = targetW + border * 2;
    stCanvas.height = targetH + border * 2;
    const ctx = stCanvas.getContext('2d');

    ctx.fillStyle = borderColor;
    ctx.fillRect(0, 0, stCanvas.width, stCanvas.height);

    // Cover fit inside targetW x targetH
    const scale = Math.max(targetW / stImg.naturalWidth, targetH / stImg.naturalHeight);
    const dw = stImg.naturalWidth * scale;
    const dh = stImg.naturalHeight * scale;
    const dx = border + (targetW - dw) / 2;
    const dy = border + (targetH - dh) / 2;

    ctx.save();
    ctx.beginPath();
    ctx.rect(border, border, targetW, targetH);
    ctx.clip();
    ctx.drawImage(stImg, dx, dy, dw, dh);
    ctx.restore();

    if (wmText) {
      ctx.save();
      ctx.globalAlpha = wmOpacity;
      const fs = Math.max(18, Math.round(Math.min(targetW, targetH) * 0.055));
      ctx.font = `700 ${fs}px system-ui, -apple-system, sans-serif`;
      ctx.fillStyle = $('stWmColor').value || '#ffffff';
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 8;
      const pad = Math.round(fs * 0.9);
      let tx = border + targetW - pad;
      let ty = border + targetH - pad;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      if (wmPos === 'center') {
        tx = border + targetW / 2;
        ty = border + targetH / 2;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
      } else if (wmPos === 'tl') {
        tx = border + pad;
        ty = border + pad;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
      } else if (wmPos === 'bl') {
        tx = border + pad;
        ty = border + targetH - pad;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
      }
      ctx.fillText(wmText, tx, ty);
      ctx.restore();
    }
  }

  if (stDrop && stInput) {
    window.bindDropZone?.(stDrop, stInput, (files) => {
      const f = files[0];
      loadImageFile(f, (im, name) => {
        stImg = im;
        stName = name;
        if (stEmpty) stEmpty.hidden = true;
        if (stCanvas) stCanvas.hidden = false;
        if (stDownloadBtn) stDownloadBtn.disabled = false;
        if (stMetaBox) {
          stMetaBox.textContent = `${im.naturalWidth} × ${im.naturalHeight} px · ${window.formatBytes?.(f.size) || ''} · ${f.type} · İndirirken EXIF temizlenir`;
        }
        renderStudio();
        extractPalette(stCanvas);
      });
    });
  }

  ['stPreset', 'stBorder', 'stBorderColor', 'stWmText', 'stWmPos', 'stWmOpacity', 'stWmColor'].forEach((id) => {
    $(id)?.addEventListener('input', renderStudio);
    $(id)?.addEventListener('change', renderStudio);
  });

  stDownloadBtn?.addEventListener('click', () => {
    if (!stImg) return;
    stCanvas.toBlob((blob) => {
      if (blob) window.downloadBlob?.(blob, `${stName}_studyo.png`);
    }, 'image/png');
  });

  // ---------------- Mod 4: Görsel -> Yazı (OCR) ----------------
  const ocrDrop = $('ocrDrop');
  const ocrInput = $('ocrInput');
  const ocrPreview = $('ocrPreview');
  const ocrEmpty = $('ocrEmpty');
  const ocrRunBtn = $('ocrRunBtn');
  const ocrBadge = $('ocrBadge');
  const ocrOutput = $('ocrOutput');
  const ocrCopyBtn = $('ocrCopyBtn');
  const ocrTxtBtn = $('ocrTxtBtn');
  let ocrFile = null;

  async function runOcr(file) {
    if (!file) return;
    window.setBusy?.(ocrRunBtn, true);
    if (ocrBadge) ocrBadge.textContent = `${file.name} taranıyor…`;
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/image/ocr', { method: 'POST', body: fd });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.success) throw new Error(j.error || 'Metin okunamadı');
      if (ocrOutput) ocrOutput.value = j.text || '';
      if (ocrBadge) ocrBadge.textContent = j.text ? `${j.lines} satır · ${j.chars} karakter` : 'Metin bulunamadı';
      if (ocrCopyBtn) ocrCopyBtn.disabled = !j.text;
      if (ocrTxtBtn) ocrTxtBtn.disabled = !j.text;
      window.showToast?.(j.text ? 'Fotoğraftaki metin okundu.' : 'Görselde metin algılanamadı.', j.text ? 'success' : 'info');
    } catch (err) {
      if (ocrBadge) ocrBadge.textContent = 'Hata';
      window.showToast?.(err.message || 'OCR başarısız.', 'error');
    } finally {
      window.setBusy?.(ocrRunBtn, false);
    }
  }

  if (ocrDrop && ocrInput) {
    window.bindDropZone?.(ocrDrop, ocrInput, (files) => {
      const f = files[0];
      if (!f || !f.type.startsWith('image/')) {
        window.showToast?.('Lütfen geçerli bir görsel seçin.', 'error');
        return;
      }
      ocrFile = f;
      if (ocrBadge) ocrBadge.textContent = f.name;
      if (ocrRunBtn) ocrRunBtn.disabled = false;
      const reader = new FileReader();
      reader.onload = () => {
        if (ocrPreview) { ocrPreview.src = reader.result; ocrPreview.hidden = false; }
        if (ocrEmpty) ocrEmpty.hidden = true;
      };
      reader.readAsDataURL(f);
      runOcr(f);
    });
  }

  ocrRunBtn?.addEventListener('click', () => runOcr(ocrFile));
  ocrCopyBtn?.addEventListener('click', () => {
    const val = ocrOutput?.value || '';
    if (!val) return;
    navigator.clipboard?.writeText(val);
    window.showToast?.('Metin panoya kopyalandı.', 'success');
  });
  ocrTxtBtn?.addEventListener('click', () => {
    const val = ocrOutput?.value || '';
    if (!val) return;
    const base = (ocrFile?.name || 'metin').replace(/\.[^.]+$/, '');
    window.downloadBlob?.(new Blob([val], { type: 'text/plain;charset=utf-8' }), `${base}_ocr.txt`);
  });
})();
