import path from "node:path";
import { defineConfig } from "@playwright/test";

export default defineConfig({
	testDir: ".",
	timeout: 30000,
	use: {
		baseURL: "http://127.0.0.1:4173",
		headless: true,
	},
	webServer: {
		command: "npx vite --config configs/vite.config.ts --mode test --port 4173 --host 127.0.0.1",
		cwd: path.resolve(import.meta.dirname, ".."),
		url: "http://127.0.0.1:4173",
		reuseExistingServer: !process.env.CI,
	},
});
