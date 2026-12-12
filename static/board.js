/* A：看板渲染 —— 异步 GET /api/tasks，按状态渲染三列（契约见 PRD.md / API.md） */
(function () {
  'use strict';

  var STATUSES = ['todo', 'doing', 'done'];
  var STATUS_LABELS = { todo: '待处理', doing: '进行中', done: '已完成' };

  var requestSeq = 0;        // 丢弃过期响应，避免并发刷新时旧数据覆盖新数据
  var boardErrorText = '';   // 看板自身显示的错误文案，用于恢复后只清理自己的提示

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

  function clearMessage() {
    setMessage('', '');
  }

  function describeError(error) {
    if (error instanceof TypeError) return '无法连接服务器';
    return (error && error.message) ? error.message : '未知错误';
  }

  // 从错误响应中读取 {error: "..."} 作为可读原因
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

  function createCard(task) {
    var card = document.createElement('article');
    card.className = 'task-card';
    card.dataset.id = task.id;
    card.dataset.status = task.status;

    var title = document.createElement('p');
    title.className = 'task-title';
    title.textContent = String(task.title); // textContent：标题按纯文本显示，不执行 HTML

    var select = document.createElement('select');
    select.className = 'task-status';
    select.dataset.id = task.id;
    select.setAttribute('aria-label', '任务状态：' + task.title);
    STATUSES.forEach(function (status) {
      var option = document.createElement('option');
      option.value = status;
      option.textContent = STATUS_LABELS[status];
      select.appendChild(option);
    });
    select.value = task.status;

    var remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'task-delete';
    remove.dataset.id = task.id;
    remove.textContent = '删除';
    remove.setAttribute('aria-label', '删除任务：' + task.title);

    card.appendChild(title);
    card.appendChild(select);
    card.appendChild(remove);
    return card;
  }

  function render(tasks) {
    var buckets = { todo: [], doing: [], done: [] };
    tasks.forEach(function (task) {
      if (!task || typeof task !== 'object') return;
      var status = Object.prototype.hasOwnProperty.call(buckets, task.status) ? task.status : 'todo';
      buckets[status].push(task);
    });

    STATUSES.forEach(function (status) {
      var column = document.getElementById(status);
      if (!column) return;
      column.replaceChildren();

      if (buckets[status].length === 0) {
        var empty = document.createElement('p');
        empty.className = 'empty';
        empty.textContent = '暂无任务';
        column.appendChild(empty);
        return;
      }
      buckets[status].forEach(function (task) {
        column.appendChild(createCard(task));
      });
    });
  }

  async function refreshBoard() {
    var seq = ++requestSeq;
    var tasks;

    try {
      var response = await fetch('/api/tasks', {
        headers: { Accept: 'application/json' },
        cache: 'no-store'
      });
      if (!response.ok) throw new Error(await responseError(response));

      var data = await response.json();
      if (!data || !Array.isArray(data.tasks)) {
        throw new Error('接口返回格式不正确');
      }
      tasks = data.tasks;
    } catch (error) {
      if (seq !== requestSeq) return; // 已有更新的刷新，丢弃本次结果
      boardErrorText = '加载任务失败：' + describeError(error);
      setMessage(boardErrorText, 'error');
      return;
    }

    if (seq !== requestSeq) return;
    render(tasks);

    // 恢复成功后只清掉看板自己显示的错误，不影响创建/操作模块的提示
    if (boardErrorText) {
      var message = document.getElementById('message');
      if (message && message.textContent === boardErrorText) clearMessage();
      boardErrorText = '';
    }
  }

  window.refreshBoard = refreshBoard;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      refreshBoard();
    });
  } else {
    refreshBoard();
  }
})();
