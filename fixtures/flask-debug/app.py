# Deliberately insecure fixture, never executed.
from flask import Flask
app = Flask(__name__)
SERVICE_API_KEY = "__AUDITOR_SAMPLE__"
app.run(debug=True)

# Synthetic object-ownership omission; never executed.
from flask import jsonify
@app.get('/invoices/<int:id>')
def get_invoice(id):
    item = Invoice.query.get(id)
    return jsonify(item.to_dict())
