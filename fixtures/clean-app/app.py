from flask import Flask
app = Flask(__name__)
app.run(debug=False)

# Synthetic guarded route; never executed.
from flask import jsonify
@app.get('/invoices/<int:id>')
@login_required
def get_invoice(id):
    item = Invoice.query.get(id)
    return jsonify(item.to_dict())
