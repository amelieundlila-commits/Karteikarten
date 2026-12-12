import { tokenizeClozeText } from "./cloze.ts";
import type { Card, StudyDirection } from "./types.ts";

interface AiEvalResult {
	recommendation: "richtig" | "mittel" | "falsch";
}

const API_KEYS = [
	"DEEPSEEK_API_KEY",
	"DEEPSEEK_BASE_URL",
	"DEEPSEEK_MODEL",
	"JEV_API_KEY",
] as const;

type ApiKeyName = (typeof API_KEYS)[number];

export function getApiKey(name: ApiKeyName, fallback = ""): string {
	return (localStorage.getItem(name) ?? fallback).trim();
}

export function setApiKey(name: ApiKeyName, value: string): void {
	const clean = value.trim();
	if (clean) localStorage.setItem(name, clean);
	else localStorage.removeItem(name);
}

export function normalizeAnswer(input: string): string {
	return input.trim().toLowerCase().replace(/\s+/g, " ");
}

function splitAnswers(input: string): string[] {
	return input
		.split(/[/;|]/)
		.map((part) => part.trim())
		.filter(Boolean);
}

function buildDeepSeekUrl(baseUrl: string): string {
	const clean = (baseUrl || "https://api.deepseek.com").replace(/\/+$/, "");
	if (clean.endsWith("/chat/completions")) return clean;
	if (clean.endsWith("/v1")) return `${clean}/chat/completions`;
	return `${clean}/v1/chat/completions`;
}

async function callDeepSeek(
	messages: Array<{ role: "system" | "user"; content: string }>,
	extraBody: Record<string, unknown>,
): Promise<string> {
	const apiKey = getApiKey("DEEPSEEK_API_KEY");
	if (!apiKey) {
		throw new Error("Kein DEEPSEEK_API_KEY im localStorage gefunden.");
	}
	const baseUrl = getApiKey("DEEPSEEK_BASE_URL", "https://api.deepseek.com");
	const model = getApiKey("DEEPSEEK_MODEL", "deepseek-chat");
	const endpoint = buildDeepSeekUrl(baseUrl);

	const response = await fetch(endpoint, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Authorization: `Bearer ${apiKey}`,
		},
		body: JSON.stringify({ model, messages, temperature: 0.2, ...extraBody }),
	});

	const data = (await response.json()) as {
		choices?: Array<{ message?: { content?: string } }>;
		error?: { message?: string };
	};
	if (!response.ok) {
		throw new Error(data.error?.message || `HTTP ${response.status}`);
	}
	const content = data.choices?.[0]?.message?.content;
	if (!content) throw new Error("DeepSeek hat keine Antwort zurückgegeben.");
	return content.trim();
}

export function getCardPrompt(card: Card, direction: StudyDirection): string {
	return direction === "rev" ? card.def : card.term;
}

export function getCardTarget(card: Card, direction: StudyDirection): string {
	return direction === "rev" ? card.term : card.def;
}

export function getCardLenientRules(card: Card, direction: StudyDirection): string[] {
	const rules = direction === "rev" ? card.lenientRev : card.lenient;
	return Array.isArray(rules) ? rules : [];
}

export async function evaluateWithAi(
	card: Card,
	userAnswer: string,
	direction: StudyDirection,
): Promise<AiEvalResult> {
	const trimmed = userAnswer.trim();
	if (!trimmed) return { recommendation: "falsch" };

	const lenientRules = getCardLenientRules(card, direction);
	const hasLenience = lenientRules.length > 0;

	const systemPrompt = [
		"Du bewertest eine Karteikarten-Antwort im Prüfungsmodus.",
		'Antworte ausschließlich als JSON-Objekt im Format {"rating":"richtig"} oder {"rating":"mittel"} oder {"rating":"falsch"}.',
		"Regeln:",
		'- "richtig": Die Antwort trifft die Bedeutung der Zielantwort (oder einer mit "/" getrennten Alternative) korrekt ohne wesentliche Fehler.',
		'- "mittel": Die Antwort ist teilweise richtig oder sehr nah dran, hat aber kleinere Fehler, fehlende Teile oder deutliche Schreib-/Grammatikfehler.',
		'- "falsch": Die Antwort ist falsch, bedeutet etwas anderes oder verfehlt den Kern der Zielantwort.',
		hasLenience
			? "- WICHTIG (Nachsichtige Bewertung): Berücksichtige unbedingt alle angegebenen Ausnahmen/Regeln. Begriffe oder Details, die ignoriert oder zusätzlich erlaubt werden sollen, dürfen NICHT als Fehler gewertet werden."
			: "",
	]
		.filter(Boolean)
		.join("\n");

	const userLines = [
		`Frage: ${getCardPrompt(card, direction)}`,
		`Zielantwort: ${getCardTarget(card, direction)}`,
		`Antwort des Nutzers: ${trimmed}`,
	];
	if (card.note) userLines.push(`Notiz zur Karte: ${card.note}`);
	if (hasLenience) {
		userLines.push(
			`Nachsichtige Bewertungsregeln (ignorieren / zusätzlich erlauben): ${JSON.stringify(lenientRules)}`,
		);
	}

	const raw = await callDeepSeek(
		[
			{ role: "system", content: systemPrompt },
			{ role: "user", content: userLines.join("\n") },
		],
		{ temperature: 0, response_format: { type: "json_object" } },
	);

	const cleaned = raw
		.replace(/^```json\s*/i, "")
		.replace(/```$/i, "")
		.trim();
	let rating = "";
	try {
		const parsed = JSON.parse(cleaned) as { rating?: string };
		rating = String(parsed.rating ?? "")
			.trim()
			.toLowerCase();
	} catch {
		const match = raw.toLowerCase().match(/\b(richtig|mittel|falsch)\b/);
		if (match) rating = match[1];
	}

	if (rating !== "richtig" && rating !== "mittel" && rating !== "falsch") {
		throw new Error(`Unerwartete KI-Bewertung: ${raw}`);
	}
	return { recommendation: rating };
}

export async function explainWithDeepSeek(
	card: Card,
	userAnswer: string,
	direction: StudyDirection,
): Promise<string> {
	const userText = userAnswer.trim() || "(keine Antwort eingegeben)";
	const userLines = [
		`Frage: ${getCardPrompt(card, direction)}`,
		`Zielantwort: ${getCardTarget(card, direction)}`,
		`Meine Antwort: ${userText}`,
	];
	if (card.note) userLines.push(`Notiz zur Karte: ${card.note}`);

	return callDeepSeek(
		[
			{
				role: "system",
				content:
					"Du erklärst Lerninhalte so einfach, wie man sie einem 10-Jährigen erklärt (ELI10). Antworte auf Deutsch in genau 3 kurzen, klaren Sätzen ohne Überschriften und ohne Aufzählungszeichen. Erkläre kurz, warum die gegebene Antwort nicht ganz passt und wie man sich die richtige Zielantwort leicht verstehen und merken kann.",
			},
			{ role: "user", content: userLines.join("\n") },
		],
		{ temperature: 0.4 },
	);
}

export async function suggestClozeWithDeepSeek(
	term: string,
	def: string,
): Promise<{ blanks: number[]; distractors: string[] }> {
	const words = tokenizeClozeText(def).filter((token) => token.isWord);
	if (words.length === 0) return { blanks: [], distractors: [] };

	const indexedList = words.map((token) => `${token.wordIndex}: ${token.text}`).join(", ");
	const systemPrompt = [
		"Du erstellst einen Lückentext für eine Lernkarte.",
		'Antworte ausschließlich als JSON-Objekt im Format {"blanks":[0],"distractors":["Wort1","Wort2"]}.',
		"Regeln:",
		"- blanks: Wähle 1 bis 4 Indizes der wichtigsten Fachbegriffe oder Schlüsselwörter aus der Wortliste.",
		"- distractors: Gib 2 bis 4 plausible, aber falsche Ablenker-Wörter in derselben Sprache und Wortart an.",
	].join("\n");

	const raw = await callDeepSeek(
		[
			{ role: "system", content: systemPrompt },
			{
				role: "user",
				content: `Frage: ${term.trim() || "(keine)"}\nAntwort: ${def.trim()}\nWortliste: ${indexedList}`,
			},
		],
		{ temperature: 0.3, response_format: { type: "json_object" } },
	);

	const cleaned = raw
		.replace(/^```json\s*/i, "")
		.replace(/```$/i, "")
		.trim();
	const parsed = JSON.parse(cleaned) as { blanks?: unknown; distractors?: unknown };
	const validIndices = new Set(words.map((token) => token.wordIndex));
	const blanks = Array.isArray(parsed.blanks)
		? [
				...new Set(
					parsed.blanks.filter(
						(idx): idx is number => typeof idx === "number" && validIndices.has(idx),
					),
				),
			].sort((a, b) => a - b)
		: [];
	const distractors = Array.isArray(parsed.distractors)
		? [...new Set(parsed.distractors.map((item) => String(item).trim()).filter(Boolean))]
		: [];
	return { blanks, distractors };
}

export function speakText(text: string, lang: string): void {
	if (!("speechSynthesis" in globalThis)) return;
	const firstOption = splitAnswers(text)[0] ?? text;
	speechSynthesis.cancel();
	const utterance = new SpeechSynthesisUtterance(firstOption);
	utterance.lang = lang;
	speechSynthesis.speak(utterance);
}
