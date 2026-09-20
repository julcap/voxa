// Hard guarantee behind the "data stays local" requirement: every network call
// the app makes on purpose goes through localFetch, which refuses anything that
// isn't loopback. (Renderer windows are blocked separately in index.js.)

function isLoopbackHost(hostname) {
  const h = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  return h === 'localhost' || h === '::1' || /^127(\.\d{1,3}){3}$/.test(h);
}

function isLoopbackUrl(url) {
  try {
    return isLoopbackHost(new URL(url).hostname);
  } catch {
    return false;
  }
}

// The single non-loopback exception: downloading open model weights from Hugging Face
// (and the CDN hosts it redirects to). HTTPS only, and only used by download.js.
function isModelHostUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return false;
    return ['huggingface.co', 'hf.co'].some((d) => u.hostname === d || u.hostname.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

function assertLoopback(url) {
  if (!isLoopbackUrl(url)) {
    throw new Error(`Blocked non-local request to ${url}. Voxa only talks to this machine.`);
  }
}

async function localFetch(url, opts = {}) {
  assertLoopback(url);
  // A loopback server must not be able to bounce us to an external host.
  return fetch(url, { ...opts, redirect: 'error' });
}

module.exports = { isLoopbackUrl, isModelHostUrl, assertLoopback, localFetch };
