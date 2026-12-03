const { contextBridge, ipcRenderer } = require('electron');

const actions = ['init', 'list', 'get', 'theme', 'chapterOrder', 'librarySort', 'shelfFilter', 'status',
  'remove', 'undoRemove', 'openLogs', 'exportLibrary', 'importLibrary', 'backupSource', 'removeSource', 'moveSource',
  'unreads', 'readerPreferences', 'autoScroll', 'fullReader', 'confirmAutoNext', 'updatePreferences', 'checkUpdates',
  'clipboardPreference', 'skipClipboard', 'pickBookmarks', 'bookmarkRetries', 'importBookmarks',
  'statistics',
  'leave', 'bounds', 'preview', 'save', 'edit', 'check', 'refreshChapters', 'read', 'mark'];
const api = Object.fromEntries(actions.map(action => [action, (...args) => ipcRenderer.invoke('app:' + action, ...args)]));
api.subscribe = listener => ipcRenderer.on('app:update', (_event, type, payload) => listener(type, payload));
contextBridge.exposeInMainWorld('shelf', api);
