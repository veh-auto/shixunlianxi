/* B：新建任务 —— 校验标题、POST /api/tasks、成功后清空输入并刷新看板 */
(function () {
  'use strict';

  var MAX_TITLE_LENGTH = 80;
  var form = document.getElementById('task-form');
  var input = document.getElementById('task-title');
  if (!form || !input) return;

  var submitting = false;

  // 公共消息区（PRD.md：公共消息使用 #message.textContent）
  function setMessage(text, kind) {
    var message = document.getElementById('message');
    if (!message) return;
    message.textContent = text;
    if (kind) {
      message.dataset.kind = kind;
    } else {
      delete message.dataset.kind;
    }
  }

  function describeError(error) {
    if (error instanceof TypeError) return '无法连接服务器';
    return (error && error.message) ? error.message : '未知错误';
  }

  async function responseError(response) {
    try {
      var data = await response.json();
      if (data && typeof data.error === 'string' && data.error.trim()) {
        return data.error.trim();
      }
    } catch (_) {
      /* 响应不是 JSON，忽略 */
    }
    return '请求失败（HTTP ' + response.status + '）';
  }

  async function refreshBoard() {
    if (typeof window.refreshBoard === 'function') {
      await window.refreshBoard();
    }
  }

  function validate(rawTitle) {
    var title = rawTitle.trim();
    if (title.length === 0) return { error: '请输入任务标题（1–80 个字符）' };
    if (title.length > MAX_TITLE_LENGTH) return { error: '标题不能超过 80 个字符' };
    return { title: title };
  }

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (submitting) return;

    var checked = validate(input.value);
    if (checked.error) {
      setMessage(checked.error, 'error');
      input.focus();
      return;
    }

    var button = form.querySelector('button[type="submit"]');
    var failure = '';
    submitting = true;
    if (button) button.disabled = true;

    try {
      var response = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ title: checked.title })
      });
      if (!response.ok) throw new Error(await responseError(response));

      var data = await response.json();
      if (!data || !data.task) throw new Error('接口返回格式不正确');

      input.value = ''; // 成功后清空输入
      setMessage('已创建任务：' + data.task.title, 'success');
      input.focus();
    } catch (error) {
      // 失败时保留输入内容，方便用户重试；不伪造成功
      failure = '创建失败：' + describeError(error);
    } finally {
      submitting = false;
      if (button) button.disabled = false;
      await refreshBoard();
      // 刷新后再提示具体失败原因，避免被“加载任务失败”覆盖
      if (failure) setMessage(failure, 'error');
    }
  });
})();
