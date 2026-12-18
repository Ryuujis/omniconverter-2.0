/* Sekme 03 Ek Modlar — PDF Düzenleyici & PDF → Görsel/Metin */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  // ---------------- Mod 5: PDF Düzenleyici ----------------
  const peDrop = $('peDrop');
  const peInput = $('peInput');
  const peAction = $('peAction');
  const pePages = $('pePages');
  const peAngle = $('peAngle');
  const peText = $('peText');
  const pePassword = $('pePassword');
  const peNewPassword = $('peNewPassword');
  const peRunBtn = $('peRunBtn');
  const peBadge = $('peBadge');
  const peMeta = $('peMeta');
  const peInfoBox = $('peInfoBox');

  let peFile = null;

  function updateFieldVisibility() {
    if (!peAction) return;
    const act = peAction.value;
    if ($('pePagesWrap')) $('pePagesWrap').hidden = !['extract', 'delete', 'rotate'].includes(act);
    if ($('peAngleWrap')) $('peAngleWrap').hidden = act !== 'rotate';
    if ($('peTextWrap')) $('peTextWrap').hidden = act !== 'watermark';
    if ($('peNewPassWrap')) $('peNewPassWrap').hidden = act !== 'protect';
  }

  async function inspectPdf(file) {
    peFile = file;
    if (peBadge) peBadge.textContent = file.name;
    if (peMeta) peMeta.textContent = window.formatBytes?.(file.size) || '';
    if (peRunBtn) peRunBtn.disabled = false;

    const fd = new FormData();
    fd.append('file', file);
    if (pePassword?.value) fd.append('password', pePassword.value);
    try {
      const res = await fetch('/api/pdf/inspect', { method: 'POST', body: fd });
      const j = await res.json();
      if (!res.ok || !j.success) throw new Error(j.error || 'İncelenemedi');
      if (j.locked) {
        peInfoBox.innerHTML = '<p class="muted">Bu PDF parola korumalı. İşlem veya inceleme için yukarıya mevcut parolayı girin.</p>';
        return;
      }
      const metaEntries = Object.entries(j.metadata || {});
      peInfoBox.innerHTML =
        `<div class="pdf-stats">` +
        `<div><span>Sayfa</span><b>${j.pages}</b></div>` +
        `<div><span>Boyut</span><b>${window.formatBytes?.(j.size) || ''}</b></div>` +
        `<div><span>Kelime</span><b>${j.word_count}</b></div>` +
        `<div><span>Görsel</span><b>${j.images_count}</b></div>` +
        `<div><span>Ölçü</span><b>${window.escapeHtml?.(j.dimensions) || '-'}</b></div>` +
        `<div><span>Şifreli</span><b>${j.encrypted ? 'Evet' : 'Hayır'}</b></div>` +
        `</div>` +
        (metaEntries.length
          ? `<div class="pdf-meta-list">${metaEntries.map(([k, v]) => `<div><span>${window.escapeHtml?.(k)}</span><code>${window.escapeHtml?.(v)}</code></div>`).join('')}</div>`
          : '<p class="muted" style="margin-top:12px;">Bu belgede ek meta veri bulunmuyor.</p>');
    } catch (err) {
      if (peInfoBox) peInfoBox.innerHTML = `<p class="muted">${window.escapeHtml?.(err.message)}</p>`;
    }
  }

  if (peDrop && peInput) {
    window.bindDropZone?.(peDrop, peInput, (files) => {
      const f = files[0];
      if (!f || !f.name.toLowerCase().endsWith('.pdf')) {
        window.showToast?.('Lütfen bir PDF dosyası seçin.', 'error');
        return;
      }
      inspectPdf(f);
    });
  }

  peAction?.addEventListener('change', updateFieldVisibility);
  updateFieldVisibility();

  peRunBtn?.addEventListener('click', async () => {
    if (!peFile) return;
    window.setBusy?.(peRunBtn, true);
    try {
      const fd = new FormData();
      fd.append('file', peFile);
      fd.append('action', peAction.value);
      if (pePages?.value) fd.append('pages', pePages.value);
      if (peAngle?.value) fd.append('angle', peAngle.value);
      if (peText?.value) fd.append('text', peText.value);
      if (pePassword?.value) fd.append('password', pePassword.value);
      if (peNewPassword?.value) fd.append('new_password', peNewPassword.value);

      const res = await fetch('/api/pdf/process', { method: 'POST', body: fd });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `Sunucu hatası (${res.status})`);
      }
      const blob = await res.blob();
      const disp = res.headers.get('Content-Disposition') || '';
      const m = disp.match(/filename\*=UTF-8''([^;]+)|filename="([^"]+)"/i);
      const fname = decodeURIComponent(m?.[1] || m?.[2] || 'islenmis.pdf');
      window.downloadBlob?.(blob, fname);
      window.showToast?.(`Tamamlandı (${window.formatBytes?.(blob.size) || ''})`, 'success');
    } catch (err) {
      window.showToast?.(err.message || 'PDF işlemi başarısız.', 'error');
    } finally {
      window.setBusy?.(peRunBtn, false);
    }
  });

  // ---------------- Mod 6: PDF → Görsel & Metin ----------------
  const pxDrop = $('pxDrop');
  const pxInput = $('pxInput');
  const pxMode = $('pxMode');
  const pxDpi = $('pxDpi');
  const pxRunBtn = $('pxRunBtn');
  const pxBadge = $('pxBadge');
  const pxOutput = $('pxOutput');
  const pxCopyBtn = $('pxCopyBtn');

  let pxFile = null;
  let lastExtracted = '';

  if (pxDrop && pxInput) {
    window.bindDropZone?.(pxDrop, pxInput, (files) => {
      const f = files[0];
      if (!f || !f.name.toLowerCase().endsWith('.pdf')) {
        window.showToast?.('Lütfen bir PDF dosyası seçin.', 'error');
        return;
      }
      pxFile = f;
      if (pxBadge) pxBadge.textContent = f.name;
      if (pxRunBtn) pxRunBtn.disabled = false;
    });
  }

  pxMode?.addEventListener('change', () => {
    if ($('pxDpiWrap')) {
      $('pxDpiWrap').hidden = !['png', 'jpg', 'webp'].includes(pxMode.value);
    }
  });

  pxRunBtn?.addEventListener('click', async () => {
    if (!pxFile) return;
    window.setBusy?.(pxRunBtn, true);
    try {
      const mode = pxMode.value;
      const fd = new FormData();
      fd.append('file', pxFile);
      if (['png', 'jpg', 'webp'].includes(mode)) {
        fd.append('action', 'to_images');
        fd.append('img_format', mode);
        fd.append('dpi', pxDpi?.value || '150');
        const res = await fetch('/api/pdf/process', { method: 'POST', body: fd });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || 'Dönüştürme başarısız');
        }
        const blob = await res.blob();
        const base = pxFile.name.replace(/\.pdf$/i, '');
        window.downloadBlob?.(blob, `${base}_${mode}.zip`);
        window.showToast?.('Sayfalar ZIP olarak indirildi.', 'success');
      } else {
        fd.append('action', mode === 'html' ? 'to_html' : 'to_text');
        const res = await fetch('/api/pdf/process', { method: 'POST', body: fd });
        const j = await res.json();
        if (!res.ok || !j.success) throw new Error(j.error || 'Çıkarma başarısız');
        lastExtracted = mode === 'html' ? j.html : j.text;
        if (pxOutput) pxOutput.value = lastExtracted;
        if (pxCopyBtn) pxCopyBtn.disabled = !lastExtracted;
        window.showToast?.(`${j.pages} sayfadan içerik çıkarıldı.`, 'success');
      }
    } catch (err) {
      window.showToast?.(err.message || 'İşlem başarısız.', 'error');
    } finally {
      window.setBusy?.(pxRunBtn, false);
    }
  });

  pxCopyBtn?.addEventListener('click', () => {
    if (!lastExtracted) return;
    navigator.clipboard?.writeText(lastExtracted);
    window.showToast?.('Çıkarılan metin panoya kopyalandı.', 'success');
  });
})();
