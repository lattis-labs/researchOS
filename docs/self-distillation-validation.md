# Self-distillation workflow validation

**Decision — revise before training.** Discovery question `ec17ecd912a3cef6a6f0` asks which method loses less prior-task accuracy when task order reverses. The two selected papers provide evidence for retention as a concern. Their published evaluations cannot establish which method would win.

## Evidence and novelty

- [Shenfeld et al., ICML 2026](https://proceedings.mlr.press/v306/shenfeld26a.html), Figure 3 and pages 7 and 9, compare sequential learning on tool use, science and medical tasks. The authors report residual degradation of prior capabilities. That observation motivates a robustness check. It does not demonstrate an effect of task order.
- [Asadollahzadeh et al., ICML 2026](https://proceedings.mlr.press/v306/asadollahzadeh26a.html), Figure 1 and Tables 2–3, evaluate a weighted moving average teacher for contrastive CLIP fine-tuning. The extracted passage on page 6 describes a toy experiment. It omits the core method. The paper measures out-of-distribution robustness on image benchmarks. A language-task reversal comparison with SDFT would require a new adaptation and a common task interface.
- The alternative pair from the initial index-order check, `e7f09b8b64d2916e6f31`, used [Wu et al., ICML 2025](https://proceedings.mlr.press/v267/wu25f.html), pages 6–8. They study class-incremental image classification, including CIFAR-100 and ImageNet-R. Their feature calibration method needs a different task interface. Comparing their reported accuracy with language-model accuracy would confound method with domain and evaluation.
- [Self-Distillation for Continual Learning in Masked Language Models](https://openreview.net/pdf/c43f0c088c4ce16e1cda7a707d591ab38334f315.pdf), section 2, already tests multiple task orders on protein data. Publication status was not verified. Task-order sensitivity alone is insufficient as a novelty claim.

The local screen covered 18,389 abstracts and found four candidate overlaps for the browser-selected pair and six for the alternative pair. It uses lexical matches and cannot rule out other prior studies. A focused search for SDFT, task order and reversed sequences found the related work above. Check newer replications and the authors’ code before claiming a contribution.

## Proposed revision for human review

Test whether on-policy self-distillation reduces worst prior-task accuracy loss relative to supervised fine-tuning in **both** the published sequence and its reverse. Use the same Qwen2.5-7B-Instruct starting checkpoint for both. Compare within each order because reversing the sequence changes which tasks count as prior tasks.

1. Freeze dataset revisions, evaluation scripts and held-out item IDs for all three tasks. Remove duplicate prompts and near-duplicates across training and evaluation. Tune only on validation data. Require both methods to reach new-task validation accuracy within one percentage point of each other at each stage or report the comparison as unmatched.
2. Match demonstrations, token budgets and tuning budgets. Record rollout cost separately. Use seeds 11, 23 and 37 paired across methods and orders. Two methods × two orders × three seeds gives 12 training trajectories with three stages each, or 36 stage fits. Each seed supplies a paired comparison. Do not count individual questions as independent training runs.
3. For each trajectory compute the largest drop in percentage points from accuracy immediately after learning a prior task to final accuracy on that task. For each order report paired differences in worst drop, supervised minus self-distilled. Show every seed and a descriptive 95% paired bootstrap interval over seeds. Three seeds are a pilot. Stop if either order has a nonpositive mean or an interval including zero. Confirmatory claims require a larger prespecified seed budget.
4. Keep checkpoint hashes, task manifests, code revision, execution environment, per-stage predictions and costs under the project and run ID. Resolve licenses, exact splits, optimizer settings, hardware, GPU-hours and cost before launch.

No scientific training or evaluation was performed. A results-field persistence check supplies no evidence for the hypothesis.
