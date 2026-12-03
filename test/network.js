let offline = false;

function setOffline(value) {
  offline = value;
}

async function prepare(web) {
  if (!offline) return;
  await web.loadURL('about:blank');
  web.debugger.attach();
  web.debugger.on('message', (_event, method, params) => {
    if (method === 'Fetch.requestPaused') {
      void web.debugger.sendCommand('Fetch.failRequest', {
        requestId: params.requestId, errorReason: 'InternetDisconnected',
      }).catch(() => {});
    }
  });
  await web.debugger.sendCommand('Fetch.enable', {
    patterns: [{ urlPattern: 'http://*' }, { urlPattern: 'https://*' }],
  });
}

module.exports = { prepare, setOffline };
