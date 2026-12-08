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
});
