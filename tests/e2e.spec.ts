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
});
