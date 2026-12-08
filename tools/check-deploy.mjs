const REPO = "amelieundlila-commits/Karteikarten";
const HEADERS = { Accept: "application/vnd.github+json" };

async function getJson(url) {
	const res = await fetch(url, { headers: HEADERS });
	if (!res.ok) {
		throw new Error(`GitHub API ${res.status} for ${url}`);
	}
	return res.json();
}

const runsData = await getJson(`https://api.github.com/repos/${REPO}/actions/runs?per_page=1`);
const run = runsData.workflow_runs?.[0];
if (!run) {
	console.error("No workflow runs found.");
	process.exit(1);
}

console.log(`${run.name} #${run.id} (${run.head_sha.slice(0, 7)})`);
console.log(`Status: ${run.status} | Conclusion: ${run.conclusion ?? "pending"}`);
console.log(`URL: ${run.html_url}`);

const jobsData = await getJson(run.jobs_url);
for (const job of jobsData.jobs ?? []) {
	console.log(`\nJob: ${job.name} (${job.conclusion ?? job.status})`);
	for (const step of job.steps ?? []) {
		console.log(`  - ${step.name}: ${step.conclusion ?? step.status}`);
	}
	const annotations = await getJson(`${job.check_run_url}/annotations`);
	if (annotations.length > 0) {
		console.log("  Annotations:");
		for (const note of annotations) {
			console.log(`    [${note.annotation_level}] ${note.message}`);
		}
	}
}

if (run.status !== "completed" || run.conclusion !== "success") {
	process.exit(1);
}
