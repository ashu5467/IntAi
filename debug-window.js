const { app, BrowserWindow, screen, globalShortcut } = require('electron');
const path = require('path');

app.whenReady().then(() => {
    console.log("DEBUG WINDOW: App Ready");
    try {
        const { width, height } = screen.getPrimaryDisplay().workAreaSize;
        console.log(`DEBUG WINDOW: Screen size ${width}x${height}`);
        
        const win = new BrowserWindow({
            width: 300,
            height: 300,
            x: width - 320,
            y: height - 320,
            frame: false,
            transparent: true,
            alwaysOnTop: true,
            webPreferences: {
                preload: path.join(__dirname, 'preload.js')
            }
        });
        console.log("DEBUG WINDOW: Window Created");

        win.loadFile('index.html');
        console.log("DEBUG WINDOW: File Loaded");

        // Try shortcuts
        globalShortcut.register('Alt+Shift+T', () => console.log("Test hit"));
        console.log("DEBUG WINDOW: Shortcuts Registered");

        win.on('closed', () => app.quit());
    } catch (e) {
        console.error("DEBUG WINDOW ERROR:", e);
    }
});
