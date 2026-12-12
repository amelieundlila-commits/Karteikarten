import type {
	Card,
	CardBox,
	CardStatus,
	ConflictLog,
	DirtyEntry,
	Folder,
	LocalSettings,
	SyncMeta,
} from "./types.ts";

const DB_NAME = "kartei-db";
const DB_VERSION = 1;
const MAX_CONFLICT_LOGS = 30;

const DEFAULT_SETTINGS: LocalSettings = {
	langFront: "de-DE",
	langBack: "en-GB",
	theme: "auto",
	direction: "fwd",
	shuffle: false,
};

interface MetaRecord {
	key: string;
	value: unknown;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
	if (dbPromise) return dbPromise;
	dbPromise = new Promise((resolve, reject) => {
		const request = indexedDB.open(DB_NAME, DB_VERSION);
		request.onupgradeneeded = () => {
			const db = request.result;
			if (!db.objectStoreNames.contains("folders")) {
				db.createObjectStore("folders", { keyPath: "id" });
			}
			if (!db.objectStoreNames.contains("cards")) {
				const cardStore = db.createObjectStore("cards", { keyPath: "id" });
				cardStore.createIndex("byFolder", "folderId", { unique: false });
			}
			if (!db.objectStoreNames.contains("dirty")) {
				db.createObjectStore("dirty", { keyPath: "key" });
			}
			if (!db.objectStoreNames.contains("conflictLogs")) {
				db.createObjectStore("conflictLogs", { keyPath: "id" });
			}
			if (!db.objectStoreNames.contains("meta")) {
				db.createObjectStore("meta", { keyPath: "key" });
			}
		};
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
	return dbPromise;
}

function reqToPromise<T>(request: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

function txDone(tx: IDBTransaction): Promise<void> {
	return new Promise((resolve, reject) => {
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error);
	});
}

function dirtyKey(entityType: "card" | "folder", entityId: string): string {
	return `${entityType}:${entityId}`;
}

export function createId(prefix: string): string {
	return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
}

export function collectBranchFolderIds(rootFolderId: string, folders: Folder[]): Set<string> {
	const ids = new Set<string>([rootFolderId]);
	let added = true;
	while (added) {
		added = false;
		for (const folder of folders) {
			if (folder.parentId && ids.has(folder.parentId) && !ids.has(folder.id)) {
				ids.add(folder.id);
				added = true;
			}
		}
	}
	return ids;
}

export async function getAllFolders(includeDeleted = false): Promise<Folder[]> {
	const db = await openDb();
	const tx = db.transaction("folders", "readonly");
	const folders = await reqToPromise(tx.objectStore("folders").getAll() as IDBRequest<Folder[]>);
	return includeDeleted ? folders : folders.filter((folder) => !folder.isDeleted);
}

export async function getAllCards(includeDeleted = false): Promise<Card[]> {
	const db = await openDb();
	const tx = db.transaction("cards", "readonly");
	const cards = await reqToPromise(tx.objectStore("cards").getAll() as IDBRequest<Card[]>);
	return includeDeleted ? cards : cards.filter((card) => !card.isDeleted);
}

export async function getFolder(folderId: string): Promise<Folder | undefined> {
	const db = await openDb();
	const tx = db.transaction("folders", "readonly");
	return reqToPromise(tx.objectStore("folders").get(folderId) as IDBRequest<Folder | undefined>);
}

async function getCard(cardId: string): Promise<Card | undefined> {
	const db = await openDb();
	const tx = db.transaction("cards", "readonly");
	return reqToPromise(tx.objectStore("cards").get(cardId) as IDBRequest<Card | undefined>);
}

export async function saveFolder(folder: Folder, markDirty = true): Promise<Folder> {
	const updated: Folder = { ...folder, updatedAt: Date.now() };
	const db = await openDb();
	const storeNames = markDirty ? ["folders", "dirty"] : ["folders"];
	const tx = db.transaction(storeNames, "readwrite");
	tx.objectStore("folders").put(updated);
	if (markDirty) {
		const entry: DirtyEntry = {
			key: dirtyKey("folder", updated.id),
			entityType: "folder",
			entityId: updated.id,
		};
		tx.objectStore("dirty").put(entry);
	}
	await txDone(tx);
	return updated;
}

export async function saveCard(card: Card, markDirty = true): Promise<Card> {
	const updated: Card = { ...card, updatedAt: Date.now() };
	const db = await openDb();
	const storeNames = markDirty ? ["cards", "dirty"] : ["cards"];
	const tx = db.transaction(storeNames, "readwrite");
	tx.objectStore("cards").put(updated);
	if (markDirty) {
		const entry: DirtyEntry = {
			key: dirtyKey("card", updated.id),
			entityType: "card",
			entityId: updated.id,
		};
		tx.objectStore("dirty").put(entry);
	}
	await txDone(tx);
	return updated;
}

export async function softDeleteCard(cardId: string): Promise<void> {
	const existing = await getCard(cardId);
	if (!existing) return;
	await saveCard({ ...existing, isDeleted: true }, true);
}

export async function softDeleteFolderTree(rootFolderId: string): Promise<void> {
	const allFolders = await getAllFolders(true);
	const allCards = await getAllCards(true);
	const folderIdsToDelete = collectBranchFolderIds(rootFolderId, allFolders);

	const now = Date.now();
	const db = await openDb();
	const tx = db.transaction(["folders", "cards", "dirty"], "readwrite");
	const folderStore = tx.objectStore("folders");
	const cardStore = tx.objectStore("cards");
	const dirtyStore = tx.objectStore("dirty");

	for (const folder of allFolders) {
		if (!folderIdsToDelete.has(folder.id)) continue;
		folderStore.put({ ...folder, isDeleted: true, updatedAt: now });
		dirtyStore.put({
			key: dirtyKey("folder", folder.id),
			entityType: "folder",
			entityId: folder.id,
		} satisfies DirtyEntry);
	}

	for (const card of allCards) {
		if (!folderIdsToDelete.has(card.folderId)) continue;
		cardStore.put({ ...card, isDeleted: true, updatedAt: now });
		dirtyStore.put({
			key: dirtyKey("card", card.id),
			entityType: "card",
			entityId: card.id,
		} satisfies DirtyEntry);
	}

	await txDone(tx);
}

export async function getDirtyEntries(): Promise<DirtyEntry[]> {
	const db = await openDb();
	const tx = db.transaction("dirty", "readonly");
	return reqToPromise(tx.objectStore("dirty").getAll() as IDBRequest<DirtyEntry[]>);
}

export async function hasDirtyEntries(): Promise<boolean> {
	const db = await openDb();
	const tx = db.transaction("dirty", "readonly");
	const count = await reqToPromise(tx.objectStore("dirty").count());
	return count > 0;
}

export async function clearDirtyEntries(keys: string[]): Promise<void> {
	if (keys.length === 0) return;
	const db = await openDb();
	const tx = db.transaction("dirty", "readwrite");
	const store = tx.objectStore("dirty");
	for (const key of keys) {
		store.delete(key);
	}
	await txDone(tx);
}

export async function applyRemoteRecords(folders: Folder[], cards: Card[]): Promise<void> {
	if (folders.length === 0 && cards.length === 0) return;
	const db = await openDb();
	const tx = db.transaction(["folders", "cards"], "readwrite");
	const folderStore = tx.objectStore("folders");
	const cardStore = tx.objectStore("cards");
	for (const folder of folders) folderStore.put(folder);
	for (const card of cards) cardStore.put(card);
	await txDone(tx);
}

async function getMetaValue<T>(key: string, fallback: T): Promise<T> {
	const db = await openDb();
	const tx = db.transaction("meta", "readonly");
	const record = await reqToPromise(
		tx.objectStore("meta").get(key) as IDBRequest<MetaRecord | undefined>,
	);
	return record ? (record.value as T) : fallback;
}

async function setMetaValue(key: string, value: unknown): Promise<void> {
	const db = await openDb();
	const tx = db.transaction("meta", "readwrite");
	tx.objectStore("meta").put({ key, value } satisfies MetaRecord);
	await txDone(tx);
}

export async function getLocalSyncMeta(): Promise<SyncMeta> {
	return getMetaValue<SyncMeta>("sync", { lastUpdatedAt: 0 });
}

export async function setLocalSyncMeta(lastUpdatedAt: number): Promise<void> {
	await setMetaValue("sync", { lastUpdatedAt } satisfies SyncMeta);
}

export async function getLocalSettings(): Promise<LocalSettings> {
	const saved = await getMetaValue<Partial<LocalSettings>>("settings", {});
	return { ...DEFAULT_SETTINGS, ...saved };
}

export async function saveLocalSettings(settings: LocalSettings): Promise<void> {
	await setMetaValue("settings", settings);
	localStorage.setItem("karteiTheme", settings.theme);
}

export async function getConflictLogs(): Promise<ConflictLog[]> {
	const db = await openDb();
	const tx = db.transaction("conflictLogs", "readonly");
	const logs = await reqToPromise(
		tx.objectStore("conflictLogs").getAll() as IDBRequest<ConflictLog[]>,
	);
	return logs.sort((a, b) => b.occurredAt - a.occurredAt);
}

export async function replaceConflictLogs(logs: ConflictLog[]): Promise<ConflictLog[]> {
	const sorted = [...logs].sort((a, b) => b.occurredAt - a.occurredAt).slice(0, MAX_CONFLICT_LOGS);
	const db = await openDb();
	const tx = db.transaction("conflictLogs", "readwrite");
	const store = tx.objectStore("conflictLogs");
	store.clear();
	for (const log of sorted) store.put(log);
	await txDone(tx);
	return sorted;
}

export async function restoreFromConflictLog(logId: string): Promise<boolean> {
	const logs = await getConflictLogs();
	const target = logs.find((item) => item.id === logId);
	if (!target) return false;
	if (target.entityType === "folder") {
		const folder = target.overwrittenData as Folder;
		await saveFolder({ ...folder, isDeleted: false }, true);
		return true;
	}
	const card = target.overwrittenData as Card;
	await saveCard({ ...card, isDeleted: false }, true);
	return true;
}

export async function exportBackupJson(): Promise<string> {
	const [folders, cards] = await Promise.all([getAllFolders(false), getAllCards(false)]);
	return JSON.stringify({ version: 2, folders, cards }, null, 2);
}

function normalizeStatus(raw: unknown): CardStatus {
	if (raw === "richtig" || raw === "mittel" || raw === "falsch") return raw;
	return "offen";
}

function normalizeBox(raw: unknown): CardBox | undefined {
	if (raw === 1 || raw === 2 || raw === 3 || raw === 4) return raw;
	return undefined;
}

interface LegacyCard {
	id?: string;
	q?: string;
	a?: string;
	term?: string;
	def?: string;
	note?: string;
	img?: string;
	imgWebp?: string;
	s?: string;
	status?: string;
	sr?: string;
	star?: boolean;
	lenient?: string[];
	lenientR?: string[];
	lenientRev?: string[];
}

interface LegacyFolder {
	id?: string;
	name?: string;
	parent?: string | null;
	parentId?: string | null;
	color?: string;
	archived?: boolean;
	cards?: LegacyCard[];
}

function mapLegacyCard(raw: LegacyCard, folderId: string, now: number): Card {
	const card: Card = {
		id: raw.id || createId("card"),
		folderId,
		term: String(raw.term ?? raw.q ?? "").trim(),
		def: String(raw.def ?? raw.a ?? "").trim(),
		status: normalizeStatus(raw.s ?? raw.status),
		statusRev: normalizeStatus(raw.sr),
		updatedAt: now,
		isDeleted: false,
	};
	if (raw.note) card.note = String(raw.note);
	const img = raw.imgWebp ?? raw.img;
	if (img) card.imgWebp = img;
	if (raw.star) card.star = true;
	if (Array.isArray(raw.lenient) && raw.lenient.length > 0) card.lenient = [...raw.lenient];
	const lenientRev = raw.lenientRev ?? raw.lenientR;
	if (Array.isArray(lenientRev) && lenientRev.length > 0) card.lenientRev = [...lenientRev];
	return card;
}

export async function importBackupJson(
	rawText: string,
): Promise<{ folders: number; cards: number }> {
	const parsedRoot = JSON.parse(rawText) as Record<string, unknown> | LegacyFolder[];
	const now = Date.now();
	const foldersToImport: Folder[] = [];
	const cardsToImport: Card[] = [];

	let payload: unknown = parsedRoot;
	if (
		!Array.isArray(parsedRoot) &&
		typeof parsedRoot === "object" &&
		parsedRoot !== null &&
		typeof parsedRoot.karteiFullData === "string"
	) {
		for (const keyName of [
			"DEEPSEEK_API_KEY",
			"DEEPSEEK_BASE_URL",
			"DEEPSEEK_MODEL",
			"JEV_API_KEY",
		]) {
			const val = parsedRoot[keyName];
			if (typeof val === "string" && val.trim()) {
				localStorage.setItem(keyName, val.trim());
			}
		}
		payload = JSON.parse(parsedRoot.karteiFullData);
	}

	if (
		!Array.isArray(payload) &&
		typeof payload === "object" &&
		payload !== null &&
		(payload as { version?: number }).version === 2 &&
		Array.isArray((payload as { folders?: Folder[] }).folders) &&
		Array.isArray((payload as { cards?: Card[] }).cards)
	) {
		const v2 = payload as { folders: Folder[]; cards: Card[] };
		for (const folder of v2.folders) {
			foldersToImport.push({
				id: folder.id || createId("folder"),
				name: String(folder.name || "Ordner"),
				parentId: folder.parentId || null,
				...(folder.color ? { color: folder.color } : {}),
				...(folder.archived ? { archived: true } : {}),
				updatedAt: now,
				isDeleted: false,
			});
		}
		for (const card of v2.cards) {
			const box = normalizeBox(card.box);
			const boxRev = normalizeBox(card.boxRev);
			const boxCloze = normalizeBox(card.boxCloze);
			const statusCloze = card.statusCloze ? normalizeStatus(card.statusCloze) : undefined;
			const clozeBlanks = Array.isArray(card.clozeBlanks)
				? card.clozeBlanks.filter(
						(idx): idx is number => typeof idx === "number" && Number.isInteger(idx) && idx >= 0,
					)
				: [];
			const clozeDistractors = Array.isArray(card.clozeDistractors)
				? card.clozeDistractors.map((item) => String(item).trim()).filter(Boolean)
				: [];
			cardsToImport.push({
				id: card.id || createId("card"),
				folderId: card.folderId,
				term: String(card.term || ""),
				def: String(card.def || ""),
				...(card.note ? { note: card.note } : {}),
				...(card.imgWebp ? { imgWebp: card.imgWebp } : {}),
				status: normalizeStatus(card.status),
				statusRev: normalizeStatus(card.statusRev),
				...(statusCloze ? { statusCloze } : {}),
				...(box ? { box } : {}),
				...(boxRev ? { boxRev } : {}),
				...(boxCloze ? { boxCloze } : {}),
				...(clozeBlanks.length > 0 ? { clozeBlanks } : {}),
				...(clozeDistractors.length > 0 ? { clozeDistractors } : {}),
				...(card.star ? { star: true } : {}),
				...(Array.isArray(card.lenient) && card.lenient.length > 0
					? { lenient: [...card.lenient] }
					: {}),
				...(Array.isArray(card.lenientRev) && card.lenientRev.length > 0
					? { lenientRev: [...card.lenientRev] }
					: {}),
				updatedAt: now,
				isDeleted: false,
			});
		}
	} else {
		const legacyFolders: LegacyFolder[] = Array.isArray(payload)
			? (payload as LegacyFolder[])
			: Array.isArray((payload as { folders?: LegacyFolder[] }).folders)
				? (payload as { folders: LegacyFolder[] }).folders
				: [];

		for (const rawFolder of legacyFolders) {
			const folderId = rawFolder.id || createId("folder");
			foldersToImport.push({
				id: folderId,
				name: String(rawFolder.name || "Ordner"),
				parentId: rawFolder.parentId || rawFolder.parent || null,
				...(rawFolder.color ? { color: rawFolder.color } : {}),
				...(rawFolder.archived ? { archived: true } : {}),
				updatedAt: now,
				isDeleted: false,
			});
			for (const rawCard of rawFolder.cards ?? []) {
				const mapped = mapLegacyCard(rawCard, folderId, now);
				if (mapped.term || mapped.def) cardsToImport.push(mapped);
			}
		}
	}

	const db = await openDb();
	const tx = db.transaction(["folders", "cards", "dirty"], "readwrite");
	const folderStore = tx.objectStore("folders");
	const cardStore = tx.objectStore("cards");
	const dirtyStore = tx.objectStore("dirty");

	for (const folder of foldersToImport) {
		folderStore.put(folder);
		dirtyStore.put({
			key: dirtyKey("folder", folder.id),
			entityType: "folder",
			entityId: folder.id,
		} satisfies DirtyEntry);
	}
	for (const card of cardsToImport) {
		cardStore.put(card);
		dirtyStore.put({
			key: dirtyKey("card", card.id),
			entityType: "card",
			entityId: card.id,
		} satisfies DirtyEntry);
	}

	await txDone(tx);
	return { folders: foldersToImport.length, cards: cardsToImport.length };
}
