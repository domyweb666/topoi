import { useChatStore } from './chatStore'

// multi scope 的對話比對 key:卡片集合相同(無關順序)就是同一個對話
export function multiKey(ids: string[]): string {
  return [...ids].sort().join('|')
}

export function findOrCreateConv(scope:
  | { kind: 'global' }
  | { kind: 'card'; cardId: string }
  | { kind: 'multi'; cardIds: string[] }
): string {
  const { conversations, newConversation } = useChatStore.getState()
  for (const conv of conversations.values()) {
    if (scope.kind === 'global' && conv.scope.kind === 'global') return conv.id
    if (scope.kind === 'card' && conv.scope.kind === 'card' && conv.scope.cardId === scope.cardId) return conv.id
    if (
      scope.kind === 'multi'
      && conv.scope.kind === 'multi'
      && multiKey(conv.scope.cardIds) === multiKey(scope.cardIds)
    ) return conv.id
  }
  return newConversation(scope)
}
