"""Single-owner ResearchOS workspace. Serve on loopback only."""
import argparse
import json
import re
import sqlite3
import sys
import time
import uuid
from contextlib import closing
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

WEB = Path(__file__).resolve().parents[1] / "researchos-web"
sys.path.insert(0, str(WEB.parent.parent / "packages/agent-runtime"))
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(WEB.parent.parent))
import project_agents
import discovery_api
import synthesis
import research_run

KINDS = ("idea-drafts", "experiments", "pilots", "logs")
LIMIT = 64 * 1024 * 1024


class Conflict(ValueError):
    pass


def check(condition, message="Invalid research record"):
    if not condition:
        raise ValueError(message)


def valid_id(value):
    return isinstance(value, str) and re.fullmatch(r"[A-Za-z0-9._:-]{1,512}", value)


def validate(kind, row):
    check(kind in KINDS and isinstance(row, dict) and valid_id(row.get("id")))
    check(type(row.get("updated")) is int and row["updated"] > 0)
    if kind in KINDS[:2]:
        check(isinstance(row.get("title"), str) and row["title"].strip())
        ids = row.get("keys" if kind == KINDS[0] else "paperIds")
        check(isinstance(ids, list) and ids and all(valid_id(i) for i in ids), "Invalid paper links")
        for key in ("notes", "results", "question", "test", "hypothesis"):
            check(isinstance(row.get(key, ""), str))
        if row.get("study"):
            check(isinstance(row["study"], list) and len(row["study"]) == 3 and all(valid_id(i) for i in row["study"]))
        if row.get("ideaId"):
            check(valid_id(row["ideaId"]))
    elif kind == "pilots":
        check(all(type(row.get(k)) in (float, int) and 0 <= row[k] <= 100
                  for k in ("base", "trial", "before", "after")))
        check(type(row.get("version")) is int)
    else:
        check(valid_id(row.get("plan")) and row["id"] == row.get("key"))
        check(row.get("kind") in ("Trainer", "GPU") and isinstance(row.get("text"), str))


class Workspace:
    def __init__(self, path, inventory=project_agents.INVENTORY):
        self.path = path
        self.inventory = inventory
        with closing(sqlite3.connect(path)) as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS syntheses(
                  id TEXT PRIMARY KEY, created INTEGER, title TEXT, payload TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY);
                CREATE TABLE IF NOT EXISTS revisions(
                  kind TEXT, id TEXT, version INTEGER, project TEXT REFERENCES projects(id),
                  payload TEXT NOT NULL, PRIMARY KEY(kind,id,version));
                CREATE VIEW IF NOT EXISTS latest AS
                  SELECT kind,id,project,payload,max(version) AS version FROM revisions GROUP BY kind,id;
            """)

        self.runs = research_run.Runs(path)

    def request(self, action, data):
        check(isinstance(data, dict))
        if action in ("run-research","research-jobs"):
            return self.runs.request(action,data)
        if action == "synthesize":
            ids = data.get("ids")
            check(isinstance(ids, list) and 2 <= len(ids) <= 15 and all(valid_id(i) for i in ids)
                  and len(ids) == len(set(ids)), "Choose 2–15 distinct papers.")
            return synthesis.save(self.path, discovery_api.compare_papers(ids))
        if action == "syntheses":
            with closing(sqlite3.connect(self.path)) as db:
                return synthesis.get(db, data.get("id"))
        if action in ("discovery-index","read-paper","read-pdf"):
            return discovery_api.request(action,data)
        if action in ("run-review", "reviews"):
            check(valid_id(data.get("project")))
            return project_agents.review(self.path, self.inventory, action, data)
        with closing(sqlite3.connect(self.path, timeout=10)) as db, db:
            db.execute("PRAGMA foreign_keys=ON")
            db.execute("BEGIN" if action in ("state", "history") else "BEGIN IMMEDIATE")
            if action == "history":
                return [json.loads(r[0]) for r in db.execute(
                    "SELECT payload FROM revisions WHERE kind=? AND id=? ORDER BY version DESC",
                    (data["kind"], data["id"]))]
            if action == "import":
                check(data.get("format") == "researchos-1", "Unsupported backup format")
                for kind in KINDS:
                    check(isinstance(data.get(kind), list))
                    for row in data[kind]:
                        self.write(db, kind, row, None, importing=True)
            elif action == "restore":
                old = db.execute("SELECT payload FROM revisions WHERE kind=? AND id=? AND version=?",
                                 (data["kind"], data["id"], data["revision"])).fetchone()
                check(old, "Revision unavailable")
                self.write(db, data["kind"], json.loads(old[0]), data["version"], restoring=True)
            elif action == "save":
                self.write(db, data["kind"], data["row"], data["version"])
            else:
                check(action == "state")
            result = {k: [] for k in KINDS}
            for kind, payload in db.execute("SELECT kind,payload FROM latest ORDER BY version DESC"):
                result[kind].append(json.loads(payload))
            return result

    def write(self, db, kind, row, version, importing=False, restoring=False):
        validate(kind, row)
        key = row["id"]
        current = db.execute("SELECT version,project FROM latest WHERE kind=? AND id=?", (kind, key)).fetchone()
        if importing and current:
            prior = db.execute("SELECT payload FROM revisions WHERE kind=? AND id=? AND version=?",
                               (kind, key, row["updated"])).fetchone()
            if prior:
                saved = json.loads(prior[0])
                if saved == dict(row, projectId=saved["projectId"]):
                    return
            raise Conflict("Import conflict for "+key+". No changes were imported.")
        if (current[0] if current else None) != version:
            raise Conflict("This record changed. Copy your edits and reload before saving again.")
        parent = None
        if kind == "experiments" and row.get("ideaId"):
            parent = ("idea-drafts", row["ideaId"], row.get("draftVersion") if not current else None)
        elif kind == "pilots":
            parent = ("idea-drafts", key, row["version"])
        elif kind == "logs":
            parent = ("experiments", row["plan"], None)
        project = current[1] if current else None
        if parent:
            ref = db.execute("SELECT version,project FROM latest WHERE kind=? AND id=?", parent[:2]).fetchone()
            check(ref, "Missing linked record "+parent[1]+". Import its source first.")
            check(not project or project == ref[1], "Cannot move a record between projects")
            project = ref[1]
            if not importing and not restoring and (kind == "pilots" or (kind == "experiments" and not current)):
                if ref[0] != parent[2]:
                    raise Conflict("Source draft changed. Reopen the latest draft.")
        if not project:
            project = row.get("projectId") if importing else None
            if project:
                check(valid_id(project))
            else:
                project = str(uuid.uuid4())
            db.execute("INSERT OR IGNORE INTO projects VALUES (?)", (project,))
        if importing and row.get("projectId"):
            check(row["projectId"] == project, "Inconsistent project link")
        updated = row["updated"] if importing else max(time.time_ns() // 1000000, (version or 0)+1)
        payload = dict(row, projectId=project, updated=updated)
        db.execute("INSERT INTO revisions VALUES(?,?,?,?,?)",
                   (kind, key, updated, project, json.dumps(payload, allow_nan=False)))


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args):
        super().__init__(*args, directory=str(WEB))

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")
        super().end_headers()

    def do_GET(self):
        if urlsplit(self.path).path in ("/", "/index.html"):
            page = (WEB/"index.html").read_bytes().replace(b'<html lang="en">', b'<html lang="en" data-workspace="sqlite">')
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(page)
        else:
            super().do_GET()

    def do_POST(self):
        host = self.headers.get("Host", "")
        if (host not in {f"{name}:{self.server.server_port}" for name in ("localhost", "127.0.0.1")}
                or self.headers.get("Origin") != "http://"+host
                or self.headers.get_content_type() != "application/json" or not self.path.startswith("/api/")):
            return self.send_error(403)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            check(0 < size <= LIMIT, "Request must be under 64 MiB")
            result = self.server.workspace.request(self.path[5:], json.loads(self.rfile.read(size)))
            status = 200
        except Conflict as exc:
            status, result = 409, {"error": str(exc)}
        except (TypeError, KeyError, ValueError, OverflowError) as exc:
            status, result = 400, {"error": str(exc)}
        except sqlite3.Error:
            status, result = 503, {"error": "Database unavailable. Retry after checking storage."}
        body = json.dumps(result).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8010)
    parser.add_argument("--db", type=Path, default=Path.home()/".researchos"/"projects.db")
    parser.add_argument("--inventory", type=Path, default=project_agents.INVENTORY)
    args = parser.parse_args()
    if args.db.resolve().is_relative_to(WEB):
        parser.error("Store the database outside the web directory")
    args.db.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as http:
        http.workspace = Workspace(args.db, args.inventory)
        http.serve_forever()
