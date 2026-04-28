import { test, _electron as electron, expect } from '@playwright/test';

test('Simulation: JD Context & Auto-Question Detection', async ({}) => {
    // 1. Launch Electron
    const electronApp = await electron.launch({ args: ['.'] });
    const window = await electronApp.firstWindow();
    
    console.log("LOG: App launched in test mode.");

    // 2. Test JD Input Simulation
    await window.click('#jdBtn');
    await window.fill('#jdText', 'Senior React Expert role at Google');
    await window.click('button:has-text("Save Context")');
    
    // Check if JD badge is visible
    const badge = window.locator('#jdBadge');
    await expect(badge).toBeVisible();
    console.log("LOG: JD saved and badge verified.");

    // 3. Simulate Interviewer Question (via IPC injection)
    await electronApp.evaluate(({ ipcMain }) => {
        ipcMain.emit('test-simulate-transcript', {}, { 
            transcript: "How would you handle global state in a large application?", 
            isFinal: true, 
            speaker: 1 
        });
    });

    // 4. Wait for Choice chips to appear in UI
    console.log("LOG: Waiting for purple chips...");
    // Wait for at least one choice chip to appear
    await window.waitForSelector('.choice-chip', { timeout: 15000 });
    
    const chipCount = await window.locator('.choice-chip').count();
    expect(chipCount).toBeGreaterThan(0);
    console.log(`LOG: SUCCESS! Detected ${chipCount} question chips.`);

    await electronApp.close();
});
