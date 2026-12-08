import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

function htmlIncludesPlugin(): Plugin {
	return {
		name: "html-includes",
		transformIndexHtml(html) {
			return html.replace(/<!--\s*@include\s+([^\s]+)\s*-->/g, (_, relPath: string) => {
				const absPath = path.resolve(process.cwd(), relPath);
				return fs.readFileSync(absPath, "utf8");
			});
		},
		handleHotUpdate({ file, server }) {
			if (file.endsWith(".html")) {
				server.ws.send({ type: "full-reload" });
			}
		},
	};
}

export default defineConfig(({ mode }) => ({
	base: mode === "production" ? "/Karteikarten/" : "/",
	plugins: [
		htmlIncludesPlugin(),
		VitePWA({
			registerType: "autoUpdate",
			includeAssets: ["icons/apple-touch-icon.png", "icons/icon-192.png", "icons/icon-512.png"],
			manifest: {
				name: "Kartei App",
				short_name: "Kartei",
				description: "Offline-first Karteikarten App",
				display: "standalone",
				theme_color: "#f2f2f7",
				background_color: "#f2f2f7",
				icons: [
					{
						src: "icons/icon-192.png",
						sizes: "192x192",
						type: "image/png",
					},
					{
						src: "icons/icon-512.png",
						sizes: "512x512",
						type: "image/png",
					},
				],
			},
			workbox: {
				globPatterns: ["**/*.{js,css,html,ico,png,svg}"],
			},
		}),
	],
}));
