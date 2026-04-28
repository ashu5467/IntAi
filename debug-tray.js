const { app, Tray, Menu, nativeImage } = require('electron');

app.whenReady().then(() => {
    console.log("DEBUG TRAY: App Ready");
    try {
        const icon = nativeImage.createEmpty();
        // Resize might be redundant or causing issues on an empty image
        // icon.resize({ width: 16, height: 16 }); 
        
        console.log("DEBUG TRAY: Creating Tray...");
        const tray = new Tray(icon); 
        const contextMenu = Menu.buildFromTemplate([
            { label: 'Test', click: () => console.log('clicked') }
        ]);
        tray.setToolTip('Test Tray');
        tray.setContextMenu(contextMenu);
        console.log("DEBUG TRAY: Tray Created successfully");
        
        setTimeout(() => app.quit(), 2000);
    } catch (e) {
        console.error("DEBUG TRAY ERROR:", e);
    }
});
