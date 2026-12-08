import type { Card, CardStatus, StudyDirection } from "./core/types.ts";

export const LANGS: ReadonlyArray<readonly [string, string]> = [
	["de-DE", "Deutsch"],
	["en-GB", "Englisch (UK)"],
	["en-US", "Englisch (US)"],
	["fr-FR", "Französisch"],
	["es-ES", "Spanisch"],
	["it-IT", "Italienisch"],
	["pt-PT", "Portugiesisch"],
	["nl-NL", "Niederländisch"],
	["tr-TR", "Türkisch"],
	["pl-PL", "Polnisch"],
	["ru-RU", "Russisch"],
];

export function mustGetEl<T extends HTMLElement>(id: string): T {
	const element = document.getElementById(id);
	if (!element) throw new Error(`Missing element #${id}`);
	return element as T;
}

export function el<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	attrs: {
		className?: string;
		text?: string;
		type?: "button" | "submit" | "reset";
		title?: string;
		ariaLabel?: string;
		dataset?: Record<string, string>;
		src?: string;
		alt?: string;
		value?: string;
	} = {},
	...children: Array<HTMLElement | string>
): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	if (attrs.className) node.className = attrs.className;
	if (attrs.text !== undefined) node.textContent = attrs.text;
	if (attrs.title) node.title = attrs.title;
	if (attrs.ariaLabel) node.setAttribute("aria-label", attrs.ariaLabel);
	if (attrs.type && node instanceof HTMLButtonElement) node.type = attrs.type;
	if (attrs.src && node instanceof HTMLImageElement) node.src = attrs.src;
	if (attrs.alt !== undefined && node instanceof HTMLImageElement) node.alt = attrs.alt;
	if (attrs.value !== undefined && node instanceof HTMLOptionElement) node.value = attrs.value;
	if (attrs.dataset) {
		for (const [key, val] of Object.entries(attrs.dataset)) {
			node.dataset[key] = val;
		}
	}
	for (const child of children) {
		node.append(child);
	}
	return node;
}

export function getCardStatusForDirection(card: Card, direction: StudyDirection): CardStatus {
	return direction === "rev" ? card.statusRev : card.status;
}

export function bindDirectionToggleButtons(
	containerId: string,
	onSelect: (direction: StudyDirection) => void,
): void {
	const container = mustGetEl<HTMLElement>(containerId);
	for (const button of container.querySelectorAll<HTMLButtonElement>(".seg-btn[data-dir]")) {
		button.addEventListener("click", () => {
			onSelect(button.dataset.dir as StudyDirection);
		});
	}
}

export function syncDirectionToggleButtons(containerId: string, direction: StudyDirection): void {
	const container = mustGetEl<HTMLElement>(containerId);
	for (const button of container.querySelectorAll<HTMLButtonElement>(".seg-btn[data-dir]")) {
		button.classList.toggle("active", button.dataset.dir === direction);
	}
}
