"""TeamBoard 后端：任务 REST API 与 JSON 文件持久化。

接口契约见 API.md。任务保存在 data/tasks.json（运行时自动创建，已被 gitignore 排除）。
"""
import json
import os
import tempfile
import threading
import uuid
from pathlib import Path

from flask import Flask, jsonify, render_template, request

app = Flask(__name__)
app.json.ensure_ascii = False
app.json.sort_keys = False

BASE_DIR = Path(__file__).resolve().parent
DATA_FILE = BASE_DIR / 'data' / 'tasks.json'
STATUSES = ('todo', 'doing', 'done')
TITLE_MAX_LENGTH = 80

# 单进程内保护“读取-修改-写回”整个过程，避免并发请求互相覆盖。
_lock = threading.Lock()


class _DataError(Exception):
    """任务数据文件无法读取或格式不符合预期。"""


def _load_tasks():
    """读取任务列表；文件不存在视为空库。"""
    try:
        with DATA_FILE.open(encoding='utf-8') as fh:
            tasks = json.load(fh)
    except FileNotFoundError:
        return []
    except json.JSONDecodeError as exc:
        raise _DataError(f'任务数据文件损坏：{exc}') from exc
    except OSError as exc:
        raise _DataError(f'无法读取任务数据文件：{exc}') from exc
    if not isinstance(tasks, list) or not all(isinstance(task, dict) for task in tasks):
        raise _DataError('任务数据文件格式错误：根节点必须是任务对象数组')
    return tasks


def _write_tasks(tasks):
    """先写同目录临时文件并落盘，再原子替换，避免半截文件。"""
    DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
    fd, temp_path = tempfile.mkstemp(dir=DATA_FILE.parent, prefix='.tasks-', suffix='.tmp')
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as fh:
            json.dump(tasks, fh, ensure_ascii=False, indent=2)
            fh.write('\n')
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(temp_path, DATA_FILE)
    except BaseException:
        try:
            os.unlink(temp_path)
        except OSError:
            pass
        raise


def _error(message, status):
    return jsonify(error=message), status


def _json_object():
    """校验请求体是 JSON 对象，返回 (对象, 错误信息)。"""
    if not request.is_json:
        return None, '请求体必须是 application/json'
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return None, '请求体必须是合法的 JSON 对象'
    return data, None


def _clean_title(value):
    if not isinstance(value, str):
        raise ValueError('title 必须是字符串')
    title = value.strip()
    if not title:
        raise ValueError('标题不能为空')
    if len(title) > TITLE_MAX_LENGTH:
        raise ValueError(f'标题长度不能超过 {TITLE_MAX_LENGTH} 个字符')
    return title


@app.get('/')
def index():
    return render_template('index.html')


@app.get('/api/tasks')
def list_tasks():
    try:
        with _lock:
            tasks = _load_tasks()
    except _DataError as exc:
        return _error(str(exc), 500)
    return jsonify(tasks=tasks)


@app.post('/api/tasks')
def create_task():
    data, message = _json_object()
    if message:
        return _error(message, 400)
    try:
        title = _clean_title(data.get('title'))
    except ValueError as exc:
        return _error(str(exc), 400)

    task = {'id': str(uuid.uuid4()), 'title': title, 'status': 'todo'}
    with _lock:
        try:
            tasks = _load_tasks()
            tasks.append(task)
            _write_tasks(tasks)
        except _DataError as exc:
            return _error(str(exc), 500)
        except OSError as exc:
            app.logger.exception('写入任务数据失败')
            return _error(f'保存任务数据失败：{exc}', 500)
    return jsonify(task=task), 201


@app.patch('/api/tasks/<task_id>')
def update_task(task_id):
    data, message = _json_object()
    if message:
        return _error(message, 400)
    status = data.get('status')
    if status not in STATUSES:
        return _error('status 必须是 todo、doing 或 done 之一', 400)

    with _lock:
        try:
            tasks = _load_tasks()
            for task in tasks:
                if task.get('id') == task_id:
                    task['status'] = status
                    _write_tasks(tasks)
                    return jsonify(task=task)
        except _DataError as exc:
            return _error(str(exc), 500)
        except OSError as exc:
            app.logger.exception('写入任务数据失败')
            return _error(f'保存任务数据失败：{exc}', 500)
    return _error('任务不存在', 404)


@app.delete('/api/tasks/<task_id>')
def delete_task(task_id):
    with _lock:
        try:
            tasks = _load_tasks()
            remaining = [task for task in tasks if task.get('id') != task_id]
            if len(remaining) == len(tasks):
                return _error('任务不存在', 404)
            _write_tasks(remaining)
        except _DataError as exc:
            return _error(str(exc), 500)
        except OSError as exc:
            app.logger.exception('写入任务数据失败')
            return _error(f'保存任务数据失败：{exc}', 500)
    return jsonify(success=True)


if __name__ == '__main__':
    app.run(host='127.0.0.1', port=5000)
