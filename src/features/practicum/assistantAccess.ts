export function isAssistantOwner(
  role: string | null | undefined,
  currentUserId: string | null | undefined,
  ownerId: string | null | undefined,
): boolean {
  return role === 'assistant' && Boolean(currentUserId) && currentUserId === ownerId;
}
