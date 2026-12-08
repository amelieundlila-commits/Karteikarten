/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
	forbidden: [
		{
			name: "firebase-only-in-sync",
			severity: "error",
			comment: "Firebase SDK imports are allowed only in src/core/sync.ts",
			from: {
				pathNot: "^src/core/sync\\.ts$",
			},
			to: {
				path: "^node_modules/firebase",
			},
		},
		{
			name: "core-no-ui",
			severity: "error",
			comment: "Core logic must not import UI screens",
			from: {
				path: "^src/core/",
			},
			to: {
				path: "^src/(main-menu|project-overview|exam)/",
			},
		},
		{
			name: "no-circular",
			severity: "error",
			from: {},
			to: {
				circular: true,
			},
		},
	],
	options: {
		doNotFollow: {
			path: "node_modules",
		},
		tsConfig: {
			fileName: "tsconfig.json",
		},
	},
};
