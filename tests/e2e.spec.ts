import { expect, test } from "@playwright/test";

test.describe("Kartei App E2E", () => {
	test("boots offline, manages folders/cards/exam, imports legacy JSON, and fits iPhone 15 Pro Max", async ({
		page,
	}) => {
		const errors: string[] = [];
		page.on("pageerror", (err) => errors.push(err.message));

		await page.setViewportSize({ width: 430, height: 932 });
		await page.goto("/");

		// 1. Clean boot: Sync button is Grey & disabled
		const syncBtn = page.locator("#sync-btn");
		await expect(syncBtn).toBeVisible();
		await expect(syncBtn).toHaveAttribute("data-state", "synced");
		await expect(syncBtn).toBeDisabled();

		// Verify 44px touch target on primary controls and no horizontal overflow on 430x932
		const layoutCheck = await page.evaluate(() => {
			const syncRect = document.getElementById("sync-btn")?.getBoundingClientRect();
			return {
				overflowX: document.documentElement.scrollWidth > window.innerWidth,
				syncHeight: syncRect?.height ?? 0,
			};
		});
		expect(layoutCheck.overflowX).toBe(false);
		expect(layoutCheck.syncHeight).toBeGreaterThanOrEqual(44);

		// 2. Create two folders via native <dialog> -> Sync button turns Red
		await page.click("#new-root-folder-btn");
		await expect(page.locator("#folder-dialog")).toHaveJSProperty("open", true);
		await page.fill("#folder-name-input", "Französisch");
		await page.click("#folder-save-btn");
		await expect(page.locator("#folder-dialog")).toHaveJSProperty("open", false);
		await expect(syncBtn).toHaveAttribute("data-state", "dirty");
		await expect(syncBtn).toBeEnabled();

		await page.click("#new-root-folder-btn");
		await page.fill("#folder-name-input", "Archiv");
		await page.click("#folder-save-btn");
		await expect(page.locator("#main-folder-list")).toContainText("Archiv");

		// Verify IndexedDB persistence across reload
		await page.reload();
		await expect(page.locator("#main-folder-list")).toContainText("Französisch");
		await expect(syncBtn).toHaveAttribute("data-state", "dirty");

		// 3. Open Project Overview -> add card with native popover suggestion -> edit -> move
		await page.locator(".row-open-btn", { hasText: "Französisch" }).click();
		await expect(page.locator("#view-project-overview")).toBeVisible();
		await expect(page.locator("body")).not.toContainText(/fällig/i);

		await page.click("#project-add-card-btn");
		await expect(page.locator("#card-dialog")).toHaveJSProperty("open", true);
		await page.fill("#card-term-input", "Baum");
		await expect(page.locator("#translation-popover")).toContainText("l'arbre");
		await page.click("#apply-translation-btn");
		await expect(page.locator("#card-def-input")).toHaveValue("l'arbre");
		await page.click("#card-done-btn");

		await expect(page.locator("#project-card-list")).toContainText("Baum");
		await expect(page.locator("#project-card-list")).toContainText("l'arbre");

		// Edit card
		await page.getByRole("button", { name: "Karte bearbeiten" }).first().click();
		await page.fill("#card-note-input", "Der große Baum");
		await page.click("#card-next-btn");
		await expect(page.locator("#project-card-list")).toContainText("Der große Baum");

		// Move card to Archiv and back
		await page.getByRole("button", { name: "Karte verschieben" }).first().click();
		await page.click("#move-confirm-btn");
		await expect(page.locator("#project-card-list")).not.toContainText("Baum");

		await page.click("#project-back-btn");
		await page.locator(".row-open-btn", { hasText: "Archiv" }).click();
		await expect(page.locator("#project-card-list")).toContainText("Baum");

		// 4. Exam setup & session (verify NO "fällig" filter)
		await page.click("#start-exam-btn");
		await expect(page.locator("#exam-filter-grid")).not.toContainText(/fällig/i);
		await page.click("#exam-start-btn");
		await expect(page.locator("#exam-question-text")).toHaveText("Baum");

		await page.fill("#exam-answer-input", "l'arbre");
		await page.click("#exam-flip-btn");
		await expect(page.locator("#exam-target-value")).toHaveText("l'arbre");
		await page.click("#rate-richtig-btn");
		await expect(page.locator("#exam-summary-ui")).toBeVisible();

		// Undo last rating
		await page.click("#exam-done-undo-btn");
		await expect(page.locator("#exam-question-text")).toHaveText("Baum");
		await page.click("#exam-pause-btn");
		await page.click("#project-back-btn");

		// 5. Legacy JSON backup import (drops due field, marks dirty)
		await page.click("#open-backup-btn");
		const legacyJson = JSON.stringify({
			folders: [
				{
					id: "leg_1",
					name: "Spanisch",
					parent: null,
					cards: [{ id: "leg_c1", q: "casa", a: "Haus", s: "richtig", due: 19999 }],
				},
			],
		});
		await page.fill("#backup-import-text", legacyJson);
		await page.click("#backup-restore-btn");
		await expect(page.locator("#backup-status-msg")).toContainText("1 Ordner und 1 Karten importiert");
		await page.click("#backup-close-btn");
		await expect(page.locator("#main-folder-list")).toContainText("Spanisch");
		await expect(page.locator("body")).not.toContainText(/fällig/i);

		// 5b. local-dev-state.json wrapper import
		await page.click("#open-backup-btn");
		const devStateWrapper = JSON.stringify({
			karteiFullData: JSON.stringify({
				folders: [
					{
						id: "dev_1",
						name: "Latein",
						parent: "",
						cards: [{ id: "dev_c1", q: "aqua", a: "Wasser", s: "offen" }],
					},
				],
			}),
		});
		await page.fill("#backup-import-text", devStateWrapper);
		await page.click("#backup-restore-btn");
		await expect(page.locator("#backup-status-msg")).toContainText("1 Ordner und 1 Karten importiert");
		await page.click("#backup-close-btn");
		await expect(page.locator("#main-folder-list")).toContainText("Latein");

		// 6. Settings saves API keys to localStorage only & shows Conflict section
		await page.click("#open-settings-btn");
		await page.fill("#set-deepseek-api-key", "sk-test-local");
		await page.fill("#set-jev-api-key", "jev-test-local");
		await expect(page.locator("#conflict-log-list")).toBeVisible();
		await page.click("#settings-save-btn");

		const storedKeys = await page.evaluate(() => ({
			deepseek: localStorage.getItem("DEEPSEEK_API_KEY"),
			jev: localStorage.getItem("JEV_API_KEY"),
		}));
		expect(storedKeys.deepseek).toBe("sk-test-local");
		expect(storedKeys.jev).toBe("jev-test-local");

		expect(errors).toEqual([]);
	});

	test("fits iPhone 15 Pro Max, iPad Air, and MacBook Air with 44px touch targets", async ({
		page,
	}) => {
		const viewports = [
			{ name: "iPhone 15 Pro Max", width: 430, height: 932 },
			{ name: "iPad Air", width: 820, height: 1180 },
			{ name: "MacBook Air", width: 1440, height: 900 },
		];

		await page.setViewportSize({ width: 430, height: 932 });
		await page.goto("/");

		await page.click("#new-root-folder-btn");
		await page.fill("#folder-name-input", "Englisch");
		await page.click("#folder-save-btn");

		await page.locator(".row-open-btn", { hasText: "Englisch" }).click();
		await page.click("#project-add-card-btn");
		await page.fill("#card-term-input", "Hund");
		await page.fill("#card-def-input", "dog");
		await page.click("#card-done-btn");
		await page.click("#project-back-btn");

		const assertViewportMetrics = async (label: string) => {
			const result = await page.evaluate(() => {
				const overflowX = document.documentElement.scrollWidth > window.innerWidth;
				const smallButtons: string[] = [];
				for (const button of document.querySelectorAll("button")) {
					const rect = button.getBoundingClientRect();
					if (rect.width === 0 && rect.height === 0) continue;
					if (rect.width < 43.5 || rect.height < 43.5) {
						smallButtons.push(
							`${button.id || button.className}: ${Math.round(rect.width)}x${Math.round(rect.height)}`,
						);
					}
				}
				return { overflowX, smallButtons };
			});
			expect(result.overflowX, `${label} horizontal overflow`).toBe(false);
			expect(result.smallButtons, `${label} touch targets < 44px`).toEqual([]);
		};

		for (const vp of viewports) {
			await page.setViewportSize({ width: vp.width, height: vp.height });
			await expect(page.locator("#view-main-menu")).toBeVisible();
			await assertViewportMetrics(`${vp.name} Main Menu`);

			await page.locator('#main-tab-toggle [data-tab="boxes"]').click();
			await expect(page.locator("#main-boxes-panel")).toBeVisible();
			await assertViewportMetrics(`${vp.name} Fachübersicht`);
			await page.locator('#main-tab-toggle [data-tab="folders"]').click();

			await page.locator(".row-open-btn", { hasText: "Englisch" }).click();
			await expect(page.locator("#view-project-overview")).toBeVisible();
			await assertViewportMetrics(`${vp.name} Project Overview`);

			await page.click("#start-exam-btn");
			await expect(page.locator("#exam-setup-panel")).toBeVisible();
			await assertViewportMetrics(`${vp.name} Exam Setup`);

			await page.click("#exam-setup-back-btn");
			await page.click("#project-back-btn");
		}
	});

	test("renames and archives/unarchives projects only inside folder view", async ({ page }) => {
		await page.setViewportSize({ width: 430, height: 932 });
		await page.goto("/");

		await page.click("#new-root-folder-btn");
		await page.fill("#folder-name-input", "Vokabeln");
		await page.click("#folder-save-btn");
		await expect(page.locator("#main-folder-list")).toContainText("Vokabeln");

		// Main Menu folder rows must not expose rename/archive buttons
		await expect(page.getByRole("button", { name: "Ordner Vokabeln umbenennen" })).toHaveCount(0);
		await expect(page.getByRole("button", { name: "Ordner Vokabeln archivieren" })).toHaveCount(0);

		// Rename & archive from inside Project Overview
		await page.locator(".row-open-btn", { hasText: "Vokabeln" }).click();
		await page.click("#project-rename-btn");
		await expect(page.locator("#folder-dialog")).toHaveJSProperty("open", true);
		await page.fill("#folder-name-input", "Französisch B1");
		await page.click("#folder-save-btn");
		await expect(page.locator("#project-title")).toHaveText("Französisch B1");

		await page.click("#project-archive-btn");
		await expect(page.locator("#project-archived-badge")).toBeVisible();
		await page.click("#project-back-btn");

		await expect(page.locator("#main-folder-list")).not.toContainText("Französisch B1");
		await expect(page.locator("#main-archive-section")).toBeVisible();
		await expect(page.locator("#main-archive-count")).toHaveText("1");
		await expect(page.locator("#sync-btn")).toHaveAttribute("data-state", "dirty");

		// Open archived folder from Archiv and unarchive inside folder view
		await page.locator("#main-archive-section summary").click();
		await expect(page.locator("#main-archive-list")).toContainText("Französisch B1");
		await page.locator("#main-archive-list .row-open-btn", { hasText: "Französisch B1" }).click();
		await page.click("#project-archive-btn");
		await expect(page.locator("#project-archived-badge")).toBeHidden();
		await page.click("#project-back-btn");

		await expect(page.locator("#main-folder-list")).toContainText("Französisch B1");
		await expect(page.locator("#main-archive-section")).toBeHidden();
	});

	test("supports Fachübersicht single Hauptordner selection, hides exam filter and direction toggles, and updates card box on rating", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 430, height: 932 });
		await page.goto("/");

		await expect(page.locator("#main-direction-toggle")).toBeVisible();

		// Create Biologie -> Zellen -> Mitochondrien with 2 cards, and Physik with 1 card
		await page.click("#new-root-folder-btn");
		await page.fill("#folder-name-input", "Physik");
		await page.click("#folder-save-btn");
		await page.locator(".row-open-btn", { hasText: "Physik" }).click();
		await expect(page.locator("#project-direction-toggle")).toHaveCount(0);
		await page.click("#project-add-card-btn");
		await page.fill("#card-term-input", "Kraft");
		await page.fill("#card-def-input", "Newton");
		await page.click("#card-done-btn");
		await page.click("#project-back-btn");

		await page.click("#new-root-folder-btn");
		await page.fill("#folder-name-input", "Biologie");
		await page.click("#folder-save-btn");

		await page.locator(".row-open-btn", { hasText: "Biologie" }).click();
		await page.click("#add-subfolder-btn");
		await page.fill("#folder-name-input", "Zellen");
		await page.click("#folder-save-btn");

		await page.locator(".row-open-btn", { hasText: "Zellen" }).click();
		await page.click("#project-add-card-btn");
		await page.fill("#card-term-input", "Zellkern");
		await page.fill("#card-def-input", "nucleus");
		await page.click("#card-done-btn");

		await page.click("#add-subfolder-btn");
		await page.fill("#folder-name-input", "Mitochondrien");
		await page.click("#folder-save-btn");

		await page.locator(".row-open-btn", { hasText: "Mitochondrien" }).click();
		await page.click("#project-add-card-btn");
		await page.fill("#card-term-input", "ATP");
		await page.fill("#card-def-input", "Energie");
		await page.click("#card-done-btn");

		// Navigate back to Main Menu and switch to Fächer tab
		await page.click("#project-back-btn");
		await page.click("#project-back-btn");
		await page.click("#project-back-btn");
		await page.locator('#main-tab-toggle [data-tab="boxes"]').click();
		await expect(page.locator("#main-boxes-panel")).toBeVisible();

		// All 3 cards start in Fach 1
		await expect(page.locator('[data-box-count="1"]')).toHaveText("3");
		await expect(page.locator('[data-box-count="2"]')).toHaveText("0");
		await expect(page.locator('[data-box-count="3"]')).toHaveText("0");
		await expect(page.locator('[data-box-count="4"]')).toHaveText("0");

		// Only top-level Hauptordner appear in #boxes-folder-list (no subfolders)
		const folderList = page.locator("#boxes-folder-list");
		await expect(folderList).toContainText("Biologie");
		await expect(folderList).toContainText("Physik");
		await expect(folderList).not.toContainText("Zellen");
		await expect(folderList).not.toContainText("Mitochondrien");

		const bioOption = folderList.locator(".filter-option", { hasText: "Biologie" });
		const physikOption = folderList.locator(".filter-option", { hasText: "Physik" });

		// Single-select switches between Hauptordner; Physik has no subfolders -> subfolder tree hidden
		await physikOption.click();
		await expect(physikOption).toHaveClass(/active/);
		await expect(bioOption).not.toHaveClass(/active/);
		await expect(page.locator("#boxes-subfolder-section")).toBeHidden();
		await expect(page.locator("#boxes-selection-summary")).toHaveText(
			"Fach 1: 1 Karten in Physik ausgewählt.",
		);

		// Selecting Biologie shows scoped subfolder tree with Biologie expanded -> Zellen visible
		await bioOption.click();
		await expect(bioOption).toHaveClass(/active/);
		await expect(physikOption).not.toHaveClass(/active/);
		await expect(page.locator("#boxes-subfolder-section")).toBeVisible();
		await expect(page.locator("#boxes-selection-summary")).toHaveText(
			"Fach 1: 2 Karten in Biologie ausgewählt.",
		);

		const bioRow = page.locator("#boxes-subfolder-tree .tree-row", { hasText: "Biologie" });
		const zellenRow = page.locator("#boxes-subfolder-tree .tree-row", { hasText: "Zellen" });
		await expect(bioRow).toBeVisible();
		await expect(zellenRow).toBeVisible();
		await zellenRow.locator(".tree-expand-btn").click();
		const mitoRow = page.locator("#boxes-subfolder-tree .tree-row", {
			hasText: "Mitochondrien",
		});
		await expect(mitoRow).toBeVisible();

		// Deselecting Mitochondrien makes parents indeterminate and drops count to 1
		await mitoRow.locator(".tree-select-btn").click();
		await expect(mitoRow.locator(".tree-check")).toHaveAttribute("data-state", "unchecked");
		await expect(zellenRow.locator(".tree-check")).toHaveAttribute("data-state", "indeterminate");
		await expect(bioRow.locator(".tree-check")).toHaveAttribute("data-state", "indeterminate");
		await expect(page.locator("#boxes-selection-summary")).toHaveText(
			"Fach 1: 1 Karten in Biologie ausgewählt.",
		);

		// Re-selecting Biologie selects all descendants again; collapsing Biologie hides Zellen
		await bioRow.locator(".tree-select-btn").click();
		await expect(mitoRow.locator(".tree-check")).toHaveAttribute("data-state", "checked");
		await expect(page.locator("#boxes-selection-summary")).toHaveText(
			"Fach 1: 2 Karten in Biologie ausgewählt.",
		);
		await bioRow.locator(".tree-expand-btn").click();
		await expect(zellenRow).toBeHidden();

		// Start exam from Fachübersicht -> filter section & direction toggle must be absent/hidden
		await page.click("#boxes-start-exam-btn");
		await expect(page.locator("#view-exam")).toBeVisible();
		await expect(page.locator("#exam-setup-back-btn")).toContainText("Fachübersicht");
		await expect(page.locator("#exam-filter-section")).toBeHidden();
		await expect(page.locator("#exam-direction-toggle")).toHaveCount(0);

		await page.click("#exam-max-count-btn");
		await page.click("#exam-start-btn");
		await page.click("#exam-flip-btn");
		await page.click("#rate-richtig-btn");
		await page.click("#exam-flip-btn");
		await page.click("#rate-mittel-btn");
		await expect(page.locator("#exam-summary-ui")).toBeVisible();
		await page.click("#exam-done-back-btn");

		// Richtig -> Fach 2, Mittel -> stays in Fach 1 (Physik 1 + Biologie 1 = 2 in Fach 1)
		await expect(page.locator("#main-boxes-panel")).toBeVisible();
		await expect(page.locator('[data-box-count="1"]')).toHaveText("2");
		await expect(page.locator('[data-box-count="2"]')).toHaveText("1");

		// Study Fach 2 and rate Falsch -> moves back down to Fach 1
		await page.locator('.box-card[data-box="2"]').click();
		await page.click("#boxes-start-exam-btn");
		await page.click("#exam-start-btn");
		await page.click("#exam-flip-btn");
		await page.click("#rate-falsch-btn");
		await page.click("#exam-done-back-btn");

		await expect(page.locator('[data-box-count="1"]')).toHaveText("3");
		await expect(page.locator('[data-box-count="2"]')).toHaveText("0");

		// Undo restores previous box
		await page.locator('.box-card[data-box="1"]').click();
		await page.click("#boxes-start-exam-btn");
		await page.click("#exam-max-count-btn");
		await page.click("#exam-start-btn");
		await page.click("#exam-flip-btn");
		await page.click("#rate-richtig-btn");
		await page.click("#exam-undo-btn");
		await page.click("#exam-pause-btn");

		await expect(page.locator('[data-box-count="1"]')).toHaveText("3");
		await expect(page.locator('[data-box-count="2"]')).toHaveText("0");
	});

	test("supports Lückentext MVP: card token selection with distractors, Bausteine in Fach 1-2, and text inputs in Fach 3-4", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 430, height: 932 });
		await page.goto("/");

		// Create folder & card with Cloze blanks and distractors
		await page.click("#new-root-folder-btn");
		await page.fill("#folder-name-input", "Biologie");
		await page.click("#folder-save-btn");
		await page.locator(".row-open-btn", { hasText: "Biologie" }).click();

		await page.click("#project-add-card-btn");
		await page.fill("#card-term-input", "Kraftwerk der Zelle");
		await page.fill("#card-def-input", "Mitochondrien produzieren ATP");
		await page.locator("#card-cloze-section summary").click();
		await page.locator("#card-cloze-tokens .cloze-token-btn", { hasText: "Mitochondrien" }).click();
		await page.locator("#card-cloze-tokens .cloze-token-btn", { hasText: "ATP" }).click();
		await page.fill("#card-cloze-distractors", "Ribosomen, Chloroplasten");
		await page.click("#card-done-btn");

		await expect(page.locator("#project-card-list .cloze-badge")).toHaveText("Lückentext");
		await page.click("#project-back-btn");

		// Switch Main Menu direction to Lückentext and check viewport fit
		await page.locator('#main-direction-toggle [data-dir="cloze"]').click();
		await page.locator('#main-tab-toggle [data-tab="boxes"]').click();
		await expect(page.locator('[data-box-count="1"]')).toHaveText("1");
		await page.locator("#boxes-folder-list .filter-option", { hasText: "Biologie" }).click();

		// Fach 1: Question -> Umdrehen -> Bausteine + distractors -> Auflösen -> Richtig -> Fach 2
		await page.click("#boxes-start-exam-btn");
		await page.click("#exam-start-btn");
		await expect(page.locator("#exam-question-text")).toHaveText("Kraftwerk der Zelle");
		await expect(page.locator("#exam-cloze-wrap")).toBeHidden();
		await expect(page.locator("#exam-input-wrap")).toBeHidden();

		await page.click("#exam-flip-btn");
		await expect(page.locator("#exam-cloze-wrap")).toBeVisible();
		await expect(page.locator("#exam-cloze-bank")).toBeVisible();
		await expect(page.locator("#exam-cloze-bank")).toContainText("Ribosomen");
		await expect(page.locator("#exam-cloze-bank")).toContainText("Chloroplasten");
		await expect(page.locator("#exam-cloze-sentence .cloze-slot")).toHaveCount(2);

		await page.locator("#exam-cloze-bank .cloze-chip", { hasText: "Mitochondrien" }).click();
		await page.locator("#exam-cloze-bank .cloze-chip", { hasText: "ATP" }).click();
		await page.click("#exam-flip-btn");
		await expect(page.locator("#exam-cloze-sentence .cloze-result.ok")).toHaveCount(2);
		await page.click("#rate-richtig-btn");
		await page.click("#exam-done-back-btn");

		// Now in Fach 2 (still Bausteine) -> Richtig -> Fach 3
		await expect(page.locator('[data-box-count="2"]')).toHaveText("1");
		await page.locator('.box-card[data-box="2"]').click();
		await page.click("#boxes-start-exam-btn");
		await page.click("#exam-start-btn");
		await page.click("#exam-flip-btn");
		await expect(page.locator("#exam-cloze-bank")).toBeVisible();
		await page.locator("#exam-cloze-bank .cloze-chip", { hasText: "Mitochondrien" }).click();
		await page.locator("#exam-cloze-bank .cloze-chip", { hasText: "ATP" }).click();
		await page.click("#exam-flip-btn");
		await page.click("#rate-richtig-btn");
		await page.click("#exam-done-back-btn");

		// Now in Fach 3 -> self-type inputs (no Bausteine bank)
		await expect(page.locator('[data-box-count="3"]')).toHaveText("1");
		await page.locator('.box-card[data-box="3"]').click();
		await page.click("#boxes-start-exam-btn");
		await page.click("#exam-start-btn");
		await page.click("#exam-flip-btn");
		await expect(page.locator("#exam-cloze-bank")).toBeHidden();
		const clozeInputs = page.locator("#exam-cloze-sentence .cloze-input");
		await expect(clozeInputs).toHaveCount(2);
		await clozeInputs.nth(0).fill("Mitochondrien");
		await clozeInputs.nth(1).fill("ATP");
		await page.click("#exam-flip-btn");
		await expect(page.locator("#exam-cloze-sentence .cloze-result.ok")).toHaveCount(2);
		await page.click("#exam-pause-btn");

		// In Lückentext mode, editing an existing card only edits Lückentext (Frage/Antwort read-only)
		await page.locator('#main-tab-toggle [data-tab="folders"]').click();
		await page.locator(".row-open-btn", { hasText: "Biologie" }).click();
		await page.getByRole("button", { name: "Karte bearbeiten" }).first().click();
		await expect(page.locator("#card-dialog-title")).toHaveText("Lückentext bearbeiten");
		await expect(page.locator("#card-standard-fields")).toBeHidden();
		await expect(page.locator("#card-cloze-readonly")).toBeVisible();
		await expect(page.locator("#card-cloze-readonly-term")).toHaveText("Kraftwerk der Zelle");
		await expect(page.locator("#card-cloze-readonly-def")).toHaveText("Mitochondrien produzieren ATP");
		await expect(page.locator("#card-cloze-section")).toHaveJSProperty("open", true);
		await page.fill("#card-cloze-distractors", "Golgi, Lysosomen");
		await page.click("#card-next-btn");
		await expect(page.locator("#card-dialog")).toHaveJSProperty("open", false);

		// Verify cloze config & Fach 3 persisted in IndexedDB across reload and marked sync dirty
		await page.reload();
		await expect(page.locator("#sync-btn")).toHaveAttribute("data-state", "dirty");
		await page.locator('#main-direction-toggle [data-dir="cloze"]').click();
		await page.locator('#main-tab-toggle [data-tab="boxes"]').click();
		await expect(page.locator('[data-box-count="3"]')).toHaveText("1");

		// Switching back to fwd mode allows editing Frage/Antwort again
		await page.locator('#main-tab-toggle [data-tab="folders"]').click();
		await page.locator('#main-direction-toggle [data-dir="fwd"]').click();
		await page.locator(".row-open-btn", { hasText: "Biologie" }).click();
		await page.getByRole("button", { name: "Karte bearbeiten" }).first().click();
		await expect(page.locator("#card-dialog-title")).toHaveText("Karte bearbeiten");
		await expect(page.locator("#card-standard-fields")).toBeVisible();
		await expect(page.locator("#card-cloze-readonly")).toBeHidden();
		await page.click("#card-cancel-btn");
	});
});
