import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import { signInForTest } from './render';

beforeEach(async () => {
  await signInForTest();
});

afterEach(() => cleanup());

// jsdom has no layout, so its scrollTo() only reports that it is missing, and it has no
// scrollIntoView().
window.scrollTo = () => {};
Element.prototype.scrollIntoView = () => {};

// jsdom has no matchMedia(). This device is in light mode; the theme tests use one they can change.
window.matchMedia = () =>
  ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) as never;

// jsdom has no showModal() or close() on <dialog>. These stand-ins open and close it, and fire
// the close event as a browser does.
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}
