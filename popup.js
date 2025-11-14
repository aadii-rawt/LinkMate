document.getElementById('acceptVisible').addEventListener('click', runAccept);
document.getElementById('deleteVisible').addEventListener('click', runDelete);

async function runAction(action) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  // inject script file (if not already) and then send an event with action
  chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ['inject.js']
  }, () => {
    chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (action) => {
        window.dispatchEvent(new CustomEvent('LINKMATE_ACTION', { detail: { action } }));
      },
      args: [action]
    });
  });
}

function runAccept() { runAction('accept'); }
function runDelete() { runAction('delete'); }
