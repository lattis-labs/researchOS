"use strict";
/* Plain-language introductions for the Overview tab of each research area.
   Every area has a question, an explanation, a small demo and a few key terms. Demo content is invented to show an idea. */

const said = (who, text, mark = "") => `<div class="say ${who}"><span>${who === "you" ? "You" : "Model"}</span><p>${text}</p>${mark}</div>`;
const right = t => `<p class="verdict good">✓ ${t}</p>`, wrong = t => `<p class="verdict bad">✗ ${t}</p>`;
const meters = rows => `<div class="meters">${each(rows, ([name, ...v]) => `<div><span>${name}</span>${each(v, n => n == null ? "<i class=\"none\"></i>" : `<span class="score-cell"><i><b style="width:${n}%"></b></i>${n}%</span>`)}</div>`)}</div>`;
const chances = rows => `<ul class="chances">${each(rows, ([name, n]) => `<li><span>${name}</span><i><b style="width:${n}%"></b></i><em>${n}%</em></li>`)}</ul>`;
const dots = n => `<span class="ten" aria-hidden="true">${Array.from({length: 10}, (_, i) => `<i${i < n ? ' class="on"' : ""}></i>`).join("")}</span>`;
const sentence = words => `<p class="words">${each(words, ([w, n]) => n === "it" ? `<b>${w}</b> ` : `<span style="--n:${n || 0}">${w}</span> `)}</p>`;

const EXPLAIN = {
  "continual-learning": {
    question: "How can a model learn new skills without losing old ones?",
    definition: "Continual learning trains a model on a sequence of tasks while checking that it can still do the earlier ones.",
    idea: "A model gets 95 out of 100 French questions right. After learning medicine and law, it gets only 18 right on the same test. The new lessons changed parts of the model that it also used for French.",
    instruction: "Turn on replay to mix a few older questions into each new lesson. Watch the French score after law.",
    hard: "Protect the old knowledge too much and the model stops learning. Protect it too little and it forgets.",
    demo: {title: "Test scores after each lesson", labels: ["Without replay", "With replay"], show: i => `<div class="meters"><div><span></span><em>After French</em><em>After medicine</em><em>After law</em></div></div>` +
      (i ? meters([["French", 95, 88, 84], ["Medicine", null, 93, 87], ["Law", null, null, 91]]) : meters([["French", 95, 46, 18], ["Medicine", null, 95, 44], ["Law", null, null, 95]])) +
      `<p>${i ? "With replay, French ends at 84% instead of 18%. Law drops slightly, from 95% to 91%." : "French falls from 95% to 18%. The model learned law but lost much of its French."}</p>`},
    terms: [["Catastrophic forgetting", "Losing old skills while learning new ones."], ["Replay", "Revisiting a few old examples during new training."], ["Adapters", "Small add-on weights for each task, so the original model stays untouched."]],
  },
  reasoning: {
    question: "How can a model catch a plausible but wrong answer?",
    definition: "Reasoning means working from known facts to a conclusion and checking whether it fits the evidence.",
    idea: "A bat and a ball cost $1.10 together. The bat costs exactly $1 more. Ten cents sounds right for the ball, but that puts the bat at $1.10 and the pair at $1.20.",
    instruction: "Choose “Think step by step” and check both the total and the difference.",
    hard: "A tidy chain of steps can still be wrong, and the steps a model writes may not be how it really reached its answer.",
    demo: {title: "A bat and a ball cost $1.10. The bat costs $1 more than the ball. What does the ball cost?", labels: ["Answer right away", "Think step by step"], show: i => i ?
      said("model", "Call the ball <b>x</b>. The bat is then <b>x + $1.00</b>.<br>Together: 2x + $1.00 = $1.10.<br>So 2x = $0.10, and x = $0.05.<br><b>The ball costs 5 cents.</b>") + right("Check: $0.05 + $1.05 = $1.10") :
      said("model", "<b>10 cents.</b>") + wrong("Then the bat would be $1.10 and the total $1.20")},
    terms: [["Chain of thought", "Writing out intermediate steps before answering."], ["Test-time compute", "Spending more effort on a question when it is asked, not during training."], ["Verifier", "A second check that scores steps or answers."]],
  },
  "post-training": {
    question: "How does a text predictor learn to follow instructions?",
    definition: "Post-training teaches a pretrained model how to respond to requests using examples, feedback or rewards.",
    idea: "When someone asks why the sky is blue, a model might continue a list of questions. Training on good replies teaches it to answer. Comparing replies can then help it choose a clearer explanation.",
    instruction: "Switch between training stages. Look for when the model starts answering and when its language gets simpler.",
    hard: "The model learns to please whoever is scoring it. If the scores reward sounding right, it can learn to sound right instead of being right.",
    demo: {title: "Same question, three stages of training", labels: ["Just out of pretraining", "After seeing good answers", "After learning preferences"], show: i => said("you", "Why is the sky blue?") + [
      said("model", "Why is the grass green? Why is the sea salty? 20 questions children ask, with answers for busy parents…") + "<p>It continues the text, because that is all it was trained to do.</p>",
      said("model", "The sky is blue due to Rayleigh scattering, in which shorter wavelengths are scattered more strongly by atmospheric molecules.") + "<p>Now it answers, though not in the friendliest way.</p>",
      said("model", "Sunlight is a mix of colors. Air bounces blue light around much more than red, so blue reaches your eyes from every direction.") + "<p>People preferred clear answers like this one, so the model leans that way.</p>"][i]},
    terms: [["Instruction tuning", "Training on examples of requests and good replies."], ["RLHF", "Learning from human feedback about which reply is better."], ["DPO", "A simpler way to learn directly from pairs of better and worse replies."]],
  },
  distillation: {
    question: "What can a smaller model learn from a larger one?",
    definition: "Knowledge distillation trains a student model to imitate a teacher’s predictions or responses.",
    idea: "A photo shows a husky. The label “dog” gives the right answer. A teacher that assigns 78% to dog and 19% to wolf also tells the student that wolves look more like huskies than trucks do.",
    instruction: "Choose “From the teacher” and compare the scores for wolf and truck.",
    hard: "The student also picks up the teacher’s mistakes, and a smaller model may struggle to reproduce complex skills.",
    demo: {title: "One photo of a husky, two ways to teach it", labels: ["From the answer key", "From the teacher"], show: i => i ?
      chances([["Dog", 78], ["Wolf", 19], ["Cat", 2], ["Truck", 1]]) + "<p>The teacher adds that a husky looks a lot like a wolf and nothing like a truck. That hint is free extra knowledge.</p>" :
      chances([["Dog", 100], ["Wolf", 0], ["Cat", 0], ["Truck", 0]]) + "<p>Correct, but a wolf and a truck look equally wrong. The student learns one fact.</p>"},
    terms: [["Teacher and student", "The large model and the small one learning from it."], ["Soft labels", "The teacher’s full spread of probabilities, not only its top answer."], ["Self-distillation", "A model that learns from its own earlier predictions."]],
  },
  efficiency: {
    question: "How much smaller can a model get by rounding its numbers?",
    definition: "Efficient inference reduces the memory, time or energy a trained model needs to produce an answer.",
    idea: "Imagine storing seven billion numbers. At 32 bits each they occupy 28 GB. Using fewer bits saves memory, but forces nearby numbers to share the same stored value. This technique is called quantization.",
    instruction: "Slide from 32 bits to 4 bits. Compare the memory used and the stored value of 0.618.",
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
    question: "How does an AI agent change its plan when a tool returns new information?",
    definition: "An AI agent works toward a goal by choosing actions, using tools and checking what happened.",
    idea: "A traveler wants the cheapest trip to Boston. A search finds an affordable train, but the calendar shows a meeting that ends too late. The agent has to use both pieces of information to find a workable trip.",
    instruction: "Follow Plan through Finish. Look for the observation that rules out the train.",
    hard: "Small mistakes compound. One wrong click early on can send every later step in the wrong direction.",
    demo: {title: "“Get me to Boston on Friday as cheaply as you can.”", labels: ["Plan", "Act", "Look", "Adjust", "Finish"], steps: true, show: i => `<ol class="log">${each([
      ["Plan", "Compare the train and the flight, then pick the cheaper one."], ["Act", "<code>search_trains(\"Boston\", \"Friday\")</code>"], ["Look", "$49, but the last train leaves at 3 pm. The calendar shows a meeting until 4."],
      ["Adjust", "The train will not work. Check evening flights and buses."], ["Finish", "The 6 pm bus costs $38 and leaves after your meeting. Shall I book it?"]].slice(0, i + 1), ([a, b], k) => `<li${k === i ? ' class="new"' : ""}><b>${a}</b><span>${b}</span></li>`)}</ol>`},
    terms: [["Tool use", "Calling a search, a program or an app to get something done."], ["Memory", "Notes an agent keeps so that it does not start from zero."], ["Prompt injection", "Hidden instructions in a web page or email that try to hijack an agent."]],
  },
  evaluation: {
    question: "When a model says it’s 90% sure, how often is it right?",
    definition: "Evaluation tests a model on examples with known outcomes. Calibration checks how closely its confidence matches its accuracy.",
    idea: "Imagine ten answers, each given with 90% confidence. If only six are right, the model was too confident for this group. Researchers repeat this comparison across many groups to see whether the pattern holds.",
    instruction: "Move the confidence slider. Each filled dot represents one correct answer out of ten.",
    hard: "Models can ace a test by having seen the questions before, and a fluent wrong answer looks just like a right one.",
    demo: {title: "The model says how sure it is. How often is it right?", range: ["50% sure", "60% sure", "70% sure", "80% sure", "90% sure", "100% sure"], start: 4, show: i => {
      const n = i + 5, low = [4, 4, 5, 5, 6, 7][i];
      return `<div class="pair-dots"><div><h4>An honest model</h4>${dots(n)}<p>${n} of 10 right</p></div><div><h4>An overconfident model</h4>${dots(low)}<p>${low} of 10 right</p></div></div><p>Both say “${n * 10}% sure”. Only the first one means it.</p>`; }},
    terms: [["Hallucination", "A confident statement that is not true or not supported."], ["Calibration", "How closely stated confidence matches actual accuracy."], ["Benchmark", "A shared set of test questions for comparing models."]],
  },
  personalization: {
    question: "How can the same question lead to different useful answers?",
    definition: "Personalization adapts a model’s response to a person’s preferences, needs and current situation.",
    idea: "“What's for dinner?” leaves a lot unsaid. Someone getting home late may need a quick meal. Someone cooking with children may want a recipe everyone can help assemble.",
    instruction: "Switch between people and spot which detail changes the recommendation.",
    hard: "It should know enough to help you without storing too much about you, or only telling you what you want to hear.",
    demo: {title: "“What should I make for dinner?”", labels: ["A stranger", "Maya", "Sam"], show: i => [
      "<p class=\"about\">Nothing is known about this person.</p>" + said("model", "How about roast chicken with vegetables? It takes about 90 minutes."),
      "<p class=\"about\">Vegetarian. Usually home after 8. Loved last week’s curry.</p>" + said("model", "A 15-minute chickpea curry. It is close to the one you liked, and quick enough for a late evening."),
      "<p class=\"about\">Cooks with two small children. One has a nut allergy.</p>" + said("model", "Build-your-own tacos, with no nuts. The children can fill their own.")][i]},
    terms: [["User profile", "A short summary of what matters to one person."], ["Cold start", "Helping someone you know nothing about yet."], ["Recommendation", "Predicting what a person will want next."]],
  },
  retrieval: {
    question: "How can a model check a fact before answering?",
    definition: "Retrieval finds relevant information in an external source and gives it to the model to use in its answer.",
    idea: "A shopper needs the return deadline for a pair of shoes. A model might guess 30 days because that is a common policy. The store’s own page gives a different answer.",
    instruction: "Choose “Open book” and find the sentence supporting the new deadline.",
    hard: "The answer is only as good as the page it finds. If the search brings back the wrong one, the model may repeat it with confidence.",
    demo: {title: "“How long do I have to return these shoes?”", labels: ["Closed book", "Open book"], show: i => i ?
      `<div class="pages"><span>Shipping times</span><span class="hit">Returns policy<small>“Shoes may be returned within 45 days.”</small></span><span>Size guide</span></div>` + said("model", "You have <b>45 days</b>, according to the returns policy.") + right("Supported by a page you can open") :
      said("model", "Most shops allow <b>30 days</b>, so you should be fine.") + wrong("A sensible guess, but this shop allows 45")},
    terms: [["RAG", "Retrieval-augmented generation: find relevant text first, then answer with it."], ["Embedding", "Turning text into numbers so that similar meanings sit close together."], ["Knowledge editing", "Changing a single fact inside a model without retraining it."]],
  },
  architecture: {
    question: "How does a model connect words across a sentence?",
    definition: "A model’s architecture determines how information passes between its parts. In a transformer, attention lets each word draw information from other words.",
    idea: "A trophy won’t fit in a suitcase because “it” is too big. Which object is too big? If you change “big” to “small,” the same pronoun points to the other object.",
    instruction: "Change the last word. The shading illustrates which noun makes sense in each sentence.",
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
    <div class="lesson">
    <div class="explain-text"><h2>${esc(x.question)}</h2><p>${esc(x.idea)}</p>
      <p class="lesson-action"><b>Try it</b>${esc(x.instruction)}</p></div>
    <figure class="demo"><figcaption>${esc(d.title)}</figcaption>${control}<div class="demo-out" aria-live="polite">${demoBody(id)}</div><small>Illustrative example</small></figure>
    </div>
    ${conceptDiagram(id)}
    <div class="concept-terms"><h2>What makes this difficult?</h2><p>${esc(x.hard)}</p>
      <dl class="terms">${each(x.terms, ([t, m]) => `<div><dt>${esc(t)}</dt><dd>${esc(m)}</dd></div>`)}</dl>
      ${start ? `<p class="first">New to this? Start with ${link("papers/" + start.id, start.title)}</p>` : ""}</div>
    ${["continual-learning","distillation"].includes(id)?`<div class="area-method-link">${link("experiments/reported?paper=oa-W7125915072","Compare SDFT and SFT in an interactive diagram →")}</div>`:""}
  </section>`;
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

// Each step pairs an illustrative graphic with the reasoning behind it.
const conceptSteps = {
  "continual-learning": [
    ["Baseline","bars:95,0,0","Measure the first skill","Teach French and set aside questions the model never trains on. In the example below it answers 95% correctly. Keeping that test fixed lets us measure how much French survives later updates."],
    ["New task","bars:46,95,0","Look for interference","Now train on medicine. Both subjects use many of the same weights. An update that improves medical answers can change French predictions, even though the model saw no new French examples."],
    ["Replay","bars:84,87,91","Balance old and new skills","Mix earlier examples into later lessons and retest every subject. After law, French scores 84% with replay and 18% without it in this illustration. Check the newest skill too, since preserving earlier skills can slow learning."]
  ],
  reasoning: [
    ["Represent","text:x + 1","Name the unknown","A bat and ball cost $1.10 together. The bat costs $1 more. If the ball costs x dollars, the bat costs x + 1. The extra dollar describes the difference in price, so it belongs in the expression for the bat."],
    ["Solve","text:2x = .10","Account for both items","Adding the prices gives 2x + 1 = 1.10. Remove the extra dollar and the remaining ten cents covers two equal shares. Each share is five cents."],
    ["Verify","check","Test both constraints","A five-cent ball and a $1.05 bat add up to $1.10 and differ by $1. A model can check a candidate this way before returning it. A fluent explanation alone gives no such guarantee."]
  ],
  "post-training": [
    ["Pretrain","pages","Learn how text continues","A language model predicts the next token from preceding text. A question might be followed by an answer, a second question or a page of unrelated discussion. All three patterns can appear in training."],
    ["Demonstrate","network","Show the desired response","Pair instructions with good answers. Supervised fine-tuning updates the model to make those answers more likely. The choice of demonstrations shapes the style and skills it practices."],
    ["Compare","bars:42,92","Learn from preferences","Give reviewers two responses to the same prompt. Preference training can increase the relative likelihood of the preferred one. Test for factual errors separately, since reviewers may favor a persuasive answer."]
  ],
  distillation: [
    ["Teacher","bars:78,19,2,1","Capture uncertainty","For a photo, a teacher can assign high probability to dog, some to wolf and little to cat or truck. Those relative probabilities convey which mistakes the teacher considers plausible."],
    ["Student","bars:39,33,18,10","Compare two predictions","Run the same photo through the student. A training loss measures how far its distribution is from the teacher’s. Giving truck too much probability contributes to that loss even if dog ranks first."],
    ["Update","bars:69,24,5,2","Transfer the pattern","Adjust the student’s weights to reduce the gap across many examples. In self-distillation, a version of the same model can supply targets, for example by seeing a worked demonstration that the student lacks."]
  ],
  efficiency: [
    ["Weights","text:0.618","Count the storage cost","Seven billion weights at 32 bits each require about 28 GB in decimal units. This counts only the weights. Running the model also needs memory for intermediate values and context."],
    ["Round","grid","Choose a smaller set of values","Four bits encode 16 distinct codes. Quantization maps each weight to one of those codes using a scale. Values that fall between representable levels incur rounding error."],
    ["Test","bars:100,50,25,12.5","Compare size and quality","At four bits the raw weights occupy about 3.5 GB before scaling metadata. Measure accuracy and latency on the intended hardware. A smaller file alone cannot tell you how fast answers will arrive."]
  ],
  agents: [
    ["Plan","network","Turn a goal into constraints","For a Friday trip to Boston, the date and destination are constraints and price is the objective. The agent needs a departure city before a useful search can begin."],
    ["Search","pages","Observe the outside world","A travel search returns actual options. The agent can discard routes that violate the date constraint and compare the remaining prices. Missing results may call for another search."],
    ["Adjust","loop","Decide whether to continue","If no route fits, try a different departure time within the allowed window. Stop when the goal is met or the search budget runs out. Present the best option found and get approval before booking."]
  ],
  evaluation: [
    ["Predict","text:80%","Collect confidence estimates","Give the model unseen questions with known answers. For each prediction, record a confidence estimate before checking correctness. This separates what it expected from what actually happened."],
    ["Group","grid","Compare similar predictions","Group predictions with confidence near 80%. If the model is well calibrated, roughly eight out of ten in this group should be correct over many trials. Small groups can fluctuate widely."],
    ["Compare","bars:80,50","Measure the gap","Suppose only 50% are correct in the 80% group. That is a 30 percentage point gap toward overconfidence. Repeat across groups and subjects to find where confidence is least reliable."]
  ],
  personalization: [
    ["Preferences","pages","Separate needs from guesses","A user says they prefer quick vegetarian dinners. Treat the dietary constraint and time preference separately. A single past order gives weaker evidence than an explicit request."],
    ["Select","network","Use relevant context","For a recipe request, bring those preferences into the prompt and exclude unrelated history. A request for a weekend cooking project may change the time preference for this meal."],
    ["Feedback","loop","Let the user correct the model","If the user asks for a different recipe, find out which part missed the mark. Distinguish a one-time change from a lasting preference and let people inspect or remove saved information."]
  ],
  retrieval: [
    ["Query","text:Returns?","Form a search query","A shopper asks how long they have to return shoes. Search for the product type and return window. A semantic search can also find text that uses phrases such as refund period."],
    ["Rank","bars:26,96,14","Select supporting passages","Compare candidate pages and send the most relevant passages to the model. A shipping deadline may also mention days, so check that the selected passage actually covers shoe returns."],
    ["Cite","pages","Check the claim against the source","The example policy explicitly allows 45 days. Link the answer to that passage so the reader can verify the number and any conditions. If the policy is silent, flag the missing evidence."]
  ],
  architecture: [
    ["Tokens","grid","Represent the input","A tokenizer splits text into pieces. Each piece receives a vector, and the model uses position information to distinguish sequences containing the same pieces in different orders."],
    ["Attention","network","Connect relevant pieces","In an attention head, a query vector is compared with keys at allowed positions. The resulting weights control how much each value vector contributes. Different heads can collect different kinds of context."],
    ["Layers","layers","Combine the signals","A transformer block combines attention with a feed-forward network and residual connections. Repeating blocks refines the representations. A final projection gives scores for possible next tokens in a language model."]
  ]
};

function conceptGlyph(spec) {
  const [kind,value] = spec.split(":");
  const repeat = (n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join("");
  const marks = {
    text:()=>`<text x="45" y="34" text-anchor="middle" fill="currentColor" stroke="none" font-size="18">${esc(value)}</text>`,
    bars:()=>each(value.split(","),(n,i,all)=>{
      const w=62/all.length, h=Number(n)*.41;
      return `<rect x="${16+i*w}" y="7" width="${w-4}" height="41" fill="currentColor" opacity=".12" stroke="none"/><rect x="${16+i*w}" y="${48-h}" width="${w-4}" height="${h}" fill="currentColor" stroke="none"/>`;
    }),
    network:()=>repeat(3,i=>repeat(3,j=>`<path opacity=".52" d="M19 ${11+i*17}L45 ${11+j*17} 71 ${11+i*17}"/>`))+repeat(9,i=>`<circle cx="${19+i%3*26}" cy="${11+Math.floor(i/3)*17}" r="3.5" fill="currentColor"/>`),
    pages:()=>repeat(3,i=>`<g transform="translate(${18+i*11} ${4+i*5})"><rect width="31" height="37" rx="3" fill="var(--card)"/><path d="M7 10h17M7 17h17M7 24h11"/></g>`),
    layers:()=>repeat(4,i=>`<path d="M14 ${38-i*7}l31 -13 31 13 -31 13z" fill="var(--card)"/>`),
    grid:()=>repeat(24,i=>`<rect x="${16+i%6*10}" y="${9+Math.floor(i/6)*10}" width="7" height="7" rx="1" stroke="none" fill="currentColor" opacity="${.2+(i%6)*.16}"/>`),
    check:()=>'<circle cx="45" cy="28" r="21"/><path d="M33 27l9 9 16-17" stroke-width="3"/>',
    loop:()=>'<path d="M64 22a20 20 0 0 0-39 5m0 7a20 20 0 0 0 39-5M53 18l12 5 3-12M36 38l-12-5-3 12" stroke-width="2.5"/>'
  };
  return `<svg viewBox="0 0 90 56" aria-hidden="true" stroke="currentColor" stroke-width="1.6" fill="none">${marks[kind]()}</svg>`;
}
const conceptCaptions = {
  "continual-learning":"Sample scores for French, medicine and law, from left to right. Empty bars mark subjects still to come.",
  "post-training":"The two bars illustrate how strongly the model favors each answer.",
  distillation:"Sample probabilities for dog, wolf, cat and truck, from left to right.",
  efficiency:"Relative weight storage at 32, 16, 8 and 4 bits.",
  evaluation:"The bars compare stated confidence with accuracy in a sample group.",
  retrieval:"Example search scores for shipping, returns and sizing."
};
function conceptDiagram(id, steps=conceptSteps[id], title="How it works") {
  if (!steps) return "";
  return `<section class="concept" data-concept="${esc(id)}" aria-label="Interactive explanation">
    <header><b>${esc(title)}</b><span>Choose a step</span></header>
    <div class="concept-flow">${each(steps,([name,glyph],i)=>`<button data-step="${i}" aria-pressed="${i===0}">${conceptGlyph(glyph)}${esc(name)}</button>`)}</div>
    ${conceptCaptions[id] ? `<p class="concept-caption">${esc(conceptCaptions[id])}</p>` : ""}
    <div aria-live="polite">${each(steps,([,,title,body],i)=>`<div class="concept-note" ${i?"hidden":""}><h3>${i+1}. ${esc(title)}</h3><p>${esc(body)}</p></div>`)}</div>
  </section>`;
}
document.addEventListener("click",e=>{
  const button = e.target.closest(".concept button[data-step]");
  if (!button) return;
  const diagram = button.closest(".concept");
  diagram.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",b===button));
  diagram.querySelectorAll(".concept-note").forEach((note,i)=>note.hidden=i!==Number(button.dataset.step));
});
