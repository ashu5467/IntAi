const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    onTranscriptUpdate: (callback) => ipcRenderer.on('transcript-update', callback),
    onSuggestionUpdate: (callback) => ipcRenderer.on('suggestion-update', callback),
    onCopySuggestion: (callback) => ipcRenderer.on('copy-suggestion', callback),
    startAudio: () => ipcRenderer.send('start-audio'),
    sendAudioData: (buffer) => ipcRenderer.send('audio-data', buffer),
    stopAudio: () => ipcRenderer.send('stop-audio'),
    sendManualQuery: (data) => ipcRenderer.send('manual-query', data),
    getQuestionOptions: (transcript) => ipcRenderer.invoke('get-question-options', transcript),
    getDesktopSourceId: () => ipcRenderer.invoke('get-desktop-source-id'),
    onFocusInput: (callback) => ipcRenderer.on('focus-input', callback),
    uploadResume: () => ipcRenderer.invoke('upload-resume'),
    updateJD: (text) => ipcRenderer.invoke('update-jd', text),
    onAutoQuestions: (callback) => ipcRenderer.on('auto-questions', (event, options) => callback(options)),
    onStatusUpdate: (callback) => ipcRenderer.on('status-update', (event, status) => callback(status)),
    onHeartbeat: (callback) => ipcRenderer.on('heartbeat', callback),
    log: (msg) => ipcRenderer.send('ipc-log', msg)
});
