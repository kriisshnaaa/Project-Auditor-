# Deliberately insecure fixture, never executed.
from flask import Flask
app = Flask(__name__)
SERVICE_API_KEY = "__AUDITOR_SAMPLE__"
app.run(debug=True)
