import type { Card, CardBox, CardStatus, StudyDirection } from "./core/types.ts";

type IconName =
	| "trash"
	| "pencil"
	| "folder"
	| "star"
	| "starFill"
	| "chevron"
	| "archive"
	| "unarchive";

const ICON_PATHS: Record<IconName, string> = {
	trash:
		"M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6",
	pencil: "M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z",
	folder:
		"M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z",
	star: "m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01Z",
	starFill:
		"m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01Z",
	chevron: "m9 6 6 6-6 6",
	archive: "M21 8v13H3V8M1 3h22v5H1zM10 12h4",
	unarchive: "M21 8v13H3V8M1 3h22v5H1zM12 17v-5m0 0-2.5 2.5M12 12l2.5 2.5",
};

export function icon(name: IconName): SVGSVGElement {
	const ns = "http://www.w3.org/2000/svg";
	const svg = document.createElementNS(ns, "svg");
	svg.setAttribute("class", name === "starFill" ? "icon icon-filled" : "icon");
	svg.setAttribute("viewBox", "0 0 24 24");
	svg.setAttribute("aria-hidden", "true");
	const path = document.createElementNS(ns, "path");
	path.setAttribute("d", ICON_PATHS[name]);
	svg.append(path);
	return svg;
}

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
	...children: Array<HTMLElement | SVGElement | string>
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
	if (direction === "cloze") return card.statusCloze ?? "offen";
	return direction === "rev" ? card.statusRev : card.status;
}

export function getCardBoxForDirection(card: Card, direction: StudyDirection): CardBox {
	if (direction === "cloze") return card.boxCloze ?? 1;
	return (direction === "rev" ? card.boxRev : card.box) ?? 1;
}

export function computeNextBox(current: CardBox, choice: "richtig" | "mittel" | "falsch"): CardBox {
	if (choice === "richtig") return Math.min(4, current + 1) as CardBox;
	if (choice === "falsch") return Math.max(1, current - 1) as CardBox;
	return current;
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
