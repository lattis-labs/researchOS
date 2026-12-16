// Read the original editorial links before lab-data.js filters the ranked map.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const context = vm.createContext({window: {}, document: {addEventListener() {}}});
for (const file of ["data.js", "research-ideas.js"]) {
  const source = fs.readFileSync(path.join(__dirname, "../apps/researchos-web", file), "utf8");
  vm.runInContext(source, context, {filename: file, timeout: 2000});
}
const {topics, papers, ideas} = context.window.RS;
const proposals = vm.runInContext("sdftProposals", context);
for (const proposal of proposals) {
  ideas.push({...proposal, id: "sdft-" + proposal.key, topic: "continual-learning",
              papers: ["oa-W7125915072"]});
}
console.log(JSON.stringify({topics, papers, ideas}));
