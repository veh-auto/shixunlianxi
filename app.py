from flask import Flask, render_template, jsonify
app = Flask(__name__)

@app.get('/')
def index():
    return render_template('index.html')

# D: implement the API in API.md; placeholder intentionally fails.
@app.route('/api/tasks', methods=['GET', 'POST'])
@app.route('/api/tasks/<task_id>', methods=['PATCH', 'DELETE'])
def tasks(task_id=None):
    return jsonify(error='API 尚未实现'), 501

if __name__ == '__main__':
    app.run(host='127.0.0.1', port=5000)
