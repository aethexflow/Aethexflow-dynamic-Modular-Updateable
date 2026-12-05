const root = document.querySelector('#root');
const launchTemplate = document.querySelector('#launch-kit-entry');
const downloadTemplate = document.querySelector('#aethi-download-entry');
let card;
let download;
let openedTool = false;
let policyNote;
const policyCopy = {
  privacy: [
    ['Aethi Local and network requests', 'The optional Python companion sends your brief or transcript to Ollama at 127.0.0.1:11434. Use an installed local model for local processing. The companion does not upload media or download models. Ollama and its selected model have their own network behavior.'],
    ['Website connections', 'Loading the site and its runtime assets makes network requests to the hosting service. Google Fonts may receive browser connection metadata. Connected services, when used, may receive the input required for that feature; browser-local data tasks do not send their input to a cloud task runner.']
  ],
  terms: [
    ['Local execution and editor handoffs', 'Data cleanup runs in your browser. Video settings and photo editor links prepare a next step; they do not complete an edit or export a file. The optional Aethi Local companion requires Python and a running Ollama service with an installed local model. Review generated drafts before use.']
  ]
};

function placePolicyNote(path) {
  const kind = path.slice(1);
  const sections = policyCopy[kind];
  const article = sections && root.querySelector('article');
  const heading = article?.querySelector('h1');
  const expected = kind === 'privacy' ? 'Privacy policy' : 'Terms of use';
  if (!sections || heading?.textContent.trim() !== expected) {
    policyNote?.remove();
    policyNote = undefined;
    return;
  }
  if (policyNote?.parentElement === article && policyNote.dataset.policy === kind) return;
  policyNote?.remove();
  policyNote = document.createElement('div');
  policyNote.dataset.policy = kind;
  policyNote.className = 'space-y-6';
  for (const [title, copy] of sections) {
    const section = document.createElement('section');
    section.className = 'space-y-2';
    const h = document.createElement('h2');
    h.className = 'text-xl font-bold';
    h.textContent = title;
    const p = document.createElement('p');
    p.className = 'max-w-3xl text-sm leading-7 opacity-85';
    p.textContent = copy;
    section.append(h, p);
    policyNote.append(section);
  }
  article.append(policyNote);
}

if (root && launchTemplate && downloadTemplate) {
  const placeEntries = () => {
    const path = window.location.pathname.replace(/\/$/, '') || '/';
    placePolicyNote(path);
    if (!openedTool && path === '/tools' && new URLSearchParams(location.search).get('open') === 'background-remover') {
      const button = [...root.querySelectorAll('main button')].find(item => item.textContent.trim() === 'Remove a background');
      if (button) { openedTool = true; button.click(); }
    }
    const heading = path === '/' && root.querySelector('main h1');
    if (!heading || !/^peace be upon you(?:[ ,]|$)/i.test(heading.textContent.trim())) {
      card?.remove();
      download?.remove();
      return;
    }
    const introduction = heading.closest('section');
    if (!introduction?.parentElement) return;
    download ??= downloadTemplate.content.firstElementChild.cloneNode(true);
    card ??= launchTemplate.content.firstElementChild.cloneNode(true);
    if (download.parentElement !== introduction) introduction.append(download);
    if (card.previousElementSibling !== introduction) introduction.after(card);
  };
  new MutationObserver(placeEntries).observe(root, { childList: true, subtree: true });
  window.addEventListener('popstate', placeEntries);
  placeEntries();
}

// Keep the existing compiled workspace and add a discoverable native page.
if (root) {
  let entry;
  const placeFreeWorkspace = () => {
    const path = location.pathname.replace(/\/$/, '') || '/';
    const main = ['/', '/tools'].includes(path) && root.querySelector('main');
    if (!main) { entry?.remove(); return; }
    if (entry?.parentElement === main) return;
    entry ??= document.createElement('a');
    entry.href = '/channel-audit/';
    entry.className = 'aethi-command__button';
    entry.textContent = 'Free Creator & Business Workspace';
    main.prepend(entry);
  };
  new MutationObserver(placeFreeWorkspace).observe(root, {childList:true,subtree:true});
  window.addEventListener('popstate',placeFreeWorkspace);
  placeFreeWorkspace();
}

// Discover the integrated membership workspace without replacing the compiled shell.
if(root){let membershipLink;const showMembership=()=>{const path=location.pathname.replace(/\/$/,'')||'/';const main=['/','/pricing','/tools'].includes(path)&&root.querySelector('main');if(!main){membershipLink?.remove();return;}if(membershipLink?.parentElement===main)return;membershipLink??=document.createElement('a');membershipLink.href='/membership/';membershipLink.className='aethi-command__button';membershipLink.textContent='Membership & Creator Workspace';main.prepend(membershipLink);};new MutationObserver(showMembership).observe(root,{childList:true,subtree:true});window.addEventListener('popstate',showMembership);showMembership();}
