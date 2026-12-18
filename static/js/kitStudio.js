/* Misacon — Genişletilmiş Araç Stüdyosu (Sekmeler 07–12)
   Metin, Veri/JSON, Geliştirici, Tasarım, Güvenlik ve Yardımcı araçlar.
   Tüm işlemler %100 tarayıcıda çalışır ve yalnızca aktif araç DOM'a çizilir. */
(function () {
  'use strict';

  const esc = (s) => (window.escapeHtml ? window.escapeHtml(s) : String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'));
  const toast = (m, t = 'success') => window.showToast?.(m, t);
  const copy = (text, label = 'Panoya kopyalandı') => {
    if (!text) return;
    navigator.clipboard?.writeText(text).then(() => toast(label, 'success')).catch(() => toast('Kopyalanamadı', 'error'));
  };

  async function shaHex(alg, str) {
    const buf = new TextEncoder().encode(str);
    const dig = await crypto.subtle.digest(alg, buf);
    return Array.from(new Uint8Array(dig)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  function bindCopy(btn, getter) {
    btn?.addEventListener('click', () => copy(typeof getter === 'function' ? getter() : getter));
  }

  // =========================================================================
  // 07 — METİN ARAÇLARI
  // =========================================================================
  const TEXT_TOOLS = [
    {
      id: 'txt-counter', name: 'Kelime & Karakter Sayacı', desc: 'Sözcük, satır ve okuma süresi',
      render(el) {
        el.innerHTML = `
          <div class="pdf-stats" id="tcStats">
            <div><span>Kelime</span><b data-k="words">0</b></div>
            <div><span>Karakter</span><b data-k="chars">0</b></div>
            <div><span>Boşluksuz</span><b data-k="nospace">0</b></div>
            <div><span>Satır</span><b data-k="lines">0</b></div>
            <div><span>Cümle</span><b data-k="sent">0</b></div>
            <div><span>Okuma</span><b data-k="read">0 sn</b></div>
          </div>
          <label class="field" style="margin-top:14px;"><span class="field__label">Metin</span>
            <textarea class="input" id="tcIn" rows="9" placeholder="Metninizi buraya yazın veya yapıştırın…"></textarea>
          </label>`;
        const ta = el.querySelector('#tcIn');
        const upd = () => {
          const v = ta.value;
          const words = v.trim() ? v.trim().split(/\s+/).length : 0;
          const chars = v.length;
          const nospace = v.replace(/\s/g, '').length;
          const lines = v ? v.split(/\r?\n/).length : 0;
          const sent = v.trim() ? v.split(/[.!?]+/).filter((s) => s.trim()).length : 0;
          const sec = Math.ceil((words / 200) * 60);
          const read = sec < 60 ? `${sec} sn` : `${Math.floor(sec / 60)} dk ${sec % 60} sn`;
          const map = { words, chars, nospace, lines, sent, read };
          el.querySelectorAll('[data-k]').forEach((b) => { b.textContent = map[b.dataset.k]; });
        };
        ta.addEventListener('input', upd);
      },
    },
    {
      id: 'txt-case', name: 'Harf & Biçim Dönüştürücü', desc: 'Sentence, aLtErNaTiNg, InVeRsE, camelCase, slug (ConvertCase)',
      render(el) {
        el.innerHTML = `
          <label class="field"><span class="field__label">Metin</span>
            <textarea class="input" id="tcaseIn" rows="6" placeholder="Dönüştürülecek metni buraya yazın veya yapıştırın…"></textarea>
          </label>
          <p class="muted" id="tcaseStat" style="margin-top:6px;font-size:12px;">0 karakter · 0 kelime · 0 satır</p>
          <div class="kit-actions" style="margin-top:10px;">
            <button class="btn btn--ghost btn--sm" data-c="sentence">Sentence case</button>
            <button class="btn btn--ghost btn--sm" data-c="lower">lower case</button>
            <button class="btn btn--ghost btn--sm" data-c="upper">UPPER CASE</button>
            <button class="btn btn--ghost btn--sm" data-c="cap">Capitalized Case</button>
            <button class="btn btn--ghost btn--sm" data-c="title">Title Case</button>
            <button class="btn btn--ghost btn--sm" data-c="alt">aLtErNaTiNg cAsE</button>
            <button class="btn btn--ghost btn--sm" data-c="inv">InVeRsE CaSe</button>
            <button class="btn btn--ghost btn--sm" data-c="camel">camelCase</button>
            <button class="btn btn--ghost btn--sm" data-c="pascal">PascalCase</button>
            <button class="btn btn--ghost btn--sm" data-c="snake">snake_case</button>
            <button class="btn btn--ghost btn--sm" data-c="const">CONSTANT_CASE</button>
            <button class="btn btn--ghost btn--sm" data-c="kebab">kebab-case</button>
            <button class="btn btn--ghost btn--sm" data-c="dot">dot.case</button>
            <button class="btn btn--ghost btn--sm" data-c="path">path/case</button>
            <button class="btn btn--ghost btn--sm" data-c="slug">url-slug</button>
            <button class="btn btn--ghost btn--sm" data-c="reverse">Ters Çevir</button>
          </div>
          <div class="kit-actions" style="margin-top:10px;">
            <button class="btn btn--accent btn--sm" id="tcaseCopy">Kopyala</button>
            <button class="btn btn--ghost btn--sm" id="tcaseDl">TXT İndir</button>
            <button class="btn btn--ghost btn--sm" id="tcaseClr">Temizle</button>
          </div>`;
        const ta = el.querySelector('#tcaseIn');
        const stat = el.querySelector('#tcaseStat');
        const trMap = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'c', Ğ: 'g', İ: 'i', Ö: 'o', Ş: 's', Ü: 'u' };
        const smallWords = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'if', 'in', 'nor', 'of', 'on', 'or', 'so', 'the', 'to', 'up', 'yet', 've', 'ile', 'ya', 'da', 'de', 'ki', 'bu', 'bir', 'için', 'gibi']);
        const wordsOf = (s) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_\-./]+/g, ' ').trim().split(/\s+/).filter(Boolean);
        const updStat = () => {
          const v = ta.value;
          const w = v.trim() ? v.trim().split(/\s+/).length : 0;
          const l = v ? v.split(/\r?\n/).length : 0;
          stat.textContent = `${v.length} karakter · ${w} kelime · ${l} satır`;
        };
        ta.addEventListener('input', updStat);
        el.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => {
          const v = ta.value;
          const k = b.dataset.c;
          if (k === 'upper') ta.value = v.toLocaleUpperCase('tr-TR');
          else if (k === 'lower') ta.value = v.toLocaleLowerCase('tr-TR');
          else if (k === 'cap') ta.value = v.toLocaleLowerCase('tr-TR').replace(/(^|\s)\S/g, (c) => c.toLocaleUpperCase('tr-TR'));
          else if (k === 'title') {
            const parts = v.toLocaleLowerCase('tr-TR').split(/(\s+)/);
            let wi = 0;
            const totalW = parts.filter((p) => p.trim()).length;
            ta.value = parts.map((p) => {
              if (!p.trim()) return p;
              const isEdge = wi === 0 || wi === totalW - 1;
              wi++;
              return (!isEdge && smallWords.has(p)) ? p : p[0].toLocaleUpperCase('tr-TR') + p.slice(1);
            }).join('');
          } else if (k === 'sentence') ta.value = v.toLocaleLowerCase('tr-TR').replace(/(^\s*|[.!?]\s+)\S/g, (c) => c.toLocaleUpperCase('tr-TR'));
          else if (k === 'alt') {
            let i = 0;
            ta.value = Array.from(v).map((ch) => (/\p{L}/u.test(ch) ? ((i++ % 2 === 0) ? ch.toLocaleLowerCase('tr-TR') : ch.toLocaleUpperCase('tr-TR')) : ch)).join('');
          } else if (k === 'inv') {
            ta.value = Array.from(v).map((ch) => (ch === ch.toLocaleUpperCase('tr-TR') ? ch.toLocaleLowerCase('tr-TR') : ch.toLocaleUpperCase('tr-TR'))).join('');
          } else if (k === 'camel') ta.value = wordsOf(v).map((w, i) => i ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase()).join('');
          else if (k === 'pascal') ta.value = wordsOf(v).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join('');
          else if (k === 'snake') ta.value = wordsOf(v).map((w) => w.toLowerCase()).join('_');
          else if (k === 'const') ta.value = wordsOf(v).map((w) => w.toUpperCase()).join('_');
          else if (k === 'kebab') ta.value = wordsOf(v).map((w) => w.toLowerCase()).join('-');
          else if (k === 'dot') ta.value = wordsOf(v).map((w) => w.toLowerCase()).join('.');
          else if (k === 'path') ta.value = wordsOf(v).map((w) => w.toLowerCase()).join('/');
          else if (k === 'slug') ta.value = v.replace(/[çğıöşüÇĞİÖŞÜ]/g, (c) => trMap[c] || c).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
          else if (k === 'reverse') ta.value = Array.from(v).reverse().join('');
          updStat();
        }));
        bindCopy(el.querySelector('#tcaseCopy'), () => ta.value);
        el.querySelector('#tcaseDl').addEventListener('click', () => {
          if (!ta.value) return;
          window.downloadBlob?.(new Blob([ta.value], { type: 'text/plain;charset=utf-8' }), 'metin.txt');
        });
        el.querySelector('#tcaseClr').addEventListener('click', () => { ta.value = ''; updStat(); });
      },
    },
    {
      id: 'txt-styles', name: 'Süslü Yazı & Stiller', desc: 'Kalın, italik, üstü çizili, baş aşağı, baloncuk',
      render(el) {
        const plain = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        const maps = {
          bold: '𝐀𝐁𝐂𝐃𝐄𝐅𝐆𝐇𝐈𝐉𝐊𝐋𝐌𝐍𝐎𝐏𝐐𝐑𝐒𝐓𝐔𝐕𝐖𝐗𝐘𝐙𝐚𝐛𝐜𝐝𝐞𝐟𝐠𝐡𝐢𝐣𝐤𝐥𝐦𝐧𝐨𝐩𝐪𝐫𝐬𝐭𝐮𝐯𝐰𝐱𝐲𝐳𝟎𝟏𝟐𝟑𝟒𝟓𝟔𝟕𝟖𝟗',
          italic: '𝐴𝐵𝐶𝐷𝐸𝐹𝐺𝐻𝐼𝐽𝐾𝐿𝑀𝑁𝑂𝑃𝑄𝑅𝑆𝑇𝑈𝑉𝑊𝑋𝑌𝑍𝑎𝑏𝑐𝑑𝑒𝑓𝑔ℎ𝑖𝑗𝑘𝑙𝑚𝑛𝑜𝑝𝑞𝑟𝑠𝑡𝑢𝑣𝑤𝑥𝑦𝑧0123456789',
          boldItalic: '𝑨𝑩𝑪𝑫𝑬𝑭𝑮𝑯𝑰𝑱𝑲𝑳𝑴𝑵𝑶𝑷𝑸𝑹𝑺𝑻𝑼𝑽𝑾𝑿𝒀𝒁𝒂𝒃𝒄𝒅𝒆𝒇𝒈𝒉𝒊𝒋𝒌𝒍𝒎𝒏𝒐𝒑𝒒𝒓𝒔𝒕𝒖𝒗𝒘𝒙𝒚𝒛𝟎𝟏𝟐𝟑𝟒𝟓𝟔𝟕𝟖𝟗',
          mono: '𝙰𝙱𝙲𝙳𝙴𝙵𝙶𝙷𝙸𝙹𝙺𝙻𝙼𝙽𝙾𝙿𝚀𝚁𝚂𝚃𝚄𝚅𝚆𝚇𝚈𝚉𝚊𝚋𝚌𝚍𝚎𝚏𝚐𝚑𝚒𝚓𝚔𝚕𝚖𝚗𝚘𝚙𝚚𝚛𝚜𝚝𝚞𝚟𝚠𝚡𝚢𝚣𝟶𝟷𝟸𝟹𝟺𝟻𝟼𝟽𝟾𝟿',
          bubble: 'ⒶⒷⒸⒹⒺⒻⒼⒽⒾⒿⓀⓁⓂⓃⓄⓅⓆⓇⓈⓉⓊⓋⓌⓍⓎⓏⓐⓑⓒⓓⓔⓕⓖⓗⓘⓙⓚⓛⓜⓝⓞⓟⓠⓡⓢⓣⓤⓥⓦⓧⓨⓩ⓪①②③④⑤⑥⑦⑧⑨',
          smallCaps: 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀsᴛᴜᴠᴡxʏᴢᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀsᴛᴜᴠᴡxʏᴢ0123456789',
          wide: 'ＡＢＣＤＥＦＧＨＩＪＫＬＭＮＯＰＱＲＳＴＵＶＷＸＹＺａｂｃｄｅｆｇｈｉｊｋｌｍｎｏｐｑｒｓｔｕｖｗｘｙｚ０１２３４５６７８９',
          upside: '∀qƆpƎℲפHIſʞ˥WNOԀQɹS┴∩ΛMX⅄Zɐqɔpǝɟƃɥᴉɾʞlɯuodbɹsʇnʌʍxʎz0ƖᄅƐㄣϛ9ㄥ86',
        };
        const trAscii = (s) => s.replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u')
          .replace(/Ç/g, 'C').replace(/Ğ/g, 'G').replace(/İ/g, 'I').replace(/Ö/g, 'O').replace(/Ş/g, 'S').replace(/Ü/g, 'U');
        const mapText = (s, target, rev = false) => {
          const arr = Array.from(target);
          const out = Array.from(trAscii(s)).map((ch) => {
            const idx = plain.indexOf(ch);
            return idx >= 0 && arr[idx] ? arr[idx] : ch;
          });
          return (rev ? out.reverse() : out).join('');
        };
        const combine = (s, mark) => Array.from(s).map((ch) => (ch === ' ' || ch === '\n' ? ch : ch + mark)).join('');
        const styles = [
          ['Kalın (Bold)', (s) => mapText(s, maps.bold)],
          ['İtalik (Italic)', (s) => mapText(s, maps.italic)],
          ['Kalın İtalik', (s) => mapText(s, maps.boldItalic)],
          ['Üstü Çizili (Strikethrough)', (s) => combine(s, '\u0336')],
          ['Altı Çizili (Underline)', (s) => combine(s, '\u0332')],
          ['Baş Aşağı (Upside Down)', (s) => mapText(s, maps.upside, true)],
          ['Küçük Büyük (Small Caps)', (s) => mapText(s, maps.smallCaps)],
          ['Geniş (Wide / Vaporwave)', (s) => mapText(s, maps.wide)],
          ['Baloncuk (Bubble)', (s) => mapText(s, maps.bubble)],
          ['Daktilo (Monospace)', (s) => mapText(s, maps.mono)],
          ['Ters Çevir (Reverse)', (s) => Array.from(s).reverse().join('')],
        ];
        el.innerHTML = `
          <label class="field"><span class="field__label">Metin</span>
            <input class="input" id="tsIn" value="Merhaba Misacon 2026" placeholder="Stil uygulanacak metni yazın…">
          </label>
          <div class="fi-rows" id="tsList" style="max-height:360px;margin-top:12px;"></div>`;
        const inp = el.querySelector('#tsIn'), list = el.querySelector('#tsList');
        const draw = () => {
          const v = inp.value || '';
          list.innerHTML = '';
          styles.forEach(([label, fn]) => {
            const val = fn(v);
            const row = document.createElement('div');
            row.innerHTML = `<span>${esc(label)}</span><code style="font-size:14px;flex:1;text-align:left;">${esc(val)}</code><button type="button" class="btn btn--ghost btn--sm">Kopyala</button>`;
            row.querySelector('button').addEventListener('click', () => copy(val));
            list.appendChild(row);
          });
        };
        inp.addEventListener('input', draw);
        draw();
      },
    },
    {
      id: 'txt-morse', name: 'Mors Alfabesi Çevirici', desc: 'Metin ↔ Mors kodu',
      render(el) {
        const MORSE = {
          A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---',
          K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-',
          U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
          0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
        };
        const REV = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));
        el.innerHTML = `
          <div class="kit-two">
            <label class="field"><span class="field__label">Metin</span><textarea class="input" id="mrTxt" rows="5" placeholder="SOS MISACON"></textarea></label>
            <label class="field"><span class="field__label">Mors Kodu</span><textarea class="input input--mono" id="mrCode" rows="5" placeholder="... --- ..."></textarea></label>
          </div>
          <div class="kit-actions" style="margin-top:10px;">
            <button class="btn btn--accent btn--sm" id="mrToM">Metin → Mors</button>
            <button class="btn btn--ghost btn--sm" id="mrToT">Mors → Metin</button>
            <button class="btn btn--ghost btn--sm" id="mrCopy">Mors Kopyala</button>
          </div>`;
        const t = el.querySelector('#mrTxt'), m = el.querySelector('#mrCode');
        el.querySelector('#mrToM').addEventListener('click', () => {
          const clean = t.value.replace(/[çÇ]/g, 'C').replace(/[ğĞ]/g, 'G').replace(/[ıİ]/g, 'I').replace(/[öÖ]/g, 'O').replace(/[şŞ]/g, 'S').replace(/[üÜ]/g, 'U').toUpperCase();
          m.value = clean.trim().split(/\s+/).map((w) => Array.from(w).map((c) => MORSE[c] || '').filter(Boolean).join(' ')).join(' / ');
        });
        el.querySelector('#mrToT').addEventListener('click', () => {
          t.value = m.value.trim().split(/\s*\/\s*/).map((w) => w.trim().split(/\s+/).map((c) => REV[c] || '').join('')).join(' ');
        });
        bindCopy(el.querySelector('#mrCopy'), () => m.value);
      },
    },
    {
      id: 'txt-binary', name: 'İkili (Binary) Çevirici', desc: 'Metin ↔ 01010100 ikili kod',
      render(el) {
        el.innerHTML = `
          <div class="kit-two">
            <label class="field"><span class="field__label">Metin</span><textarea class="input" id="bnTxt" rows="5" placeholder="Merhaba"></textarea></label>
            <label class="field"><span class="field__label">Binary (UTF-8)</span><textarea class="input input--mono" id="bnBin" rows="5"></textarea></label>
          </div>
          <div class="kit-actions" style="margin-top:10px;">
            <button class="btn btn--accent btn--sm" id="bnToB">Metin → Binary</button>
            <button class="btn btn--ghost btn--sm" id="bnToT">Binary → Metin</button>
          </div>`;
        const t = el.querySelector('#bnTxt'), b = el.querySelector('#bnBin');
        el.querySelector('#bnToB').addEventListener('click', () => {
          b.value = Array.from(new TextEncoder().encode(t.value)).map((byte) => byte.toString(2).padStart(8, '0')).join(' ');
        });
        el.querySelector('#bnToT').addEventListener('click', () => {
          try {
            const bytes = b.value.trim().split(/\s+/).filter(Boolean).map((s) => parseInt(s, 2));
            t.value = new TextDecoder().decode(new Uint8Array(bytes));
          } catch { toast('Geçersiz binary kodu', 'error'); }
        });
      },
    },
    {
      id: 'txt-lines', name: 'Satır Düzenleyici', desc: 'Tekrarları sil, sırala, karıştır',
      render(el) {
        el.innerHTML = `
          <label class="field"><span class="field__label">Satırlar</span>
            <textarea class="input input--mono" id="tlIn" rows="8" placeholder="Her satıra bir öğe…"></textarea>
          </label>
          <div class="kit-actions" style="margin-top:12px;">
            <button class="btn btn--ghost btn--sm" data-l="dedup">Tekrarları Sil</button>
            <button class="btn btn--ghost btn--sm" data-l="empty">Boş Satırları Sil</button>
            <button class="btn btn--ghost btn--sm" data-l="trim">Kenar Boşluğu Kırp</button>
            <button class="btn btn--ghost btn--sm" data-l="az">A → Z Sırala</button>
            <button class="btn btn--ghost btn--sm" data-l="za">Z → A Sırala</button>
            <button class="btn btn--ghost btn--sm" data-l="len">Uzunluğa Göre</button>
            <button class="btn btn--ghost btn--sm" data-l="shuffle">Karıştır</button>
            <button class="btn btn--accent btn--sm" id="tlCopy">Kopyala</button>
          </div>`;
        const ta = el.querySelector('#tlIn');
        el.querySelectorAll('[data-l]').forEach((b) => b.addEventListener('click', () => {
          let lines = ta.value.split(/\r?\n/);
          const k = b.dataset.l;
          if (k === 'dedup') lines = [...new Set(lines)];
          else if (k === 'empty') lines = lines.filter((l) => l.trim() !== '');
          else if (k === 'trim') lines = lines.map((l) => l.trim());
          else if (k === 'az') lines.sort((a, b2) => a.localeCompare(b2, 'tr'));
          else if (k === 'za') lines.sort((a, b2) => b2.localeCompare(a, 'tr'));
          else if (k === 'len') lines.sort((a, b2) => a.length - b2.length);
          else if (k === 'shuffle') { for (let i = lines.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [lines[i], lines[j]] = [lines[j], lines[i]]; } }
          ta.value = lines.join('\n');
        }));
        bindCopy(el.querySelector('#tlCopy'), () => ta.value);
      },
    },
    {
      id: 'txt-diff', name: 'Metin Karşılaştır (Diff)', desc: 'Satır bazlı fark bulucu',
      render(el) {
        el.innerHTML = `
          <div class="kit-two">
            <label class="field"><span class="field__label">Eski Metin</span><textarea class="input input--mono" id="tdA" rows="6"></textarea></label>
            <label class="field"><span class="field__label">Yeni Metin</span><textarea class="input input--mono" id="tdB" rows="6"></textarea></label>
          </div>
          <div class="kit-diff" id="tdOut" style="margin-top:12px;"></div>`;
        const a = el.querySelector('#tdA'), b = el.querySelector('#tdB'), out = el.querySelector('#tdOut');
        const run = () => {
          const la = a.value.split(/\r?\n/), lb = b.value.split(/\r?\n/);
          const max = Math.max(la.length, lb.length);
          const rows = [];
          for (let i = 0; i < max; i++) {
            const va = la[i], vb = lb[i];
            if (va === vb) rows.push(`<div class="diff-eq">  ${esc(va ?? '')}</div>`);
            else {
              if (va !== undefined) rows.push(`<div class="diff-del">- ${esc(va)}</div>`);
              if (vb !== undefined) rows.push(`<div class="diff-add">+ ${esc(vb)}</div>`);
            }
          }
          out.innerHTML = rows.join('');
        };
        a.addEventListener('input', run);
        b.addEventListener('input', run);
      },
    },
    {
      id: 'txt-replace', name: 'Bul & Değiştir', desc: 'Normal veya Regex ile değiştir',
      render(el) {
        el.innerHTML = `
          <div class="field-row">
            <label class="field"><span class="field__label">Aranan</span><input class="input input--mono" id="trFind"></label>
            <label class="field"><span class="field__label">Yeni Değer</span><input class="input input--mono" id="trRep"></label>
            <label class="field"><span class="field__label">Mod</span>
              <select class="select" id="trMode"><option value="plain">Normal</option><option value="plaini">Harf Duyarsız</option><option value="regex">Regex</option></select>
            </label>
          </div>
          <label class="field" style="margin-top:10px;"><span class="field__label">Metin</span><textarea class="input" id="trIn" rows="7"></textarea></label>
          <div class="kit-actions" style="margin-top:10px;">
            <button class="btn btn--accent btn--sm" id="trGo">Değiştir</button>
            <button class="btn btn--ghost btn--sm" id="trCopy">Kopyala</button>
          </div>`;
        const ta = el.querySelector('#trIn');
        el.querySelector('#trGo').addEventListener('click', () => {
          const f = el.querySelector('#trFind').value, r = el.querySelector('#trRep').value, m = el.querySelector('#trMode').value;
          if (!f) return;
          try {
            if (m === 'regex') ta.value = ta.value.replace(new RegExp(f, 'g'), r);
            else if (m === 'plaini') ta.value = ta.value.replace(new RegExp(f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), r);
            else ta.value = ta.value.split(f).join(r);
            toast('Değiştirildi');
          } catch (e) { toast('Geçersiz Regex: ' + e.message, 'error'); }
        });
        bindCopy(el.querySelector('#trCopy'), () => ta.value);
      },
    },
    {
      id: 'txt-lorem', name: 'Lorem Ipsum Üretici', desc: 'Örnek paragraf oluştur',
      render(el) {
        const pool = [
          'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
          'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.',
          'Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.',
          'Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.',
          'Integer nec odio. Praesent libero. Sed cursus ante dapibus diam. Sed nisi. Nulla quis sem at nibh elementum imperdiet.',
        ];
        el.innerHTML = `
          <div class="kit-actions">
            <label class="field" style="max-width:140px;"><span class="field__label">Paragraf</span><input class="input" id="lrN" type="number" min="1" max="20" value="3"></label>
            <button class="btn btn--accent btn--sm" id="lrGen">Üret</button>
            <button class="btn btn--ghost btn--sm" id="lrCopy">Kopyala</button>
          </div>
          <textarea class="input" id="lrOut" rows="8" style="margin-top:12px;" readonly></textarea>`;
        const out = el.querySelector('#lrOut');
        const gen = () => {
          const n = Math.max(1, Math.min(20, Number(el.querySelector('#lrN').value || 3)));
          out.value = Array.from({ length: n }, (_, i) => pool[i % pool.length] + ' ' + pool[(i + 2) % pool.length]).join('\n\n');
        };
        el.querySelector('#lrGen').addEventListener('click', gen);
        bindCopy(el.querySelector('#lrCopy'), () => out.value);
        gen();
      },
    },
    {
      id: 'txt-md', name: 'Markdown Önizleyici', desc: 'Canlı Markdown → HTML',
      render(el) {
        el.innerHTML = `
          <div class="kit-two">
            <label class="field"><span class="field__label">Markdown</span><textarea class="input input--mono" id="mdIn" rows="10"># Merhaba\n\n**Kalın** ve *italik* yazı.\n\n- Madde 1\n- Madde 2\n\n\`kod örneği\`</textarea></label>
            <div class="field"><span class="field__label">Önizleme</span><div class="kit-md-prev" id="mdOut"></div></div>
          </div>`;
        const ta = el.querySelector('#mdIn'), out = el.querySelector('#mdOut');
        const run = () => {
          let h = esc(ta.value)
            .replace(/^### (.*)$/gm, '<h3>$1</h3>')
            .replace(/^## (.*)$/gm, '<h2>$1</h2>')
            .replace(/^# (.*)$/gm, '<h1>$1</h1>')
            .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
            .replace(/\*(.+?)\*/g, '<i>$1</i>')
            .replace(/`([^`]+)`/g, '<code>$1</code>')
            .replace(/^- (.*)$/gm, '<li>$1</li>')
            .replace(/(<li>.*<\/li>)/gs, '<ul>$1</ul>')
            .replace(/\n{2,}/g, '<br><br>');
          out.innerHTML = h;
        };
        ta.addEventListener('input', run);
        run();
      },
    },
  ];

  // =========================================================================
  // 08 — VERİ & JSON ARAÇLARI
  // =========================================================================
  const DATA_TOOLS = [
    {
      id: 'data-json', name: 'JSON Biçimlendir & Doğrula', desc: 'Formatla, küçült, anahtarları sırala',
      render(el) {
        el.innerHTML = `
          <label class="field"><span class="field__label">JSON</span><textarea class="input input--mono" id="jfIn" rows="9" placeholder='{"ad":"Misacon","yil":2026}'></textarea></label>
          <div class="kit-actions" style="margin-top:10px;">
            <button class="btn btn--accent btn--sm" id="jfFmt">Biçimlendir (2)</button>
            <button class="btn btn--ghost btn--sm" id="jfMin">Küçült (Minify)</button>
            <button class="btn btn--ghost btn--sm" id="jfSort">Anahtarları Sırala</button>
            <button class="btn btn--ghost btn--sm" id="jfCopy">Kopyala</button>
          </div>
          <p class="muted" id="jfMsg" style="margin-top:8px;"></p>`;
        const ta = el.querySelector('#jfIn'), msg = el.querySelector('#jfMsg');
        const sortObj = (v) => Array.isArray(v) ? v.map(sortObj) : (v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortObj(v[k])])) : v);
        const run = (fn) => {
          try {
            const parsed = JSON.parse(ta.value);
            ta.value = fn(parsed);
            msg.textContent = 'Geçerli JSON';
            msg.style.color = 'var(--ok)';
          } catch (e) {
            msg.textContent = 'Hata: ' + e.message;
            msg.style.color = 'var(--bad)';
          }
        };
        el.querySelector('#jfFmt').addEventListener('click', () => run((o) => JSON.stringify(o, null, 2)));
        el.querySelector('#jfMin').addEventListener('click', () => run((o) => JSON.stringify(o)));
        el.querySelector('#jfSort').addEventListener('click', () => run((o) => JSON.stringify(sortObj(o), null, 2)));
        bindCopy(el.querySelector('#jfCopy'), () => ta.value);
      },
    },
    {
      id: 'data-csv', name: 'CSV ↔ JSON Dönüştürücü', desc: 'Çift yönlü tablo dönüştürme',
      render(el) {
        el.innerHTML = `
          <div class="kit-two">
            <label class="field"><span class="field__label">CSV</span><textarea class="input input--mono" id="cjCsv" rows="8" placeholder="ad,yas\nAli,24\nAyse,27"></textarea></label>
            <label class="field"><span class="field__label">JSON</span><textarea class="input input--mono" id="cjJson" rows="8"></textarea></label>
          </div>
          <div class="kit-actions" style="margin-top:10px;">
            <button class="btn btn--accent btn--sm" id="cjToJ">CSV → JSON</button>
            <button class="btn btn--ghost btn--sm" id="cjToC">JSON → CSV</button>
          </div>`;
        const csv = el.querySelector('#cjCsv'), js = el.querySelector('#cjJson');
        el.querySelector('#cjToJ').addEventListener('click', () => {
          const lines = csv.value.trim().split(/\r?\n/);
          if (lines.length < 2) return;
          const headers = lines[0].split(',').map((h) => h.trim());
          const rows = lines.slice(1).map((l) => {
            const vals = l.split(',');
            return Object.fromEntries(headers.map((h, i) => [h, (vals[i] ?? '').trim()]));
          });
          js.value = JSON.stringify(rows, null, 2);
        });
        el.querySelector('#cjToC').addEventListener('click', () => {
          try {
            const arr = JSON.parse(js.value);
            if (!Array.isArray(arr) || !arr.length) throw new Error('JSON dizi olmalı');
            const keys = [...new Set(arr.flatMap((o) => Object.keys(o || {})))];
            const out = [keys.join(','), ...arr.map((o) => keys.map((k) => String(o?.[k] ?? '').replace(/,/g, ' ')).join(','))];
            csv.value = out.join('\n');
          } catch (e) { toast(e.message, 'error'); }
        });
      },
    },
    {
      id: 'data-b64', name: 'Base64 Metin Kodla / Çöz', desc: 'UTF-8 destekli metin kodlama',
      render(el) {
        el.innerHTML = `
          <div class="kit-two">
            <label class="field"><span class="field__label">Düz Metin</span><textarea class="input input--mono" id="bmTxt" rows="6"></textarea></label>
            <label class="field"><span class="field__label">Base64</span><textarea class="input input--mono" id="bmB64" rows="6"></textarea></label>
          </div>
          <div class="kit-actions" style="margin-top:10px;">
            <button class="btn btn--accent btn--sm" id="bmEnc">Kodla →</button>
            <button class="btn btn--ghost btn--sm" id="bmDec">← Çöz</button>
          </div>`;
        const t = el.querySelector('#bmTxt'), b = el.querySelector('#bmB64');
        el.querySelector('#bmEnc').addEventListener('click', () => { b.value = btoa(unescape(encodeURIComponent(t.value))); });
        el.querySelector('#bmDec').addEventListener('click', () => { try { t.value = decodeURIComponent(escape(atob(b.value.trim()))); } catch { toast('Geçersiz Base64', 'error'); } });
      },
    },
    {
      id: 'data-url', name: 'URL Kodla / Çöz', desc: 'encodeURIComponent & decode',
      render(el) {
        el.innerHTML = `
          <label class="field"><span class="field__label">Metin / URL</span><textarea class="input input--mono" id="ueIn" rows="4"></textarea></label>
          <div class="kit-actions" style="margin-top:10px;">
            <button class="btn btn--accent btn--sm" id="ueEnc">Kodla (Encode)</button>
            <button class="btn btn--ghost btn--sm" id="ueDec">Çöz (Decode)</button>
            <button class="btn btn--ghost btn--sm" id="ueCopy">Kopyala</button>
          </div>`;
        const ta = el.querySelector('#ueIn');
        el.querySelector('#ueEnc').addEventListener('click', () => { ta.value = encodeURIComponent(ta.value); });
        el.querySelector('#ueDec').addEventListener('click', () => { try { ta.value = decodeURIComponent(ta.value); } catch { toast('Geçersiz URL kodlaması', 'error'); } });
        bindCopy(el.querySelector('#ueCopy'), () => ta.value);
      },
    },
    {
      id: 'data-jwt', name: 'JWT Çözümleyici', desc: 'Header, Payload ve exp kontrolü',
      render(el) {
        el.innerHTML = `
          <label class="field"><span class="field__label">JWT Token</span><textarea class="input input--mono" id="jwIn" rows="3" placeholder="eyJhbGciOi..."></textarea></label>
          <div class="kit-two" style="margin-top:12px;">
            <label class="field"><span class="field__label">Header</span><textarea class="input input--mono" id="jwH" rows="6" readonly></textarea></label>
            <label class="field"><span class="field__label">Payload</span><textarea class="input input--mono" id="jwP" rows="6" readonly></textarea></label>
          </div>
          <p class="muted" id="jwExp" style="margin-top:8px;"></p>`;
        const inp = el.querySelector('#jwIn');
        const dec = (p) => JSON.parse(decodeURIComponent(escape(atob(p.replace(/-/g, '+').replace(/_/g, '/')))));
        inp.addEventListener('input', () => {
          const parts = inp.value.trim().split('.');
          if (parts.length < 2) return;
          try {
            const h = dec(parts[0]), p = dec(parts[1]);
            el.querySelector('#jwH').value = JSON.stringify(h, null, 2);
            el.querySelector('#jwP').value = JSON.stringify(p, null, 2);
            el.querySelector('#jwExp').textContent = p.exp ? `Son kullanma: ${new Date(p.exp * 1000).toLocaleString('tr-TR')} (${p.exp * 1000 < Date.now() ? 'Süresi dolmuş' : 'Geçerli'})` : '';
          } catch { el.querySelector('#jwExp').textContent = 'Geçersiz JWT biçimi'; }
        });
      },
    },
    {
      id: 'data-ts', name: 'Unix Zaman Damgası', desc: 'Timestamp ↔ Tarih dönüştürücü',
      render(el) {
        const now = Math.floor(Date.now() / 1000);
        el.innerHTML = `
          <div class="field-row">
            <label class="field"><span class="field__label">Unix (saniye)</span><input class="input input--mono" id="tsIn" value="${now}"></label>
            <label class="field"><span class="field__label">ISO / Yerel Tarih</span><input class="input input--mono" id="tsOut" readonly></label>
          </div>
          <div class="kit-actions" style="margin-top:10px;">
            <button class="btn btn--accent btn--sm" id="tsNow">Şimdi</button>
            <button class="btn btn--ghost btn--sm" id="tsCopy">Kopyala</button>
          </div>`;
        const ti = el.querySelector('#tsIn'), to = el.querySelector('#tsOut');
        const upd = () => {
          let n = Number(ti.value.trim());
          if (Number.isNaN(n)) { to.value = 'Geçersiz'; return; }
          if (n > 1e12) n = Math.floor(n / 1000);
          const d = new Date(n * 1000);
          to.value = `${d.toLocaleString('tr-TR')} (${d.toISOString()})`;
        };
        ti.addEventListener('input', upd);
        el.querySelector('#tsNow').addEventListener('click', () => { ti.value = Math.floor(Date.now() / 1000); upd(); });
        bindCopy(el.querySelector('#tsCopy'), () => ti.value);
        upd();
      },
    },
  ];

  // =========================================================================
  // 09 — GELİŞTİRİCİ ARAÇLARI
  // =========================================================================
  const DEV_TOOLS = [
    {
      id: 'dev-regex', name: 'Regex Test Aracı', desc: 'Canlı eşleşme vurgulama',
      render(el) {
        el.innerHTML = `
          <div class="field-row">
            <label class="field" style="flex:3;"><span class="field__label">Desen (Pattern)</span><input class="input input--mono" id="rxPat" value="\\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}\\b"></label>
            <label class="field" style="flex:1;"><span class="field__label">Bayrak</span><input class="input input--mono" id="rxFlags" value="g"></label>
          </div>
          <label class="field" style="margin-top:10px;"><span class="field__label">Test Metni</span><textarea class="input input--mono" id="rxTxt" rows="4">İletişim: test@misacon.dev veya info@example.com</textarea></label>
          <div class="kit-diff" id="rxOut" style="margin-top:10px;"></div>`;
        const pat = el.querySelector('#rxPat'), fl = el.querySelector('#rxFlags'), txt = el.querySelector('#rxTxt'), out = el.querySelector('#rxOut');
        const run = () => {
          try {
            const re = new RegExp(pat.value, fl.value.includes('g') ? fl.value : fl.value + 'g');
            const matches = [...txt.value.matchAll(re)];
            out.innerHTML = `<div class="muted" style="margin-bottom:6px;">${matches.length} eşleşme</div>` +
              matches.map((m, i) => `<div>#${i + 1}: <code>${esc(m[0])}</code> (index ${m.index})</div>`).join('');
          } catch (e) { out.innerHTML = `<div style="color:var(--bad)">${esc(e.message)}</div>`; }
        };
        [pat, fl, txt].forEach((x) => x.addEventListener('input', run));
        run();
      },
    },
    {
      id: 'dev-uuid', name: 'UUID & NanoID Üretici', desc: 'Toplu benzersiz kimlik üret',
      render(el) {
        el.innerHTML = `
          <div class="kit-actions">
            <label class="field" style="max-width:120px;"><span class="field__label">Adet</span><input class="input" id="uuN" type="number" min="1" max="50" value="5"></label>
            <button class="btn btn--accent btn--sm" id="uuGen">UUID v4 Üret</button>
            <button class="btn btn--ghost btn--sm" id="uuNano">NanoID Üret</button>
            <button class="btn btn--ghost btn--sm" id="uuCopy">Kopyala</button>
          </div>
          <textarea class="input input--mono" id="uuOut" rows="7" style="margin-top:10px;" readonly></textarea>`;
        const out = el.querySelector('#uuOut');
        const genUuid = () => {
          const n = Math.max(1, Math.min(50, Number(el.querySelector('#uuN').value || 5)));
          out.value = Array.from({ length: n }, () => crypto.randomUUID()).join('\n');
        };
        const genNano = () => {
          const n = Math.max(1, Math.min(50, Number(el.querySelector('#uuN').value || 5)));
          const alpha = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_-';
          out.value = Array.from({ length: n }, () => Array.from(crypto.getRandomValues(new Uint8Array(21)), (b) => alpha[b & 63]).join('')).join('\n');
        };
        el.querySelector('#uuGen').addEventListener('click', genUuid);
        el.querySelector('#uuNano').addEventListener('click', genNano);
        bindCopy(el.querySelector('#uuCopy'), () => out.value);
        genUuid();
      },
    },
    {
      id: 'dev-hash', name: 'Metin Hash Üretici', desc: 'SHA-1 / SHA-256 / SHA-384 / SHA-512',
      render(el) {
        el.innerHTML = `
          <label class="field"><span class="field__label">Metin</span><textarea class="input input--mono" id="hmIn" rows="3" placeholder="Hash alınacak metin…"></textarea></label>
          <div class="fi-rows" id="hmOut"></div>`;
        const inp = el.querySelector('#hmIn'), out = el.querySelector('#hmOut');
        const run = async () => {
          const v = inp.value;
          const algs = ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'];
          const vals = await Promise.all(algs.map((a) => shaHex(a, v)));
          out.innerHTML = algs.map((a, i) => `<div><span>${a}</span><code>${vals[i]}</code></div>`).join('');
        };
        inp.addEventListener('input', run);
        run();
      },
    },
    {
      id: 'dev-minify', name: 'Kod Küçültücü (Minify)', desc: 'CSS / JS / HTML sıkıştır',
      render(el) {
        el.innerHTML = `
          <label class="field"><span class="field__label">Kod</span><textarea class="input input--mono" id="mnIn" rows="7" placeholder="CSS, JS veya HTML yapıştırın…"></textarea></label>
          <div class="kit-actions" style="margin-top:10px;">
            <button class="btn btn--accent btn--sm" id="mnCss">CSS Küçült</button>
            <button class="btn btn--ghost btn--sm" id="mnHtml">HTML Küçült</button>
            <button class="btn btn--ghost btn--sm" id="mnCopy">Kopyala</button>
          </div>`;
        const ta = el.querySelector('#mnIn');
        el.querySelector('#mnCss').addEventListener('click', () => {
          ta.value = ta.value.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/\s*([{}:;,])\s*/g, '$1').trim();
        });
        el.querySelector('#mnHtml').addEventListener('click', () => {
          ta.value = ta.value.replace(/<!--[\s\S]*?-->/g, '').replace(/>\s+</g, '><').replace(/\s+/g, ' ').trim();
        });
        bindCopy(el.querySelector('#mnCopy'), () => ta.value);
      },
    },
    {
      id: 'dev-base', name: 'Sayı Tabanı Dönüştürücü', desc: 'BIN / OCT / DEC / HEX',
      render(el) {
        el.innerHTML = `
          <div class="field-row">
            <label class="field"><span class="field__label">Onlu (DEC)</span><input class="input input--mono" id="nb10" value="255"></label>
            <label class="field"><span class="field__label">İkili (BIN)</span><input class="input input--mono" id="nb2"></label>
            <label class="field"><span class="field__label">Sekizli (OCT)</span><input class="input input--mono" id="nb8"></label>
            <label class="field"><span class="field__label">Onaltılı (HEX)</span><input class="input input--mono" id="nb16"></label>
          </div>`;
        const bases = [[10, el.querySelector('#nb10')], [2, el.querySelector('#nb2')], [8, el.querySelector('#nb8')], [16, el.querySelector('#nb16')]];
        const setFrom = (base, val) => {
          const n = parseInt(val.trim(), base);
          if (Number.isNaN(n)) return;
          bases.forEach(([b, input]) => { if (b !== base) input.value = n.toString(b).toUpperCase(); });
        };
        bases.forEach(([b, input]) => input.addEventListener('input', () => setFrom(b, input.value)));
        setFrom(10, '255');
      },
    },
    {
      id: 'dev-http', name: 'HTTP Durum Kodları', desc: 'Hızlı arama sözlüğü',
      render(el) {
        const codes = [
          [200, 'OK — İstek başarılı'], [201, 'Created — Kaynak oluşturuldu'], [204, 'No Content — İçerik yok'],
          [301, 'Moved Permanently — Kalıcı yönlendirme'], [302, 'Found — Geçici yönlendirme'], [304, 'Not Modified — Değişmedi'],
          [400, 'Bad Request — Geçersiz istek'], [401, 'Unauthorized — Yetkisiz'], [403, 'Forbidden — Yasaklı'],
          [404, 'Not Found — Bulunamadı'], [405, 'Method Not Allowed — Yöntem izinsiz'], [429, 'Too Many Requests — Çok fazla istek'],
          [500, 'Internal Server Error — Sunucu hatası'], [502, 'Bad Gateway — Hatalı ağ geçidi'], [503, 'Service Unavailable — Hizmet dışı'],
        ];
        el.innerHTML = `<input class="input" id="hcQ" placeholder="Kod veya açıklama ara (örn: 404, yetki)…"><div class="fi-rows" id="hcList" style="max-height:280px;"></div>`;
        const q = el.querySelector('#hcQ'), list = el.querySelector('#hcList');
        const draw = () => {
          const s = q.value.toLowerCase();
          list.innerHTML = codes.filter(([c, t]) => String(c).includes(s) || t.toLowerCase().includes(s))
            .map(([c, t]) => `<div><span>${c}</span><b>${esc(t)}</b></div>`).join('');
        };
        q.addEventListener('input', draw);
        draw();
      },
    },
  ];

  // =========================================================================
  // 10 — TASARIM ARAÇLARI
  // =========================================================================
  const DESIGN_TOOLS = [
    {
      id: 'des-grad', name: 'CSS Gradient Oluşturucu', desc: 'Canlı renk geçişi ve CSS',
      render(el) {
        el.innerHTML = `
          <div class="kit-preview" id="grBox" style="height:140px;border-radius:16px;margin-bottom:14px;"></div>
          <div class="field-row">
            <label class="field"><span class="field__label">Renk 1</span><input type="color" class="input" id="grC1" value="#ff5a36" style="height:42px;padding:4px;"></label>
            <label class="field"><span class="field__label">Renk 2</span><input type="color" class="input" id="grC2" value="#ffb547" style="height:42px;padding:4px;"></label>
            <label class="field"><span class="field__label">Açı (°)</span><input type="range" class="range" id="grAng" min="0" max="360" value="135"></label>
          </div>
          <div class="kit-actions" style="margin-top:10px;">
            <input class="input input--mono" id="grCss" readonly style="flex:1;">
            <button class="btn btn--accent btn--sm" id="grCopy">CSS Kopyala</button>
          </div>`;
        const c1 = el.querySelector('#grC1'), c2 = el.querySelector('#grC2'), ang = el.querySelector('#grAng'), box = el.querySelector('#grBox'), css = el.querySelector('#grCss');
        const upd = () => {
          const val = `linear-gradient(${ang.value}deg, ${c1.value}, ${c2.value})`;
          box.style.background = val;
          css.value = `background: ${val};`;
        };
        [c1, c2, ang].forEach((x) => x.addEventListener('input', upd));
        bindCopy(el.querySelector('#grCopy'), () => css.value);
        upd();
      },
    },
    {
      id: 'des-shadow', name: 'Box-Shadow Oluşturucu', desc: 'Kutu gölgesi & CSS',
      render(el) {
        el.innerHTML = `
          <div style="display:grid;place-items:center;padding:34px;border-radius:16px;background:var(--card-2);margin-bottom:14px;">
            <div id="shBox" style="width:140px;height:80px;border-radius:14px;background:var(--bg-3);border:1px solid var(--line-2);"></div>
          </div>
          <div class="field-row">
            <label class="field"><span class="field__label">X</span><input type="range" class="range" id="shX" min="-40" max="40" value="0"></label>
            <label class="field"><span class="field__label">Y</span><input type="range" class="range" id="shY" min="-40" max="40" value="18"></label>
            <label class="field"><span class="field__label">Blur</span><input type="range" class="range" id="shB" min="0" max="80" value="36"></label>
            <label class="field"><span class="field__label">Spread</span><input type="range" class="range" id="shS" min="-20" max="30" value="-10"></label>
          </div>
          <div class="kit-actions" style="margin-top:10px;">
            <input class="input input--mono" id="shCss" readonly style="flex:1;">
            <button class="btn btn--accent btn--sm" id="shCopy">CSS Kopyala</button>
          </div>`;
        const box = el.querySelector('#shBox'), css = el.querySelector('#shCss');
        const upd = () => {
          const val = `${el.querySelector('#shX').value}px ${el.querySelector('#shY').value}px ${el.querySelector('#shB').value}px ${el.querySelector('#shS').value}px rgba(0, 0, 0, 0.35)`;
          box.style.boxShadow = val;
          css.value = `box-shadow: ${val};`;
        };
        el.querySelectorAll('input[type=range]').forEach((x) => x.addEventListener('input', upd));
        bindCopy(el.querySelector('#shCopy'), () => css.value);
        upd();
      },
    },
    {
      id: 'des-contrast', name: 'WCAG Kontrast Denetleyici', desc: 'AA / AAA erişilebilirlik oranı',
      render(el) {
        const lum = (hex) => {
          const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
            .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
          return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
        };
        el.innerHTML = `
          <div class="field-row">
            <label class="field"><span class="field__label">Yazı Rengi</span><input type="color" class="input" id="wcFg" value="#1f1c18" style="height:42px;padding:4px;"></label>
            <label class="field"><span class="field__label">Arka Plan</span><input type="color" class="input" id="wcBg" value="#f6f1e7" style="height:42px;padding:4px;"></label>
          </div>
          <div id="wcPrev" style="margin-top:12px;padding:24px;border-radius:14px;text-align:center;font-size:20px;font-weight:700;">Örnek Başlık — Okunabilirlik Testi</div>
          <div class="pdf-stats" id="wcStats" style="margin-top:12px;"></div>`;
        const fg = el.querySelector('#wcFg'), bg = el.querySelector('#wcBg'), prev = el.querySelector('#wcPrev'), st = el.querySelector('#wcStats');
        const upd = () => {
          const l1 = lum(fg.value), l2 = lum(bg.value);
          const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
          prev.style.color = fg.value;
          prev.style.background = bg.value;
          st.innerHTML =
            `<div><span>Oran</span><b>${ratio.toFixed(2)} : 1</b></div>` +
            `<div><span>AA Normal</span><b>${ratio >= 4.5 ? 'GEÇTİ' : 'KALDI'}</b></div>` +
            `<div><span>AAA Normal</span><b>${ratio >= 7 ? 'GEÇTİ' : 'KALDI'}</b></div>` +
            `<div><span>AA Büyük</span><b>${ratio >= 3 ? 'GEÇTİ' : 'KALDI'}</b></div>`;
        };
        fg.addEventListener('input', upd);
        bg.addEventListener('input', upd);
        upd();
      },
    },
    {
      id: 'des-radius', name: 'Border-Radius Oluşturucu', desc: '4 köşe yuvarlama & CSS',
      render(el) {
        el.innerHTML = `
          <div style="display:grid;place-items:center;padding:26px;background:var(--card-2);border-radius:16px;margin-bottom:14px;">
            <div id="brBox" style="width:140px;height:140px;background:var(--accent);"></div>
          </div>
          <div class="field-row">
            <label class="field"><span class="field__label">Sol Üst</span><input type="range" class="range" id="br1" min="0" max="80" value="24"></label>
            <label class="field"><span class="field__label">Sağ Üst</span><input type="range" class="range" id="br2" min="0" max="80" value="24"></label>
            <label class="field"><span class="field__label">Sağ Alt</span><input type="range" class="range" id="br3" min="0" max="80" value="24"></label>
            <label class="field"><span class="field__label">Sol Alt</span><input type="range" class="range" id="br4" min="0" max="80" value="24"></label>
          </div>
          <div class="kit-actions" style="margin-top:10px;">
            <input class="input input--mono" id="brCss" readonly style="flex:1;">
            <button class="btn btn--accent btn--sm" id="brCopy">CSS Kopyala</button>
          </div>`;
        const box = el.querySelector('#brBox'), css = el.querySelector('#brCss');
        const upd = () => {
          const v = `${el.querySelector('#br1').value}px ${el.querySelector('#br2').value}px ${el.querySelector('#br3').value}px ${el.querySelector('#br4').value}px`;
          box.style.borderRadius = v;
          css.value = `border-radius: ${v};`;
        };
        el.querySelectorAll('input[type=range]').forEach((x) => x.addEventListener('input', upd));
        bindCopy(el.querySelector('#brCopy'), () => css.value);
        upd();
      },
    },
  ];

  // =========================================================================
  // 11 — GÜVENLİK ARAÇLARI
  // =========================================================================
  const SEC_TOOLS = [
    {
      id: 'sec-pass', name: 'Parola Üretici', desc: 'Kriptografik güçlü parola',
      render(el) {
        el.innerHTML = `
          <div class="kit-actions">
            <input class="input input--mono" id="pwOut" readonly style="flex:1;font-size:16px;">
            <button class="btn btn--accent btn--sm" id="pwGen">Üret</button>
            <button class="btn btn--ghost btn--sm" id="pwCopy">Kopyala</button>
          </div>
          <div class="field-row" style="margin-top:12px;">
            <label class="field"><span class="field__label">Uzunluk <output id="pwLenV">18</output></span><input type="range" class="range" id="pwLen" min="8" max="64" value="18"></label>
            <label class="field"><span class="field__label">Sembol</span><select class="select" id="pwSym"><option value="1">Evet</option><option value="0">Hayır</option></select></label>
            <label class="field"><span class="field__label">Güç</span><input class="input" id="pwStr" readonly></label>
          </div>`;
        const out = el.querySelector('#pwOut'), len = el.querySelector('#pwLen'), sym = el.querySelector('#pwSym'), str = el.querySelector('#pwStr');
        const gen = () => {
          const n = Number(len.value);
          el.querySelector('#pwLenV').textContent = n;
          const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789' + (sym.value === '1' ? '!@#$%^&*_-+=?' : '');
          const bytes = crypto.getRandomValues(new Uint32Array(n));
          out.value = Array.from(bytes, (b) => chars[b % chars.length]).join('');
          const bits = Math.round(n * Math.log2(chars.length));
          str.value = `${bits} bit (${bits >= 90 ? 'Çok Güçlü' : bits >= 65 ? 'Güçlü' : 'Orta'})`;
        };
        el.querySelector('#pwGen').addEventListener('click', gen);
        len.addEventListener('input', gen);
        sym.addEventListener('change', gen);
        bindCopy(el.querySelector('#pwCopy'), () => out.value);
        gen();
      },
    },
    {
      id: 'sec-token', name: 'API Key / Token Üretici', desc: 'Hex & Base64URL anahtar',
      render(el) {
        el.innerHTML = `
          <div class="kit-actions">
            <label class="field" style="max-width:140px;"><span class="field__label">Bayt</span><input class="input" id="tkB" type="number" min="8" max="128" value="32"></label>
            <button class="btn btn--accent btn--sm" id="tkHex">Hex Üret</button>
            <button class="btn btn--ghost btn--sm" id="tkB64">Base64URL Üret</button>
            <button class="btn btn--ghost btn--sm" id="tkCopy">Kopyala</button>
          </div>
          <textarea class="input input--mono" id="tkOut" rows="3" style="margin-top:10px;" readonly></textarea>`;
        const out = el.querySelector('#tkOut');
        const getBytes = () => crypto.getRandomValues(new Uint8Array(Math.max(8, Math.min(128, Number(el.querySelector('#tkB').value || 32)))));
        el.querySelector('#tkHex').addEventListener('click', () => { out.value = Array.from(getBytes(), (b) => b.toString(16).padStart(2, '0')).join(''); });
        el.querySelector('#tkB64').addEventListener('click', () => { out.value = btoa(String.fromCharCode(...getBytes())).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); });
        bindCopy(el.querySelector('#tkCopy'), () => out.value);
        el.querySelector('#tkHex').click();
      },
    },
    {
      id: 'sec-hmac', name: 'HMAC İmzalayıcı', desc: 'HMAC-SHA256 / SHA-512',
      render(el) {
        el.innerHTML = `
          <div class="field-row">
            <label class="field"><span class="field__label">Gizli Anahtar</span><input class="input input--mono" id="hcKey" value="gizli-anahtar"></label>
            <label class="field" style="max-width:160px;"><span class="field__label">Algoritma</span><select class="select" id="hcAlg"><option value="SHA-256">HMAC-SHA256</option><option value="SHA-512">HMAC-SHA512</option></select></label>
          </div>
          <label class="field" style="margin-top:10px;"><span class="field__label">Mesaj</span><textarea class="input input--mono" id="hcMsg" rows="3">Merhaba Misacon</textarea></label>
          <div class="kit-actions" style="margin-top:10px;">
            <input class="input input--mono" id="hcOut" readonly style="flex:1;">
            <button class="btn btn--accent btn--sm" id="hcCopy">Kopyala</button>
          </div>`;
        const keyEl = el.querySelector('#hcKey'), algEl = el.querySelector('#hcAlg'), msgEl = el.querySelector('#hcMsg'), out = el.querySelector('#hcOut');
        const run = async () => {
          const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(keyEl.value), { name: 'HMAC', hash: algEl.value }, false, ['sign']);
          const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msgEl.value));
          out.value = Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
        };
        [keyEl, algEl, msgEl].forEach((x) => x.addEventListener('input', run));
        bindCopy(el.querySelector('#hcCopy'), () => out.value);
        run();
      },
    },
  ];

  // =========================================================================
  // 12 — YARDIMCI & HESAP ARAÇLARI
  // =========================================================================
  const UTIL_TOOLS = [
    {
      id: 'ut-unit', name: 'Birim Dönüştürücü', desc: 'Uzunluk, ağırlık, sıcaklık, veri',
      render(el) {
        const cats = {
          length: { label: 'Uzunluk', units: { m: 1, km: 1000, cm: 0.01, mm: 0.001, in: 0.0254, ft: 0.3048, mi: 1609.344 } },
          weight: { label: 'Ağırlık', units: { kg: 1, g: 0.001, mg: 1e-6, lb: 0.45359237, oz: 0.0283495, ton: 1000 } },
          data: { label: 'Veri', units: { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3, TB: 1024 ** 4 } },
        };
        el.innerHTML = `
          <div class="field-row">
            <label class="field"><span class="field__label">Kategori</span><select class="select" id="unCat"><option value="length">Uzunluk</option><option value="weight">Ağırlık</option><option value="data">Veri Boyutu</option></select></label>
            <label class="field"><span class="field__label">Değer</span><input class="input input--mono" id="unVal" type="number" value="1"></label>
            <label class="field"><span class="field__label">Kaynak</span><select class="select" id="unFrom"></select></label>
            <label class="field"><span class="field__label">Hedef</span><select class="select" id="unTo"></select></label>
          </div>
          <div class="pdf-stats" style="margin-top:12px;"><div><span>Sonuç</span><b id="unOut">-</b></div></div>`;
        const cat = el.querySelector('#unCat'), val = el.querySelector('#unVal'), fr = el.querySelector('#unFrom'), to = el.querySelector('#unTo'), out = el.querySelector('#unOut');
        const fill = () => {
          const keys = Object.keys(cats[cat.value].units);
          fr.innerHTML = keys.map((k) => `<option value="${k}">${k}</option>`).join('');
          to.innerHTML = keys.map((k, i) => `<option value="${k}" ${i === 1 ? 'selected' : ''}>${k}</option>`).join('');
          calc();
        };
        const calc = () => {
          const u = cats[cat.value].units;
          const res = (Number(val.value || 0) * u[fr.value]) / u[to.value];
          out.textContent = `${Number(res.toFixed(6))} ${to.value}`;
        };
        cat.addEventListener('change', fill);
        [val, fr, to].forEach((x) => x.addEventListener('input', calc));
        fill();
      },
    },
    {
      id: 'ut-pct', name: 'Yüzde & KDV Hesaplayıcı', desc: 'KDV dahil/hariç ve oran',
      render(el) {
        el.innerHTML = `
          <div class="field-row">
            <label class="field"><span class="field__label">Tutar (₺)</span><input class="input input--mono" id="pkAmt" type="number" value="1000"></label>
            <label class="field"><span class="field__label">KDV / Oran (%)</span><input class="input input--mono" id="pkRate" type="number" value="20"></label>
          </div>
          <div class="pdf-stats" id="pkOut" style="margin-top:12px;"></div>`;
        const a = el.querySelector('#pkAmt'), r = el.querySelector('#pkRate'), out = el.querySelector('#pkOut');
        const calc = () => {
          const amt = Number(a.value || 0), rate = Number(r.value || 0);
          const kdv = amt * (rate / 100);
          const excl = amt / (1 + rate / 100);
          out.innerHTML =
            `<div><span>KDV Tutarı</span><b>${kdv.toFixed(2)} ₺</b></div>` +
            `<div><span>KDV Dahil</span><b>${(amt + kdv).toFixed(2)} ₺</b></div>` +
            `<div><span>KDV Hariç (Ters)</span><b>${excl.toFixed(2)} ₺</b></div>`;
        };
        a.addEventListener('input', calc);
        r.addEventListener('input', calc);
        calc();
      },
    },
    {
      id: 'ut-date', name: 'Tarih & Yaş Hesaplayıcı', desc: 'İki tarih arasındaki fark',
      render(el) {
        const today = new Date().toISOString().slice(0, 10);
        el.innerHTML = `
          <div class="field-row">
            <label class="field"><span class="field__label">Başlangıç Tarihi</span><input class="input" id="dtA" type="date" value="2000-01-01"></label>
            <label class="field"><span class="field__label">Bitiş Tarihi</span><input class="input" id="dtB" type="date" value="${today}"></label>
          </div>
          <div class="pdf-stats" id="dtOut" style="margin-top:12px;"></div>`;
        const a = el.querySelector('#dtA'), b = el.querySelector('#dtB'), out = el.querySelector('#dtOut');
        const calc = () => {
          const d1 = new Date(a.value), d2 = new Date(b.value);
          if (Number.isNaN(d1) || Number.isNaN(d2)) return;
          const days = Math.round(Math.abs(d2 - d1) / 86400000);
          const weeks = (days / 7).toFixed(1);
          const years = (days / 365.25).toFixed(2);
          out.innerHTML =
            `<div><span>Toplam Gün</span><b>${days.toLocaleString('tr-TR')}</b></div>` +
            `<div><span>Hafta</span><b>${weeks}</b></div>` +
            `<div><span>Yaklaşık Yıl</span><b>${years}</b></div>`;
        };
        a.addEventListener('change', calc);
        b.addEventListener('change', calc);
        calc();
      },
    },
    {
      id: 'ut-pomo', name: 'Pomodoro Sayacı', desc: '25 / 5 / 15 dk odaklanma',
      render(el) {
        el.innerHTML = `
          <div style="text-align:center;padding:20px 0;">
            <div id="pmDisp" style="font:600 56px/1 var(--mono);color:var(--ink);">25:00</div>
            <div class="kit-actions" style="justify-content:center;margin-top:16px;">
              <button class="btn btn--accent btn--sm" id="pmStart">Başlat</button>
              <button class="btn btn--ghost btn--sm" id="pmPause">Duraklat</button>
              <button class="btn btn--ghost btn--sm" id="pm25">25 dk</button>
              <button class="btn btn--ghost btn--sm" id="pm5">5 dk</button>
              <button class="btn btn--ghost btn--sm" id="pm15">15 dk</button>
            </div>
          </div>`;
        let left = 25 * 60, timer = null;
        const disp = el.querySelector('#pmDisp');
        const draw = () => { disp.textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`; };
        const stop = () => { if (timer) { clearInterval(timer); timer = null; } };
        const set = (m) => { stop(); left = m * 60; draw(); };
        el.querySelector('#pmStart').addEventListener('click', () => {
          if (timer) return;
          timer = setInterval(() => { if (left > 0) { left--; draw(); } else { stop(); toast('Süre doldu!', 'info'); } }, 1000);
        });
        el.querySelector('#pmPause').addEventListener('click', stop);
        el.querySelector('#pm25').addEventListener('click', () => set(25));
        el.querySelector('#pm5').addEventListener('click', () => set(5));
        el.querySelector('#pm15').addEventListener('click', () => set(15));
      },
    },
    {
      id: 'ut-loan', name: 'Kredi / Taksit Hesaplayıcı', desc: 'Aylık taksit ve toplam ödeme',
      render(el) {
        el.innerHTML = `
          <div class="field-row">
            <label class="field"><span class="field__label">Tutar (₺)</span><input class="input input--mono" id="lnP" type="number" value="100000"></label>
            <label class="field"><span class="field__label">Aylık Faiz (%)</span><input class="input input--mono" id="lnR" type="number" step="0.1" value="3.5"></label>
            <label class="field"><span class="field__label">Vade (Ay)</span><input class="input input--mono" id="lnN" type="number" value="12"></label>
          </div>
          <div class="pdf-stats" id="lnOut" style="margin-top:12px;"></div>`;
        const p = el.querySelector('#lnP'), r = el.querySelector('#lnR'), n = el.querySelector('#lnN'), out = el.querySelector('#lnOut');
        const calc = () => {
          const P = Number(p.value || 0), R = Number(r.value || 0) / 100, N = Math.max(1, Number(n.value || 1));
          const m = R === 0 ? P / N : (P * R * Math.pow(1 + R, N)) / (Math.pow(1 + R, N) - 1);
          const tot = m * N;
          out.innerHTML =
            `<div><span>Aylık Taksit</span><b>${m.toFixed(2)} ₺</b></div>` +
            `<div><span>Toplam Ödeme</span><b>${tot.toFixed(2)} ₺</b></div>` +
            `<div><span>Toplam Faiz</span><b>${(tot - P).toFixed(2)} ₺</b></div>`;
        };
        [p, r, n].forEach((x) => x.addEventListener('input', calc));
        calc();
      },
    },
    {
      id: 'ut-clock', name: 'Dünya Saatleri', desc: 'Canlı uluslararası saatler',
      render(el) {
        const zones = [
          ['İstanbul', 'Europe/Istanbul'], ['Londra', 'Europe/London'], ['Berlin', 'Europe/Berlin'],
          ['New York', 'America/New_York'], ['Tokyo', 'Asia/Tokyo'], ['Dubai', 'Asia/Dubai'],
        ];
        el.innerHTML = `<div class="pdf-stats" id="wcGrid"></div>`;
        const grid = el.querySelector('#wcGrid');
        const draw = () => {
          const now = new Date();
          grid.innerHTML = zones.map(([name, tz]) =>
            `<div><span>${name}</span><b>${now.toLocaleTimeString('tr-TR', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit' })}</b></div>`
          ).join('');
        };
        draw();
        setInterval(draw, 1000);
      },
    },
  ];

  // =========================================================================
  // Kayıt Defteri & Tembel (Lazy) Render
  // =========================================================================
  const CONVERTCASE_IDS = new Set(['txt-case', 'txt-styles', 'txt-morse', 'txt-binary']);
  const CATEGORIES = {
    'kit-text': TEXT_TOOLS.filter((t) => !CONVERTCASE_IDS.has(t.id)),
    'kit-convertcase': TEXT_TOOLS.filter((t) => CONVERTCASE_IDS.has(t.id)),
    'kit-data': DATA_TOOLS,
    'kit-dev': DEV_TOOLS,
    'kit-design': DESIGN_TOOLS,
    'kit-security': SEC_TOOLS,
    'kit-utils': UTIL_TOOLS,
  };

  function mountCategory(catId) {
    const host = document.getElementById(`host-${catId}`);
    if (!host || host.dataset.mounted === '1') return;
    host.dataset.mounted = '1';
    const tools = CATEGORIES[catId] || [];

    host.innerHTML = `
      <div class="kit-bar">
        <input class="input kit-search" type="search" placeholder="Bu kategoride araç ara…">
        <div class="kit-pills"></div>
      </div>
      <div class="card kit-stage">
        <div class="kit-stage__head"><h3 class="kit-stage__title"></h3><p class="muted kit-stage__desc"></p></div>
        <div class="kit-stage__body"></div>
      </div>`;

    const search = host.querySelector('.kit-search');
    const pills = host.querySelector('.kit-pills');
    const title = host.querySelector('.kit-stage__title');
    const desc = host.querySelector('.kit-stage__desc');
    const body = host.querySelector('.kit-stage__body');

    let activeId = tools[0]?.id;

    function selectTool(tool) {
      activeId = tool.id;
      title.textContent = tool.name;
      desc.textContent = tool.desc;
      body.innerHTML = '';
      tool.render(body);
      pills.querySelectorAll('.kit-pill').forEach((p) => p.classList.toggle('active', p.dataset.id === activeId));
    }

    function drawPills() {
      const q = (search.value || '').trim().toLowerCase();
      const filtered = tools.filter((t) => !q || t.name.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q));
      pills.innerHTML = '';
      filtered.forEach((t) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'kit-pill' + (t.id === activeId ? ' active' : '');
        b.dataset.id = t.id;
        b.textContent = t.name;
        b.addEventListener('click', () => selectTool(t));
        pills.appendChild(b);
      });
    }

    search.addEventListener('input', drawPills);
    drawPills();
    if (tools[0]) selectTool(tools[0]);
  }

  // Sekme açıldığında tembel yükle (sayfa ilk açılışını yavaşlatmaz)
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      if (CATEGORIES[tab]) mountCategory(tab);
    });
  });

  // 07 Metin Araçları alt mod geçişi (Genel Metin / ConvertCase)
  const textModeBtns = document.querySelectorAll('[data-text-mode]');
  const textModes = document.querySelectorAll('.text-mode');
  textModeBtns.forEach((btn) => btn.addEventListener('click', () => {
    const mode = btn.dataset.textMode;
    textModeBtns.forEach((b) => b.classList.toggle('active', b === btn));
    textModes.forEach((p) => p.classList.toggle('active', p.id === `text-mode-${mode}`));
    if (mode === 'convertcase') mountCategory('kit-convertcase');
    else mountCategory('kit-text');
  }));
})();
