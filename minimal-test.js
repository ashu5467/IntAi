const { app, BrowserWindow } = require('electron');
app.whenReady().then(() => {
    console.log("MINIMAL TEST: App Ready");
    const win = new BrowserWindow({ width: 400, height: 400 });
    win.loadURL('data:text/html,<h1>Hello! If you see this, Electron is working.</h1>');
    console.log("MINIMAL TEST: Window Created");
});
