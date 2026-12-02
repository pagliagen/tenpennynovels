import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as chatScenesAPI from '@/lib/api/chatScenes';

const keys = {
  all: ['admin', 'chat-scenes'] as const,
  list: (page: number, search: string) => [...keys.all, 'list', page, search] as const,
  detail: (id: string) => [...keys.all, 'detail', id] as const,
};

export function useChatScenes(page: number, search: string) {
  return useQuery({ queryKey: keys.list(page, search), queryFn: () => chatScenesAPI.listChatScenes(page, search) });
}

export function useChatScene(sceneId: string | null) {
  return useQuery({ queryKey: keys.detail(sceneId ?? ''), queryFn: () => chatScenesAPI.getChatScene(sceneId as string), enabled: !!sceneId });
}

export function useSplitChatScene() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ sceneId, messageIds }: { sceneId: string; messageIds: string[] }) => chatScenesAPI.splitChatScene(sceneId, messageIds),
    // Anche dopo un errore: «la scena è cambiata» si risolve rileggendo.
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.all }),
  });
}
