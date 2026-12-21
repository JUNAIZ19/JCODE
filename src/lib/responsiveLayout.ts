import { MainNavTab } from '../types/chat';

export interface WorkspacePaneVisibility {
  showSidebarOnMobile: boolean;
  showChatMainOnMobile: boolean;
  showInfoPanel: boolean;
  showMobileBottomNav: boolean;
}

/**
 * Computes responsive pane visibility so mobile viewports show one focused view
 * at a time (list, conversation, or info drawer) while PC viewports keep the
 * multi-pane workspace visible.
 */
export function getWorkspacePaneVisibility(params: {
  navTab: MainNavTab;
  activeChatId: string | null;
  showInfoPanel: boolean;
}): WorkspacePaneVisibility {
  const { navTab, activeChatId, showInfoPanel } = params;
  const inMobileChatConversation = navTab === 'chats' && Boolean(activeChatId);

  return {
    showSidebarOnMobile: !inMobileChatConversation,
    showChatMainOnMobile: inMobileChatConversation,
    showInfoPanel: Boolean(activeChatId) && showInfoPanel && navTab === 'chats',
    showMobileBottomNav: !inMobileChatConversation,
  };
}
