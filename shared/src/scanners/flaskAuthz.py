"""Trusted AST-only helper. Source is read from stdin, never imported or run."""
import ast
import json
import sys


def dotted(node):
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        return dotted(node.value) + "." + node.attr
    return ""


def call(node, name, argc):
    return (isinstance(node, ast.Call) and dotted(node.func) == name
            and len(node.args) == argc and not node.keywords)


def candidates(tree):
    flask_names = {alias.name for stmt in tree.body
                   if isinstance(stmt, ast.ImportFrom) and stmt.module == "flask" and stmt.level == 0
                   for alias in stmt.names if alias.asname is None}
    if not {"Flask", "jsonify"} <= flask_names:
        return []
    apps = {stmt.targets[0].id for stmt in tree.body
            if isinstance(stmt, ast.Assign) and len(stmt.targets) == 1
            and isinstance(stmt.targets[0], ast.Name)
            and isinstance(stmt.value, ast.Call) and dotted(stmt.value.func) == "Flask"}
    lines = []
    for stmt in tree.body:
        if not isinstance(stmt, ast.FunctionDef) or len(stmt.decorator_list) != 1 or len(stmt.body) != 2:
            continue
        route = stmt.decorator_list[0]
        if not any(call(route, app + "." + method, 1) for app in apps for method in ("get", "route")):
            continue
        path = route.args[0]
        if not isinstance(path, ast.Constant) or not isinstance(path.value, str) or not path.value.startswith("/"):
            continue
        if not {"<id>", "<int:id>"} & set(path.value.split("/")):
            continue
        if not any(arg.arg == "id" for arg in stmt.args.args):
            continue
        lookup, result = stmt.body
        if not isinstance(lookup, ast.Assign) or len(lookup.targets) != 1 or not isinstance(lookup.targets[0], ast.Name):
            continue
        query = lookup.value
        if not isinstance(query, ast.Call) or len(query.args) != 1 or query.keywords or dotted(query.args[0]) != "id":
            continue
        if not isinstance(query.func, ast.Attribute) or query.func.attr != "get" or not isinstance(query.func.value, ast.Attribute) or query.func.value.attr != "query":
            continue
        if isinstance(result, ast.Return) and call(result.value, "jsonify", 1) and call(result.value.args[0], lookup.targets[0].id + ".to_dict", 0):
            lines.append(stmt.lineno)
            if len(lines) == 16:
                break
    return lines


print(json.dumps(candidates(ast.parse(sys.stdin.read()))))
