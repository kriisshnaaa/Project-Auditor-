from flask import Flask
app = Flask(__name__)
# ruleid: ai.debug-enabled
app.run(debug=True)
# ok: ai.debug-enabled
app.run(debug=False)
