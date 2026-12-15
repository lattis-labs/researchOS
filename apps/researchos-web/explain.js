"use strict";
/* Plain-language introductions for the Overview tab of each research area.
   Every area has a question, an explanation, a small demo and a few key terms. Demo content is invented to show an idea. */

const said = (who, text, mark = "") => `<div class="say ${who}"><span>${who === "you" ? "You" : "Model"}</span><p>${text}</p>${mark}</div>`;
const right = t => `<p class="verdict good">✓ ${t}</p>`, wrong = t => `<p class="verdict bad">✗ ${t}</p>`;
const meters = rows => `<div class="meters">${each(rows, ([name, ...v]) => `<div><span>${name}</span>${each(v, n => n == null ? "<i class=\"none\"></i>" : `<i><b style="width:${n}%"></b></i>`)}</div>`)}</div>`;
const chances = rows => `<ul class="chances">${each(rows, ([name, n]) => `<li><span>${name}</span><i><b style="width:${n}%"></b></i><em>${n}%</em></li>`)}</ul>`;
const dots = n => `<span class="ten" aria-hidden="true">${Array.from({length: 10}, (_, i) => `<i${i < n ? ' class="on"' : ""}></i>`).join("")}</span>`;
const sentence = words => `<p class="words">${each(words, ([w, n]) => n === "it" ? `<b>${w}</b> ` : `<span style="--n:${n || 0}">${w}</span> `)}</p>`;

const EXPLAIN = {
  "continual-learning": {
    question: "How do you teach a model something new without erasing what it already knows?",
    idea: "Imagine cramming for a law exam so hard that you forget your French. Neural networks do this all the time. New lessons are written into the same weights that hold the old ones, so learning one subject can quietly overwrite another.",
    hard: "Protect the old knowledge too much and the model stops learning. Protect it too little and it forgets.",
    demo: {title: "Three subjects, one after another", labels: ["Taught the usual way", "With old lessons replayed"], show: i => `<div class="meters"><div><span></span><em>After French</em><em>After medicine</em><em>After law</em></div></div>` +
      (i ? meters([["French", 95, 88, 84], ["Medicine", null, 93, 87], ["Law", null, null, 91]]) : meters([["French", 95, 46, 18], ["Medicine", null, 95, 44], ["Law", null, null, 95]])) +
      `<p>${i ? "Mixing a few old examples into each new lesson keeps earlier subjects alive." : "Each new subject pushes out the last. By the time it learns law, French is nearly gone."}</p>`},
    terms: [["Catastrophic forgetting", "Losing old skills while learning new ones."], ["Replay", "Revisiting a few old examples during new training."], ["Adapters", "Small add-on weights for each task, so the original model stays untouched."]],
  },
  reasoning: {
    question: "Can a model work through a problem instead of blurting out an answer?",
    idea: "Some questions have an obvious answer that is wrong. People slow down and work on paper. Language models improve in the same way when they write out the steps, because each step gives them something solid to build the next one on.",
    hard: "A tidy chain of steps can still be wrong, and the steps a model writes may not be how it really reached its answer.",
    demo: {title: "A bat and a ball cost $1.10. The bat costs $1 more than the ball. What does the ball cost?", labels: ["Answer right away", "Think step by step"], show: i => i ?
      said("model", "Call the ball <b>x</b>. The bat is then <b>x + $1.00</b>.<br>Together: 2x + $1.00 = $1.10.<br>So 2x = $0.10, and x = $0.05.<br><b>The ball costs 5 cents.</b>") + right("Check: $0.05 + $1.05 = $1.10") :
      said("model", "<b>10 cents.</b>") + wrong("Then the bat would be $1.10 and the total $1.20")},
    terms: [["Chain of thought", "Writing out intermediate steps before answering."], ["Test-time compute", "Spending more effort on a question when it is asked, not during training."], ["Verifier", "A second check that scores steps or answers."]],
  },
  "post-training": {
    question: "How does a machine that predicts text become a helpful assistant?",
    idea: "A freshly trained model has read a huge amount of text but has no manners. Ask it a question and it may simply continue the page. Post-training is the finishing school. It shows the model good answers, then teaches it which answers people prefer.",
    hard: "The model learns to please whoever is scoring it. If the scores reward sounding right, it can learn to sound right instead of being right.",
    demo: {title: "Same question, three stages of training", labels: ["Just out of pretraining", "After seeing good answers", "After learning preferences"], show: i => said("you", "Why is the sky blue?") + [
      said("model", "Why is the grass green? Why is the sea salty? 20 questions children ask, with answers for busy parents…") + "<p>It continues the text, because that is all it was trained to do.</p>",
      said("model", "The sky is blue due to Rayleigh scattering, in which shorter wavelengths are scattered more strongly by atmospheric molecules.") + "<p>Now it answers, though not in the friendliest way.</p>",
      said("model", "Sunlight is a mix of colors. Air bounces blue light around much more than red, so blue reaches your eyes from every direction.") + "<p>People preferred clear answers like this one, so the model leans that way.</p>"][i]},
    terms: [["Instruction tuning", "Training on examples of requests and good replies."], ["RLHF", "Learning from human feedback about which reply is better."], ["DPO", "A simpler way to learn directly from pairs of better and worse replies."]],
  },
  distillation: {
    question: "Can a small model learn what a giant one knows?",
    idea: "An answer key tells a student what is right. A good teacher also explains what was nearly right. Distillation trains a small model on a large model’s full opinion, including its doubts, so the small one learns much more from every example.",
    hard: "The student also picks up the teacher’s mistakes, and some skills do not fit into a smaller head.",
    demo: {title: "One photo of a husky, two ways to teach it", labels: ["From the answer key", "From the teacher"], show: i => i ?
      chances([["Dog", 78], ["Wolf", 19], ["Cat", 2], ["Truck", 1]]) + "<p>The teacher adds that a husky looks a lot like a wolf and nothing like a truck. That hint is free extra knowledge.</p>" :
      chances([["Dog", 100], ["Wolf", 0], ["Cat", 0], ["Truck", 0]]) + "<p>Correct, but a wolf and a truck look equally wrong. The student learns one fact.</p>"},
    terms: [["Teacher and student", "The large model and the small one learning from it."], ["Soft labels", "The teacher’s full spread of probabilities, not only its top answer."], ["Self-distillation", "A model that learns from its own earlier predictions."]],
  },
  efficiency: {
    question: "How do you run a huge model without a huge computer?",
    idea: "A model is a very long list of numbers. Storing each one less precisely is like saving a photo at lower quality. The file shrinks quickly, and up to a point nobody notices the difference.",
    hard: "Rounding errors add up. The skill lies in finding which numbers can be rough and which must stay exact.",
    demo: {title: "Shrink a model with 7 billion weights", range: ["32 bits", "16 bits", "8 bits", "4 bits", "2 bits"], start: 2, show: i => {
      const bits = [32, 16, 8, 4, 2][i], gb = 7 * bits / 8, w = .618, step = 2 / (2 ** bits - 1), near = bits > 8 ? w : Math.round((w + 1) / step) * step - 1;
      const ticks = bits <= 4 ? Array.from({length: 2 ** bits}, (_, k) => `<i style="left:${k / (2 ** bits - 1) * 100}%"></i>`).join("") : "";
      return `<div class="size"><strong>${gb} GB</strong><i><b style="width:${gb / 28 * 100}%"></b></i></div>
        <div class="line${bits > 4 ? " fine" : ""}" aria-hidden="true">${ticks}<b style="left:${(near + 1) / 2 * 100}%"></b><u style="left:${(w + 1) / 2 * 100}%"></u></div>
        <p>A weight of 0.6180 is stored as <b>${near.toFixed(4)}</b>. ${bits > 8 ? "Practically exact." : `Only ${2 ** bits} values are available, so it snaps to the nearest one.`}</p>`; }},
    terms: [["Quantization", "Storing weights with fewer bits."], ["KV cache", "Saved work from earlier words, so it is not repeated for each new one."], ["Speculative decoding", "A small model drafts ahead and the large one checks the draft."]],
  },
  agents: {
    question: "What changes when a model can act, and not only talk?",
    idea: "A chatbot is like advice over the phone. An agent has hands. It makes a plan, uses a tool, looks at what came back and decides what to do next, round after round, until the job is done.",
    hard: "Small mistakes compound. One wrong click early on can send every later step in the wrong direction.",
    demo: {title: "“Get me to Boston on Friday as cheaply as you can.”", labels: ["Plan", "Act", "Look", "Adjust", "Finish"], steps: true, show: i => `<ol class="log">${each([
      ["Plan", "Compare the train and the flight, then pick the cheaper one."], ["Act", "<code>search_trains(\"Boston\", \"Friday\")</code>"], ["Look", "$49, but the last train leaves at 3 pm. The calendar shows a meeting until 4."],
      ["Adjust", "The train will not work. Check evening flights and buses."], ["Finish", "Booked the 6 pm bus for $38. It leaves after your meeting."]].slice(0, i + 1), ([a, b], k) => `<li${k === i ? ' class="new"' : ""}><b>${a}</b><span>${b}</span></li>`)}</ol>`},
    terms: [["Tool use", "Calling a search, a program or an app to get something done."], ["Memory", "Notes an agent keeps so that it does not start from zero."], ["Prompt injection", "Hidden instructions in a web page or email that try to hijack an agent."]],
  },
  evaluation: {
    question: "How do you know when to trust what a model says?",
    idea: "A good weather forecaster who says “90% chance of rain” is right about nine times in ten. We want the same honesty from models. Evaluation asks how often they are right, and whether they know when they might be wrong.",
    hard: "Models can ace a test by having seen the questions before, and a fluent wrong answer looks just like a right one.",
    demo: {title: "The model says how sure it is. How often is it right?", range: ["50% sure", "60% sure", "70% sure", "80% sure", "90% sure", "100% sure"], start: 4, show: i => {
      const n = i + 5, low = [4, 4, 5, 5, 6, 7][i];
      return `<div class="pair-dots"><div><h4>An honest model</h4>${dots(n)}<p>${n} of 10 right</p></div><div><h4>An overconfident model</h4>${dots(low)}<p>${low} of 10 right</p></div></div><p>Both say “${n * 10}% sure”. Only the first one means it.</p>`; }},
    terms: [["Hallucination", "A confident statement that is not true or not supported."], ["Calibration", "How closely stated confidence matches actual accuracy."], ["Benchmark", "A shared set of test questions for comparing models."]],
  },
  personalization: {
    question: "Can one model suit millions of different people?",
    idea: "A good waiter remembers that you hate mushrooms. A model serves everyone the same way unless it learns about you. Personalization research looks for ways to adapt to each person from very few clues.",
    hard: "It should know enough to help you without storing too much about you, or only telling you what you want to hear.",
    demo: {title: "“What should I make for dinner?”", labels: ["A stranger", "Maya", "Sam"], show: i => [
      "<p class=\"about\">Nothing is known about this person.</p>" + said("model", "How about roast chicken with vegetables? It takes about 90 minutes."),
      "<p class=\"about\">Vegetarian. Usually home after 8. Loved last week’s curry.</p>" + said("model", "A 15-minute chickpea curry. It is close to the one you liked, and quick enough for a late evening."),
      "<p class=\"about\">Cooks with two small children. One has a nut allergy.</p>" + said("model", "Build-your-own tacos, with no nuts. The children can fill their own.")][i]},
    terms: [["User profile", "A short summary of what matters to one person."], ["Cold start", "Helping someone you know nothing about yet."], ["Recommendation", "Predicting what a person will want next."]],
  },
  retrieval: {
    question: "What if a model could look things up instead of guessing?",
    idea: "Answering from memory is a closed-book exam. Retrieval makes it open-book. Before it answers, the system finds the right pages and hands them to the model, which can then quote them.",
    hard: "The answer is only as good as the page it finds. If the search brings back the wrong one, the model may repeat it with confidence.",
    demo: {title: "“How long do I have to return these shoes?”", labels: ["Closed book", "Open book"], show: i => i ?
      `<div class="pages"><span>Shipping times</span><span class="hit">Returns policy<small>“Shoes may be returned within 45 days.”</small></span><span>Size guide</span></div>` + said("model", "You have <b>45 days</b>, according to the returns policy.") + right("Supported by a page you can open") :
      said("model", "Most shops allow <b>30 days</b>, so you should be fine.") + wrong("A sensible guess, but this shop allows 45")},
    terms: [["RAG", "Retrieval-augmented generation: find relevant text first, then answer with it."], ["Embedding", "Turning text into numbers so that similar meanings sit close together."], ["Knowledge editing", "Changing a single fact inside a model without retraining it."]],
  },
  architecture: {
    question: "What is inside the machine, and can it be built better?",
    idea: "Most language models are transformers. Their key trick is attention: for every word, the model decides which other words matter most. Architecture research redesigns this wiring so that models learn more from the same data and computing power.",
    hard: "Classic attention compares every word with every other word. Double the length of the text and that work grows about four times.",
    demo: {title: "What does “it” refer to? Change one word and see.", labels: ["…too big", "…too small"], show: i => sentence([["The"], ["trophy", i ? .22 : 1], ["did"], ["not"], ["fit", .3], ["in"], ["the"], ["suitcase", i ? 1 : .22], ["because"], ["it", "it"], ["was"], ["too", .15], [i ? "small." : "big.", .5]]) +
      `<p>${i ? "Now “it” is the <b>suitcase</b>. One word at the end changed where the model has to look." : "“It” is the <b>trophy</b>. The more strongly a word is shaded, the more it helps."}</p>`},
    terms: [["Attention", "Weighing which words matter to each other."], ["Mixture of experts", "Many specialist parts, with only a few switched on for each word."], ["Scaling laws", "Patterns that predict how models improve with size, data and compute."]],
  },
};

const demoAt = {};
function demoBody(id) { const d = EXPLAIN[id].demo; return d.show(demoAt[id] ?? d.start ?? 0); }
function explainer(id) {
  const x = EXPLAIN[id];
  if (!x) return "";
  const d = x.demo, at = demoAt[id] ?? d.start ?? 0, start = rankedPapers(inTopic(id).filter(p => p.survey))[0];
  const control = d.range ? `<label class="dial"><input type="range" min="0" max="${d.range.length - 1}" value="${at}" data-demo="${esc(id)}" aria-label="${esc(d.title)}" aria-valuetext="${esc(d.range[at])}"><output>${esc(d.range[at])}</output></label>`
    : `<div class="picks" role="group" aria-label="${esc(d.title)}">${each(d.labels, (n, i) => `<button data-demo="${esc(id)}" data-at="${i}" aria-pressed="${i === at}">${esc(n)}</button>`)}</div>`;
  return `<section class="explain" aria-label="What this area is about">
    <div class="explain-text"><h2>${esc(x.question)}</h2><p>${esc(x.idea)}</p><p><b>Why it is hard.</b> ${esc(x.hard)}</p>
      ${start ? `<p class="first">New to this? Start with ${link("papers/" + start.id, start.title)}</p>` : ""}</div>
    <figure class="demo"><figcaption>${esc(d.title)}</figcaption>${control}<div class="demo-out" aria-live="polite">${demoBody(id)}</div><small>A simplified illustration, not real results.</small></figure>
    <dl class="terms">${each(x.terms, ([t, m]) => `<div><dt>${esc(t)}</dt><dd>${esc(m)}</dd></div>`)}</dl>
  </section>
  <h2 class="papers-head">Papers in ${esc(topics[id].name)}</h2>`;
}
function setDemo(el, at) {
  const id = el.dataset.demo, box = el.closest(".demo");
  demoAt[id] = at;
  box.querySelector(".demo-out").innerHTML = demoBody(id);
  box.querySelectorAll("button[data-demo]").forEach(b => b.setAttribute("aria-pressed", Number(b.dataset.at) === at));
  const name = EXPLAIN[id].demo.range?.[at];
  if (name) { box.querySelector("output").textContent = name; el.setAttribute("aria-valuetext", name); }
}
document.addEventListener("click", e => { const b = e.target.closest("button[data-demo]"); if (b) setDemo(b, Number(b.dataset.at)); });
document.addEventListener("input", e => { if (e.target.matches("input[data-demo]")) setDemo(e.target, Number(e.target.value)); });
