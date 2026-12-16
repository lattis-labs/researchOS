"use strict";

// Editorial syntheses keyed to stable ACL Anthology records. All studies below
// are proposed experiments. Only the source summaries describe published work.
const researchBriefs = [
  {
    id:"citation-style", venue:"ACL", areas:["retrieval","evaluation"],
    title:"Can citation checks resist changes in writing style?",
    papers:[
      [282,"CiteGuard","Finds candidate sources and checks which ones an author might cite. The gain over CiteAgent was smaller on CiteMulti than on CiteME. Domain and citation style both changed.", "§4.3 · Table 4"],
      [302,"SARK","Trains a reranker to prefer passages with useful evidence across formal and informal writing. Its experiment measures the quality of generated answers after reranking.", "Table 2"]
    ],
    gap:"A writer can restate the same claim in everyday language. If the recommended citation changes, was the problem in candidate retrieval or in the final choice? Both stages can change together.",
    question:"Does CiteGuard select the same valid citation when only the writing style changes?",
    hypothesis:"Use a SARK-style reranker on a fixed pool of papers. Penalize rank changes between equivalent rewrites only when reviewers agree the supporting evidence is unchanged.",
    test:"Start with 100 CiteME claims. Split by source paper before paraphrasing. Two reviewers check each rewrite and mark all acceptable citations. Compare CiteGuard, a standard reranker, style-aware reranking and the paired penalty. Keep the same top 20 candidates, validator and token budget. Repeat with live retrieval to isolate search errors.",
    metric:"Pairs with a valid citation in both versions", guard:"Accuracy on original claims",
    risk:"Two different citations can both be correct. Audit disagreements against the acceptable set and drop pairs whose meaning changed.",
    contribution:"Release paired claims, acceptable citation sets and an analysis separating search failures from selection failures. ACL fits a study of language variation and attribution.",
    search:["citation","attribution","reranking","style","paraphrase"]
  },
  {
    id:"replay-clock", venue:"ICML", areas:["continual-learning","post-training"],
    title:"Replay old tasks only when updates threaten them",
    papers:[
      [1144,"FOREVER","Schedules replay by the size of optimizer updates. Its experiments compare retention across three task streams. The authors report less forgetting across the tested models.","Table 1"],
      [247,"SLoRA","Filters parts of a low-rank update using their relation to the base model. Its TRACE experiments test continual adaptation without storing earlier training examples.","Table 1"]
    ],
    gap:"Two updates of identical size can change different skills. A clock that counts all movement equally may spend replay tokens on harmless updates.",
    question:"At the same replay budget, does measuring movement along earlier tasks’ important directions preserve more skills than measuring total movement?",
    hypothesis:"Save a small basis of important adapter directions after each task. Advance the replay clock by the size of the update projected onto that basis. Use the projection to schedule examples, leaving the actual update unchanged.",
    test:"Run three task orders on TRACE with one frozen base and identical adapter rank. Compare uniform replay, a FOREVER-style clock, a random projection and the proposed projection. Give every arm the same memory bytes, replay tokens and optimizer steps. Use SLoRA without replay as a separate reference. Select thresholds on development data only.",
    metric:"Mean final accuracy on earlier tasks", guard:"Accuracy on the newest task",
    risk:"The basis may act as extra memory. Charge its storage against the buffer and compare with a random basis of the same size.",
    contribution:"A controlled test of update direction versus magnitude as a replay signal. ICML fits a learning algorithm evaluated across task streams.",
    search:["replay","subspace","forgetting","projection","interference"]
  },
  {
    id:"expertise-budget", venue:"EMNLP", areas:["personalization","efficiency"],
    title:"Keep the right user history when the subject changes",
    papers:[
      [1663,"Attn-GS","Uses attention to identify useful profile sentences and guide a compressor. The authors report that a much shorter profile can approach full-context performance.","Abstract"],
      [959,"ExPerT","Estimates expertise for the current query from language and behavioral cues. Its case study illustrates why the same person can need different explanations across domains.","Table 2"]
    ],
    gap:"A short profile might preserve a person’s usual expertise while discarding the one sentence that reveals they are a beginner in a new subject.",
    question:"Can a small reserved portion of a compressed profile prevent explanations that assume too much prior knowledge after a topic switch?",
    hypothesis:"Reserve 25% of a 256-token profile for evidence about expertise in the current domain. Fill the remaining space with attention-selected context. Use text only.",
    test:"Build paired tasks for users with different levels of expertise across two domains. Split by user. Compare recency, Attn-GS-style compression, random reservation and domain-aware reservation at 256 tokens. Have blinded raters judge whether each answer fits the user’s level. Test an unchanged-domain control too.",
    metric:"Suitable explanations after a domain switch", guard:"Factually correct answers",
    risk:"Domain words may reveal the expected level. Match query wording and shuffle profile labels as a negative control.",
    contribution:"A domain-switch benchmark and an analysis of which information survives compression. EMNLP fits this empirical study of adaptive explanations.",
    search:["personalization","expertise","compression","profile","domain"]
  },
  {
    id:"expert-budget", venue:"NeurIPS", areas:["architecture","efficiency"],
    title:"Which experts should survive a smaller inference budget?",
    papers:[
      [437,"Alloc-MoE","Allocates a limited number of expert activations across layers and tokens. The authors report faster inference under a reduced budget.","Abstract"],
      [1474,"PASs-MoE","Uses activation directions to stabilize experts and routing during continual instruction tuning. Its ablation separates routing changes from stabilization.","Table 2"]
    ],
    gap:"An expert that sees little traffic after a task switch may still be essential for an earlier skill. Frequency alone cannot distinguish rare specialists from redundant experts.",
    question:"Does protecting historically important experts during decoding improve retention at a fixed activation budget?",
    hypothesis:"Calculate an importance score from earlier validation tasks. Reserve one activation for a historical specialist only when its activation pattern matches the current token. Never exceed the per-layer budget.",
    test:"Train one small mixture of adapter experts on three task streams. Freeze weights and compare top-k, an Alloc-MoE-style budget, random reservation and specialist reservation. Adapt both ideas to this one architecture. Profile on identical hardware and batch sizes. Hold out one task order for final evaluation.",
    metric:"Earlier-task accuracy under the reduced budget", guard:"Newest-task accuracy at matched latency",
    risk:"The lookup can erase the speed benefit. Discard the gain if measured end-to-end latency exceeds the baseline budget.",
    contribution:"A retention versus latency curve and a test of historical routing signals. NeurIPS fits the intersection of sparse architectures and continual learning.",
    search:["routing","experts","forgetting","activation","budget"]
  },
  {
    id:"reasoning-reward", venue:"ICLR", areas:["reasoning","distillation","post-training"],
    title:"When should a reasoning student ask for another explanation?",
    papers:[
      [2020,"MIND","Adapts multiple teacher explanations to the student’s changing ability using feedback from its training loss. The authors examine transfer beyond the training distribution.","Abstract"],
      [1131,"AAPO","Changes the learning signal when relative advantages are near zero. An ablation examines how clipping the advantage margin affects reasoning performance.","Table 2"]
    ],
    gap:"If every sampled solution fails, relative rewards give little guidance. Showing another solution may help, but extra teacher tokens alone could explain any improvement.",
    question:"Is a second teacher explanation more valuable on all-wrong groups than on a random group of problems?",
    hypothesis:"Request a different reasoning path only when all sampled answers fail and their rewards have negligible spread. Do not spend extra tokens on all-correct groups.",
    test:"Split math problems by template before training. Compare a fixed explanation schedule, random allocation, loss-based allocation and the proposed gate under the same teacher-token and student-update budgets. Include a margin-only reinforcement baseline. Measure exact answer accuracy on an unseen problem family with three seeds.",
    metric:"Exact answers on held-out problem families", guard:"Accuracy on familiar problem families",
    risk:"All-wrong groups may contain broken labels. Verify answers independently and repeat after removing ambiguous questions.",
    contribution:"A supervision allocation rule and an ablation isolating when teacher feedback helps. ICLR fits a study of how students acquire transferable representations.",
    search:["distillation","advantage","reasoning","feedback","reward"]
  },
  {
    id:"agent-repair", venue:"ACL", areas:["agents","evaluation"],
    title:"Should an agent repair its tool or change its plan?",
    papers:[
      [1707,"ARCHITECT","Separates tool failures caused by the specification, implementation and environment. Its controlled repair study reports benefits from diagnosing the cause before choosing a fix.","Table 1"],
      [1109,"ADAPT","Checks whether a planned action is possible in the present environment. DynAfford varies object states so an instruction can become infeasible.","Tables 2–3"]
    ],
    gap:"The same failed action can mean the tool is wrong or the environment has changed. Repairing the tool wastes time in the second case.",
    question:"Can one inexpensive state check help a language agent choose between repairing a tool and replanning?",
    hypothesis:"After failure, probe a required precondition. If it has changed, replan. Otherwise pass the failure to a tool diagnostic. Charge the probe against the action budget.",
    test:"Create paired simulated tasks that return the same error after either a state change or a tool defect. Hold out entire task families. Compare always repairing, always replanning, diagnosis alone and diagnosis with a state check. Limit all arms to five actions and the same model.",
    metric:"Tasks completed within five actions", guard:"Success on unchanged environments",
    risk:"The probe could reveal the answer directly. Test noisy observations and withhold the simulator’s internal failure label from the agent.",
    contribution:"A paired failure benchmark with identical error messages and distinct causes. ACL fits a study of language-guided planning and tool use.",
    search:["tool","repair","planning","diagnosis","affordance"]
  }
];
