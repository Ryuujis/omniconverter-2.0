/* Sekme 05 Ek Mod — Dosya Araçları (ZIP, Hash, İnceleyici, Şifreleme, Karşılaştırma) */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  // ---------------- Alt mod geçişi (Hızlı Araçlar / Dosya Araçları) ----------------
  const toolModeBtns = document.querySelectorAll('[data-tool-mode]');
  const toolModes = document.querySelectorAll('.tool-mode');
  toolModeBtns.forEach((btn) => btn.addEventListener('click', () => {
    toolModeBtns.forEach((b) => b.classList.toggle('active', b === btn));
    toolModes.forEach((p) => p.classList.toggle('active', p.id === `tool-mode-${btn.dataset.toolMode}`));
  }));

  // ---------------- 1. ZIP Oluşturucu & Tarayıcı ----------------
  const zipDrop = $('zipDrop');
  const zipInput = $('zipInput');
  const zipList = $('zipList');
  const zipMakeBtn = $('zipMakeBtn');
  const zipClearBtn = $('zipClearBtn');
  let zipFiles = [];

  function renderZipList(entries, isArchive) {
    if (!zipList) return;
    zipList.innerHTML = '';
    if (!entries.length) {
      zipList.innerHTML = '<p class="muted">Henüz dosya seçilmedi.</p>';
      return;
    }
    entries.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'file-row';
      if (isArchive) {
        row.innerHTML =
          `<span class="file-row__name">${window.escapeHtml?.(item.name)}</span>` +
          `<button type="button" class="btn btn--ghost btn--sm">Çıkar</button>`;
        row.querySelector('button').addEventListener('click', async () => {
          const blob = await item.entry.async('blob');
          window.downloadBlob?.(blob, item.name.split('/').pop() || 'dosya');
        });
      } else {
        row.innerHTML =
          `<span class="file-row__name">${window.escapeHtml?.(item.name)}</span>` +
          `<span class="muted">${window.formatBytes?.(item.size) || ''}</span>`;
      }
      zipList.appendChild(row);
    });
  }

  if (zipDrop && zipInput) {
    window.bindDropZone?.(zipDrop, zipInput, async (files) => {
      if (files.length === 1 && files[0].name.toLowerCase().endsWith('.zip')) {
        try {
          const zip = await window.JSZip.loadAsync(files[0]);
          const entries = [];
          zip.forEach((relPath, entry) => {
            if (!entry.dir) entries.push({ name: relPath, entry });
          });
          zipFiles = [];
          if (zipMakeBtn) zipMakeBtn.disabled = true;
          renderZipList(entries, true);
          window.showToast?.(`${entries.length} arşiv öğesi listelendi.`, 'success');
        } catch (err) {
          window.showToast?.('ZIP arşivi okunamadı.', 'error');
        }
        return;
      }
      zipFiles = [...zipFiles, ...files];
      if (zipMakeBtn) zipMakeBtn.disabled = !zipFiles.length;
      renderZipList(zipFiles, false);
    });
  }

  zipMakeBtn?.addEventListener('click', async () => {
    if (!zipFiles.length || !window.JSZip) return;
    window.setBusy?.(zipMakeBtn, true);
    try {
      const zip = new window.JSZip();
      zipFiles.forEach((f) => zip.file(f.name, f));
      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      window.downloadBlob?.(blob, 'misacon_arsiv.zip');
      window.showToast?.('ZIP arşivi oluşturuldu.', 'success');
    } finally {
      window.setBusy?.(zipMakeBtn, false);
    }
  });

  zipClearBtn?.addEventListener('click', () => {
    zipFiles = [];
    if (zipMakeBtn) zipMakeBtn.disabled = true;
    renderZipList([], false);
  });

  // ---------------- 2. Dosya İnceleyici & Hash ----------------
  const fiDrop = $('fiDrop');
  const fiInput = $('fiInput');
  const fiMeta = $('fiMeta');

  async function shaHex(alg, buf) {
    const digest = await crypto.subtle.digest(alg, buf);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  if (fiDrop && fiInput) {
    window.bindDropZone?.(fiDrop, fiInput, async (files) => {
      const f = files[0];
      if (!f || !fiMeta) return;
      fiMeta.innerHTML = '<p class="muted">Hesaplanıyor…</p>';
      const buf = await f.arrayBuffer();
      const [h256, h1, h512] = await Promise.all([
        shaHex('SHA-256', buf),
        shaHex('SHA-1', buf),
        shaHex('SHA-512', buf),
      ]);
      const modified = f.lastModified ? new Date(f.lastModified).toLocaleString('tr-TR') : '-';
      fiMeta.innerHTML =
        `<div class="fi-rows">` +
        `<div><span>Ad</span><b>${window.escapeHtml?.(f.name)}</b></div>` +
        `<div><span>Boyut</span><b>${window.formatBytes?.(f.size)} (${f.size.toLocaleString('tr-TR')} B)</b></div>` +
        `<div><span>Tür / MIME</span><b>${window.escapeHtml?.(f.type || 'Bilinmiyor')}</b></div>` +
        `<div><span>Değişiklik</span><b>${window.escapeHtml?.(modified)}</b></div>` +
        `<div><span>SHA-256</span><code>${h256}</code></div>` +
        `<div><span>SHA-1</span><code>${h1}</code></div>` +
        `<div><span>SHA-512</span><code>${h512}</code></div>` +
        `</div>`;
    });
  }

  // ---------------- 3. İstemci İçi AES-GCM Dosya Şifrele & Çöz ----------------
  const encDrop = $('encDrop');
  const encInput = $('encInput');
  const encPass = $('encPass');
  const encBtn = $('encBtn');
  const decBtn = $('decBtn');
  const encInfo = $('encInfo');
  let encFile = null;

  async function deriveAesKey(password, salt, usage) {
    const baseKey = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveKey'],
    );
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      [usage],
    );
  }

  if (encDrop && encInput) {
    window.bindDropZone?.(encDrop, encInput, (files) => {
      encFile = files[0];
      if (!encFile) return;
      if (encInfo) encInfo.textContent = `${encFile.name} (${window.formatBytes?.(encFile.size)})`;
      if (encBtn) encBtn.disabled = false;
      if (decBtn) decBtn.disabled = false;
    });
  }

  encBtn?.addEventListener('click', async () => {
    if (!encFile) return;
    const pass = encPass?.value || '';
    if (!pass) { window.showToast?.('Lütfen bir parola girin.', 'error'); return; }
    try {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const key = await deriveAesKey(pass, salt, 'encrypt');
      const plain = await encFile.arrayBuffer();
      const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain);

      // Header: MAGIC(4="MSCN") + nameLen(2) + nameBytes + salt(16) + iv(12) + cipher
      const nameBytes = new TextEncoder().encode(encFile.name);
      const out = new Uint8Array(4 + 2 + nameBytes.length + 16 + 12 + cipher.byteLength);
      out.set([77, 83, 67, 78], 0);
      new DataView(out.buffer).setUint16(4, nameBytes.length, false);
      out.set(nameBytes, 6);
      out.set(salt, 6 + nameBytes.length);
      out.set(iv, 6 + nameBytes.length + 16);
      out.set(new Uint8Array(cipher), 6 + nameBytes.length + 28);

      window.downloadBlob?.(new Blob([out], { type: 'application/octet-stream' }), `${encFile.name}.menc`);
      window.showToast?.('Dosya AES-256 ile şifrelendi.', 'success');
    } catch (err) {
      window.showToast?.('Şifreleme başarısız.', 'error');
    }
  });

  decBtn?.addEventListener('click', async () => {
    if (!encFile) return;
    const pass = encPass?.value || '';
    if (!pass) { window.showToast?.('Lütfen parolayı girin.', 'error'); return; }
    try {
      const buf = new Uint8Array(await encFile.arrayBuffer());
      if (buf[0] !== 77 || buf[1] !== 83 || buf[2] !== 67 || buf[3] !== 78) {
        throw new Error('Geçersiz .menc dosyası');
      }
      const nameLen = new DataView(buf.buffer).getUint16(4, false);
      const origName = new TextDecoder().decode(buf.slice(6, 6 + nameLen));
      const salt = buf.slice(6 + nameLen, 6 + nameLen + 16);
      const iv = buf.slice(6 + nameLen + 16, 6 + nameLen + 28);
      const cipher = buf.slice(6 + nameLen + 28);
      const key = await deriveAesKey(pass, salt, 'decrypt');
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
      window.downloadBlob?.(new Blob([plain]), origName || 'cozulmus_dosya');
      window.showToast?.('Dosya şifresi çözüldü.', 'success');
    } catch {
      window.showToast?.('Parola hatalı veya dosya bozuk.', 'error');
    }
  });

  // ---------------- 4. Dosya Karşılaştır ----------------
  const cmpA = $('cmpFileA');
  const cmpB = $('cmpFileB');
  const cmpOut = $('cmpOut');

  async function runCompare() {
    const fa = cmpA?.files?.[0];
    const fb = cmpB?.files?.[0];
    if (!fa || !fb || !cmpOut) return;
    const [ha, hb] = await Promise.all([
      shaHex('SHA-256', await fa.arrayBuffer()),
      shaHex('SHA-256', await fb.arrayBuffer()),
    ]);
    const same = ha === hb;
    cmpOut.innerHTML =
      `<div class="cmp-badge ${same ? 'is-same' : 'is-diff'}">${same ? 'İki dosya birebir aynı (SHA-256 eşleşti)' : 'Dosyalar birbirinden farklı'}</div>` +
      `<div class="fi-rows">` +
      `<div><span>1. Dosya</span><b>${window.escapeHtml?.(fa.name)} · ${window.formatBytes?.(fa.size)}</b></div>` +
      `<div><span>2. Dosya</span><b>${window.escapeHtml?.(fb.name)} · ${window.formatBytes?.(fb.size)}</b></div>` +
      `<div><span>SHA-256 (1)</span><code>${ha}</code></div>` +
      `<div><span>SHA-256 (2)</span><code>${hb}</code></div>` +
      `</div>`;
  }

  cmpA?.addEventListener('change', runCompare);
  cmpB?.addEventListener('change', runCompare);
})();
