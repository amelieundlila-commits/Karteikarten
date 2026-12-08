import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const ROOT = process.cwd();

function walkFiles(dirRel, ext) {
	const dirAbs = path.join(ROOT, dirRel);
	if (!fs.existsSync(dirAbs)) return [];
	const results = [];
	for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
		const relPath = path.posix.join(dirRel, entry.name);
		if (entry.isDirectory()) {
			results.push(...walkFiles(relPath, ext));
		} else if (!ext || entry.name.endsWith(ext)) {
			results.push(relPath);
		}
	}
	return results.sort();
}

function extractTopAnnotation(source) {
	const match = source.match(/^\/\*\*([\s\S]*?)\*\//);
	if (!match) return null;
	const cleaned = match[1]
		.split("\n")
		.map((line) => line.replace(/^\s*\*\s?/, "").trim())
		.filter(Boolean)
		.join(" ");
	return cleaned || null;
}

function hasExportModifier(node) {
	return Boolean(
		ts.canHaveModifiers(node) &&
			ts.getModifiers(node)?.some((mod) => mod.kind === ts.SyntaxKind.ExportKeyword),
	);
}

function analyzeTsModule(relPath) {
	const absPath = path.join(ROOT, relPath);
	const sourceText = fs.readFileSync(absPath, "utf8");
	const sourceFile = ts.createSourceFile(relPath, sourceText, ts.ScriptTarget.ES2022, true);

	const exportsSet = new Set();
	const functionsSet = new Set();
	const importsSet = new Set();

	for (const stmt of sourceFile.statements) {
		if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
			importsSet.add(stmt.moduleSpecifier.text);
			continue;
		}

		const isExported = hasExportModifier(stmt);

		if (ts.isFunctionDeclaration(stmt) && stmt.name) {
			functionsSet.add(stmt.name.text);
			if (isExported) exportsSet.add(stmt.name.text);
		} else if (
			(ts.isInterfaceDeclaration(stmt) ||
				ts.isTypeAliasDeclaration(stmt) ||
				ts.isClassDeclaration(stmt) ||
				ts.isEnumDeclaration(stmt)) &&
			stmt.name &&
			isExported
		) {
			exportsSet.add(stmt.name.text);
		} else if (ts.isVariableStatement(stmt) && isExported) {
			for (const decl of stmt.declarationList.declarations) {
				if (ts.isIdentifier(decl.name)) exportsSet.add(decl.name.text);
			}
		}
	}

	const annotation = extractTopAnnotation(sourceText);
	const entry = { file: relPath };
	if (annotation) entry.annotation = annotation;
	entry.exports = [...exportsSet].sort();
	entry.functions = [...functionsSet].sort();
	entry.imports = [...importsSet].sort();
	return entry;
}

function extractMatches(text, regex) {
	const found = new Set();
	for (const match of text.matchAll(regex)) {
		if (match[1]) found.add(match[1]);
	}
	return [...found].sort();
}

function analyzeHtmlView(relPath) {
	const html = fs.readFileSync(path.join(ROOT, relPath), "utf8");
	const sections = extractMatches(html, /<section\b[^>]*\bid="([^"]+)"/g);
	const dialogs = extractMatches(html, /<dialog\b[^>]*\bid="([^"]+)"/g);
	const includes = extractMatches(html, /<!--\s*@include\s+([^\s]+)\s*-->/g);

	const entry = { file: relPath };
	if (sections.length > 0) entry.sections = sections;
	if (dialogs.length > 0) entry.dialogs = dialogs;
	if (includes.length > 0) entry.includes = includes;
	return entry;
}

function listSkillNames() {
	const skillsDir = path.join(ROOT, ".agents/skills");
	if (!fs.existsSync(skillsDir)) return [];
	return fs
		.readdirSync(skillsDir, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map((entry) => entry.name)
		.sort();
}

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

const manifest = {
	name: pkg.name,
	version: pkg.version,
	modules: walkFiles("src", ".ts").map(analyzeTsModule),
	views: ["index.html", ...walkFiles("src", ".html")].map(analyzeHtmlView),
	styles: walkFiles("src", ".css"),
	configs: walkFiles("configs", null),
	firebase: ["configs/firebase.json", "configs/firestore.rules"],
	tests: walkFiles("tests", ".spec.ts"),
	skills: listSkillNames(),
	scripts: Object.keys(pkg.scripts ?? {}),
};

fs.writeFileSync(path.join(ROOT, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
