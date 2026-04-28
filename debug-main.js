console.log("DEBUG: Starting main process...");
try {
    require('dotenv').config();
    console.log("DEBUG: dotenv loaded");
    const { app, BrowserWindow, Tray, Menu, screen, nativeImage, ipcMain, globalShortcut } = require('electron');
    console.log("DEBUG: electron modules loaded");
    const path = require('path');
    const { DeepgramClient } = require('@deepgram/sdk');
    console.log("DEBUG: deepgram sdk loaded");
    const OpenAI = require('openai');
    console.log("DEBUG: openai sdk loaded");
    const WebSocket = require('ws');
    console.log("DEBUG: ws loaded");

    app.whenReady().then(() => {
        console.log("DEBUG: App is ready");
        app.quit();
    });
} catch (e) {
    console.error("DEBUG FATAL ERROR:", e);
}
