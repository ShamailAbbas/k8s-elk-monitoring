from flask import Flask, jsonify
import logging
from pythonjsonlogger import jsonlogger
import datetime

app = Flask(__name__)

# Configure JSON logging
logger = logging.getLogger()
logHandler = logging.StreamHandler()
formatter = jsonlogger.JsonFormatter('%(asctime)s %(levelname)s %(message)s')
logHandler.setFormatter(formatter)
logger.addHandler(logHandler)
logger.setLevel(logging.INFO)

@app.route('/flask/')
def root():
    logger.info("flask_root_accessed")
    return "Hello from Flask!"

@app.route('/flask/health')
def health():
    logger.info("flask_health_check")
    return jsonify(status="OK")

@app.route('/flask/generate-logs')
def generate_logs():
    for i in range(100):
        logger.info({
            "message": f"flask_test_log_{i+1}",
            "severity": "ERROR" if i % 10 == 0 else "INFO",
            "timestamp": datetime.datetime.utcnow().isoformat()
        })
    return "Generated 100 test logs"

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)
