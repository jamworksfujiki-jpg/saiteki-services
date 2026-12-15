/* 広告用ページのフォーム送信（/nfc/・/hassou/・/coolcare/・/optim-lp/）。2026-12-08
 * - 送信が成功したときだけ完了ページへ移る。完了ページで成果（コンバージョン）を1回だけ数える
 *   完了ページは /種別/thanks/。フォルダ名が種別と違うページは、フォームの data-thanks で場所を指定する（/optim-lp/）
 * - 広告のクリック番号（gclid・yclid）と最初に着いたページを控え、問い合わせメールに添える */
(function () {
  var KEY = 'saiteki_lp_src';
  try {
    var q = new URLSearchParams(location.search);
    var keep = {};
    try { keep = JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch (e) { keep = {}; }
    ['gclid', 'yclid', 'utm_source', 'utm_medium', 'utm_campaign'].forEach(function (k) { if (q.get(k)) keep[k] = q.get(k); });
    if (!keep.landing) keep.landing = location.pathname + location.search;
    if (!keep.referrer && document.referrer) keep.referrer = document.referrer;
    sessionStorage.setItem(KEY, JSON.stringify(keep));
  } catch (e) { /* sessionStorage が使えなくても送信はできる */ }

  var form = document.getElementById('lp-form');
  if (!form) return;
  var started = form.querySelector('input[name=started]');
  if (started) started.value = String(Date.now());
  var btn = form.querySelector('.lp-form__submit');
  var msg = form.querySelector('.lp-form__msg');
  var lp = form.getAttribute('data-lp');

  function showError(html) { msg.innerHTML = html; msg.classList.add('is-show'); msg.focus && msg.focus(); }

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    msg.classList.remove('is-show');
    if (!form.reportValidity()) return;
    var fd = new FormData(form);
    try {
      var keep = JSON.parse(sessionStorage.getItem(KEY) || '{}');
      Object.keys(keep).forEach(function (k) { fd.set(k, keep[k]); });
    } catch (e) {}
    btn.disabled = true;
    var label = btn.textContent;
    btn.textContent = '送信しています…';
    fetch('/lp-api/inquiry.php', { method: 'POST', body: fd, credentials: 'same-origin' })
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }, function () { return { status: r.status, body: {} }; }); })
      .then(function (res) {
        if (res.status === 200 && res.body && res.body.ok) {
          try { sessionStorage.setItem('saiteki_lp_sent', JSON.stringify({ lp: lp, id: res.body.id })); } catch (e) {}
          location.href = form.getAttribute('data-thanks') || ('/' + lp + '/thanks/');
          return;
        }
        btn.disabled = false; btn.textContent = label;
        if (res.status === 422) {
          showError('入力内容をご確認ください（会社名・ご担当者名・メールアドレス・電話番号・同意のチェック）。');
        } else if (res.status === 429) {
          showError('短い時間に何度も送信されたため、受付を止めています。10分ほどおいてお試しいただくか、お電話（<a href="tel:0368685533">03-6868-5533</a>）でご連絡ください。');
        } else {
          showError('送信できませんでした。お手数ですが、お電話（<a href="tel:0368685533">03-6868-5533</a>）か、メール（<a href="mailto:toiawase@saiteki-net.jp">toiawase@saiteki-net.jp</a>）でご連絡ください。');
        }
      })
      .catch(function () {
        btn.disabled = false; btn.textContent = label;
        showError('通信が切れたため送信できませんでした。通信の状態をご確認のうえ、もう一度お試しください。お急ぎの場合はお電話（<a href="tel:0368685533">03-6868-5533</a>）でどうぞ。');
      });
  });
})();

/* 電話番号を押したことを GA4 に残す（広告の成果には入れない。見るだけの数） */
document.addEventListener('click', function (ev) {
  var a = ev.target && ev.target.closest ? ev.target.closest('a[href^="tel:"]') : null;
  if (!a || typeof gtag !== 'function') return;
  var f = document.getElementById('lp-form');
  gtag('event', 'tel_click', { lp: f ? f.getAttribute('data-lp') : location.pathname, link_text: (a.textContent || '').trim().slice(0, 40) });
});

/* スマホの固定ボタンは、フォームが画面に見えている間は隠す */
(function () {
  var sticky = document.querySelector('.lp-sticky');
  var target = document.getElementById('form');
  if (!sticky || !target || !('IntersectionObserver' in window)) return;
  new IntersectionObserver(function (es) {
    es.forEach(function (e) { sticky.style.visibility = e.isIntersecting ? 'hidden' : ''; });
  }).observe(target);
})();
