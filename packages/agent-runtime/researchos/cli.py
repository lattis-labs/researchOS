import argparse, json
from pathlib import Path
from .store import Store
from .agents import JsonFileSource, FixtureBackend
from .orchestrator import Orchestrator

def main():
    parser = argparse.ArgumentParser(description="ResearchOS offline architecture demonstration")
    parser.add_argument("--db", default="researchos.db")
    parser.add_argument("--source", default=str(Path(__file__).resolve().parents[1] / "fixtures" / "papers.json"))
    parser.add_argument("--run-id", help="Resume or inspect existing run")
    args = parser.parse_args()
    store = Store(args.db)
    orch = Orchestrator(store, JsonFileSource(args.source), FixtureBackend())
    run_id = args.run_id or store.create(fixture=True)
    state = orch.execute(run_id)
    print(json.dumps({"run_id":run_id,"state":state,"fixture":True,"events":store.events(run_id)},indent=2))
if __name__ == "__main__":
    main()
