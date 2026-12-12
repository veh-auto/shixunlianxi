/* C：任务操作 —— 事件委托处理状态修改与删除，完成后刷新看板 */
(function () {
  'use strict';

  var STATUSES = ['todo', 'doing', 'done'];
  var STATUS_LABELS = { todo: '待处理', doing: '进行中', done: '已完成' };
  var pending = new Set(); // 正在请求中的任务 ID，避免重复提交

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

  async function changeStatus(select) {
    var id = select.dataset.id;
    var status = select.value;
    if (!id || STATUSES.indexOf(status) === -1) return;
    if (pending.has(id)) return;

    pending.add(id);
    select.disabled = true;
    var failure = '';

    try {
      var response = await fetch('/api/tasks/' + encodeURIComponent(id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ status: status })
      });
      if (!response.ok) throw new Error(await responseError(response));

      var data = await response.json();
      if (!data || !data.task) throw new Error('接口返回格式不正确');
      setMessage('已更新为“' + STATUS_LABELS[status] + '”', 'success');
    } catch (error) {
      failure = '更新状态失败：' + describeError(error);
    } finally {
      pending.delete(id);
      select.disabled = false;
      // 成功与失败都刷新：失败时用服务端数据还原下拉框的显示
      await refreshBoard();
      if (failure) setMessage(failure, 'error');
    }
  }

  async function deleteTask(button) {
    var id = button.dataset.id;
    if (!id || pending.has(id)) return;
    if (!window.confirm('确定要删除该任务吗？')) return; // 取消则什么也不做

    pending.add(id);
    button.disabled = true;
    var failure = '';

    try {
      var response = await fetch('/api/tasks/' + encodeURIComponent(id), {
        method: 'DELETE',
        headers: { Accept: 'application/json' }
      });
      if (!response.ok) throw new Error(await responseError(response));

      var data = await response.json();
      if (!data || data.success !== true) throw new Error('接口返回格式不正确');
      setMessage('任务已删除', 'success');
    } catch (error) {
      failure = '删除失败：' + describeError(error);
    } finally {
      pending.delete(id);
      button.disabled = false;
      await refreshBoard();
      if (failure) setMessage(failure, 'error');
    }
  }

  document.addEventListener('change', function (event) {
    var target = event.target;
    if (!(target instanceof Element)) return;
    var select = target.closest('.task-status');
    if (!select) return;
    changeStatus(select);
  });

  document.addEventListener('click', function (event) {
    var target = event.target;
    if (!(target instanceof Element)) return;
    var button = target.closest('.task-delete');
    if (!button) return;
    deleteTask(button);
  });
})();
