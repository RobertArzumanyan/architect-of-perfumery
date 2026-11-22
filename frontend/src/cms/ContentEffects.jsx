/**
 * Applies website-editor overrides that are not plain text:
 *  - design tokens → one <style> with CSS variables per theme (no CSS source file is touched);
 *  - element styles → generated rules for [data-cms-key] / [data-cms-img] / [data-cms-section];
 *  - DOM pass: strips text markers and tags their element with data-cms-key; tags images with their stable asset id
 *    and swaps src / alt for replaced images.
 * In the editor preview it also mounts the selection bridge.
 */
import { lazy, Suspense, useEffect, useMemo } from 'react';
import { useSiteContent } from './SiteContent';
import { readMarkers, hasMarker, assetIdOf } from './markers';
import { stylesCss, tokensCss } from './css';

const EditorBridge = lazy(() => import('./EditorBridge'));

function useStyleTag(id, css) {
  useEffect(() => {
    let el = document.getElementById(id);
    if (!css) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('style'); el.id = id; document.head.appendChild(el); }
    if (el.textContent !== css) el.textContent = css;
  }, [id, css]);
}

/** Image override for an asset id in the active theme (theme-specific wins over all-themes). */
const imageFor = (images, theme, id) => (images[`${theme}|${id}`] && images[`${theme}|${id}`].src ? images[`${theme}|${id}`] : null)
  || images[`all|${id}`] || (images[`${theme}|${id}`] || null);

export function processNode(root, { images, theme }) {
  // 1. text markers → data-cms-key on the owning element (the button/link itself when the text is its whole label)
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const hits = [];
  for (let n = tw.currentNode; n; n = tw.nextNode()) if (n.nodeType === 3 && hasMarker(n.nodeValue)) hits.push(n);
  for (const n of hits) {
    const { keys, text } = readMarkers(n.nodeValue);
    n.nodeValue = text;
    let el = n.parentElement;
    if (!el || !keys.length) continue;
    const btn = el.closest('a, button');
    if (btn && btn !== el && btn.contains(el) && btn.textContent.trim() === text.trim()) el = btn;
    el.setAttribute('data-cms-key', keys[keys.length - 1]);
  }
  // attributes (placeholder, aria-label, alt, title) keep invisible markers harmlessly; clean the visible ones
  const scope = root.nodeType === 1 ? root : document.body;
  for (const el of scope.querySelectorAll('[placeholder], [title], [aria-label], [alt], option')) {
    for (const a of ['placeholder', 'title', 'aria-label', 'alt']) {
      const v = el.getAttribute(a);
      if (hasMarker(v)) { const { keys, text } = readMarkers(v); el.setAttribute(a, text); if (keys.length && !el.hasAttribute('data-cms-key')) el.setAttribute('data-cms-attr-key', keys[0]); }
    }
  }
  // 2. images: stable id + replacement
  const imgs = root.nodeType === 1 && root.tagName === 'IMG' ? [root] : scope.querySelectorAll('img');
  for (const img of imgs) {
    // data-cms-set = the src we last wrote; anything else means React rendered a new original (theme switch, new data)
    const cur = img.getAttribute('src');
    let orig = img.getAttribute('data-cms-orig');
    if (!orig || cur !== img.getAttribute('data-cms-set')) { orig = cur; img.setAttribute('data-cms-orig', cur || ''); }
    const id = assetIdOf(orig);
    if (!id) continue;
    img.setAttribute('data-cms-img', id);
    const o = imageFor(images, theme, id);
    const want = (o && o.src) || orig;
    if (cur !== want) img.setAttribute('src', want);
    img.setAttribute('data-cms-set', want);
    const pic = img.parentElement && img.parentElement.tagName === 'PICTURE' ? img.parentElement : null;
    if (pic) for (const src of pic.querySelectorAll('source')) {
      const scur = src.getAttribute('srcset');
      let so = src.getAttribute('data-cms-orig');
      if (!so || scur !== src.getAttribute('data-cms-set')) { so = scur; src.setAttribute('data-cms-orig', scur || ''); }
      const sid = assetIdOf(so); const ov = sid && imageFor(images, theme, sid);
      // a replaced desktop image also replaces its mobile variant unless the mobile one has its own override
      const next = (ov && ov.src) || (o && o.src) || so;
      if (scur !== next) src.setAttribute('srcset', next);
      src.setAttribute('data-cms-set', next);
    }
    if (o && o.alt != null && img.getAttribute('alt') !== o.alt) img.setAttribute('alt', o.alt);
  }
}

export default function ContentEffects() {
  const ctx = useSiteContent();
  const view = ctx ? ctx.view : null;
  const theme = ctx ? ctx.theme : 'regular';
  useStyleTag('aop-cms-tokens', useMemo(() => (view ? tokensCss(view.tokens) : ''), [view]));
  useStyleTag('aop-cms-styles', useMemo(() => (view ? stylesCss(view.styles) : ''), [view]));

  useEffect(() => {
    if (!view) return undefined;
    const opts = { images: view.images || {}, theme };
    let queued = false;
    const run = () => { queued = false; processNode(document.body, opts); };
    run();
    const mo = new MutationObserver((list) => {
      // markers and new images must disappear before paint: process synchronously for small batches
      for (const m of list) {
        if (m.type === 'characterData' && hasMarker(m.target.nodeValue)) { processNode(m.target.parentElement || document.body, opts); continue; }
        for (const n of m.addedNodes) if (n.nodeType === 1 || (n.nodeType === 3 && hasMarker(n.nodeValue))) processNode(n.nodeType === 1 ? n : (n.parentElement || document.body), opts);
        if (m.type === 'attributes' && (m.attributeName === 'src' || m.attributeName === 'srcset') && !queued) { queued = true; queueMicrotask(run); }
      }
    });
    mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['src', 'srcset', 'placeholder', 'aria-label', 'title', 'alt'] });
    return () => mo.disconnect();
  }, [view, theme]);

  return ctx && ctx.editor ? <Suspense fallback={null}><EditorBridge /></Suspense> : null;
}
