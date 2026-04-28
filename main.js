// 1. Environment Guard & Module Loading
require('dotenv').config();
console.log(`LOG: Node Version: ${process.version}`);
console.log(`LOG: Electron Version: ${process.versions.electron || 'NOT DETECTED'}`);

if (!process.versions.electron) {
    // We are in plain Node.js
    console.log("\n[!] FATAL ERROR: Process running in Node.js instead of Electron.");
    console.log("To fix this, please run: npm start\n");
    process.exit(1);
}

const electron = require('electron');
const { app, BrowserWindow, Tray, Menu, screen, nativeImage, ipcMain, globalShortcut, desktopCapturer, dialog } = electron;

if (!app) {
    console.error("FATAL: Electron 'app' module still not found. Environment is severely hindered.");
    process.exit(1);
}

const path = require('path');
const { DeepgramClient } = require('@deepgram/sdk');
const OpenAI = require('openai');
const WebSocket = require('ws');
const fs = require('fs');

// Disable noisy crash reporter logs
if (app.commandLine) {
    app.commandLine.appendSwitch('disable-crash-reporter');
}

// 2. Single Instance Lock
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
    console.log("LOG: Another instance detected, quitting.");
    app.quit();
    process.exit(0);
} else {
    app.on('second-instance', () => {
        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.focus();
        }
    });
}

const Intel = require('./intelligence');

let mainWindow;
let tray;
let deepgramConnection;
let initialAudioBuffer = [];
let transcriptBuffer = []; // Objects: { text, speaker, timestamp }
const MAX_BUFFER_SIZE = 50; 
let lastAutoOptions = []; 
let interviewerSpeakerId = null; // Speaker Affinity State
let speakerStats = {}; // Scoreboard to identify the interviewer
let reconnectTimer = null;
let isAudioActive = false;

// Diagnostics
process.on('uncaughtException', (err) => console.error('SYSTEM CRASH:', err));

function createWindow() {
    console.log("LOG: createWindow started");
    const { width, height } = screen.getPrimaryDisplay().workAreaSize;
    
    mainWindow = new BrowserWindow({
        width: 320,
        height: 480,
        x: width - 340,
        y: height - 420,
        transparent: true,
        frame: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, 'preload.js')
        }
    });

    try {
        mainWindow.setContentProtection(true);
        console.log("LOG: Stealth mode enabled");
    } catch (e) {
        console.warn("LOG: Stealth mode failed:", e.message);
    }

    mainWindow.loadFile('index.html');
    
    // STARTUP HANDSHAKE: Signal that backend is alive immediately after load
    mainWindow.webContents.on('did-finish-load', () => {
        mainWindow.webContents.send('status-update', 'healthy');
        console.log("LOG: Startup handshake sent");
    });
    
    // Register Shortcuts
    console.log("LOG: Registering shortcuts");
    const shortcutMap = [
        ['Alt+1', () => mainWindow.webContents.send('copy-suggestion', 0)],
        ['Alt+2', () => mainWindow.webContents.send('copy-suggestion', 1)],
        ['Alt+3', () => mainWindow.webContents.send('copy-suggestion', 2)],
        ['CommandOrControl+Alt+Left', () => moveWindow(-40, 0)],
        ['CommandOrControl+Alt+Right', () => moveWindow(40, 0)],
        ['CommandOrControl+Alt+Up', () => moveWindow(0, -40)],
        ['CommandOrControl+Alt+Down', () => moveWindow(0, 40)],
        ['CommandOrControl+Alt+Q', () => snapWindow('top-left')],
        ['CommandOrControl+Alt+W', () => snapWindow('top-right')],
        ['CommandOrControl+Alt+A', () => snapWindow('bottom-left')],
        ['CommandOrControl+Alt+S', () => snapWindow('bottom-right')],
        ['Alt+I', () => mainWindow.webContents.send('focus-input')],
        ['Alt+H', () => {
            if (mainWindow.isVisible()) {
                mainWindow.hide();
            } else {
                mainWindow.show();
            }
        }]
    ];

    shortcutMap.forEach(([key, func]) => {
        const success = globalShortcut.register(key, func);
        if (!success) console.warn(`LOG: Shortcut failed: ${key}`);
    });

    console.log("LOG: createWindow finished");
}

function moveWindow(dx, dy) {
    if (!mainWindow) return;
    const [x, y] = mainWindow.getPosition();
    mainWindow.setPosition(x + dx, y + dy);
}

function snapWindow(pos) {
    if (!mainWindow) return;
    const { width: winW, height: winH } = mainWindow.getBounds();
    const { width: screenW, height: screenH } = screen.getPrimaryDisplay().workAreaSize;
    if (pos === 'top-left') mainWindow.setPosition(10, 10);
    if (pos === 'top-right') mainWindow.setPosition(screenW - winW - 10, 10);
    if (pos === 'bottom-left') mainWindow.setPosition(10, screenH - winH - 10);
    if (pos === 'bottom-right') mainWindow.setPosition(screenW - winW - 10, screenH - winH - 10);
}

function createTray() {
    console.log("LOG: createTray started");
    const icon = nativeImage.createEmpty();
    tray = new Tray(icon);
    const contextMenu = Menu.buildFromTemplate([
        { label: 'Quit', click: () => app.quit() }
    ]);
    tray.setContextMenu(contextMenu);
    console.log("LOG: createTray finished");
}

app.whenReady().then(() => {
    try {
        console.log("LOG: app.whenReady triggered");
        createWindow();
        createTray();
        console.log("LOG: All initializations finished");
    } catch (err) {
        console.error("FATAL ERROR during startup:", err);
    }
    ipcMain.handle('get-desktop-source-id', async () => {
        try {
            const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], fetchWindowIcons: false });
            // Prioritize 'screen' for system audio, fallback to first source
            const bestSource = sources.find(s => s.name.toLowerCase().includes('screen')) || sources[0];
            if (!bestSource) return null;
            console.log("LOG: Selected Audio Source:", bestSource.name, bestSource.id);
            return bestSource.id;
        } catch (err) {
            console.error("ERROR: Failed to get desktop sources:", err);
            return null;
        }
    });

    function connectToDeepgram() {
        if (!isAudioActive) return;
        
        const apiKey = process.env.DEEPGRAM_API_KEY;
        if (!apiKey) {
            console.error("ERROR: No Deepgram API Key");
            return;
        }

        console.log("LOG: Initializing Deepgram session...");
        const wsUrl = `wss://api.deepgram.com/v1/listen?model=nova-2&smart_format=true&interim_results=true&encoding=opus&container=webm&diarize=true&punctuate=true`;
        
        if (deepgramConnection) {
            deepgramConnection.removeAllListeners();
            deepgramConnection.close();
        }

        deepgramConnection = new WebSocket(wsUrl, { headers: { "Authorization": `token ${apiKey}` } });

        deepgramConnection.on('open', () => {
            console.log("LOG: Deepgram connection established.");
            mainWindow.webContents.send('status-update', 'healthy');
            if (reconnectTimer) clearTimeout(reconnectTimer);
            
            initialAudioBuffer.forEach(chunk => deepgramConnection.send(chunk));
            initialAudioBuffer = [];
        });

        deepgramConnection.on('message', (data) => {
            const msg = JSON.parse(data.toString());
            
            // HEARTBEAT: Ping the UI for every result
            if (msg.type === 'Results' && mainWindow) {
                mainWindow.webContents.send('heartbeat');
            }

            if (msg.type === 'Results') {
                const alt = msg.channel?.alternatives[0];
                const tr = alt?.transcript;
                const speaker = alt?.words?.[0]?.speaker ?? 0;

                if (tr) {
                    processTranscriptMessage(tr, speaker, msg.is_final);
                }
            }
        });

        deepgramConnection.on('close', () => {
            console.log("LOG: Deepgram connection closed.");
            if (isAudioActive) {
                mainWindow.webContents.send('status-update', 'reconnecting');
                reconnectTimer = setTimeout(connectToDeepgram, 3000);
            }
        });

        deepgramConnection.on('error', (err) => {
            console.error("ERROR: Deepgram socket error:", err.message);
            mainWindow.webContents.send('status-update', 'error');
        });
    }

    function processTranscriptMessage(tr, speaker, isFinal) {
        // Speaker Affinity Logic: The person who speaks the most words is likely the interviewer
        const wordCount = tr.split(' ').length;
        speakerStats[speaker] = (speakerStats[speaker] || 0) + wordCount;
        
        // Find leader
        const leader = Object.keys(speakerStats).reduce((a, b) => speakerStats[a] > speakerStats[b] ? a : b);
        interviewerSpeakerId = leader;

        mainWindow.webContents.send('transcript-update', { 
            transcript: tr, 
            isFinal: isFinal,
            speaker: speaker,
            isInterviewer: speaker == interviewerSpeakerId
        });
        
        if (isFinal) {
            transcriptBuffer.push({ text: tr, speaker: speaker, time: Date.now() });
            if (transcriptBuffer.length > MAX_BUFFER_SIZE) transcriptBuffer.shift();
            
            if (tr.toLowerCase().includes('?') || tr.split(' ').length > 10) {
                detectQuestionsAutomatically();
            }
        }
    }

    // IPC Listeners
    ipcMain.on('ipc-log', (event, msg) => {
        console.log(`FRONTEND LOG: ${msg}`);
    });

    ipcMain.on('start-audio', async (event) => {
        isAudioActive = true;
        // Optimization: immediately show 'reconnecting' in UI so the dot changes away from red
        mainWindow.webContents.send('status-update', 'reconnecting');
        connectToDeepgram();
    });

    ipcMain.on('stop-audio', () => {
        isAudioActive = false;
        if (deepgramConnection) {
            deepgramConnection.close();
            deepgramConnection = null;
        }
        if (reconnectTimer) clearTimeout(reconnectTimer);
        mainWindow.webContents.send('status-update', 'error'); // Gray/Off
    });

    ipcMain.on('audio-data', (event, buffer) => {
        if (deepgramConnection && deepgramConnection.readyState === 1) {
            deepgramConnection.send(buffer);
            // HEARTBEAT LOG (comment out if too noisy, but useful for debugging now)
            // console.log(`LOG: Sent ${buffer.length} bytes to Deepgram`);
        } else {
            if (initialAudioBuffer.length < 100) initialAudioBuffer.push(buffer);
        }
    });

    ipcMain.on('manual-query', (event, { query, persona }) => {
        console.log("LOG: Manual query:", query, "Persona:", persona);
        Intel.generateSuggestions(query, transcriptBuffer.map(e => e.text).join(' '), persona, (text, isFinal) => {
            if (mainWindow) mainWindow.webContents.send('suggestion-update', { text, isFinal });
        });
    });

    ipcMain.handle('get-question-options', async (event, transcript) => {
        console.log("LOG: Generating question options for:", transcript);
        const options = await Intel.generateQuestionOptions(transcript);
        if (options && options.length > 0) return options;
        
        console.log("LOG: Clarification failed, falling back to direct answer.");
        Intel.generateSuggestions(transcript, transcriptBuffer.map(e => e.text).join(' '), 'Standard', (text, isFinal) => {
            if (mainWindow) mainWindow.webContents.send('suggestion-update', { text, isFinal });
        });
        return [];
    });

    ipcMain.handle('upload-resume', async () => {
        const pdf = require('pdf-parse'); // Standard library
        const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
            properties: ['openFile'],
            filters: [{ name: 'Documents', extensions: ['pdf', 'txt'] }]
        });
        
        if (canceled || filePaths.length === 0) return null;
        
        try {
            const filePath = filePaths[0];
            let text = "";
            
            if (filePath.endsWith('.pdf')) {
                const dataBuffer = fs.readFileSync(filePath);
                const data = await pdf(dataBuffer); // Simple standard call
                text = data.text;
            } else {
                text = fs.readFileSync(filePath, 'utf8');
            }
            
            if (process.env.GROQ_API_KEY) {
                console.log("LOG: Summarizing resume...");
                const IntelOpenAI = new OpenAI({ apiKey: process.env.GROQ_API_KEY, baseURL: "https://api.groq.com/openai/v1" });
                const response = await IntelOpenAI.chat.completions.create({
                    model: "llama-3.1-8b-instant",
                    messages: [
                        { role: "system", content: "Summarize this resume into a high-density keyword list of skills, seniority, and key projects. Limit to 300 words." },
                        { role: "user", content: text }
                    ]
                });
                Intel.setResumeProfile(response.choices[0].message.content);
                return "Resume Loaded!";
            }
            return "Resume parsed.";
        } catch (e) {
            console.error("Resume Error:", e);
            return "Error loading resume.";
        }
    });

    ipcMain.handle('update-jd', async (event, text) => {
        if (!text) return null;
        Intel.setJDProfile(text);
        console.log("LOG: JD Context Updated");
        
        if (process.env.GROQ_API_KEY) {
            const IntelOpenAI = new OpenAI({ apiKey: process.env.GROQ_API_KEY, baseURL: "https://api.groq.com/openai/v1" });
            const response = await IntelOpenAI.chat.completions.create({
                model: "llama-3.1-8b-instant",
                messages: [
                    { role: "system", content: "Extract key technical requirements, seniority level, and core responsibilities from this Job Description. Limit to 200 words." },
                    { role: "user", content: text }
                ]
            });
            Intel.setJDProfile(response.choices[0].message.content);
            return "JD Synced!";
        }
        return "JD Saved.";
    });

    Intel.initAI(process.env.GROQ_API_KEY);

    // TEST ONLY: IPC listener for simulation scripts
    ipcMain.on('test-simulate-transcript', (event, data) => {
        const { transcript, isFinal, speaker } = data;
        if (mainWindow) mainWindow.webContents.send('transcript-update', { transcript, isFinal, speaker });
        if (isFinal) {
            transcriptBuffer.push({ text: transcript, speaker: speaker, time: Date.now() });
            detectQuestionsAutomatically();
        }
    });
    
    console.log("LOG: All initializations finished");
});

async function detectQuestionsAutomatically() {
    if (!mainWindow || transcriptBuffer.length === 0) return;
    
    // Only trigger if the interviewer (Speaker 1) has spoken in the last 8 entries
    const hasInterviewerSpoken = transcriptBuffer.slice(-8).some(e => e.speaker === 1);
    if (!hasInterviewerSpoken) return;

    const recentTranscript = transcriptBuffer.slice(-8)
        .map(entry => entry.speaker === 1 ? `I: ${entry.text}` : `C: ${entry.text}`)
        .join(' ');
        
    // Simple Heuristic: If there's no technical question-like words, maybe skip LLM (saves tokens/time)
    const techWords = ['how', 'what', 'why', 'can', 'should', 'code', 'javascript', 'react', 'array', 'function', 'class', 'api', 'state', 'hook', 'loop', 'sort'];
    const hasSignal = techWords.some(w => recentTranscript.toLowerCase().includes(w));
    if (!hasSignal) return;

    console.log("LOG: Auto-scanning for questions in:", recentTranscript);
    const options = await Intel.generateQuestionOptions(recentTranscript);
    
    // Deduplicate
    if (options && options.length > 0 && JSON.stringify(options) !== JSON.stringify(lastAutoOptions)) {
        lastAutoOptions = options;
        mainWindow.webContents.send('auto-questions', options);
    }
}

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});
