import { initializeApp } from "firebase/app";
import {
	GoogleAuthProvider,
	type User,
	getAuth,
	onAuthStateChanged,
	signInWithPopup,
	signOut,
} from "firebase/auth";
import {
	type DocumentReference,
	collection,
	doc,
	getDoc,
	getDocs,
	getFirestore,
	query,
	where,
	writeBatch,
} from "firebase/firestore";
import {
	applyRemoteRecords,
	clearDirtyEntries,
	createId,
	getAllCards,
	getAllFolders,
	getConflictLogs,
	getDirtyEntries,
	getLocalSyncMeta,
	hasDirtyEntries,
	replaceConflictLogs,
	setLocalSyncMeta,
} from "./db.ts";
import type { Card, ConflictLog, Folder, SyncMeta } from "./types.ts";

const firebaseConfig = {
	projectId: "karteikarten-4bf85",
	appId: "1:1050122735331:web:c0b5ce6d5b1bcccfe0bfd6",
	storageBucket: "karteikarten-4bf85.firebasestorage.app",
	apiKey: "AIzaSyCbcyx7zVD-I4icvJKxK40m9xYyg3xb8Gs",
	authDomain: "karteikarten-4bf85.firebaseapp.com",
	messagingSenderId: "1050122735331",
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const firestore = getFirestore(app);

const BATCH_LIMIT = 450;

type BatchOp =
	| { kind: "set"; ref: DocumentReference; data: Record<string, unknown> }
	| { kind: "delete"; ref: DocumentReference };

function omitUndefined<T extends object>(record: T): Record<string, unknown> {
	const clean: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(record)) {
		if (value !== undefined) clean[key] = value;
	}
	return clean;
}

async function commitBatches(ops: BatchOp[]): Promise<void> {
	for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
		const chunk = ops.slice(i, i + BATCH_LIMIT);
		const batch = writeBatch(firestore);
		for (const op of chunk) {
			if (op.kind === "set") batch.set(op.ref, op.data);
			else batch.delete(op.ref);
		}
		await batch.commit();
	}
}

export function initAuthListener(onChange: (user: User | null) => void): void {
	onAuthStateChanged(auth, onChange);
}

export function getCurrentUser(): User | null {
	return auth.currentUser;
}

export async function signInWithGoogle(): Promise<User | null> {
	const result = await signInWithPopup(auth, new GoogleAuthProvider());
	return result.user;
}

export async function signOutUser(): Promise<void> {
	await signOut(auth);
}

export async function checkSyncNeeded(): Promise<boolean> {
	if (await hasDirtyEntries()) return true;
	const user = auth.currentUser;
	if (!user) return false;
	const metaRef = doc(firestore, "users", user.uid, "meta", "sync");
	const snap = await getDoc(metaRef);
	if (!snap.exists()) return false;
	const remoteMeta = snap.data() as SyncMeta;
	const localMeta = await getLocalSyncMeta();
	return (remoteMeta.lastUpdatedAt ?? 0) > localMeta.lastUpdatedAt;
}

export async function performManualSync(): Promise<boolean> {
	let user = auth.currentUser;
	if (!user) user = await signInWithGoogle();
	if (!user) return false;

	const uid = user.uid;
	const [localMeta, dirtyEntries, localFolders, localCards, existingLogs] = await Promise.all([
		getLocalSyncMeta(),
		getDirtyEntries(),
		getAllFolders(true),
		getAllCards(true),
		getConflictLogs(),
	]);

	const folderMap = new Map(localFolders.map((folder) => [folder.id, folder]));
	const cardMap = new Map(localCards.map((card) => [card.id, card]));
	const dirtyFolderIds = new Set(
		dirtyEntries.filter((entry) => entry.entityType === "folder").map((entry) => entry.entityId),
	);
	const dirtyCardIds = new Set(
		dirtyEntries.filter((entry) => entry.entityType === "card").map((entry) => entry.entityId),
	);

	const foldersCol = collection(firestore, "users", uid, "folders");
	const cardsCol = collection(firestore, "users", uid, "cards");
	const logsCol = collection(firestore, "users", uid, "conflictLogs");

	const remoteFolderSnap = await getDocs(
		localMeta.lastUpdatedAt > 0
			? query(foldersCol, where("updatedAt", ">", localMeta.lastUpdatedAt))
			: foldersCol,
	);
	const remoteCardSnap = await getDocs(
		localMeta.lastUpdatedAt > 0
			? query(cardsCol, where("updatedAt", ">", localMeta.lastUpdatedAt))
			: cardsCol,
	);

	const winningRemoteFolders: Folder[] = [];
	const winningRemoteCards: Card[] = [];
	const newConflictLogs: ConflictLog[] = [];
	const syncTs = Date.now();

	for (const docSnap of remoteFolderSnap.docs) {
		const remote = docSnap.data() as Folder;
		if (!dirtyFolderIds.has(remote.id)) {
			winningRemoteFolders.push(remote);
			continue;
		}
		const local = folderMap.get(remote.id);
		if (!local) {
			winningRemoteFolders.push(remote);
			dirtyFolderIds.delete(remote.id);
			continue;
		}
		if (remote.updatedAt > local.updatedAt) {
			newConflictLogs.push({
				id: createId("conflict"),
				entityType: "folder",
				entityId: remote.id,
				overwrittenData: local,
				occurredAt: syncTs,
			});
			winningRemoteFolders.push(remote);
			dirtyFolderIds.delete(remote.id);
		} else {
			newConflictLogs.push({
				id: createId("conflict"),
				entityType: "folder",
				entityId: remote.id,
				overwrittenData: remote,
				occurredAt: syncTs,
			});
		}
	}

	for (const docSnap of remoteCardSnap.docs) {
		const remote = docSnap.data() as Card;
		if (!dirtyCardIds.has(remote.id)) {
			winningRemoteCards.push(remote);
			continue;
		}
		const local = cardMap.get(remote.id);
		if (!local) {
			winningRemoteCards.push(remote);
			dirtyCardIds.delete(remote.id);
			continue;
		}
		if (remote.updatedAt > local.updatedAt) {
			newConflictLogs.push({
				id: createId("conflict"),
				entityType: "card",
				entityId: remote.id,
				overwrittenData: local,
				occurredAt: syncTs,
			});
			winningRemoteCards.push(remote);
			dirtyCardIds.delete(remote.id);
		} else {
			newConflictLogs.push({
				id: createId("conflict"),
				entityType: "card",
				entityId: remote.id,
				overwrittenData: remote,
				occurredAt: syncTs,
			});
		}
	}

	await applyRemoteRecords(winningRemoteFolders, winningRemoteCards);

	const combinedLogs = [...newConflictLogs, ...existingLogs].sort(
		(a, b) => b.occurredAt - a.occurredAt,
	);
	const keptLogs = await replaceConflictLogs(combinedLogs);
	const keptLogIds = new Set(keptLogs.map((log) => log.id));

	const ops: BatchOp[] = [];
	for (const folderId of dirtyFolderIds) {
		const folder = folderMap.get(folderId);
		if (folder) {
			ops.push({
				kind: "set",
				ref: doc(foldersCol, folder.id),
				data: omitUndefined(folder),
			});
		}
	}
	for (const cardId of dirtyCardIds) {
		const card = cardMap.get(cardId);
		if (card) {
			ops.push({
				kind: "set",
				ref: doc(cardsCol, card.id),
				data: omitUndefined(card),
			});
		}
	}
	for (const log of newConflictLogs) {
		if (keptLogIds.has(log.id)) {
			ops.push({
				kind: "set",
				ref: doc(logsCol, log.id),
				data: {
					...omitUndefined(log),
					overwrittenData: omitUndefined(log.overwrittenData),
				},
			});
		}
	}
	for (const dropped of combinedLogs.slice(30)) {
		ops.push({
			kind: "delete",
			ref: doc(logsCol, dropped.id),
		});
	}

	if (ops.length > 0 || localMeta.lastUpdatedAt === 0) {
		ops.push({
			kind: "set",
			ref: doc(firestore, "users", uid, "meta", "sync"),
			data: { lastUpdatedAt: syncTs } satisfies SyncMeta,
		});
	}

	if (ops.length > 0) {
		await commitBatches(ops);
	}

	await clearDirtyEntries(dirtyEntries.map((entry) => entry.key));
	await setLocalSyncMeta(syncTs);
	return true;
}
