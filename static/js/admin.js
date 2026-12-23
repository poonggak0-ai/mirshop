/* Mirshop admin — tiny helpers (confirm dialogs, colour sync, image preview) */
(function () {
  'use strict';

  document.addEventListener('submit', function (event) {
    var form = event.target;
    if (!form || !form.getAttribute) return;
    var msg = form.getAttribute('data-confirm');
    if (!msg) {
      var submitter = event.submitter || form.querySelector('[data-confirm-submit]');
      if (submitter) msg = submitter.getAttribute('data-confirm-submit');
    }
    if (msg && !window.confirm(msg)) {
      event.preventDefault();
    }
  });

  document.querySelectorAll('input[type="color"][data-sync]').forEach(function (picker) {
    var target = document.querySelector(picker.getAttribute('data-sync'));
    if (!target) return;
    picker.addEventListener('input', function () { target.value = picker.value; });
    target.addEventListener('input', function () {
      if (/^#[0-9a-fA-F]{6}$/.test(target.value)) picker.value = target.value;
    });
  });

  document.querySelectorAll('input[type="file"][data-preview]').forEach(function (input) {
    var img = document.querySelector(input.getAttribute('data-preview'));
    if (!img) return;
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) {
        window.alert('이미지는 5MB 이하만 업로드할 수 있습니다.');
        input.value = '';
        return;
      }
      var reader = new FileReader();
      reader.onload = function () { img.src = reader.result; };
      reader.readAsDataURL(file);
    });
  });
})();
