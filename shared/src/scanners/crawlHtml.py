"""Extract a bounded static link inventory. Never execute HTML or JavaScript."""
from html.parser import HTMLParser
import json
import sys


class Inventory(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.forms = 0
        self.base = False
        self.truncated = False

    def handle_starttag(self, tag, attrs):
        if tag == "base":
            self.base = True
        elif tag == "form":
            self.forms += 1
        elif tag == "a":
            href = next((v for k, v in attrs if k == "href"), None)
            if href is not None:
                if len(self.links) >= 100 or len(href) > 2048:
                    self.truncated = True
                else:
                    self.links.append(href)


source = sys.stdin.buffer.read(131073)
if len(source) > 131072:
    sys.exit(1)
parser = Inventory()
parser.feed(source.decode("utf-8", errors="strict"))
parser.close()
print(json.dumps({"links": parser.links, "forms": parser.forms,
                  "base": parser.base, "truncated": parser.truncated}))
