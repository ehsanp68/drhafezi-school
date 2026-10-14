/* ویرایش مستقل بخش میانی؛ فقط کلید middle به API تلفیقی ارسال می‌شود. */
(function () {
  'use strict';
  var previousShowSection = window.showSection;
  var loaded = false;
  var saving = false;
  var uploads = 0;
  var loadVersion = 0;
  function el(id) { return document.getElementById(id); }
  function token() {
    return typeof authToken !== 'undefined' && authToken ? authToken : (localStorage.getItem('panelAuth') || '');
  }
  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function alertMessage(message, type) {
    el('middleAlert').textContent = message;
    el('middleAlert').className = 'alert alert-' + type;
    el('middleAlert').style.display = 'block';
  }
  function updateSaveButton() { el('saveMiddleBtn').disabled = !loaded || saving || uploads > 0; }
  function field(id, label, value, max, multiline) {
    return '<div class="aev2-field"><label for="' + id + '">' + label + '</label>'
      + (multiline ? '<textarea id="' + id + '" maxlength="' + max + '">' + escapeHtml(value) + '</textarea>'
        : '<input id="' + id + '" maxlength="' + max + '" value="' + escapeHtml(value) + '">') + '</div>';
  }
  function render(data) {
    var html = '<details class="aev2-card wide" open><summary>عنوان بخش<span class="chev">▼</span></summary><div class="aev2-body">'
      + field('middleTitle', 'عنوان اصلی بخش', data.title, 200)
      + field('middleSubtitle', 'زیرعنوان (اختیاری)', data.subtitle, 500, true) + '</div></details>';
    data.cards.forEach(function (card, i) {
      var prefix = 'middleCard' + i;
      html += '<details class="aev2-card wide" open><summary>باکس ' + (i + 1) + '<span class="chev">▼</span></summary><div class="aev2-body">'
        + field(prefix + 'Title', 'عنوان باکس', card.title, 200)
        + field(prefix + 'Description', 'توضیحات باکس', card.description, 2000, true)
        + '<div class="aev2-field"><label for="' + prefix + 'Image">نشانی تصویر</label><div class="img-upload-bar">'
        + '<input dir="ltr" id="' + prefix + 'Image" maxlength="500" value="' + escapeHtml(card.image) + '" oninput="previewMiddleImage(' + i + ')" placeholder="/images/… یا https://…">'
        + '<input type="file" id="' + prefix + 'File" accept="image/*" hidden onchange="uploadMiddleImage(' + i + ',this)">'
        + '<button type="button" class="btn-upload-img" id="' + prefix + 'Upload" onclick="document.getElementById(\'' + prefix + 'File\').click()">📤 آپلود تصویر</button></div></div>'
        + '<small id="' + prefix + 'Status" class="upload-status-hint" role="status"></small>'
        + '<img id="' + prefix + 'Preview" src="' + escapeHtml(card.image) + '" alt="پیش‌نمایش تصویر باکس" style="display:block;max-width:100%;width:260px;max-height:180px;object-fit:contain;margin:12px 0;border-radius:12px;">'
        + field(prefix + 'Alt', 'متن جایگزین تصویر (برای دسترس‌پذیری)', card.alt, 200) + '</div></details>';
    });
    el('middleFields').innerHTML = html;
  }
  window.previewMiddleImage = function (i) {
    var value = el('middleCard' + i + 'Image').value.trim();
    el('middleCard' + i + 'Preview').src = /^(\/(?!\/)|https?:\/\/)/i.test(value) ? value : '';
  };
  window.loadMiddleEditor = async function () {
    if (saving || uploads) return;
    var version = ++loadVersion;
    loaded = false;
    updateSaveButton();
    el('middleFields').innerHTML = '';
    el('middleAlert').style.display = 'none';
    el('middleLoading').style.display = 'block';
    el('middleLoading').textContent = '⏳ در حال دریافت بخش میانی…';
    try {
      var response = await fetch('/api/home', { cache: 'no-store' });
      var data = await response.json();
      if (version !== loadVersion) return;
      if (!response.ok || !data.middle || !Array.isArray(data.middle.cards) || data.middle.cards.length !== 3) {
        throw new Error(data.error || 'اطلاعات بخش میانی دریافت نشد');
      }
      render(data.middle);
      loaded = true;
      el('middleLoading').style.display = 'none';
    } catch (error) {
      if (version !== loadVersion) return;
      el('middleLoading').textContent = 'بارگذاری انجام نشد؛ برای تلاش دوباره این بخش را از منو باز کنید.';
      alertMessage('❌ ' + error.message, 'error');
    }
    updateSaveButton();
  };
  window.saveMiddleEditor = async function () {
    if (!loaded || saving || uploads) return;
    var middle = { title: el('middleTitle').value.trim(), subtitle: el('middleSubtitle').value.trim(), cards: [] };
    for (var i = 0; i < 3; i++) {
      var prefix = 'middleCard' + i;
      var card = {
        title: el(prefix + 'Title').value.trim(), description: el(prefix + 'Description').value.trim(),
        image: el(prefix + 'Image').value.trim(), alt: el(prefix + 'Alt').value.trim()
      };
      if (!/^(\/(?!\/)|https?:\/\/[^/\s])/i.test(card.image) || /[\s\\]/.test(card.image) || card.image.length > 500) {
        alertMessage('نشانی تصویر باکس ' + (i + 1) + ' معتبر نیست؛ از مسیر داخلی / یا http و https استفاده کنید.', 'error');
        return;
      }
      if (card.title.length > 200 || card.alt.length > 200 || card.description.length > 2000) {
        alertMessage('متن باکس بیش از حد طولانی است.', 'error'); return;
      }
      middle.cards.push(card);
    }
    if (!middle.title || middle.title.length > 200 || middle.subtitle.length > 500) {
      alertMessage('عنوان اصلی را وارد کنید (تا ۲۰۰ نویسه؛ زیرعنوان تا ۵۰۰ نویسه).', 'error'); return;
    }
    saving = true;
    updateSaveButton();
    el('saveMiddleBtn').textContent = '⏳ در حال ذخیره…';
    try {
      var response = await fetch('/api/home', {
        method: 'PUT', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token() },
        body: JSON.stringify({ middle: middle })
      });
      var result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'ذخیره انجام نشد');
      alertMessage('✅ بخش میانی ذخیره شد. با باز کردن مجدد صفحه اصلی، تغییرات نمایش داده می‌شود.', 'success');
    } catch (error) { alertMessage('❌ خطا در ذخیره: ' + error.message, 'error'); }
    finally {
      saving = false; updateSaveButton(); el('saveMiddleBtn').textContent = '💾 ذخیره تغییرات';
    }
  };
  window.uploadMiddleImage = function (i, input) {
    if (saving) return;
    var file = input.files && input.files[0];
    if (!file) return;
    var prefix = 'middleCard' + i;
    var status = el(prefix + 'Status');
    if (!/^image\//.test(file.type) || file.size > 8 * 1024 * 1024) {
      status.textContent = '❌ یک تصویر با حجم حداکثر ۸ مگابایت انتخاب کنید.'; input.value = ''; return;
    }
    uploads++; updateSaveButton();
    el(prefix + 'Upload').disabled = true;
    status.textContent = '⏳ در حال آپلود…';
    var reader = new FileReader();
    function finish() {
      uploads--; updateSaveButton(); el(prefix + 'Upload').disabled = false; input.value = '';
    }
    reader.onerror = function () { status.textContent = '❌ خواندن تصویر انجام نشد.'; finish(); };
    reader.onload = async function (event) {
      try {
        var response = await fetch('/api/upload', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token() },
          body: JSON.stringify({ filename: file.name, contentBase64: event.target.result })
        });
        var result = await response.json();
        if (!response.ok || !result.success || !result.url) throw new Error(result.error || 'آپلود انجام نشد');
        el(prefix + 'Image').value = result.url;
        window.previewMiddleImage(i);
        status.textContent = '✅ تصویر آپلود شد؛ برای ثبت در سایت «ذخیره تغییرات» را بزنید.';
      } catch (error) { status.textContent = '❌ ' + error.message; }
      finally { finish(); }
    };
    reader.readAsDataURL(file);
  };
  window.showSection = function (section) {
    if (section !== 'middle') return previousShowSection && previousShowSection(section);
    document.querySelectorAll('.content-area').forEach(function (area) { area.style.display = 'none'; });
    ['.menu', '.header'].forEach(function (selector) {
      var element = document.querySelector(selector); if (element) element.style.display = 'flex';
    });
    el('middleSection').style.display = 'block';
    document.querySelectorAll('.menu .menu-item').forEach(function (item) { item.classList.remove('active'); });
    var item = document.querySelector('.menu .menu-item[onclick*="middle"]');
    if (item) item.classList.add('active');
    return window.loadMiddleEditor();
  };
})();
