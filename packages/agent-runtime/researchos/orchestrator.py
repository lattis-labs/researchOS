from .contracts import State, TERMINAL, validate, require
from .agents import PROMPTS

class Orchestrator:
    """Deterministic controller. Models propose; transitions and gates are code."""
    def __init__(self, store, source, backend, max_revisions=2):
        self.store, self.source, self.backend = store, source, backend
        self.max_revisions = max_revisions

    def step(self, run_id):
        run = self.store.run(run_id)
        state = State(run["state"])
        if state in TERMINAL:
            return state
        context = self.store.context(run_id)
        revision = run["revision"]
        try:
            out = self.source.collect() if state == State.SCOUT else self.backend.generate(state.value, PROMPTS[state.value], context)
            validate(state, out, context)
            if state == State.SCOUT:
                require(out["fixture"] == bool(run["fixture"]), "Source/run fixture mismatch")
            next_state = {
                State.SCOUT: State.TOPICS,
                State.TOPICS: State.GAPS,
                State.GAPS: State.SCIENTIST,
                State.SCIENTIST: State.CRITIC,
            }.get(state)
            if state == State.CRITIC:
                verdict = out["verdict"]
                if verdict == "advance":
                    next_state = State.DEMO_COMPLETE if run["fixture"] else State.REVIEW_READY
                elif verdict == "reject":
                    next_state = State.REJECTED
                elif revision < self.max_revisions:
                    revision += 1
                    next_state = State.SCIENTIST
                else:
                    next_state = State.BLOCKED
            self.store.transition(run_id, run, next_state.value, revision, state.value, "output", out)
        except Exception as exc:
            self.store.transition(run_id, run, State.BLOCKED.value, run["revision"],
                                  state.value, "error", {"type":type(exc).__name__, "message":str(exc)})
            return State.BLOCKED
        return next_state

    def execute(self, run_id):
        # Bounded even with a revisiting critic.
        for _ in range(5 + 2 * self.max_revisions + 1):
            state = self.step(run_id)
            if state in TERMINAL:
                return state
        raise RuntimeError("Workflow execution bound exceeded")

    def approve(self, run_id, actor, reason):
        run = self.store.run(run_id)
        require(run["state"] == State.REVIEW_READY and not run["fixture"], "Not a live review-ready run")
        require(isinstance(actor,str) and actor.strip() and isinstance(reason,str) and reason.strip(), "Actor and reason needed")
        self.store.transition(run_id, run, State.APPROVED.value, run["revision"], "human", "decision", {"actor":actor,"reason":reason})
