"""Single-worker reference store. Each stage result and state transition commit atomically."""
import sqlite3, json, uuid
from datetime import datetime, timezone

def now():
    return datetime.now(timezone.utc).isoformat()

class Store:
    def __init__(self, path):
        self.db = sqlite3.connect(path)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("""
        CREATE TABLE IF NOT EXISTS runs (
            id TEXT PRIMARY KEY, state TEXT NOT NULL, revision INTEGER NOT NULL,
            fixture INTEGER NOT NULL, updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS events (
            seq INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT NOT NULL,
            agent TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL,
            created_at TEXT NOT NULL, FOREIGN KEY(run_id) REFERENCES runs(id)
        );
        CREATE INDEX IF NOT EXISTS events_run ON events(run_id, seq);
        """)
        self.db.execute("PRAGMA foreign_keys=ON")

    def create(self, fixture=True):
        run_id = str(uuid.uuid4())
        with self.db:
            self.db.execute("INSERT INTO runs VALUES (?,?,?,?,?)",
                            (run_id, "scout", 0, int(fixture), now()))
        return run_id

    def run(self, run_id):
        row = self.db.execute("SELECT * FROM runs WHERE id=?", (run_id,)).fetchone()
        if not row:
            raise KeyError(run_id)
        return dict(row)

    def events(self, run_id):
        rows = self.db.execute("SELECT * FROM events WHERE run_id=? ORDER BY seq", (run_id,))
        return [dict(r) | {"payload": json.loads(r["payload"])} for r in rows]

    def context(self, run_id):
        return {e["agent"]: e["payload"] for e in self.events(run_id) if e["kind"] == "output"}

    def transition(self, run_id, expected, next_state, revision, agent, kind, payload):
        with self.db:
            changed = self.db.execute(
                "UPDATE runs SET state=?,revision=?,updated_at=? WHERE id=? AND state=? AND revision=?",
                (next_state, revision, now(), run_id, expected["state"], expected["revision"])
            ).rowcount
            if changed != 1:
                raise RuntimeError("Stale workflow state; transition not committed")
            self.db.execute("INSERT INTO events(run_id,agent,kind,payload,created_at) VALUES (?,?,?,?,?)",
                            (run_id, agent, kind, json.dumps(payload), now()))
