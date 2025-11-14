(function () {
  if (window.__linkmate_runner) {
    console.log('LinkMate: already injected');
    return;
  }
  window.__linkmate_runner = true;

  // Hidden defaults (not exposed in UI)
  const DEFAULT_BASE_DELAY = 1000; // ms
  const DEFAULT_JITTER = 700; // ms
  const MAX_CLICKS_PER_RUN = 300; // absolute safety cap
  const MAX_SCROLL_ROUNDS = 40; // stop after this many scroll+load attempts
  const SCROLL_WAIT_MIN = 900; // ms
  const SCROLL_WAIT_EXTRA = 800; // ms

  function sleep(ms) { return new Promise(res => setTimeout(res, ms)); }

  function isOnInvitationPage() {
    try {
      const path = window.location.pathname.toLowerCase();
      return path.includes('/mynetwork') && (path.includes('invitation') || path.includes('invites') || path.includes('invitation-manager') || path.includes('invitations'));
    } catch (e) {
      return false;
    }
  }

  // Find accept/delete buttons (visible) like before
  function findAcceptButtons() {
    const allButtons = Array.from(document.querySelectorAll('button, [role="button"]'));
    return allButtons.filter(b => {
      if (!b || b.disabled) return false;
      if (b.offsetParent === null) return false;
      const text = (b.innerText || b.getAttribute('aria-label') || '').trim().toLowerCase();
      if (!text) return false;
      return text === 'accept' || text.includes('accept');
    });
  }

  function findDeleteButtons() {
    const allButtons = Array.from(document.querySelectorAll('button, [role="button"]'));
    return allButtons.filter(b => {
      if (!b || b.disabled) return false;
      if (b.offsetParent === null) return false;
      const text = (b.innerText || b.getAttribute('aria-label') || '').trim().toLowerCase();
      if (!text) return false;
      return text === 'ignore' || text === 'delete' || text === 'decline' || text.includes('ignore') || text.includes('decline') || text.includes('delete') || text.includes('dismiss');
    });
  }

  // Heuristic: ensure the button is inside what looks like an invitation item
  function isLikelyInvitationButton(button) {
    let node = button;
    for (let i = 0; i < 6 && node; i++) {
      const cls = (node.className || '').toString().toLowerCase();
      const aria = (node.getAttribute && (node.getAttribute('aria-label') || '') || '').toString().toLowerCase();
      const role = (node.getAttribute && (node.getAttribute('role') || '') || '').toString().toLowerCase();
      if (cls.includes('invitation') || cls.includes('invite') || cls.includes('invitation-card') || aria.includes('invitation') || role.includes('listitem')) {
        return true;
      }
      node = node.parentElement;
    }
    // fallback true to avoid missing valid buttons; safety caps will still apply
    return true;
  }

  async function clickButtons(buttons, baseDelay = DEFAULT_BASE_DELAY, jitter = DEFAULT_JITTER, maxClicks = MAX_CLICKS_PER_RUN) {
    let clicked = 0;
    for (let i = 0; i < buttons.length && clicked < maxClicks; i++) {
      const btn = buttons[i];
      if (!btn) continue;
      if (!isLikelyInvitationButton(btn)) continue;
      try {
        btn.scrollIntoView({ block: 'center', inline: 'center' });
        if (Math.random() < 0.02) continue;
        btn.click();
        clicked++;
      } catch (e) {
        console.warn('LinkMate: click failed', e);
      }
      const delay = baseDelay + Math.floor(Math.random() * jitter);
      await sleep(delay);
    }
    return clicked;
  }

  // Scrolls the invitations container (or body fallback) to load more items
  async function scrollToLoadMore() {
    // Try to find the container that holds invitations (best-effort)
    const candidateSelectors = [
      '[data-control-name="invitation_manager"]',
      '[data-test-invitation-list]',
      '.mn-invitation-manager__container',
      '.mn-invitation-list',
      '.invitations-list',
      '.scaffold-finite-scroll__content' // LinkedIn uses scaffold sometimes
    ];
    let container = null;
    for (const sel of candidateSelectors) {
      const el = document.querySelector(sel);
      if (el) { container = el; break; }
    }
    // Fallback to scrolling the page
    if (!container) {
      window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
    } else {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
    }
    // wait for network / DOM to settle
    const wait = SCROLL_WAIT_MIN + Math.floor(Math.random() * SCROLL_WAIT_EXTRA);
    await sleep(wait);
  }

  // Main flow to accept/delete ALL requests (scroll + click until no more found or safety caps)
  async function doFullRun(action) {
    if (!isOnInvitationPage()) {
      alert('LinkMate: Please open LinkedIn -> My Network -> Invitations (invitation-manager) and run again.');
      return;
    }

    if (action !== 'accept' && action !== 'delete') {
      console.error('LinkMate: unknown action', action);
      return;
    }

    // initial detection: how many visible buttons found now
    let buttons = action === 'accept' ? findAcceptButtons() : findDeleteButtons();
    let totalFound = new Set(); // store button references (or identifiers) to avoid double-clicks
    let totalClicked = 0;

    // user confirm before wide run
    const proceed = confirm(`LinkMate: This will ${action === 'accept' ? 'accept' : 'delete'} ALL connection requests on this page (will scroll and load more). Proceed?`);
    if (!proceed) return;

    // loop: find -> click -> scroll -> repeat
    for (let round = 0; round < MAX_SCROLL_ROUNDS; round++) {
      // refresh button list each round
      buttons = action === 'accept' ? findAcceptButtons() : findDeleteButtons();
      // filter out buttons we already clicked (best-effort using unique element references)
      const newButtons = buttons.filter(b => !totalFound.has(b));
      if (newButtons.length === 0) {
        // nothing new visible — try to scroll and wait; if still nothing new on next iteration, we'll exit
        await scrollToLoadMore();
        const afterScroll = action === 'accept' ? findAcceptButtons() : findDeleteButtons();
        const afterNew = afterScroll.filter(b => !totalFound.has(b));
        if (afterNew.length === 0) {
          // no new items found after scrolling — done
          break;
        } else {
          // continue and click them next iteration
          buttons = afterScroll;
        }
      } else {
        // click visible new buttons
        const clicked = await clickButtons(newButtons, DEFAULT_BASE_DELAY, DEFAULT_JITTER, MAX_CLICKS_PER_RUN - totalClicked);
        // mark clicked buttons so we don't attempt again
        for (let i = 0; i < Math.min(clicked, newButtons.length); i++) {
          totalFound.add(newButtons[i]);
        }
        totalClicked += clicked;
        // stop if we hit the absolute safety cap
        if (totalClicked >= MAX_CLICKS_PER_RUN) {
          console.warn('LinkMate: reached MAX_CLICKS_PER_RUN safety cap');
          break;
        }
        // after clicking visible ones, scroll for more
        await scrollToLoadMore();
      }
    } // end rounds

    // Final message
    const note = document.createElement('div');
    note.style.position = 'fixed';
    note.style.bottom = '18px';
    note.style.right = '18px';
    note.style.zIndex = 2147483647;
    note.style.padding = '10px 14px';
    note.style.background = 'rgba(30,30,30,0.92)';
    note.style.color = '#fff';
    note.style.borderRadius = '10px';
    note.style.fontSize = '13px';
    note.textContent = `LinkMate: ${action === 'accept' ? 'Accepted' : 'Deleted'} ${totalClicked} requests (stopped).`;
    document.body.appendChild(note);
    setTimeout(() => note.remove(), 6000);
    console.log('LinkMate: full run finished. totalClicked=', totalClicked);
  }

  // listen for popup event
  window.addEventListener('LINKMATE_ACTION', (ev) => {
    const action = ev && ev.detail && ev.detail.action;
    // allow 'accept_all' / 'delete_all' as synonyms of 'accept'/'delete'
    const normalized = (action && action.toString().toLowerCase().includes('accept')) ? 'accept' : ((action && action.toString().toLowerCase().includes('delete')) ? 'delete' : action);
    doFullRun(normalized).catch(e => console.error(e));
  });

  // console fallback
  window.__linkmate = (action) => doFullRun(action);

  console.log('LinkMate injected — ready for full-run accept/delete (scroll & click).');
})();
