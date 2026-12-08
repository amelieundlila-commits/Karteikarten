import { spawnSync } from "node:child_process";

const mode = process.argv[2] ?? "fast";

const gates = {
	fast: [
		["html-validate (shell)", ["npx", "html-validate", "-c", "tools/htmlvalidate.json", "index.html"]],
		[
			"html-validate (fragments)",
			["npx", "html-validate", "-c", "tools/htmlvalidate-fragments.json", "src/**/*.html"],
		],
		["tsc", ["npx", "tsc", "--noEmit"]],
		["biome", ["npx", "biome", "check", "--config-path=tools/biome.json", "src"]],
		["ast-grep", ["ast-grep", "scan", "-c", "tools/sgconfig.yml", "src"]],
		["manifest", ["node", "tools/generate-manifest.mjs"]],
	],
	deep: [
		["knip", ["npx", "knip", "-c", "tools/knip.json"]],
		["jscpd", ["npx", "jscpd", "-c", "tools/jscpd.json", "src"]],
		["depcruise", ["npx", "depcruise", "src", "--config", "tools/dependency-cruiser.cjs"]],
		["vite build", ["npm", "run", "build"]],
		["playwright", ["npx", "playwright", "test", "--config", "tests/playwright.config.ts"]],
	],
};

const steps = gates[mode];
if (!steps) {
	console.error(`Unknown repo-checker mode: ${mode}. Use "fast" or "deep".`);
	process.exit(1);
}

for (const [label, [cmd, ...args]] of steps) {
	console.log(`\n==> [${mode}] ${label}`);
	const result = spawnSync(cmd, args, { stdio: "inherit" });
	if (result.status !== 0) {
		console.error(`\n[repo-checker] FAILED at: ${label}`);
		process.exit(result.status ?? 1);
	}
}

console.log(`\n[repo-checker] ${mode} gate passed.`);
