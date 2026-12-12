import type { Card } from "./types.ts";

interface ClozeToken {
	text: string;
	isWord: boolean;
	wordIndex: number;
}

const WORD_OR_SEP_RE = /[\p{L}\p{N}_-]+|[^\p{L}\p{N}_-]+/gu;
const WORD_RE = /^[\p{L}\p{N}_-]+$/u;

export function tokenizeClozeText(text: string): ClozeToken[] {
	const matches = text.match(WORD_OR_SEP_RE) ?? [];
	let nextWordIndex = 0;
	return matches.map((part) => {
		const isWord = WORD_RE.test(part);
		return {
			text: part,
			isWord,
			wordIndex: isWord ? nextWordIndex++ : -1,
		};
	});
}

export function hasClozeConfig(card: Card): boolean {
	return Boolean(card.clozeBlanks && card.clozeBlanks.length > 0);
}

export function buildClozeWordBank(
	targetText: string,
	blanks: number[],
	distractors: string[],
	fallbackPool: string[],
): string[] {
	const blankSet = new Set(blanks);
	const realWords = tokenizeClozeText(targetText)
		.filter((token) => token.isWord && blankSet.has(token.wordIndex))
		.map((token) => token.text);
	const norm = (value: string) => value.trim().toLowerCase();
	const realNorms = new Set(realWords.map(norm));
	const chosenDistractors: string[] = [];
	const seenDistractors = new Set<string>();

	const tryAddDistractor = (candidate: string, minLength: number) => {
		const clean = candidate.trim();
		const key = norm(clean);
		if (clean.length < minLength || realNorms.has(key) || seenDistractors.has(key)) return;
		seenDistractors.add(key);
		chosenDistractors.push(clean);
	};

	for (const item of distractors) {
		if (chosenDistractors.length >= 4) break;
		tryAddDistractor(item, 1);
	}
	for (const item of fallbackPool) {
		if (chosenDistractors.length >= 2) break;
		tryAddDistractor(item, 2);
	}

	const combined = [...realWords, ...chosenDistractors];
	for (let i = combined.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		const tmp = combined[i];
		combined[i] = combined[j];
		combined[j] = tmp;
	}
	return combined;
}
