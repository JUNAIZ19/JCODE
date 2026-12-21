import test from 'node:test';
import assert from 'node:assert/strict';
import { getWorkspacePaneVisibility } from './responsiveLayout';

test('mobile shows sidebar and bottom nav when no chat is selected', () => {
  const vis = getWorkspacePaneVisibility({
    navTab: 'chats',
    activeChatId: null,
    showInfoPanel: false,
  });
  assert.equal(vis.showSidebarOnMobile, true);
  assert.equal(vis.showChatMainOnMobile, false);
  assert.equal(vis.showMobileBottomNav, true);
  assert.equal(vis.showInfoPanel, false);
});

test('mobile shows active conversation and hides bottom nav when chat is open', () => {
  const vis = getWorkspacePaneVisibility({
    navTab: 'chats',
    activeChatId: 'chat_1',
    showInfoPanel: true,
  });
  assert.equal(vis.showSidebarOnMobile, false);
  assert.equal(vis.showChatMainOnMobile, true);
  assert.equal(vis.showMobileBottomNav, false);
  assert.equal(vis.showInfoPanel, true);
});

test('switching away from chats tab never traps mobile in chat pane even if activeChatId is set', () => {
  const vis = getWorkspacePaneVisibility({
    navTab: 'updates',
    activeChatId: 'chat_1',
    showInfoPanel: true,
  });
  assert.equal(vis.showSidebarOnMobile, true);
  assert.equal(vis.showChatMainOnMobile, false);
  assert.equal(vis.showMobileBottomNav, true);
  assert.equal(vis.showInfoPanel, false);
});
